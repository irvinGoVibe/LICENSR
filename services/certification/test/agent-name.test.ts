import { beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../src/api.js';
import { EnsNameTaken, EnsUnavailable, ensKeys, type EnsNames, type NameRecords } from '../src/ens.js';
import { formatAgentId } from '../src/erc8004.js';
import { FakeChain } from './fake-chain.js';
import { FakeAgentRegistry } from './fake-agent-registry.js';
import { fakeStores } from './fake-store.js';

const uid = (n: string) => '0x' + n.repeat(64);
const address = (n: string) => '0x' + n.repeat(40);
const licensr = address('1'), owner = address('3');
const config = { licensrAddress: licensr, adminToken: 'test-admin', schemaUids: { accreditation: uid('a'), master: uid('b'), agent: uid('c') } };
const parent = 'licensr.eth';
const oldName = 'relay.' + parent, newName = 'relay-2.' + parent;
const certificateUid = uid('9');
const saved: NameRecords = {
  address: owner,
  texts: {
    [ensKeys.certificate]: certificateUid, [ensKeys.issuer]: 'issuer.' + parent, [ensKeys.agentId]: formatAgentId(42n),
    'agent-endpoint[mcp]': 'https://example.test/mcp',
  },
};

let records: Map<string, NameRecords>;
let writes: string[];
let failUnlink = false;
let app: ReturnType<typeof createApp>;
let agentRegistry: FakeAgentRegistry;
let chain: FakeChain;

beforeEach(() => {
  writes = [];
  failUnlink = false;
  records = new Map([[oldName, structuredClone(saved)]]);
  const ens: EnsNames = {
    parent,
    read: async (name, keys) => {
      const record = records.get(name);
      return { address: record?.address ?? null, texts: Object.fromEntries(keys.map(key => [key, record?.texts[key] ?? null])) };
    },
    publish: async (name, value) => {
      if (records.has(name)) throw new EnsNameTaken(name);
      records.set(name, value);
      writes.push('publish ' + name);
      return uid('7');
    },
    unlink: async (name) => {
      if (failUnlink) throw new EnsUnavailable('ENS unlink failed');
      records.delete(name);
      writes.push('unlink ' + name);
      return uid('8');
    },
  };
  agentRegistry = new FakeAgentRegistry(licensr);
  agentRegistry.cards.set(42n, { owner, uri: '' });
  agentRegistry.cards.set(43n, { owner, uri: '' });
  chain = new FakeChain(licensr);
  app = createApp({ config, chain, ens, agentRegistry, manifestStores: fakeStores() });
});

const rename = (body: object = { name: newName, previousName: oldName }, tokenId = '42', auth = true) =>
  app.request(`/agents/${tokenId}/name`, {
    method: 'PUT',
    body: JSON.stringify(body),
    headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer test-admin' } : {}) },
  });
const error = async (response: Response) => (await response.json() as { error: { code: string } }).error.code;

it('[spec:STORY-0004/ac-agent-rename-ok] copies the records to the new name and unlinks the old one', async () => {
  const response = await rename();
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ name: newName, previousName: oldName, txHash: uid('7'), unlinkTxHash: uid('8'), error: null });
  expect(records.get(newName)).toEqual(saved);
  expect(records.has(oldName)).toBe(false);
  expect(writes).toEqual(['publish ' + newName, 'unlink ' + oldName]);
});

it('[spec:STORY-0004/ac-agent-name-reserved] refuses a reserved destination and preserves the old records', async () => {
  const response = await rename({ name: 'NoVa.' + parent, previousName: oldName });
  expect(response.status).toBe(409);
  expect(await error(response)).toBe('name_reserved');
  expect(records.get(oldName)).toEqual(saved);
  expect(writes).toEqual([]);
});

it('[spec:STORY-0004/ac-agent-name-reserved] allows moving an existing reserved name to a permitted label', async () => {
  const previousName = 'nova.' + parent;
  records.set(previousName, records.get(oldName)!);
  records.delete(oldName);

  expect((await rename({ name: newName, previousName })).status).toBe(200);
  expect(records.get(newName)).toEqual(saved);
  expect(writes).toEqual(['publish ' + newName, 'unlink ' + previousName]);
});

it('[spec:STORY-0004/ac-agent-rename-taken] [spec:STORY-0004/ac-agent-rename-foreign] [spec:STORY-0004/ac-agent-rename-bad-input] refuse without writing', async () => {
  records.set(newName, { address: address('5'), texts: {} });
  expect(await error(await rename())).toBe('name_taken');

  records.delete(newName);
  records.get(oldName)!.address = address('5');
  expect(await error(await rename())).toBe('previous_name_mismatch');

  records.get(oldName)!.address = owner;
  expect(await error(await rename({ name: newName, previousName: 'ghost.' + parent }))).toBe('name_not_found');
  expect(await error(await rename({ name: newName, previousName: oldName }, '7'))).toBe('not_found');
  expect(await error(await rename({ name: 'x.example.eth', previousName: oldName }))).toBe('invalid_request');
  expect(await error(await rename({ name: oldName, previousName: oldName }))).toBe('invalid_request');
  expect(writes).toEqual([]);
});

it('[spec:STORY-0004/ac-agent-rename-unlink-failed] keeps the new name and finishes the unlink on retry', async () => {
  failUnlink = true;
  const first = await rename();
  expect(await first.json()).toMatchObject({ name: newName, previousName: oldName, unlinkTxHash: null, error: 'ENS unlink failed' });
  expect(records.get(newName)).toEqual(saved);

  failUnlink = false;
  const retry = await rename();
  expect(await retry.json()).toMatchObject({ txHash: null, unlinkTxHash: uid('8'), error: null });
  expect(records.has(oldName)).toBe(false);
  expect(writes).toEqual(['publish ' + newName, 'unlink ' + oldName]);
});

it('[spec:STORY-0004/ac-agent-rename-token] rejects another token of the same owner and an issuer name', async () => {
  expect(await error(await rename(undefined, '43'))).toBe('previous_name_mismatch');
  records.get(oldName)!.texts[ensKeys.accreditation] = uid('a');
  expect(await error(await rename())).toBe('previous_name_mismatch');
  expect(writes).toEqual([]);
});

it('[spec:STORY-0004/ac-agent-rename-legacy] writes the explicit binding for a legacy name with matching ERC-8004 feedback', async () => {
  delete records.get(oldName)!.texts[ensKeys.agentId];
  const readEas = vi.spyOn(chain, 'getAttestation');
  await agentRegistry.certify(42n, certificateUid, 'https://example.test/verify');
  await agentRegistry.revokeCertification(42n, certificateUid);

  expect((await rename()).status).toBe(200);
  expect(records.get(newName)).toEqual(saved);
  expect(readEas).not.toHaveBeenCalled();
  expect(chain.txCount).toBe(0);
});

it('[spec:STORY-0004/ac-agent-rename-legacy] refuses a legacy name without matching feedback or with a conflicting explicit binding', async () => {
  const { texts } = records.get(oldName)!;
  delete texts[ensKeys.agentId];
  expect(await error(await rename())).toBe('previous_name_mismatch');
  await agentRegistry.certify(43n, certificateUid, 'https://example.test/verify');
  expect(await error(await rename())).toBe('previous_name_mismatch');
  texts[ensKeys.agentId] = formatAgentId(42n);
  expect(await error(await rename(undefined, '43'))).toBe('previous_name_mismatch');
  expect(writes).toEqual([]);
});

it('[spec:STORY-0004/ac-agent-rename-admin-only] rejects a request without the admin token', async () => {
  expect((await rename(undefined, '42', false)).status).toBe(401);
  expect(writes).toEqual([]);
});
