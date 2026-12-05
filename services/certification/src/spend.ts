import type { Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { ApiError } from './api.js';

// Spend module relay (STORY-0003): POST /modules/spend/submit. On only when its env is set;
// the module package is imported lazily, so EAS issuance and the stand work without it.

/** Relays one signed agent meta-transaction of one application; throws ApiError for refusals before the chain. */
export type SpendRelay = (req: { applicationId: unknown; metaTx: unknown }) => Promise<unknown>;

/** Largest request body the route reads (a signed meta-transaction is ~3 KB). */
export const SPEND_BODY_LIMIT = 16 * 1024;

export const spendEnabled = (env: NodeJS.ProcessEnv = process.env) => Boolean(env.MODULE_BROADCASTER_KEY && env.SPEND_GUARD_ADDRESS);

/**
 * Builds the relay from env with @licensr/spend-guard. The relay holds only the broadcaster key:
 * the Licensr key is used to derive the owner address and is not passed to the module.
 */
export async function loadSpendRelay(env: NodeJS.ProcessEnv = process.env): Promise<SpendRelay> {
  const m = await import('@licensr/spend-guard');
  const cfg = m.spendConfigFromEnv(env);
  const ctx = m.createSpendContext({ ...cfg, licensrKey: undefined });
  return async (req) => {
    try {
      return await m.submit(ctx, req);
    } catch (e) {
      if (e instanceof m.SubmitError) throw new ApiError(e.status as ContentfulStatusCode, e.code, e.message);
      throw new ApiError(502, 'chain_unavailable', `spend relay failed: ${(e as Error).message}`);
    }
  };
}

const tooLarge = () => new ApiError(413, 'payload_too_large', `body must be at most ${SPEND_BODY_LIMIT} bytes`);

/** Mounts the public submit route; the relay is created on first use and kept. */
export function mountSpend(app: Hono, load: () => Promise<SpendRelay>) {
  let relay: Promise<SpendRelay> | undefined;
  const limit = bodyLimit({
    maxSize: SPEND_BODY_LIMIT,
    onError: () => {
      throw tooLarge();
    },
  });
  app.post('/modules/spend/submit', limit, async (c: Context) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      body = undefined;
    }
    const keys = body && typeof body === 'object' && !Array.isArray(body) ? Object.keys(body).sort().join() : '';
    if (keys !== 'applicationId,metaTx')
      throw new ApiError(400, 'invalid_request', 'body must be a JSON object {"applicationId": "…", "metaTx": {…}} with no other fields');
    const { applicationId, metaTx } = body as { applicationId: unknown; metaTx: unknown };
    relay ??= load().catch((e: unknown) => {
      relay = undefined;
      throw e;
    });
    return c.json((await (await relay)({ applicationId, metaTx })) as object, 200);
  });
}
