import { getAddress, Wallet } from 'ethers';
import type { Hono } from 'hono';
import type { AppConfig } from './config.js';
import type { Chain } from './eas.js';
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
  /** EAS GraphQL indexer of the network (lists certificates by recipient). */
  graphqlUrl?: string;
}

export function mountStand(
  app: Hono,
  { config, chain, issuerKey, holderKey, graphqlUrl = 'https://base.easscan.org/graphql' }: StandDeps,
) {
  const issuer = new Wallet(issuerKey);
  const holder = new Wallet(holderKey);
  const authorized = (header: string | undefined) => header === `Bearer ${config.adminToken}`;
  const denied = { error: { code: 'unauthorized', message: 'missing or invalid admin token' } };

  app.get('/stand', (c) => c.html(STAND_PAGE));

  app.get('/stand/info', (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    return c.json({ licensr: config.licensrAddress, issuer: issuer.address, holder: holder.address });
  });

  // Signs a request body as the demo issuer; the page then sends it to the real API method.
  app.post('/stand/sign', async (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    const { kind, fields } = (await c.req.json()) as { kind: string; fields: Record<string, unknown> };
    const ctx: SignCtx = {
      delegated: await chain.getDelegated(),
      wallet: issuer,
      nonce: await chain.getNonce(issuer.address),
      deadline: Math.floor(Date.now() / 1000) + 3600,
      schemaUids: config.schemaUids,
    };
    if (kind === 'master') return c.json(await signMaster(ctx, fields as unknown as MasterFields));
    if (kind === 'agent') return c.json(await signAgent(ctx, fields as unknown as AgentFields));
    if (kind === 'revoke-master') return c.json(await signRevocation(ctx, config.schemaUids.master, String(fields.uid)));
    if (kind === 'revoke-agent') return c.json(await signRevocation(ctx, config.schemaUids.agent, String(fields.uid)));
    return c.json({ error: { code: 'invalid_request', message: `unknown kind ${kind}` } }, 400);
  });

  // Agent certificates issued to an address, from the EAS indexer (EAS itself cannot list by recipient).
  app.get('/stand/holder-certificates', async (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    const address = c.req.query('address') ?? '';
    if (!/^0x[0-9a-fA-F]{40}$/.test(address))
      return c.json({ error: { code: 'invalid_request', message: 'address must be a 0x address' } }, 400);
    const query =
      'query($w: AttestationWhereInput){ attestations(where: $w, orderBy: [{ time: desc }], take: 50){ id time } }';
    const where = { schemaId: { equals: config.schemaUids.agent }, recipient: { equals: getAddress(address) } };
    const res = await fetch(graphqlUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables: { w: where } }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { data?: { attestations: { id: string; time: number }[] } } | null;
    if (!res?.ok || !json?.data)
      return c.json({ error: { code: 'indexer_unavailable', message: 'EAS indexer did not answer' } }, 502);
    return c.json({ certificates: json.data.attestations.map((a) => ({ uid: a.id, issuedAt: a.time })) });
  });

  // EIP-712 typed data for the issuer's own wallet (MetaMask etc.): the page signs it with
  // eth_signTypedData_v4, adds the signature to `body` and sends it to the real API method.
  app.post('/stand/typed-data', async (c) => {
    if (!authorized(c.req.header('authorization'))) return c.json(denied, 401);
    const { kind, fields, signer } = (await c.req.json()) as { kind: string; fields: Record<string, unknown>; signer: string };
    if (typeof signer !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(signer))
      return c.json({ error: { code: 'invalid_request', message: 'signer must be a 0x address' } }, 400);
    const delegated = await chain.getDelegated();
    const nonce = await chain.getNonce(signer);
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const uids = config.schemaUids;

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
