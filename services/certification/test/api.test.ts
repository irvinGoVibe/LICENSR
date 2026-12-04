import { Wallet, type BaseWallet } from 'ethers';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/api.js';
import { signAgent, signMaster, signRevocation } from '../src/issuer.js';
import { agentAttestParams, type AgentFields, type MasterFields } from '../src/requests.js';
import { reportHash } from '../src/schemas.js';
import { FakeChain } from './fake-chain.js';

const licensr = Wallet.createRandom();
const issuer = Wallet.createRandom();
const stranger = Wallet.createRandom();
const holder = Wallet.createRandom();
const ADMIN = 'test-admin-token';
const schemaUids = { accreditation: '0x' + 'a1'.repeat(32), master: '0x' + 'b2'.repeat(32), agent: '0x' + 'c3'.repeat(32) };
const h = (c: string) => '0x' + c.repeat(64);
const CRITERIA = [
  { key: 'security', title: 'Безопасность', min: 7, max: 10 },
  { key: 'accuracy', title: 'Точность', min: 80, max: 100 },
];

let chain: FakeChain;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  chain = new FakeChain(licensr.address);
  app = createApp({ config: { adminToken: ADMIN, licensrAddress: licensr.address, schemaUids }, chain, now: () => chain.now });
});

const post = (path: string, body: unknown, admin = false) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(admin ? { authorization: `Bearer ${ADMIN}` } : {}) },
    body: JSON.stringify(body),
  });
const verify = async (uid: string, scope?: string) =>
  (await app.request(`/certificates/${uid}/verify${scope ? `?scope=${scope}` : ''}`)).json();

async function ctx(wallet: BaseWallet) {
  return { delegated: chain.delegated, wallet, nonce: await chain.getNonce(wallet.address), deadline: 2_000_000, schemaUids };
}

async function accredit(expiresAt = 0, who = issuer.address) {
  const res = await post('/accreditations', { issuer: who, methodologyId: 'meth-1', scope: 'A', expiresAt }, true);
  expect(res.status).toBe(201);
  return (await res.json()).uid as string;
}

const masterFields = (accreditationUid: string, over: Partial<MasterFields> = {}): MasterFields => ({
  accreditationUid, assessmentId: 'assess-1', assessmentVersion: '1.0', assessmentHash: h('9'), scope: 'A', criteria: CRITERIA, expiresAt: 0, ...over,
});

async function issueMaster(accUid: string, wallet: BaseWallet = issuer, over: Partial<MasterFields> = {}) {
  return post('/master-certificates', await signMaster(await ctx(wallet), masterFields(accUid, over)));
}

const report = (outcome = 'passed') => ({ assessmentId: 'assess-1', assessmentVersion: '1.0', agentId: 'agent-7', codeDigest: h('8'), outcome });
const agentFields = (masterCertificateUid: string, over: Partial<AgentFields> = {}): AgentFields => ({
  masterCertificateUid, report: report(), agentId: 'agent-7', codeDigest: h('8'), presentationKey: holder.address, results: { security: 8, accuracy: 91 }, expiresAt: 0, ...over,
});

async function issueAgent(masterUid: string, over: Partial<AgentFields> = {}, wallet: BaseWallet = issuer) {
  return post('/agent-certificates', await signAgent(await ctx(wallet), agentFields(masterUid, over)));
}

async function fullChain(accExpiresAt = 0) {
  const accUid = await accredit(accExpiresAt);
  const mRes = await issueMaster(accUid);
  expect(mRes.status).toBe(201);
  const masterUid = (await mRes.json()).uid as string;
  const aRes = await issueAgent(masterUid);
  expect(aRes.status).toBe(201);
  const agentBody = await aRes.json();
  return { accUid, masterUid, agentUid: agentBody.uid as string, agentBody };
}

describe('certification API v0', () => {
  it('[spec:STORY-0001/ac-full-chain-valid] full chain → valid with issuer, agent, assessment, scope', async () => {
    const { agentUid, agentBody, accUid, masterUid } = await fullChain();
    expect(agentBody.reportHash).toBe(reportHash(report()));
    const v = await verify(agentUid);
    expect(v).toMatchObject({
      status: 'valid', failedLink: null, reason: null, issuer: issuer.address, scope: 'A',
      agent: { agentId: 'agent-7', codeDigest: h('8'), presentationKey: holder.address, results: { security: 8, accuracy: 91 } },
      assessment: { id: 'assess-1', version: '1.0', hash: h('9'), criteria: CRITERIA },
      chain: { accreditation: { uid: accUid, revokedAt: 0 }, master: { uid: masterUid }, agent: { uid: agentUid, reportHash: reportHash(report()) } },
    });
    // attester of on-chain records is the issuer, not Licensr
    expect((await chain.getAttestation(agentUid))!.attester).toBe(issuer.address);
  });

  it('master criteria are validated', async () => {
    const accUid = await accredit();
    for (const criteria of [[], [{ key: 'a' }, { key: 'a' }], [{ key: 'a', min: 5, max: 1 }], [{ key: 'bad key' }], 'x']) {
      const res = await issueMaster(accUid, issuer, { criteria: criteria as never });
      expect(res.status).toBe(400);
    }
  });

  it('agent results must match master criteria and thresholds', async () => {
    const accUid = await accredit();
    const masterUid = (await (await issueMaster(accUid)).json()).uid;
    const cases = [
      { security: 8 }, // missing accuracy
      { security: 8, accuracy: 91, extra: 1 }, // unknown key
      { security: 6, accuracy: 91 }, // below min
      { security: 11, accuracy: 91 }, // above max
      { security: '8', accuracy: 91 }, // not a number
    ];
    const before = chain.txCount;
    for (const results of cases) {
      const res = await issueAgent(masterUid, { results: results as never });
      expect(res.status).toBe(422);
      expect((await res.json()).error.code).toBe('results_invalid');
    }
    expect(chain.txCount).toBe(before);
  });

  it('[spec:STORY-0001/ac-not-passed] failed / insufficient_evidence → 422, no transaction', async () => {
    const accUid = await accredit();
    const masterUid = (await (await issueMaster(accUid)).json()).uid;
    for (const outcome of ['failed', 'insufficient_evidence']) {
      const before = chain.txCount;
      const res = await issueAgent(masterUid, { report: report(outcome) });
      expect(res.status).toBe(422);
      expect((await res.json()).error.code).toBe('report_not_passed');
      expect(chain.txCount).toBe(before);
    }
  });

  it('report data must match the certificate', async () => {
    const accUid = await accredit();
    const masterUid = (await (await issueMaster(accUid)).json()).uid;
    const res = await issueAgent(masterUid, { agentId: 'other-agent' });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe('report_mismatch');
  });

  it('[spec:STORY-0001/ac-no-accreditation] non-accredited signer → 403, revoked accreditation → refused', async () => {
    const accUid = await accredit();
    const before = chain.txCount;
    const res = await issueMaster(accUid, stranger);
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('issuer_not_accredited');

    expect((await post(`/accreditations/${accUid}/revoke`, {}, true)).status).toBe(200);
    const after = chain.txCount;
    const res2 = await issueMaster(accUid);
    expect(res2.status).toBe(422);
    expect((await res2.json()).error.code).toBe('parent_invalid');
    expect(chain.txCount).toBe(after);
    expect(before).toBe(chain.txCount - 1); // only the revoke tx was sent
  });

  it('master scope must equal accreditation scope', async () => {
    const accUid = await accredit();
    const res = await issueMaster(accUid, issuer, { scope: 'B' });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe('parent_invalid');
  });

  it('invalid signature or wrong signer → 403 invalid_signature, no transaction', async () => {
    const accUid = await accredit();
    const body = await signMaster(await ctx(issuer), masterFields(accUid));
    const before = chain.txCount;
    // tampered data
    let res = await post('/master-certificates', { ...body, assessmentVersion: '2.0' });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('invalid_signature');
    // signed by another key but claims to be issuer
    const foreign = await signMaster(await ctx(stranger), masterFields(accUid));
    res = await post('/master-certificates', { ...foreign, issuer: issuer.address });
    expect((await res.json()).error.code).toBe('invalid_signature');
    expect(chain.txCount).toBe(before);
  });

  it('unknown refUID → 404 not_found', async () => {
    const res = await issueMaster(h('e'));
    expect(res.status).toBe(404);
    expect((await res.json()).error.code).toBe('not_found');
    expect((await app.request(`/certificates/${h('e')}/verify`)).status).toBe(404);
  });

  it('[spec:STORY-0001/ac-revoked-agent] issuer revokes agent certificate → revoked', async () => {
    const { agentUid } = await fullChain();
    const res = await post('/revocations', await signRevocation(await ctx(issuer), schemaUids.agent, agentUid));
    expect(res.status).toBe(200);
    expect(await verify(agentUid)).toMatchObject({ status: 'revoked', failedLink: 'agent' });
  });

  it('only the attester may revoke', async () => {
    const { agentUid } = await fullChain();
    const res = await post('/revocations', await signRevocation(await ctx(stranger), schemaUids.agent, agentUid));
    expect(res.status).toBe(403);
  });

  it('[spec:STORY-0001/ac-revoked-chain] revoked accreditation or master → revoked with link', async () => {
    const a = await fullChain();
    expect((await post(`/accreditations/${a.accUid}/revoke`, {}, true)).status).toBe(200);
    expect(await verify(a.agentUid)).toMatchObject({ status: 'revoked', failedLink: 'accreditation' });

    const b = await fullChain();
    expect((await post('/revocations', await signRevocation(await ctx(issuer), schemaUids.master, b.masterUid))).status).toBe(200);
    expect(await verify(b.agentUid)).toMatchObject({ status: 'revoked', failedLink: 'master' });
  });

  it('[spec:STORY-0001/ac-expired] expired link → expired with link', async () => {
    const { agentUid } = await fullChain(Number(chain.now) + 60);
    expect((await verify(agentUid)).status).toBe('valid');
    chain.now += 61n;
    expect(await verify(agentUid)).toMatchObject({ status: 'expired', failedLink: 'accreditation' });
  });

  it('[spec:STORY-0001/ac-wrong-scope] verify with other scope → out_of_scope', async () => {
    const { agentUid } = await fullChain();
    expect((await verify(agentUid, 'A')).status).toBe('valid');
    expect((await verify(agentUid, 'B')).status).toBe('out_of_scope');
  });

  it('[spec:STORY-0001/ac-foreign-signer] agent certificate written directly by another key → invalid_chain', async () => {
    const { masterUid } = await fullChain();
    const { uid } = chain.put(agentAttestParams(agentFields(masterUid), schemaUids), licensr.address);
    expect(await verify(uid)).toMatchObject({ status: 'invalid_chain', failedLink: 'agent' });
  });

  it('admin methods require the token', async () => {
    const res = await post('/accreditations', { issuer: issuer.address, methodologyId: 'm', scope: 'A', expiresAt: 0 });
    expect(res.status).toBe(401);
    expect((await res.json()).error.code).toBe('unauthorized');
  });

  it('bad request body → 400 invalid_request', async () => {
    const res = await post('/accreditations', { issuer: 'nope', methodologyId: 'm', scope: 'A', expiresAt: 0 }, true);
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe('invalid_request');
  });

  it('chain failure → 502 chain_unavailable', async () => {
    chain.getAttestation = async () => {
      throw new (await import('../src/eas.js')).ChainError('rpc down');
    };
    const res = await app.request(`/certificates/${h('1')}/verify`);
    expect(res.status).toBe(502);
    expect((await res.json()).error.code).toBe('chain_unavailable');
  });
});
