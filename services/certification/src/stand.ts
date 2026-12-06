import { Wallet } from 'ethers';
import type { Hono } from 'hono';
import type { AppConfig } from './config.js';
import type { Chain } from './eas.js';
import { signHolderConsent } from './consent.js';
import { manifestDigest, manifestError } from './manifest.js';
import { signAgent, signMaster, signRevocation, type SignCtx } from './issuer.js';
import {
  agentAttestParams,
  attestMessage,
  masterAttestParams,
  revokeMessage,
  typesOf,
  type AgentFields,
  type MasterFields,
} from './requests.js';
import { STAND_PAGE } from './stand-page.js';
import { isAgentCard, signAgentCard } from './erc8004.js';

/**
 * Demo stand: one page with three roles (Licensr, issuer, certificant) that walks the whole
 * chain through the real API. The demo issuer key lives in the service env here, which the real
 * setup forbids (the issuer signs outside the service) — demo only; records go to Base mainnet.
 * Mounted only when STAND_ISSUER_KEY is set.
 */
export interface StandDeps {
  config: AppConfig;
  chain: Chain;
  issuerKey: string;
  holderKey: string;
}

export function mountStand(app: Hono, { config, chain, issuerKey, holderKey }: StandDeps) {
  const issuer = new Wallet(issuerKey);
  const holder = new Wallet(holderKey);
  const authorized = (header: string | undefined) => header === `Bearer ${config.adminToken}`;
  const denied = { error: { code: 'unauthorized', message: 'missing or invalid admin token' } };

  /**
   * Agent request on the stand: the stand plays the assessor (report.codeDigest = digest of the manifest)
   * and the holder (STAND_HOLDER_KEY signs HolderConsent). If presentationKey is not the stand holder,
   * the API answers 403 holder_consent_invalid — that is the foreign-key case.
   */
  async function agentFields(fields: Record<string, unknown>, issuerAddress: string) {
    const f = fields as unknown as AgentFields;
    if (manifestError(f.manifest, true)) return f; // The API also checks the issuer's profile.
    const codeDigest = manifestDigest(f.manifest);
    const consent = await signHolderConsent(holder, {
      masterCertificateUid: f.masterCertificateUid,
      agentId: f.agentId,
      codeDigest,
      issuer: issuerAddress,
      deadline: Math.floor(Date.now() / 1000) + 3600,
    });
    return { ...f, report: { ...f.report, codeDigest: f.report?.codeDigest ?? codeDigest, results: f.report?.results ?? f.results }, ...consent };
  }

  app.get('/stand', (c) => c.html(STAND_PAGE));

  app.get('/stand/info', (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    return c.json({ licensr: config.licensrAddress, issuer: issuer.address, holder: holder.address });
  });

  // Signs a request body as the demo issuer; the page then sends it to the real API method.
  app.post('/stand/sign', async (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    const { kind, fields } = (await c.req.json()) as { kind: string; fields: Record<string, unknown> };
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    if (kind === 'agent-card') {
      if (!isAgentCard(fields))
        return c.json({ error: { code: 'card_invalid', message: 'Enter a card name, description and supported service' } }, 400);
      return c.json(await signAgentCard(holder, fields, deadline));
    }
    const ctx: SignCtx = {
      delegated: await chain.getDelegated(),
      wallet: issuer,
      nonce: await chain.getNonce(issuer.address),
      deadline,
      schemaUids: config.schemaUids,
    };
    if (kind === 'master') return c.json(await signMaster(ctx, fields as unknown as MasterFields));
    if (kind === 'agent') return c.json(await signAgent(ctx, await agentFields(fields, issuer.address)));
    if (kind === 'revoke-master') return c.json(await signRevocation(ctx, config.schemaUids.master, String(fields.uid)));
    if (kind === 'revoke-agent') return c.json(await signRevocation(ctx, config.schemaUids.agent, String(fields.uid)));
    return c.json({ error: { code: 'invalid_request', message: `unknown kind ${kind}` } }, 400);
  });

  // EIP-712 typed data for the issuer's own wallet (MetaMask etc.): the page signs it with
  // eth_signTypedData_v4, adds the signature to `body` and sends it to the real API method.
  app.post('/stand/typed-data', async (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    const body0 = (await c.req.json()) as { kind: string; fields: Record<string, unknown>; signer: string };
    const { kind, signer } = body0;
    let { fields } = body0;
    if (typeof signer !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(signer))
      return c.json({ error: { code: 'invalid_request', message: 'signer must be a 0x address' } }, 400);
    const delegated = await chain.getDelegated();
    const nonce = await chain.getNonce(signer);
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const uids = config.schemaUids;
    if (kind === 'agent') fields = (await agentFields(fields, signer)) as unknown as Record<string, unknown>;

    let key: 'attestType' | 'revokeType';
    let message: Record<string, unknown>;
    if (kind === 'master' || kind === 'agent') {
      const p =
        kind === 'master'
          ? masterAttestParams(fields as unknown as MasterFields, uids)
          : agentAttestParams(fields as unknown as AgentFields, uids);
      key = 'attestType';
      message = { attester: signer, ...attestMessage(p, nonce, BigInt(deadline)) };
    } else if (kind === 'revoke-master' || kind === 'revoke-agent') {
      key = 'revokeType';
      const schema = kind === 'revoke-master' ? uids.master : uids.agent;
      message = { revoker: signer, ...revokeMessage(schema, String(fields.uid), nonce, BigInt(deadline)) };
    } else return c.json({ error: { code: 'invalid_request', message: `unknown kind ${kind}` } }, 400);

    const t = typesOf(delegated, key);
    const domain = delegated.getDomainTypedData();
    // Only fields the EIP-712 type declares (older EAS versions have no attester/revoker).
    const declared = new Set((t.types[t.primaryType] as { name: string }[]).map((f) => f.name));
    const msg = Object.fromEntries(
      Object.entries(message)
        .filter(([k]) => declared.has(k))
        .map(([k, v]) => [k, typeof v === 'bigint' ? v.toString() : v]),
    );
    const typedData = {
      domain: { ...domain, chainId: Number(domain.chainId) },
      types: {
        EIP712Domain: [
          { name: 'name', type: 'string' },
          { name: 'version', type: 'string' },
          { name: 'chainId', type: 'uint256' },
          { name: 'verifyingContract', type: 'address' },
        ],
        ...t.types,
      },
      primaryType: t.primaryType,
      message: msg,
    };
    const body = kind.startsWith('revoke') ? { uid: fields.uid } : fields;
    return c.json({ typedData, body: { ...body, issuer: signer, deadline } });
  });
}
