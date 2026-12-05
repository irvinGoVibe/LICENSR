import { Signature, Wallet } from 'ethers';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/api.js';
import { mountStand } from '../src/stand.js';
import { FakeChain } from './fake-chain.js';
import { fakeStores } from './fake-store.js';
import { FakeAgentRegistry } from './fake-agent-registry.js';

const licensr = Wallet.createRandom();
const issuer = Wallet.createRandom();
const holder = Wallet.createRandom();
const ADMIN = 'test-admin-token';
const schemaUids = { accreditation: '0x' + 'a1'.repeat(32), master: '0x' + 'b2'.repeat(32), agent: '0x' + 'c3'.repeat(32) };
const h = (c: string) => '0x' + c.repeat(64);
const CARD = { name: 'Demo holder agent', description: 'Stand test agent', services: [{ name: 'web', endpoint: 'https://agent.example' }] };
const manifest = {
  model: { provider: 'anthropic', snapshot: 's-1' }, systemPromptHash: h('1'), tools: [], knowledge: [], orchestrationHash: h('2'), config: {}, permissions: [],
};

function setup() {
  const chain = new FakeChain(licensr.address);
  const config = { adminToken: ADMIN, licensrAddress: licensr.address, schemaUids };
  const agentRegistry = new FakeAgentRegistry(licensr.address);
  const app = createApp({ config, chain, agentRegistry, now: () => chain.now, manifestStores: fakeStores(), holderIndexer: async (k) => chain.listByRecipient(schemaUids.agent, k) });
  mountStand(app, { config, chain, issuerKey: issuer.privateKey, holderKey: holder.privateKey });
  const call = async (method: string, path: string, body?: unknown, admin = false) => {
    const res = await app.request(path, {
      method,
      headers: { 'content-type': 'application/json', ...(admin ? { authorization: `Bearer ${ADMIN}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: res.status, json: await res.json() };
  };
  const sign = async (kind: string, fields: unknown) => (await call('POST', '/stand/sign', { kind, fields }, true)).json;
  const register = async () => {
    const card = await call('POST', '/agent-cards', await sign('agent-card', CARD));
    expect(card.status).toBe(201);
    const page = await call('GET', `/agents/8453/${card.json.tokenId}`);
    expect(page.json).toMatchObject({ owner: holder.address, card: { name: CARD.name }, level: 'self_declared' });
    return card.json.agentId as string;
  };
  return { app, call, sign, register };
}

describe('demo stand', () => {
  it('serves the page and guards signing with the admin token', async () => {
    const { app, call } = setup();
    const page = await app.request('/stand');
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('Licensr Certification Stand');
    expect(html).toContain('A change to the code or settings described here requires a new assessment');
    expect(html).toContain('id="manifest-publication-consent"');
    expect(html).toContain('This certificate covers the version shown above.');
    expect(html).toContain('Issue an ERC-8004 agent card');
    expect((await call('GET', '/stand/info')).status).toBe(401);
    expect((await call('POST', '/stand/sign', { kind: 'master', fields: {} })).status).toBe(401);
    expect((await call('POST', '/stand/sign', { kind: 'agent-card', fields: CARD })).status).toBe(401);
    expect((await call('GET', '/stand/info', undefined, true)).json).toEqual({
      licensr: licensr.address, issuer: issuer.address, holder: holder.address,
    });
  });

  it('walks the whole chain through the real API and revokes it', async () => {
    const { call, sign, register } = setup();
    const acc = await call('POST', '/accreditations', { issuer: issuer.address, methodologyId: 'm', scope: 'A', expiresAt: 0 }, true);
    expect(acc.status).toBe(201);

    const master = await call('POST', '/master-certificates', await sign('master', {
      accreditationUid: acc.json.uid, assessmentId: 'a', assessmentVersion: '1.0', assessmentHash: h('9'), scope: 'A', criteria: [{ key: 'q', min: 1 }], expiresAt: 0,
    }));
    expect(master.status).toBe(201);

    const agentId = await register();
    const agent = await call('POST', '/agent-certificates', await sign('agent', {
      masterCertificateUid: master.json.uid,
      report: { assessmentId: 'a', assessmentVersion: '1.0', agentId, outcome: 'passed' },
      agentId, manifest, presentationKey: holder.address, results: { q: 3 }, expiresAt: 0,
    }));
    expect(agent.status).toBe(201);

    // the stand holder key cannot consent for someone else's key
    const foreign = await call('POST', '/agent-certificates', await sign('agent', {
      masterCertificateUid: master.json.uid,
      report: { assessmentId: 'a', assessmentVersion: '1.0', agentId, outcome: 'passed' },
      agentId, manifest, presentationKey: Wallet.createRandom().address, results: { q: 3 }, expiresAt: 0,
    }));
    expect(foreign.status).toBe(403);
    expect(foreign.json.error.code).toBe('holder_consent_invalid');

    expect((await call('GET', `/holders/${holder.address}/certificates`)).json.certificates.map((c: { uid: string }) => c.uid)).toEqual([agent.json.uid]);

    let v = await call('GET', `/certificates/${agent.json.uid}/verify`);
    expect(v.json.status).toBe('valid');
    expect(v.json.agent.presentationKey).toBe(holder.address);

    const rev = await call('POST', '/revocations', await sign('revoke-agent', { uid: agent.json.uid }));
    expect(rev.status).toBe(200);
    v = await call('GET', `/certificates/${agent.json.uid}/verify`);
    expect(v.json.status).toBe('revoked');
    expect(v.json.failedLink).toBe('agent');
  });
});

describe('stand typed data for an external wallet', () => {
  it('signature over the returned typed data is accepted by the API', async () => {
    const { call } = setup();
    const own = Wallet.createRandom(); // the issuer's own wallet, unknown to the server
    const acc = await call('POST', '/accreditations', { issuer: own.address, methodologyId: 'm', scope: 'A', expiresAt: 0 }, true);
    const fields = {
      accreditationUid: acc.json.uid, assessmentId: 'a', assessmentVersion: '1.0', assessmentHash: h('9'), scope: 'A',
      criteria: [{ key: 'q' }], expiresAt: 0,
    };
    const td = (await call('POST', '/stand/typed-data', { kind: 'master', fields, signer: own.address }, true)).json;
    const { EIP712Domain: _, ...types } = td.typedData.types;
    const sig = Signature.from(await own.signTypedData(td.typedData.domain, types, td.typedData.message));
    const res = await call('POST', '/master-certificates', { ...td.body, signature: { v: sig.v, r: sig.r, s: sig.s } });
    expect(res.status).toBe(201);
  });
});

describe('stand typed data for an agent certificate', () => {
  it('external issuer wallet signs, the stand holder consents, the API issues', async () => {
    const { call, register } = setup();
    const own = Wallet.createRandom();
    const acc = await call('POST', '/accreditations', { issuer: own.address, methodologyId: 'm', scope: 'A', expiresAt: 0 }, true);
    const signTd = async (kind: string, fields: unknown) => {
      const td = (await call('POST', '/stand/typed-data', { kind, fields, signer: own.address }, true)).json;
      const { EIP712Domain: _, ...types } = td.typedData.types;
      const sig = Signature.from(await own.signTypedData(td.typedData.domain, types, td.typedData.message));
      return { ...td.body, signature: { v: sig.v, r: sig.r, s: sig.s } };
    };
    const master = await call('POST', '/master-certificates', await signTd('master', {
      accreditationUid: acc.json.uid, assessmentId: 'a', assessmentVersion: '1.0', assessmentHash: h('9'), scope: 'A', criteria: [{ key: 'q' }], expiresAt: 0,
    }));
    expect(master.status).toBe(201);
    const agentId = await register();
    const agent = await call('POST', '/agent-certificates', await signTd('agent', {
      masterCertificateUid: master.json.uid,
      report: { assessmentId: 'a', assessmentVersion: '1.0', agentId, outcome: 'passed' },
      agentId, manifest, presentationKey: holder.address, results: { q: 3 }, expiresAt: 0,
    }));
    expect(agent.status).toBe(201);
  });
});
