import type { SchemaUids } from './config.js';
import type { Attestation } from './eas.js';
import { decodeAccreditation, decodeMaster } from './schemas.js';

export type Status = 'valid' | 'expired' | 'revoked' | 'out_of_scope' | 'invalid_chain';
export type Link = 'accreditation' | 'master' | 'agent';

export interface VerifyResult {
  status: Status;
  failedLink: Link | null;
  reason: string | null;
}

/**
 * Links read from EAS. `null` = UID not found. A missing key = this link is not part of the check
 * (used when validating parents before issuance).
 */
export interface ChainLinks {
  accreditation: Attestation | null;
  master?: Attestation | null;
  agent?: Attestation | null;
}

export interface VerifyOptions {
  licensrAddress: string;
  schemaUids: SchemaUids;
  /** Current time, Unix seconds. */
  now: bigint;
  /** Requested scope; must equal the accreditation scope when given. */
  scope?: string;
}

export const eq = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const fail = (status: Status, failedLink: Link | null, reason: string): VerifyResult => ({ status, failedLink, reason });

/**
 * Pure chain check: Issuer Accreditation → Master Certificate → Agent Certificate.
 * Status priority: invalid_chain → revoked → expired → out_of_scope (certification-api.md).
 */
export function verifyChain(links: ChainLinks, opts: VerifyOptions): VerifyResult {
  const { accreditation: acc, master, agent } = links;
  const order: Link[] = (['accreditation', 'master', 'agent'] as const).filter((k) => k in links);

  // 1. invalid_chain: links exist, expected schemas, refUIDs, signers.
  if (!acc) return fail('invalid_chain', 'accreditation', 'accreditation not found');
  if (!eq(acc.schema, opts.schemaUids.accreditation))
    return fail('invalid_chain', 'accreditation', 'accreditation has unexpected schema');
  if (!eq(acc.attester, opts.licensrAddress))
    return fail('invalid_chain', 'accreditation', 'accreditation is not signed by trusted Licensr address');
  if ('master' in links) {
    if (!master) return fail('invalid_chain', 'master', 'master certificate not found');
    if (!eq(master.schema, opts.schemaUids.master)) return fail('invalid_chain', 'master', 'master certificate has unexpected schema');
    if (!eq(master.refUID, acc.uid)) return fail('invalid_chain', 'master', 'master certificate does not reference the accreditation');
    if (!eq(master.attester, acc.recipient))
      return fail('invalid_chain', 'master', 'master certificate attester is not the accredited issuer');
  }
  if ('agent' in links) {
    if (!agent) return fail('invalid_chain', 'agent', 'agent certificate not found');
    if (!master) return fail('invalid_chain', 'master', 'master certificate not found');
    if (!eq(agent.schema, opts.schemaUids.agent)) return fail('invalid_chain', 'agent', 'agent certificate has unexpected schema');
    if (!eq(agent.refUID, master.uid)) return fail('invalid_chain', 'agent', 'agent certificate does not reference the master certificate');
    if (!eq(agent.attester, acc.recipient))
      return fail('invalid_chain', 'agent', 'agent certificate attester is not the accredited issuer');
  }

  let accScope: string;
  let masterScope: string | undefined;
  try {
    accScope = decodeAccreditation(acc.data).scope;
    if (master) masterScope = decodeMaster(master.data).scope;
  } catch {
    return fail('invalid_chain', null, 'attestation data cannot be decoded');
  }

  const get = (l: Link) => links[l] as Attestation;

  // 2. revoked
  for (const l of order) if (get(l).revocationTime > 0n) return fail('revoked', l, `${l} is revoked`);

  // 3. expired
  for (const l of order) {
    const exp = get(l).expirationTime;
    if (exp !== 0n && exp <= opts.now) return fail('expired', l, `${l} is expired`);
  }

  // 4. out_of_scope
  if (masterScope !== undefined && masterScope !== accScope)
    return fail('out_of_scope', 'master', 'master certificate scope differs from accreditation scope');
  if (opts.scope !== undefined && opts.scope !== accScope)
    return fail('out_of_scope', null, `certificate scope is "${accScope}", not "${opts.scope}"`);

  return { status: 'valid', failedLink: null, reason: null };
}
