import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/api.js';
import { assessmentProgramme } from '../src/assessment-programmes.js';
import { EnsNameTaken, EnsUnavailable, ensKeys, type EnsNames, type NameRecords } from '../src/ens.js';
import { formatAgentId } from '../src/erc8004.js';
import { encodeAccreditation, encodeAgent, encodeMaster } from '../src/schemas.js';
import { FakeAgentRegistry } from './fake-agent-registry.js';
import { FakeChain, ZERO_BYTES32 } from './fake-chain.js';
import { fakeStores } from './fake-store.js';

const uid = (n: string) => '0x' + n.repeat(64);
const address = (n: string) => '0x' + n.repeat(40);
const licensr = address('1'), issuer = address('2'), holder = address('3');
const schemaUids = { accreditation: uid('a'), master: uid('b'), agent: uid('c') };
const config = { licensrAddress: licensr, adminToken: 'test-admin', schemaUids };
const parent = 'licensr.eth';
const issuerName = 'issuer.' + parent;
const name = 'relay.' + parent;
const txHash = uid('7');

let chain: FakeChain;
let app: ReturnType<typeof createApp>;
let ens: EnsNames;
let records: Map<string, NameRecords>;
let certificateUid: string;
let accreditationUid: string;

beforeEach(() => {
  chain = new FakeChain(licensr);
  const scope = 'work';
  accreditationUid = chain.put({
    schema: schemaUids.accreditation, recipient: issuer, expirationTime: 0n, refUID: ZERO_BYTES32,
    data: encodeAccreditation({ methodologyId: 'method', scope }),
  }, licensr).uid;
  const masterUid = chain.put({
    schema: schemaUids.master, recipient: address('0'), expirationTime: 0n, refUID: accreditationUid,
    data: encodeMaster({ assessmentId: 'quality', assessmentVersion: '1', assessmentHash: uid('5'), scope, criteria: '[{"key":"quality","max":10}]' }),
  }, issuer).uid;
  certificateUid = chain.put({
    schema: schemaUids.agent, recipient: holder, expirationTime: 0n, refUID: masterUid,
    data: encodeAgent({ agentId: 'relay', codeDigest: uid('3'), reportHash: uid('4'), results: '{"quality":8}' }),
  }, issuer).uid;
  chain.store.get(certificateUid)!.time = chain.now;

  records = new Map([[issuerName, { address: issuer, texts: { [ensKeys.accreditation]: accreditationUid } }]]);
  ens = {
    parent,
    read: async (target) => records.get(target) ?? { address: null, texts: {} },
    publish: async (target, value) => {
      if (records.has(target)) throw new EnsNameTaken(target);
      records.set(target, value);
      return txHash;
    },
    unlink: async (target) => {
      records.delete(target);
      return uid('8');
    },
  };
  app = createApp({ config, chain, ens, now: () => chain.now,
    manifestStores: fakeStores(), certificateTransaction: async () => txHash,
    issuerIndexer: async () => [...chain.store.keys()].map((uid) => ({ uid, issuedAt: Number(chain.now) })),
  });
});

const issue = (over = {}, auth = true) => app.request('/names', {
  method: 'POST',
  body: JSON.stringify({ certificateUid, label: 'Relay', issuerName, ...over }),
  headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${config.adminToken}` } : {}) },
});
const get = (suffix = '') => app.request(`/names/${name}/verify${suffix}`);

it('publishes the normalized name for a valid agent and verifies it against both networks', async () => {
  const result = await issue({ endpoint: { protocol: 'mcp', url: 'https://example.test/mcp' } });
  expect(result.status).toBe(201);
  expect(await result.json()).toEqual({ name, issuerName, certificateUid, txHash });
  expect(records.get(name)).toEqual({
    address: holder,
    texts: { [ensKeys.certificate]: certificateUid, [ensKeys.issuer]: issuerName, 'agent-endpoint[mcp]': 'https://example.test/mcp' },
  });
  const response = await get('?scope=work&include=transaction');
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({
    status: 'valid', name, issuerName, issuer, agent: { presentationKey: holder },
    chain: { agent: { uid: certificateUid, issuedAt: Number(chain.now), txHash } },
  });
  expect(await (await get('?scope=other')).json()).toMatchObject({ status: 'out_of_scope' });
});

it('[spec:STORY-0004/ac-agent-name-reserved] refuses a reserved label case-insensitively on manual issuance', async () => {
  const response = await issue({ label: 'ApPlE' });
  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ error: { code: 'name_reserved' } });
  expect(records.has('apple.' + parent)).toBe(false);
  expect((await issue({ label: 'apple-tools' })).status).toBe(201);
});

it('[spec:STORY-0004/ac-agent-rename-ok] preserves certificate verification after renaming a manually issued name', async () => {
  const agentId = formatAgentId(42n);
  chain.store.get(certificateUid)!.data = encodeAgent({ agentId, codeDigest: uid('3'), reportHash: uid('4'), results: '{"quality":8}' });
  const agentRegistry = new FakeAgentRegistry(licensr);
  agentRegistry.cards.set(42n, { owner: holder, uri: '' });
  app = createApp({ config, chain, ens, agentRegistry, now: () => chain.now, manifestStores: fakeStores() });

  expect((await issue()).status).toBe(201);
  expect(records.get(name)?.texts[ensKeys.agentId]).toBe(agentId);
  expect(await (await get()).json()).toMatchObject({ status: 'valid', agent: { agentId } });
  const newName = 'renamed.' + parent;
  const renamed = await app.request('/agents/42/name', {
    method: 'PUT',
    headers: { authorization: `Bearer ${config.adminToken}`, 'content-type': 'application/json' },
    body: JSON.stringify({ name: newName, previousName: name }),
  });
  expect(renamed.status).toBe(200);
  expect((await get()).status).toBe(404);
  expect(await (await app.request(`/names/${newName}/verify`)).json()).toMatchObject({
    status: 'valid', name: newName, agent: { agentId }, chain: { agent: { uid: certificateUid } },
  });
});

it('does not modify ENS records when an already named certificate is revoked in EAS', async () => {
  await issue();
  const saved = structuredClone(records.get(name));
  await chain.revoke(schemaUids.agent, certificateUid);
  expect(await (await get()).json()).toMatchObject({ status: 'revoked', failedLink: 'agent' });
  expect(records.get(name)).toEqual(saved);
  expect((await issue({ label: 'another' })).status).toBe(422);
  expect(records.size).toBe(2);
});

it('only gives one response of 201 for competing requests to the same label', async () => {
  const responses = await Promise.all([issue(), issue()]);
  expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
  expect(records.size).toBe(2);
});

it.each([
  { address: address('9'), kind: 'agent' },
  { address: address('9'), kind: 'issuer' },
  { address: issuer, kind: 'accreditation' },
])('detects a mismatch in the $kind binding', async ({ address, kind }) => {
  expect((await issue()).status).toBe(201);
  if (kind === 'agent') records.get(name)!.address = address;
  else if (kind === 'issuer') records.get(issuerName)!.address = address;
  else records.get(issuerName)!.texts[ensKeys.accreditation] = uid('9');
  expect(await (await get()).json()).toMatchObject({ status: 'name_mismatch' });
  if (kind !== 'agent') {
    const result = await issue({ label: 'another' });
    expect(result.status).toBe(422);
    expect(await result.json()).toMatchObject({ error: { code: 'issuer_name_mismatch' } });
    expect(records.has('another.' + parent)).toBe(false);
  }
});

it('rejects unauthenticated and malformed issuance, and distinguishes an absent name from a failed RPC', async () => {
  expect((await issue({}, false)).status).toBe(401);
  expect((await issue({ label: 'nested.label' })).status).toBe(400);
  expect((await issue({ issuerName: 'issuer.example.eth' })).status).toBe(400);
  expect((await app.request('/names/foreign.eth/verify')).status).toBe(400);
  expect(await (await get()).json()).toMatchObject({ error: { code: 'name_not_found' } });
  ens.read = async () => { throw new EnsUnavailable('Ethereum ENS lookup failed'); };
  expect((await issue()).status).toBe(502);
  expect((await get()).status).toBe(502);
  expect(records.size).toBe(1);
});

it('rejects a certificate with an invalid link and preserves UID verification without ENS', async () => {
  chain.store.get(certificateUid)!.attester = address('9');
  expect(await (await issue()).json()).toMatchObject({ error: { code: 'certificate_invalid' } });
  expect(records.size).toBe(1);

  const walletOnly = createApp({ config, chain, manifestStores: fakeStores() });
  expect((await walletOnly.request('/verify')).status).toBe(200);
  expect(await (await walletOnly.request('/verify')).text()).toContain('View assessment JSON');
  expect((await walletOnly.request(`/names/${name}/verify`)).status).toBe(503);
  expect(await (await walletOnly.request(`/certificates/${certificateUid}/verify`)).json())
    .toMatchObject({ status: 'invalid_chain' });
});

it('lists verified issuer history and keeps revoked certificates visible', async () => {
  await chain.revoke(schemaUids.agent, certificateUid);
  const agent = chain.store.get(certificateUid)!;
  const foreign = chain.put({
    schema: schemaUids.agent, recipient: holder, expirationTime: 0n, refUID: agent.refUID, data: agent.data,
  }, address('9'));
  const orphan = chain.put({
    schema: schemaUids.agent, recipient: holder, expirationTime: 0n, refUID: uid('9'), data: agent.data,
  }, issuer);

  const response = await app.request(`/names/${issuerName}/issuer`);
  expect(response.status).toBe(200);
  const body = await response.json();
  expect(body).toMatchObject({
    name: issuerName, issuer,
    accreditation: { uid: accreditationUid, methodologyId: 'method', scope: 'work', status: 'valid' },
    masterCertificates: [{
      uid: agent.refUID, status: 'valid', accreditationUid,
      certificates: [{ uid: certificateUid, agentId: 'relay', holder, status: 'revoked' }],
    }],
  });
  const certificates: { uid: string }[] = body.masterCertificates[0].certificates;
  const ids = certificates.map(({ uid }) => uid);
  expect(ids).not.toContain(foreign.uid);
  expect(ids).not.toContain(orphan.uid);
  expect((await app.request(`/names/${issuerName}/verify`)).status).toBe(404);
});

it('rejects an issuer ENS binding to a different wallet', async () => {
  records.get(issuerName)!.address = address('9');
  const response = await app.request(`/names/${issuerName}/issuer`);
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ error: { code: 'issuer_name_mismatch' } });
});

it('only attaches methodology text for the version and criteria committed to Base', () => {
  const master = {
    assessmentId: 'ax1-q-verdict-public-x402',
    assessmentVersion: '1.0',
    assessmentHash: '0xba73e2ec9aa16346822c39533519dcac463657fa3bfee159e3c0a3ebe65f9d4f',
    scope: 'ax1-q-verdict',
    criteria: '[{"key":"verdict_request_protocol","min":2,"max":2,"title":"Verified public Q-Verdict x402 runs"}]',
  };
  expect(assessmentProgramme(master)).toMatchObject({
    title: 'AX1 Public Q-Verdict x402', checks: [{ key: 'verdict_request_protocol', pass: expect.stringContaining('USDC') }],
  });
  expect(assessmentProgramme({ ...master, assessmentHash: uid('9') })).toBeUndefined();
  expect(assessmentProgramme({ ...master, assessmentVersion: '2.0' })).toBeUndefined();
  expect(assessmentProgramme({ ...master, criteria: master.criteria.replace('"min":2', '"min":1') })).toBeUndefined();
});
