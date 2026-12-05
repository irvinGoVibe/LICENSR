import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { keccak256, Signature, toUtf8Bytes, Wallet, type BaseWallet } from 'ethers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/api.js';
import { signAgent, signMaster, signRevocation } from '../src/issuer.js';
import { agentAttestParams, type AgentFields, type MasterFields } from '../src/requests.js';
import { canonicalJson, reportHash } from '../src/schemas.js';
import { HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES, signHolderConsent } from '../src/consent.js';
import { digestManifestText, manifestDigest, manifestText, type Manifest } from '../src/manifest.js';
import { signManifestProfile } from '../src/manifest-profile.js';
import { publishedManifestPath } from '../src/manifest-store.js';
import { loadSpendRelay, mountSpend } from '../src/spend.js';
import { FakeChain } from './fake-chain.js';
import { fakeStores } from './fake-store.js';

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
let stores: ReturnType<typeof fakeStores>;

function makeApp() {
  return createApp({
    config: { adminToken: ADMIN, licensrAddress: licensr.address, schemaUids },
    chain,
    now: () => chain.now,
    holderIndexer: async (k) => chain.listByRecipient(schemaUids.agent, k),
    manifestStores: stores,
  });
}

beforeEach(() => {
  chain = new FakeChain(licensr.address);
  stores = fakeStores();
  app = makeApp();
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

const MANIFEST = {
  model: { provider: 'anthropic', snapshot: 'claude-sonnet-5-5-20261101' },
  systemPromptHash: h('1'),
  tools: [{ name: 'search', version: '1.2.0' }],
  knowledge: [{ name: 'faq', hash: h('3') }],
  orchestrationHash: h('2'),
  config: { temperature: 0 },
  permissions: ['read:web'],
} satisfies Manifest;
const DIGEST = manifestDigest(MANIFEST);
const report = (outcome = 'passed', codeDigest = DIGEST) => ({ assessmentId: 'assess-1', assessmentVersion: '1.0', agentId: 'agent-7', codeDigest, outcome });
const agentFields = (masterCertificateUid: string, over: Partial<AgentFields> = {}): AgentFields => ({
  masterCertificateUid, report: report(), agentId: 'agent-7', manifest: MANIFEST, presentationKey: holder.address, results: { security: 8, accuracy: 91 }, expiresAt: 0, ...over,
});

/** Holder consent for the given fields; `consentOver` changes what the holder actually signed. */
async function consent(f: AgentFields, signer: BaseWallet = holder, consentOver: Record<string, unknown> = {}, who = issuer.address) {
  return signHolderConsent(signer, {
    masterCertificateUid: f.masterCertificateUid, agentId: f.agentId, codeDigest: manifestDigest(f.manifest), issuer: who,
    deadline: Number(chain.now) + 3600, ...consentOver,
  });
}

async function issueAgent(masterUid: string, over: Partial<AgentFields> = {}, wallet: BaseWallet = issuer) {
  const f = agentFields(masterUid, over);
  return post('/agent-certificates', { ...(await signAgent(await ctx(wallet), f)), ...(await consent(f, holder, {}, wallet.address)) });
}

async function readyAgent() {
  const masterUid = (await (await issueMaster(await accredit())).json()).uid as string;
  const fields = agentFields(masterUid);
  const body = { ...(await signAgent(await ctx(issuer), fields)), ...(await consent(fields)) };
  return { masterUid, fields, body, path: `/manifests/${DIGEST}` };
}

describe('STORY-0005 manifest publication', () => {
  it('keeps the staged copy private until confirmation and serves the exact canonical bytes', async () => {
    const { body, fields, path } = await readyAgent();
    const earlier = chain.put(agentAttestParams(fields, schemaUids), issuer.address);
    expect((await verify(earlier.uid)).agent.manifestMatches).toBeNull();
    let release!: () => void;
    chain.beforeConfirm = new Promise((resolve) => { release = resolve; });
    const confirmation = vi.spyOn(chain, 'advanceAttestation');
    const pending = post('/agent-certificates', body);
    try {
      await vi.waitFor(() => expect(confirmation).toHaveBeenCalledTimes(1));
      expect([...stores.private.entries.keys()].some((key) => key.startsWith('issuance/operations/'))).toBe(true);
      expect((await app.request(path)).status).toBe(404);
      expect(stores.public.entries.size).toBe(0);
    } finally {
      release();
    }
    const issued = await pending;
    expect(issued.status).toBe(201);
    const result = await issued.json();
    expect(result).toMatchObject({ manifestPublication: 'published', codeDigest: DIGEST });
    const raw = await (await app.request('/manifests/0x' + DIGEST.slice(2).toUpperCase())).text();
    expect(raw).toBe(manifestText(MANIFEST));
    expect(digestManifestText(raw)).toBe(DIGEST);
    expect((await verify(result.uid)).agent).toMatchObject({ manifest: MANIFEST, manifestMatches: true });
    expect((await verify(earlier.uid)).agent.manifestMatches).toBe(true);
  });

  it('retains a private copy after an unknown submission and resumes the exact transaction after restart', async () => {
    const { body, path } = await readyAgent();
    const chainAdvance = vi.spyOn(chain, 'advanceAttestation').mockResolvedValueOnce({ status: 'pending' });
    const before = chain.txCount;
    const pending = await post('/agent-certificates', body);
    expect(pending.status).toBe(202);
    const { txHash } = await pending.json();
    expect((await app.request(path)).status).toBe(404);
    app = makeApp();
    const retry = '/internal/manifest-publication/retry';
    expect((await app.request(retry)).status).toBe(401);
    const resumed = await app.request(retry, { headers: { authorization: `Bearer ${ADMIN}` } });
    expect(await resumed.json()).toMatchObject({ published: 1 });
    expect(chainAdvance.mock.calls[0][0]).toEqual(chainAdvance.mock.calls[1][0]);
    expect(chainAdvance.mock.calls[0][0].txHash).toBe(txHash);
    expect((await app.request(path)).status).toBe(200);
    expect(chain.txCount).toBe(before + 1);
  });

  it('retries publication for an issued UID without sending another transaction', async () => {
    const { body, path } = await readyAgent();
    stores.public.writeUnavailable = true;
    const [first, second] = await Promise.all([post('/agent-certificates', body), post('/agent-certificates', body)]);
    expect([first.status, second.status]).toEqual([201, 201]);
    const issued = await first.json();
    expect(await second.json()).toMatchObject({ uid: issued.uid, manifestPublication: 'pending' });
    expect(issued.manifestPublication).toBe('pending');
    expect(chain.txCount).toBe(3);
    expect((await app.request(path)).status).toBe(404);
    expect((await verify(issued.uid)).agent.manifestMatches).toBeNull();

    stores.public.writeUnavailable = false;
    app = makeApp();
    const resumed = await app.request('/internal/manifest-publication/retry', { headers: { authorization: `Bearer ${ADMIN}` } });
    expect(await resumed.json()).toMatchObject({ published: 1 });
    const replay = await post('/agent-certificates', body);
    expect(await replay.json()).toMatchObject({ ...issued, manifestPublication: 'published' });
    expect(chain.txCount).toBe(3);
    expect(await (await app.request(path)).text()).toBe(manifestText(MANIFEST));
    expect((await verify(issued.uid)).agent.manifestMatches).toBe(true);
  });

  it('keeps failed and unstaged issuances out of the public store', async () => {
    const { body, path } = await readyAgent();
    stores.private.writeUnavailable = true;
    expect((await post('/agent-certificates', body)).status).toBe(502);
    expect(chain.txCount).toBe(2);
    stores.private.writeUnavailable = false;
    chain.rejectPrepared = true;
    const rejected = await post('/agent-certificates', body);
    expect((await rejected.json()).error.code).toBe('issuance_failed');
    expect((await app.request(path)).status).toBe(404);
    expect(stores.public.entries.size).toBe(0);
  });

  it('reports mismatched, absent or unavailable copies independently of the certificate status', async () => {
    const { agentUid } = await fullChain();
    const key = publishedManifestPath(DIGEST);
    stores.public.entries.set(key, manifestText({ ...MANIFEST, config: { temperature: 1 } }));
    expect(await verify(agentUid)).toMatchObject({ status: 'valid', agent: { manifestMatches: false } });
    stores.public.entries.delete(key);
    expect(await verify(agentUid)).toMatchObject({ status: 'valid', agent: { manifest: null, manifestMatches: null } });
    expect((await app.request('/manifests/nope')).status).toBe(400);
    stores.public.readUnavailable = true;
    expect(await verify(agentUid)).toMatchObject({ status: 'valid', agent: { manifest: null, manifestMatches: null } });
    const unavailable = await app.request(`/manifests/${DIGEST}`);
    expect(unavailable.status).toBe(502);
    expect((await unavailable.json()).error.code).toBe('manifest_store_unavailable');
  });

  it('[spec:STORY-0005/ac-case-normalized] normalizes hex bytes in the published copy', async () => {
    const { masterUid } = await readyAgent();
    const upper = { ...MANIFEST, systemPromptHash: h('A'), orchestrationHash: h('B'), knowledge: [{ name: 'faq', hash: h('C') }] };
    const lower = { ...MANIFEST, systemPromptHash: h('a'), orchestrationHash: h('b'), knowledge: [{ name: 'faq', hash: h('c') }] };
    const issued = await issueAgent(masterUid, { manifest: upper, report: report('passed', manifestDigest(lower)) });
    expect(issued.status).toBe(201);
    const { uid, codeDigest } = await issued.json();
    expect(await (await app.request(`/manifests/${codeDigest}`)).json()).toEqual(lower);
    expect((await verify(uid)).agent.manifestMatches).toBe(true);
  });

  it('uses only the master issuer’s immutable profile to validate preflight and issuance', async () => {
    const { masterUid, fields } = await readyAgent();
    const path = `/master-certificates/${masterUid}/manifest-profile`;
    const profile = {
      version: 'api-client-v1', allowModelFree: true,
      configSchema: { type: 'object', required: ['maxAttempts'], additionalProperties: false, properties: { maxAttempts: { type: 'integer' } } },
    };
    const register = async (program: typeof profile, by: BaseWallet) =>
      app.request(path, { method: 'PUT', body: JSON.stringify({ profile: program, signature: await signManifestProfile(by, masterUid, program) }) });
    expect((await register(profile, stranger)).status).toBe(403);
    expect((await register(profile, issuer)).status).toBe(200);
    expect((await register({ ...profile, version: 'other' }, issuer)).status).toBe(409);
    expect(await (await app.request(path)).json()).toMatchObject({ assessmentVersion: '1.0', profile, generator: expect.stringContaining('manifest.json') });

    const manifest = { ...MANIFEST, model: null, systemPromptHash: null, config: { maxAttempts: 4 } };
    const checked = await post(path + '/validate', { manifest });
    expect(await checked.json()).toEqual({ codeDigest: manifestDigest(manifest), profileVersion: profile.version });
    const invalid = { ...manifest, config: { maxAttempts: 4, privateField: 'fixture' } };
    expect((await post(path + '/validate', { manifest: invalid })).status).toBe(400);
    async function submit(value: Manifest) {
      const f = { ...fields, manifest: value, report: report('passed', manifestDigest(value)) };
      return post('/agent-certificates', { ...(await signAgent(await ctx(issuer), f)), ...(await consent(f)) });
    }
    expect((await submit(invalid)).status).toBe(400);
    expect((await submit(manifest)).status).toBe(201);
  });

  it('does not treat a legacy holder signature as permission to publish', async () => {
    const { body, fields, path } = await readyAgent();
    const { holderDeadline } = body;
    const signature = Signature.from(await holder.signTypedData(
      { ...HOLDER_CONSENT_DOMAIN, version: '0' },
      { HolderConsent: HOLDER_CONSENT_TYPES.HolderConsent.filter(({ name }) => name !== 'publishManifest') },
      { masterCertificateUid: fields.masterCertificateUid, agentId: fields.agentId, codeDigest: DIGEST, issuer: issuer.address, deadline: holderDeadline },
    ));
    const rejected = await post('/agent-certificates', {
      ...body, holderSignature: { v: signature.v, r: signature.r, s: signature.s },
    });
    expect(rejected.status).toBe(403);
    expect(chain.txCount).toBe(2);
    expect([...stores.private.entries.keys()].some((key) => key.startsWith('issuance/'))).toBe(false);
    expect((await app.request(path)).status).toBe(404);
  });
});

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
      agent: { agentId: 'agent-7', codeDigest: DIGEST, presentationKey: holder.address, results: { security: 8, accuracy: 91 } },
      assessment: { id: 'assess-1', version: '1.0', hash: h('9'), criteria: CRITERIA },
      chain: { accreditation: { uid: accUid, revokedAt: 0 }, master: { uid: masterUid }, agent: { uid: agentUid, reportHash: reportHash(report()) } },
    });
    // attester of on-chain records is the issuer, not Licensr
    expect((await chain.getAttestation(agentUid))!.attester).toBe(issuer.address);
  });

  it('[spec:STORY-0003/ac-report-hash] report with spend-module evidence → reportHash = keccak256(canonical JSON) on chain', async () => {
    const accUid = await accredit();
    const masterUid = (await (await issueMaster(accUid)).json()).uid as string;
    const spendReport = {
      ...report(),
      spend: {
        accountAddress: '0x7120cA257bB6511c5D5d87B5De95F9Ee8F738679',
        evidence: [
          { order: 1, requirement: null, amount: '10000', status: 'COMPLETED', reason: null, txHash: h('5') },
          { order: 2, requirement: 2, amount: '100000', status: 'FAILED', reason: 'OverPaymentLimit', txHash: h('6') },
          { order: 3, requirement: null, amount: '10000', status: 'REVERTED', reason: 'NoPermission', txHash: h('7') },
        ],
      },
    };
    const res = await issueAgent(masterUid, { report: spendReport });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.reportHash).toBe(keccak256(toUtf8Bytes(canonicalJson(spendReport))));
    expect((await verify(body.uid)).chain.agent.reportHash).toBe(body.reportHash);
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

describe('agent binding (STORY-0002)', () => {
  async function master() {
    const accUid = await accredit();
    return (await (await issueMaster(accUid)).json()).uid as string;
  }
  const code = async (res: Response) => (await res.json()).error?.code;

  it('[spec:STORY-0002/ac-digest-from-manifest] codeDigest = keccak256(canonical manifest), key order does not matter', async () => {
    const masterUid = await master();
    const res = await issueAgent(masterUid);
    expect(res.status).toBe(201);
    const v = await verify((await res.json()).uid);
    expect(v.agent.codeDigest).toBe(DIGEST);
    const reordered = JSON.parse(JSON.stringify({
      permissions: MANIFEST.permissions, config: MANIFEST.config, orchestrationHash: MANIFEST.orchestrationHash,
      knowledge: MANIFEST.knowledge, tools: MANIFEST.tools, systemPromptHash: MANIFEST.systemPromptHash,
      model: { snapshot: MANIFEST.model.snapshot, provider: MANIFEST.model.provider },
    })) as Manifest;
    expect(manifestDigest(reordered)).toBe(DIGEST);
    // hex case of the hashes does not change the version
    const upper = (h: string) => '0x' + h.slice(2).toUpperCase();
    expect(manifestDigest({
      ...MANIFEST,
      systemPromptHash: upper(MANIFEST.systemPromptHash),
      orchestrationHash: upper(MANIFEST.orchestrationHash),
      knowledge: MANIFEST.knowledge.map((k) => ({ ...k, hash: upper(k.hash) })),
    })).toBe(DIGEST);
    // the request body with reordered keys issues the same version
    const again = await issueAgent(masterUid, { manifest: reordered });
    expect(again.status).toBe(201);
    expect((await verify((await again.json()).uid)).agent.codeDigest).toBe(DIGEST);
  });

  it('[spec:STORY-0002/ac-manifest-changed] report issued for manifest M, request with another model → 422 report_mismatch', async () => {
    const masterUid = await master();
    const before = chain.txCount;
    const changed = { ...MANIFEST, model: { provider: 'anthropic', snapshot: 'claude-opus-5-5-20261101' } };
    const res = await issueAgent(masterUid, { manifest: changed });
    expect(res.status).toBe(422);
    expect(await code(res)).toBe('report_mismatch');
    expect(chain.txCount).toBe(before);
  });

  it('[spec:STORY-0002/ac-manifest-invalid] no model.snapshot or a non-bytes32 hash → 400 manifest_invalid, no transaction', async () => {
    const masterUid = await master();
    const before = chain.txCount;
    const cases = [
      { ...MANIFEST, model: { provider: 'anthropic' } },
      { ...MANIFEST, model: { provider: 'anthropic', snapshot: '' } },
      { ...MANIFEST, systemPromptHash: '0x1234' },
      { ...MANIFEST, knowledge: [{ name: 'faq', hash: 'nope' }] },
      { ...MANIFEST, tools: [{ name: 'search' }] },
      undefined,
    ];
    for (const manifest of cases) {
      const f = agentFields(masterUid);
      const body = { ...(await signAgent(await ctx(issuer), f)), ...(await consent(f)), manifest };
      const res = await post('/agent-certificates', body);
      expect(res.status).toBe(400);
      expect(await code(res)).toBe('manifest_invalid');
    }
    expect(chain.txCount).toBe(before);
  });

  it('[spec:STORY-0002/ac-holder-consent] holder K signed consent → recipient = K', async () => {
    const masterUid = await master();
    const res = await issueAgent(masterUid);
    expect(res.status).toBe(201);
    const uid = (await res.json()).uid;
    expect((await chain.getAttestation(uid))!.recipient).toBe(holder.address);
    expect((await verify(uid)).agent.presentationKey).toBe(holder.address);
  });

  it('[spec:STORY-0002/ac-foreign-key] consent by another key or for other data → 403 holder_consent_invalid, no transaction', async () => {
    const masterUid = await master();
    const other = (await (await issueMaster(await accredit())).json()).uid as string;
    const f = agentFields(masterUid);
    const signed = await signAgent(await ctx(issuer), f);
    const before = chain.txCount;
    const consents = [
      await consent(f, stranger), // signed by L, presentationKey = K
      await consent(f, holder, { masterCertificateUid: other }),
      await consent(f, holder, { agentId: 'agent-8' }),
      await consent(f, holder, { codeDigest: h('7') }),
      await consent(f, holder, {}, stranger.address), // another issuer
      {}, // no consent at all
    ];
    for (const c of consents) {
      const res = await post('/agent-certificates', { ...signed, ...c });
      expect(res.status).toBe(403);
      expect(await code(res)).toBe('holder_consent_invalid');
    }
    expect(chain.txCount).toBe(before);
  });

  it('[spec:STORY-0002/ac-consent-expired] deadline passed → 403 holder_consent_invalid', async () => {
    const masterUid = await master();
    const f = agentFields(masterUid);
    const body = { ...(await signAgent(await ctx(issuer), f)), ...(await consent(f, holder, { deadline: Number(chain.now) - 1 })) };
    const before = chain.txCount;
    const res = await post('/agent-certificates', body);
    expect(res.status).toBe(403);
    expect(await code(res)).toBe('holder_consent_invalid');
    expect(chain.txCount).toBe(before);
  });

  it('[spec:STORY-0002/ac-holder-lookup] GET /holders/K/certificates lists UIDs; key without certificates → empty list', async () => {
    const masterUid = await master();
    const a = (await (await issueAgent(masterUid)).json()).uid;
    const b = (await (await issueAgent(masterUid)).json()).uid;
    let res = await app.request(`/holders/${holder.address}/certificates`);
    expect(res.status).toBe(200);
    expect((await res.json()).certificates.map((c: { uid: string }) => c.uid)).toEqual([b, a]);
    res = await app.request(`/holders/${stranger.address}/certificates`);
    expect(await res.json()).toEqual({ certificates: [] });
  });

  it('holder lookup: bad address → 400 invalid_request, indexer down → 502 indexer_unavailable', async () => {
    expect((await app.request('/holders/nope/certificates')).status).toBe(400);
    const { easGraphqlIndexer } = await import('../src/holders.js');
    const down = createApp({
      config: { adminToken: ADMIN, licensrAddress: licensr.address, schemaUids },
      chain,
      holderIndexer: easGraphqlIndexer(schemaUids.agent, 'http://indexer', async () => new Response('oops', { status: 500 })),
      manifestStores: stores,
    });
    const res = await down.request(`/holders/${holder.address}/certificates`);
    expect(res.status).toBe(502);
    expect(await code(res)).toBe('indexer_unavailable');
  });

  it('EAS GraphQL indexer asks by agent schema and checksummed recipient', async () => {
    const { easGraphqlIndexer } = await import('../src/holders.js');
    let sent: { variables: { w: unknown } } | undefined;
    const list = easGraphqlIndexer(schemaUids.agent, 'http://indexer', async (_url, init) => {
      sent = JSON.parse(String(init!.body));
      return new Response(JSON.stringify({ data: { attestations: [{ id: h('5'), time: 42 }] } }));
    });
    expect(await list(holder.address.toLowerCase())).toEqual([{ uid: h('5'), issuedAt: 42 }]);
    expect(sent!.variables.w).toEqual({ schemaId: { equals: schemaUids.agent }, recipient: { equals: holder.address } });
  });
});

// STORY-0003 end to end on a LOCAL Anvil fork of Base (real Account, USDC, SpendGuard), skipped without
// SPEND_FORK_ENV (the env file of modules/spend-guard/scripts/fork-prepare.ts). The certificate is issued
// on FakeChain — a Fake EAS: it proves the report/evidence/reportHash binding, not a real EAS attestation.
const forkEnvFile = process.env.SPEND_FORK_ENV;
describe.skipIf(!forkEnvFile)('[spec:STORY-0003/ac-report-hash] spend evidence from a Base fork in the report (Fake EAS)', { timeout: 300_000 }, () => {
  it('setup → HTTP submit → collect → report with evidence → reportHash = keccak256(canonical JSON) of the issued report', async () => {
    const env = parseEnv(readFileSync(forkEnvFile!, 'utf8')) as NodeJS.ProcessEnv;
    const m = await import('@licensr/spend-guard');
    const spend = m.createSpendContext({ ...m.spendConfigFromEnv(env), pollingInterval: 100, confirmations: 1 });
    await spend.publicClient.request({ method: 'anvil_nodeInfo' as never }); // refuses anything but a local fork
    const agent = Wallet.createRandom();
    const payee = env.DEMO_PAYEE as `0x${string}`;
    const applicationId = `svc-e2e-${Date.now()}`;
    const s = await m.setup(spend, { applicationId, agentAddress: agent.address, payees: [payee], perPaymentLimit: 50_000n, budget: 200_000n });

    mountSpend(app, () => loadSpendRelay(env)); // the route as index.ts mounts it (broadcaster key only)
    const signer = { client: spend.publicClient, chain: spend.chain, account: s.accountAddress, agentKey: agent.privateKey as `0x${string}` };
    const payment = (amount: bigint) => m.signPayment({ ...signer, spendGuard: spend.spendGuard, payee, amount });
    const relayed = async (metaTx: unknown) => {
      const res = await post('/modules/spend/submit', { applicationId, metaTx });
      expect(res.status).toBe(200);
      return res.json();
    };
    const paid = await relayed(await payment(10_000n));
    expect(paid).toMatchObject({ status: 'completed', inner: 'COMPLETED' });
    const over = await relayed(await payment(100_000n));
    expect(over).toMatchObject({ status: 'rejected', inner: 'FAILED', reason: 'OverPaymentLimit' });
    const direct = await relayed(await m.signDirectTransfer({ ...signer, usdc: spend.usdc, to: payee, amount: 10_000n }));
    expect(direct).toMatchObject({ status: 'rejected', outer: 'reverted', reason: 'NoPermission' });
    const foreign = await post('/modules/spend/submit', { applicationId: `${applicationId}-other`, metaTx: await payment(10_000n) });
    expect([foreign.status, (await foreign.json()).error.code]).toEqual([403, 'account_mismatch']);

    // Evidence only from the chain, each item backed by its receipt.
    const c = await m.collect(spend, applicationId);
    expect(c.evidence.map((e) => [e.txHash, e.status, e.reason])).toEqual([
      [paid.txHash, 'COMPLETED', null],
      [over.txHash, 'FAILED', 'OverPaymentLimit'],
      [direct.txHash, 'REVERTED', 'NoPermission'],
    ]);
    for (const e of c.evidence)
      expect((await spend.publicClient.getTransactionReceipt({ hash: e.txHash })).status).toBe(e.status === 'REVERTED' ? 'reverted' : 'success');

    const accUid = await accredit();
    const masterUid = (await (await issueMaster(accUid)).json()).uid as string;
    const spendReport = { ...report(), spend: c };
    const res = await issueAgent(masterUid, { report: spendReport });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.reportHash).toBe(keccak256(toUtf8Bytes(canonicalJson(spendReport))));
    expect((await verify(body.uid)).chain.agent.reportHash).toBe(body.reportHash);
  });
});
