import { Interface, Wallet } from 'ethers';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/api.js';
import { ax1AgentProgramme } from '../src/assessment-programmes.js';
import { ax1Payment, checkAx1Payment } from '../src/ax1-payment.js';
import { formatAgentId } from '../src/erc8004.js';
import { signAgent } from '../src/issuer.js';
import { manifestDigest } from '../src/manifest.js';
import { profilePath } from '../src/manifest-profile.js';
import { masterAttestParams } from '../src/requests.js';
import { encodeAccreditation, reportHash } from '../src/schemas.js';
import { EAS_ADDRESS, FakeChain, ZERO_BYTES32 } from './fake-chain.js';
import { FakeAgentRegistry } from './fake-agent-registry.js';
import { fakeStores } from './fake-store.js';

const licensr = Wallet.createRandom(), issuer = Wallet.createRandom(), agent = Wallet.createRandom(), other = Wallet.createRandom();
const hex = (digit: string) => '0x' + digit.repeat(64);
const schemaUids = { accreditation: hex('a'), master: hex('b'), agent: hex('c') };
const base = '/agent-assessments/ax1';
const origin = 'https://cert.example';
const tokenAddress = '0x4200000000000000000000000000000000000006';
const operationId = '1fcdd5df-4006-4da4-83b9-2afb89573025';
const transactionHash = hex('d');
const manifest = {
  model: null, systemPromptHash: null, tools: [], knowledge: [],
  orchestrationHash: hex('1'), config: {}, permissions: ['q-verdict:request'],
};
const metadata = { name: 'Assessment agent', description: 'Test', services: [{ name: 'web', endpoint: 'https://example.org' }] };
const events = new Interface([
  'event Transfer(address indexed from,address indexed to,uint256 value)',
  'event AuthorizationUsed(address indexed authorizer,bytes32 indexed nonce)',
]);

function setup({ existing = false, version = '1.1', staleNonce = false } = {}) {
  const chain = new FakeChain(licensr.address);
  const registry = new FakeAgentRegistry(licensr.address);
  if (existing) {
    registry.cards.set(1n, { owner: agent.address, uri: '' });
    registry.cards.set(2n, { owner: other.address, uri: '' });
  }
  const stores = fakeStores();
  const accreditationUid = chain.put({
    schema: schemaUids.accreditation, recipient: issuer.address, refUID: ZERO_BYTES32, expirationTime: 0n,
    data: encodeAccreditation({ methodologyId: ax1AgentProgramme.assessmentId, scope: ax1AgentProgramme.scope }),
  }, licensr.address).uid;
  const masterUid = chain.put(masterAttestParams({
    ...ax1AgentProgramme, assessmentVersion: version, accreditationUid, expiresAt: 0, assessmentHash: reportHash(ax1AgentProgramme),
  }, schemaUids), issuer.address).uid;
  stores.private.entries.set(profilePath(masterUid), JSON.stringify({
    version: 'v0', allowModelFree: true, configSchema: { type: 'object' },
  }));

  let nonce = hex('f');
  let payer = agent.address;
  let returnedToken = tokenAddress;
  let confirmations = 3;
  let paid = false;
  let signCalls = 0;
  const rpc = {
    getNetwork: async () => ({ chainId: 8453n }),
    getTransactionReceipt: async (hash: string) => {
      expect(hash).toBe(transactionHash);
      return {
        status: 1, blockNumber: 14, confirmations: async () => confirmations,
        logs: [events.encodeEventLog('Transfer', [payer, ax1Payment.payTo, ax1Payment.amount]),
          events.encodeEventLog('AuthorizationUsed', [payer, nonce])].map(log => ({ ...log, address: ax1Payment.asset })),
      };
    },
  };
  const fetcher = vi.fn<typeof fetch>(async input => {
    expect(input.toString()).toBe('https://console.ax1.vc/api/q-verdict/operations/' + operationId);
    return Response.json({
      operation_id: operationId, status: paid ? 'paid' : 'unknown',
      payment: { status: 'paid', network: ax1Payment.network, amount_raw: ax1Payment.amount, tx_hash: transactionHash },
      result: { grade: 'BASED', metrics: { tokenAddress: returnedToken } },
    }, { status: paid ? 200 : 202 });
  });
  const app = createApp({
    config: { adminToken: 'test', licensrAddress: licensr.address, schemaUids, publicUrl: origin },
    chain, now: () => chain.now, manifestStores: stores, agentRegistry: registry,
    ax1Assessment: {
      issuer: issuer.address, masterUid, payment: checkAx1Payment(rpc, fetcher),
      async sign(fields) {
        const nonce = await chain.getNonce(issuer.address);
        const first = signCalls++ === 0;
        return signAgent({ wallet: issuer, delegated: chain.delegated, nonce: staleNonce && first ? nonce + 1n : nonce,
          deadline: Number(chain.now) + 300, schemaUids }, fields);
      },
    },
  });
  const post = (path: string, data: unknown) => app.request(path.replace(origin, ''), {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data),
  });
  async function start() {
    const prepare = await post(base + '/prepare', { wallet: agent.address, tokenAddress, manifest });
    const prepared = await prepare.json();
    expect(prepare.status, JSON.stringify(prepared)).toBe(200);
    const { typedData } = prepared;
    const message = typedData.message;
    const signature = await agent.signTypedData(typedData.domain, typedData.types, message);
    const input = { ...message, signature, manifest };
    expect((await post(base + '/start', { ...input, tokenAddress: other.address })).status).toBe(403);
    const started = await post(base + '/start', input);
    expect(started.status).toBe(200);
    const state = await started.json();
    expect((await (await post(base + '/start', input)).json()).attemptId).toBe(state.attemptId);
    return state;
  }
  return { app, post, chain, registry, start, masterUid, stores, fetcher, control: {
    pay(value: string) { paid = true; nonce = value; },
    payer(value: string) { payer = value; },
    token(value: string) { returnedToken = value; },
    confirmations(value: number) { confirmations = value; },
  } };
}

async function holderInput(details: any) {
  const { domain, types, message } = details.holderConsent;
  return {
    operationId,
    holderDeadline: message.deadline,
    holderSignature: await agent.signTypedData(domain, types, message),
  };
}

describe('Public AX1 agent assessment', () => {
  it('registers a card, checks one independently verified verdict and issues one 30-day certificate', async () => {
    const t = setup();
    const programme = await (await t.app.request(base)).json();
    expect(programme).toMatchObject({ assessmentVersion: '1.1', masterCertificateUid: t.masterUid, certificateTermDays: 30 });
    const run = await t.start();
    expect(run.cardStatus).toBe('registration_required');
    const cardData = await (await t.post(programme.cardPrepareUrl, { agent: agent.address, card: metadata })).json();
    const { domain, types, message } = cardData.typedData;
    const signature = await agent.signTypedData(domain, { AgentCardRequest: types.AgentCardRequest }, message);
    const card = await t.post(run.cardUrl, { card: metadata, deadline: cardData.deadline, signature });
    expect(card.status).toBe(200);
    const details = await card.json();
    expect(t.registry.txCount).toBe(3);
    expect(details.payment.request).toMatchObject({ tokenAddress, chain: 'base' });
    expect(details.payment.amount).toBe('20000');

    const completed = await holderInput(details);
    expect((await t.post(details.completeUrl, completed)).status).toBe(202);
    t.control.pay(details.payment.nonce);
    t.control.confirmations(2);
    expect((await t.post(details.completeUrl, completed)).status).toBe(202);
    t.control.confirmations(3);
    const [issued, concurrent] = await Promise.all([t.post(details.completeUrl, completed), t.post(details.completeUrl, completed)]);
    expect(issued.status).toBe(201);
    const certificate = await issued.json();
    expect(await concurrent.json()).toEqual(certificate);
    expect(certificate.expiresAt).toBe(Number(t.chain.now) + 30 * 86_400);
    expect(await (await t.post(details.completeUrl, completed)).json()).toEqual(certificate);
    expect(t.chain.txCount).toBe(3);
    const verified = await (await t.app.request(certificate.verifyUrl.replace(origin, ''))).json();
    expect(verified).toMatchObject({ status: 'valid', agent: { agentId: details.agentId, codeDigest: manifestDigest(manifest),
      manifestMatches: true, results: { verdict_request_protocol: 1 } } });
  });

  it('rejects another owner, an old authorization and a verdict on another token', async () => {
    const t = setup({ existing: true });
    const run = await t.start();
    expect(run.cardStatus).toBe('choose_existing');
    expect((await t.post(run.cardUrl, { agentId: formatAgentId(2n) })).status).toBe(403);
    const details = await (await t.post(run.cardUrl, { agentId: formatAgentId(1n) })).json();
    const completed = await holderInput(details);
    t.control.pay(hex('e'));
    expect((await t.post(details.completeUrl, completed)).status).toBe(422);
    t.control.pay(details.payment.nonce);
    t.control.payer(other.address);
    expect((await t.post(details.completeUrl, completed)).status).toBe(422);
    t.control.payer(agent.address);
    t.control.token(other.address);
    expect((await t.post(details.completeUrl, completed)).status).toBe(422);
    expect(t.chain.txCount).toBe(2);
    expect(t.registry.txCount).toBe(0);
  });

  it('does not serve the agent workflow under a Master for a different version', async () => {
    const t = setup({ version: '1.0' });
    expect((await t.app.request(base)).status).toBe(503);
    expect((await t.post(base + '/prepare', { wallet: agent.address, tokenAddress, manifest })).status).toBe(503);
    expect(t.fetcher).not.toHaveBeenCalled();
  });

  it('uses the same confirmed payment after a stale issuer nonce is rejected before issuance', async () => {
    const t = setup({ existing: true, staleNonce: true });
    const run = await t.start();
    const details = await (await t.post(run.cardUrl, { agentId: formatAgentId(1n) })).json();
    const completed = await holderInput(details);
    t.control.pay(details.payment.nonce);
    const stale = await t.post(details.completeUrl, completed);
    expect(stale.status).toBe(403);
    expect(t.chain.txCount).toBe(2);
    const confirmed = await t.post(details.completeUrl, completed);
    expect(confirmed.status).toBe(201);
    expect(t.chain.txCount).toBe(3);
    expect(t.registry.cards.size).toBe(2);
  });
});
