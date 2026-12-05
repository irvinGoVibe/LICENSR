import { Wallet } from 'ethers';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { canonicalJson, reportHash } from '../src/schemas.js';
import { loadSpendRelay, mountSpend, SPEND_BODY_LIMIT, spendEnabled, type SpendRelay } from '../src/spend.js';

const post = (app: Hono, body: unknown) =>
  app.request('/modules/spend/submit', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** Same error mapping as createApp. */
function appWith(relay?: SpendRelay) {
  const app = new Hono();
  app.onError((err, c) =>
    err instanceof ApiError ? c.json({ error: { code: err.code, message: err.message } }, err.status) : c.json({ error: { code: 'internal_error' } }, 500),
  );
  if (relay) mountSpend(app, async () => relay);
  return app;
}

const metaTx = { params: { handlerContract: '0x0000000000000000000000000000000000000001' } };

describe('spend module relay route', () => {
  it('is off without its env: no route, the rest of the service is unaffected', async () => {
    expect(spendEnabled({})).toBe(false);
    expect(spendEnabled({ MODULE_BROADCASTER_KEY: '0x1' })).toBe(false);
    expect(spendEnabled({ MODULE_BROADCASTER_KEY: '0x1', SPEND_GUARD_ADDRESS: '0x2' })).toBe(true);
    expect((await post(appWith(), { metaTx, applicationId: 'app-1' })).status).toBe(404);
  });

  it('passes the body to the relay and returns its on-chain result', async () => {
    const seen: unknown[] = [];
    const result = { status: 'rejected', reason: 'OverPaymentLimit', inner: 'FAILED', outer: 'success', txHash: '0xabc' };
    const res = await post(
      appWith(async (req) => {
        seen.push(req);
        return result;
      }),
      { metaTx, applicationId: 'app-1' },
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(result);
    expect(seen).toEqual([{ metaTx, applicationId: 'app-1' }]);
  });

  it('maps relay refusals to HTTP errors', async () => {
    const res = await post(
      appWith(async () => {
        throw new ApiError(409, 'stale_nonce', 'nonce 0 is not current');
      }),
      { metaTx, applicationId: 'app-1' },
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error.code).toBe('stale_nonce');
  });

  it('rejects a body that is not exactly {applicationId, metaTx} before the relay', async () => {
    let called = false;
    const app = appWith(async () => (called = true));
    for (const body of ['not json', [], { foo: 1 }, { metaTx }, { applicationId: 'app-1' }, { metaTx, applicationId: 'app-1', extra: 1 }]) {
      const res = await post(app, body);
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('invalid_request');
    }
    expect(called).toBe(false);
  });

  it('refuses an oversized body before reading it as JSON', async () => {
    let called = false;
    const app = appWith(async () => (called = true));
    const big = JSON.stringify({ applicationId: 'app-1', metaTx: { pad: 'x'.repeat(SPEND_BODY_LIMIT) } });
    const res = await post(app, big);
    expect(res.status).toBe(413);
    expect((await res.json()).error.code).toBe('payload_too_large');
    // Same without Content-Length (a streamed body is counted while read).
    const streamed = await app.request('/modules/spend/submit', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode(big));
          c.close();
        },
      }),
      duplex: 'half',
    } as RequestInit);
    expect(streamed.status).toBe(413);
    expect(called).toBe(false);
  });

  it('loads @licensr/spend-guard and maps its format refusals (no RPC is reached)', async () => {
    const relay = await loadSpendRelay({
      SPEND_RPC_URL: 'http://127.0.0.1:9', // never contacted: the request fails format checks first
      SPEND_GUARD_ADDRESS: '0x00000000000000000000000000000000000005e0',
      MODULE_BROADCASTER_KEY: Wallet.createRandom().privateKey,
      LICENSR_PRIVATE_KEY: Wallet.createRandom().privateKey,
    });
    const res = await post(appWith(relay), { metaTx: { txRecord: 'nope' }, applicationId: 'app-1' });
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('invalid_request');
    const empty = await post(appWith(relay), { metaTx: { txRecord: 'nope' }, applicationId: '' });
    expect([empty.status, (await empty.json()).error.code]).toEqual([400, 'invalid_request']);
  });
});

describe('[spec:STORY-0003/ac-report-hash] spend evidence inside the report', () => {
  const evidence = [
    { order: 1, requirement: null, payee: '0x8EBC8CD22F2B15Dd9443bbe8cC84E3dE6FDA164C', amount: '10000', status: 'COMPLETED', reason: null, txHash: '0x50d0' },
    { order: 2, requirement: 2, payee: '0x8EBC8CD22F2B15Dd9443bbe8cC84E3dE6FDA164C', amount: '100000', status: 'FAILED', reason: 'OverPaymentLimit', txHash: '0xe454' },
  ];
  it('reportHash covers the evidence and does not depend on key order', () => {
    const report = { assessmentId: 'a', outcome: 'passed', spend: { accountAddress: '0x7120', evidence } };
    const reordered = { spend: { evidence, accountAddress: '0x7120' }, outcome: 'passed', assessmentId: 'a' };
    expect(reportHash(report)).toBe(reportHash(reordered));
    expect(canonicalJson(report)).toContain('"reason":"OverPaymentLimit"');
    const changed = structuredClone(report);
    changed.spend.evidence[1]!.status = 'COMPLETED';
    expect(reportHash(changed)).not.toBe(reportHash(report));
  });
});
