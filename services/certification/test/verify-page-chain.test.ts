import { describe, expect, it } from 'vitest';
import { runInNewContext } from 'node:vm';
import { verifyPage } from '../src/verify-page.js';
import { createApp } from '../src/api.js';
import { ensKeys, type EnsNames } from '../src/ens.js';
import { encodeAccreditation, encodeAgent, encodeMaster } from '../src/schemas.js';
import { FakeChain, ZERO_BYTES32 } from './fake-chain.js';
import { fakeStores } from './fake-store.js';

class Node {
  children: Node[] = [];
  textContent = '';
  className = '';
  href = '';
  target = '';
  rel = '';
  dataset: Record<string, string> = {};
  attributes: Record<string, string> = {};
  constructor(public tag: string) {}
  append(...nodes: Node[]) { this.children.push(...nodes); }
  replaceChildren(...nodes: Node[]) { this.children = nodes; }
  setAttribute(name: string, value: string) { this.attributes[name] = value; }
}

const uid = (n: string) => '0x' + n.repeat(64);
const NOW = 1_800_000_000;
const between = (from: string, to: string) => verifyPage.slice(verifyPage.indexOf(from), verifyPage.indexOf(to));
const target = new Node('ol');
const context = {
  document: { createElement: (tag: string) => new Node(tag) },
  byId: (id: string) => { expect(id).toBe('chain-steps'); return target; },
  isHash: (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value),
  eas: (value: unknown) => typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value) ? 'https://base.easscan.org/attestation/view/' + value : null,
};
const { chainStates, renderChain } = runInNewContext(
  `${between('  const chainSteps = ', '  function showCertificate(')}\n${between('  function element(', '  function renderWorkHistory(')}\n({ chainStates, renderChain })`,
  context,
) as {
  chainStates: (record: unknown, now: number) => { state: string; tone: string; uid: string | null }[];
  renderChain: (record: unknown) => void;
};

type Link = { uid: string; expiresAt: number; revokedAt: number } | null;
const live = (n: string): Link => ({ uid: uid(n), expiresAt: 0, revokedAt: 0 });
const revoked = (n: string): Link => ({ uid: uid(n), expiresAt: 0, revokedAt: NOW - 10 });
const expired = (n: string): Link => ({ uid: uid(n), expiresAt: NOW - 10, revokedAt: 0 });
const record = (status: string, failedLink: string | null, links: Partial<Record<'accreditation' | 'master' | 'agent', Link>> = {}) => ({
  status, failedLink, chain: { accreditation: live('a'), master: live('b'), agent: live('c'), ...links },
});
const states = (input: ReturnType<typeof record>) => chainStates(input, NOW).map(({ state }) => state);

describe('verify page certificate chain', () => {
  it.each([
    ['valid', record('valid', null), ['In force', 'In force', 'In force']],
    ['valid trusts the server clock over an expired term', record('valid', null, { agent: expired('c') }), ['In force', 'In force', 'In force']],
    ['revoked accreditation', record('revoked', 'accreditation', { accreditation: revoked('a') }), ['Revoked', 'Unverified', 'Unverified']],
    ['revoked master', record('revoked', 'master', { master: revoked('b') }), ['Unverified', 'Revoked', 'Unverified']],
    ['revoked agent', record('revoked', 'agent', { agent: revoked('c') }), ['Unverified', 'Unverified', 'Revoked']],
    ['expired accreditation', record('expired', 'accreditation', { accreditation: expired('a') }), ['Expired', 'Unverified', 'Unverified']],
    ['expired master', record('expired', 'master', { master: expired('b') }), ['Unverified', 'Expired', 'Unverified']],
    ['revoked outranks expired on one link', record('revoked', 'master', { master: { uid: uid('b'), expiresAt: NOW - 10, revokedAt: NOW - 5 } }), ['Unverified', 'Revoked', 'Unverified']],
    ['master out of scope', record('out_of_scope', 'master'), ['Unverified', 'Out of scope', 'Unverified']],
    ['requested scope differs', record('out_of_scope', null), ['Unverified', 'Unverified', 'Unverified']],
    ['invalid agent outranks its revocation', record('invalid_chain', 'agent', { agent: revoked('c') }), ['Unverified', 'Unverified', 'Invalid']],
    ['invalid accreditation', record('invalid_chain', 'accreditation'), ['Invalid', 'Unverified', 'Unverified']],
    ['invalid chain without failed link', record('invalid_chain', null), ['Unverified', 'Unverified', 'Unverified']],
    ['missing accreditation', record('invalid_chain', 'accreditation', { accreditation: null }), ['Missing', 'Unverified', 'Unverified']],
    ['missing master and accreditation', record('invalid_chain', 'master', { accreditation: null, master: null }), ['Missing', 'Missing', 'Unverified']],
    ['revoked master under an expired accreditation', record('revoked', 'master', { accreditation: expired('a'), master: revoked('b') }), ['Expired', 'Revoked', 'Unverified']],
    ['name mismatch keeps an expired accreditation and a revoked master', record('name_mismatch', null, { accreditation: expired('a'), master: revoked('b') }), ['Expired', 'Revoked', 'Unverified']],
    ['missing master', record('invalid_chain', 'master', { master: null }), ['Unverified', 'Missing', 'Unverified']],
    ['name mismatch over a scope mismatch', record('name_mismatch', null), ['Unverified', 'Unverified', 'Unverified']],
    ['name mismatch keeps a revoked accreditation', record('name_mismatch', null, { accreditation: revoked('a') }), ['Revoked', 'Unverified', 'Unverified']],
    ['name mismatch keeps a revoked master', record('name_mismatch', null, { master: revoked('b') }), ['Unverified', 'Revoked', 'Unverified']],
    ['name mismatch keeps an expired agent', record('name_mismatch', null, { agent: expired('c') }), ['Unverified', 'Unverified', 'Expired']],
    ['name mismatch keeps an expired master', record('name_mismatch', null, { master: expired('b') }), ['Unverified', 'Expired', 'Unverified']],
  ])('%s', (_name, input, expected) => {
    expect(states(input)).toEqual(expected);
    if (input.status !== 'valid') expect(states(input)).not.toContain('In force');
  });

  it('renders tones, list roles and EAS links only for valid UIDs', () => {
    renderChain(record('invalid_chain', 'master', { master: null }));
    expect(target.children.map(row => [row.dataset.state, row.attributes.role, row.children[2].textContent]))
      .toEqual([['unverified', 'listitem', 'Unverified'], ['error', 'listitem', 'Missing'], ['unverified', 'listitem', 'Unverified']]);
    const [first, second] = target.children.map(row => row.children[1]);
    expect(first.children[0]).toMatchObject({ tag: 'a', href: `https://base.easscan.org/attestation/view/${uid('a')}`, textContent: 'Issuer accreditation' });
    expect(second.children).toHaveLength(0);
    expect(second.textContent).toBe('Master Certificate');
    renderChain(record('valid', null));
    expect(target.children.map(row => row.dataset.state)).toEqual(['ok', 'ok', 'ok']);
  });

  it('marks list containers that Safari would otherwise flatten', () => {
    expect(verifyPage).toContain('<ol class="chain-steps" id="chain-steps" role="list">');
    expect(verifyPage).toContain('<ul class="criteria-list" id="criteria" role="list">');
  });

  it('renders issuer source links without href for invalid UIDs', () => {
    const issuerLink = runInNewContext(`${between('  function element(', '  function renderWorkHistory(')}\n${between('  function issuerLink(', '  function issuerStatus(')}\nissuerLink`, context) as (label: string, uid: unknown) => Node;
    expect(issuerLink('Master Certificate in EAS', 'not-a-uid')).toMatchObject({ tag: 'span', href: '', textContent: 'Master Certificate in EAS' });
    expect(issuerLink('Master Certificate in EAS', uid('b'))).toMatchObject({ tag: 'a', href: `https://base.easscan.org/attestation/view/${uid('b')}` });
  });

  async function lookups({ masterScope = 'work', accreditationExpiry = 0n, revokeMaster = false } = {}) {
    const address = (n: string) => '0x' + n.repeat(40);
    const licensr = address('1'), issuer = address('2'), holder = address('3');
    const schemaUids = { accreditation: uid('a'), master: uid('b'), agent: uid('c') };
    const chain = new FakeChain(licensr);
    const accreditation = chain.put({ schema: schemaUids.accreditation, recipient: issuer, expirationTime: accreditationExpiry, refUID: ZERO_BYTES32, data: encodeAccreditation({ methodologyId: 'method', scope: 'work' }) }, licensr).uid;
    const master = chain.put({ schema: schemaUids.master, recipient: address('0'), expirationTime: 0n, refUID: accreditation, data: encodeMaster({ assessmentId: 'quality', assessmentVersion: '1', assessmentHash: uid('5'), scope: masterScope, criteria: '[]' }) }, issuer).uid;
    const agent = chain.put({ schema: schemaUids.agent, recipient: holder, expirationTime: 0n, refUID: master, data: encodeAgent({ agentId: 'relay', codeDigest: uid('3'), reportHash: uid('4'), results: '{}' }) }, issuer).uid;
    if (revokeMaster) await chain.revoke(schemaUids.master, master);
    const names: Record<string, { address: string; texts: Record<string, string> }> = {
      'relay.licensr.eth': { address: address('9'), texts: { [ensKeys.certificate]: agent, [ensKeys.issuer]: 'issuer.licensr.eth' } },
      'issuer.licensr.eth': { address: issuer, texts: { [ensKeys.accreditation]: accreditation } },
    };
    const ens: EnsNames = { parent: 'licensr.eth', read: async (name: string) => names[name] ?? { address: null, texts: {} }, publish: async () => uid('7') };
    const app = createApp({ config: { licensrAddress: licensr, adminToken: 'test', schemaUids }, chain, ens, manifestStores: fakeStores(), now: () => chain.now, certificateTransaction: async () => null });
    const byUid = await (await app.request(`/certificates/${agent}/verify`)).json();
    const byName = await (await app.request('/names/relay.licensr.eth/verify')).json();
    expect(byName).toMatchObject({ status: 'name_mismatch', failedLink: null });
    return { byUid, byName };
  }

  it('keeps In force off the card when ENS mismatch hides a scope failure', async () => {
    const { byUid, byName } = await lookups({ masterScope: 'other' });
    expect(byUid).toMatchObject({ status: 'out_of_scope', failedLink: 'master' });
    expect(states(byUid)).toEqual(['Unverified', 'Out of scope', 'Unverified']);
    expect(states(byName)).toEqual(['Unverified', 'Unverified', 'Unverified']);
  });

  it('shows a revoked Master under an expired accreditation by UID and by name', async () => {
    const { byUid, byName } = await lookups({ accreditationExpiry: 999_999n, revokeMaster: true });
    expect(byUid).toMatchObject({ status: 'revoked', failedLink: 'master', chain: { master: { revokedAt: 1_000_000 } } });
    expect(states(byUid)).toEqual(['Expired', 'Revoked', 'Unverified']);
    expect(byName.chain.master.revokedAt).toBe(1_000_000);
    expect(states(byName)).toEqual(['Expired', 'Revoked', 'Unverified']);
  });
});
