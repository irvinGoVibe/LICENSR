import { Wallet } from 'ethers';
import type { Hono } from 'hono';
import type { AppConfig } from './config.js';
import type { Chain } from './eas.js';
import { signAgent, signMaster, signRevocation, type SignCtx } from './issuer.js';
import type { AgentFields, MasterFields } from './requests.js';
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
}

export function mountStand(app: Hono, { config, chain, issuerKey, holderKey }: StandDeps) {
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
}
