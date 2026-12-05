import { expect, it } from 'vitest';
import { createApp } from '../src/api.js';
import { ensKeys, type EnsNames } from '../src/ens.js';
import { encodeAccreditation, encodeAgent, encodeMaster } from '../src/schemas.js';
import type { ReceiptService } from '../src/receipt-service.js';
import { FakeChain, ZERO_BYTES32 } from './fake-chain.js';
import { fakeStores } from './fake-store.js';
import { runInNewContext } from 'node:vm';
import { verifyPage } from '../src/verify-page.js';

const uid = (n: string) => '0x' + n.repeat(64);
const address = (n: string) => '0x' + n.repeat(40);
const licensr = address('1'), issuer = address('2'), holder = address('3');
const schemaUids = { accreditation: uid('a'), master: uid('b'), agent: uid('c'), receiptBatch: uid('d') };
const certStats = { presented: 9, completed: 7, failed: 2, upToEpoch: 1735689600, statsUid: uid('e'), byAcceptor: { [address('4')]: { presented: 9, completed: 7, failed: 2 } } };
const issuerStats = { issued: 3, presented: 9, completed: 7, failed: 2, statsUid: uid('f') };

it.each(['values', 'empty', 'error', 'disabled'] as const)('returns %s work history with agent and master certificate fields intact', async (state) => {
  const chain = new FakeChain(licensr);
  const accreditation = chain.put({ schema: schemaUids.accreditation, recipient: issuer, expirationTime: 0n, refUID: ZERO_BYTES32, data: encodeAccreditation({ methodologyId: 'method', scope: 'work' }) }, licensr).uid;
  const master = chain.put({ schema: schemaUids.master, recipient: address('0'), expirationTime: 0n, refUID: accreditation, data: encodeMaster({ assessmentId: 'quality', assessmentVersion: '1', assessmentHash: uid('5'), scope: 'work', criteria: '[]' }) }, issuer).uid;
  const agent = chain.put({ schema: schemaUids.agent, recipient: holder, expirationTime: 0n, refUID: master, data: encodeAgent({ agentId: 'relay', codeDigest: uid('3'), reportHash: uid('4'), results: '{}' }) }, issuer).uid;
  const receipts = {
    certificateWorkStats: async (received: string) => { expect(received).toBe(agent); if (state === 'error') throw new Error('store unavailable'); return state === 'values' ? certStats : null; },
    issuerWorkStats: async (received: string) => { expect(received).toBe(master); if (state === 'error') throw new Error('store unavailable'); return state === 'values' ? issuerStats : null; },
  } as unknown as ReceiptService;
  const ens: EnsNames = { parent: 'licensr.eth', read: async () => ({ address: issuer, texts: { [ensKeys.accreditation]: accreditation } }), publish: async () => uid('7') };
  const app = createApp({ config: { licensrAddress: licensr, adminToken: 'test', schemaUids }, chain, ens, receipts: state === 'disabled' ? undefined : receipts, manifestStores: fakeStores(), now: () => chain.now, certificateTransaction: async () => uid('7'), issuerIndexer: async () => [...chain.store.keys()].map(id => ({ uid: id, issuedAt: Number(chain.now) })) });
  const agentResponse = await app.request(`/certificates/${agent}/verify?include=transaction`);
  expect(agentResponse.status).toBe(200);
  const agentBody = await agentResponse.json();
  expect(agentBody).toMatchObject({ status: 'valid', chain: { agent: { uid: agent } }, workHistory: state === 'error' ? { unavailable: true } : { stats: state === 'values' ? certStats : null } });
  const issuerResponse = await app.request('/names/issuer.licensr.eth/issuer');
  expect(issuerResponse.status).toBe(200);
  const issuerBody = await issuerResponse.json();
  expect(issuerBody).toMatchObject({ issuer, masterCertificates: [{ uid: master, status: 'valid', workHistory: state === 'error' ? { unavailable: true } : { stats: state === 'values' ? issuerStats : null } }] });
});

it.each([['8453', 'base'], ['84532', 'base-sepolia']])('renders %s stats links and zero state', (chainId, network) => {
  class Node {
    children: Node[] = [];
    textContent = '';
    className = '';
    href = '';
    constructor(public tag: string) {}
    append(...nodes: Node[]) { this.children.push(...nodes); }
    replaceChildren(...nodes: Node[]) { this.children = nodes; }
  }
  const source = verifyPage.slice(verifyPage.indexOf('  function element('), verifyPage.indexOf('  function issuerLink('));
  const context = { document: { createElement: (tag: string) => new Node(tag) }, isHash: (value: string) => /^0x[0-9a-f]{64}$/i.test(value), date: () => 'Jan 1, 2025' };
  const render = runInNewContext(`${source}\nrenderWorkHistory`, context) as (target: Node, data: unknown, chain: string, master: boolean) => void;
  for (const master of [false, true]) {
    const target = new Node('section');
    render(target, { stats: { ...certStats, ...issuerStats } }, chainId, master);
    expect(target.children.find(item => item.tag === 'a')?.href).toBe(`https://${network}.easscan.org/attestation/view/${issuerStats.statsUid}`);
    render(target, { stats: null }, chainId, master);
    const rows = target.children[0].children;
    expect(rows).toHaveLength(master ? 4 : 3);
    expect(rows.every(row => row.children[1].textContent === '0')).toBe(true);
  }
});

it('requests transaction-inclusive data for both UID and name lookups', async () => {
  const chain = new FakeChain(licensr);
  const app = createApp({ config: { licensrAddress: licensr, adminToken: 'test', schemaUids }, chain, manifestStores: fakeStores() });
  const page = await (await app.request('/verify')).text();
  expect(page).toContain('/verify?include=transaction');
  expect(page.match(/\/verify\?include=transaction/g)).toHaveLength(2);
});
