import { beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/api.js';
import { EnsNameTaken, EnsUnavailable, ensKeys, type EnsNames, type NameRecords } from '../src/ens.js';
import { encodeAccreditation, encodeAgent, encodeMaster } from '../src/schemas.js';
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
  };
  app = createApp({ config, chain, ens, now: () => chain.now,
    manifestStores: fakeStores(), certificateTransaction: async () => txHash });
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
