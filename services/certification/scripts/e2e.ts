// End-to-end scenario on Base mainnet (real ETH, permanent records) for STORY-0001, STORY-0002 and STORY-0006.
// Runs the service in-process against real EAS and ERC-8004; prints UIDs and statuses per AC.
// Needs .env with LICENSR_PRIVATE_KEY (with ETH on Base), ADMIN_TOKEN, SCHEMA_UID_*.
// ISSUER_PRIVATE_KEY is optional (random key if empty; the issuer needs no ETH).
// Usage: npm run e2e
import 'dotenv/config';
import { Contract, JsonRpcProvider, Wallet, hexlify, randomBytes } from 'ethers';
import { createApp } from '../src/api.js';
import { loadConfig, requireEnv } from '../src/config.js';
import { createEasChain } from '../src/eas.js';
import { signHolderConsent } from '../src/consent.js';
import { signAgent, signMaster, signRevocation } from '../src/issuer.js';
import { digestManifestText, manifestDigest, type Manifest } from '../src/manifest.js';
import { blobStore } from '../src/manifest-store.js';
import { agentAttestParams, type AgentFields, type MasterFields } from '../src/requests.js';
import { issuerSigner } from './common.js';
import { CERTIFICATION_TAG, REPUTATION_ABI, REPUTATION_REGISTRY, createAgentRegistry, signAgentCard } from '../src/erc8004.js';
import { readCardMetadata } from '../src/card-metadata.js';

const config = loadConfig();
const chain = createEasChain({
  rpcUrl: config.rpcUrl, easAddress: config.easAddress, privateKey: config.licensrPrivateKey,
  chainId: config.chainId, builderCode: config.builderCode,
});
const agentRegistry = createAgentRegistry(config);
if (!agentRegistry) throw new Error('e2e runs on Base mainnet: set CHAIN_ID=8453 (ERC-8004 is mainnet-only)');
const app = createApp({
  config, chain, agentRegistry,
  manifestStores: {
    private: blobStore('private', requireEnv('PRIVATE_MANIFEST_READ_WRITE_TOKEN')),
    public: blobStore('public', requireEnv('BLOB_READ_WRITE_TOKEN')),
  },
});
const reputation = new Contract(REPUTATION_REGISTRY, REPUTATION_ABI, new JsonRpcProvider(config.rpcUrl));
const issuer = process.env.ISSUER_PRIVATE_KEY ? new Wallet(process.env.ISSUER_PRIVATE_KEY) : Wallet.createRandom();
const stranger = Wallet.createRandom();
const holder = Wallet.createRandom();
const sign = issuerSigner(issuer);
const signStranger = issuerSigner(stranger);
const uids = config.schemaUids;
const h = (c: string) => '0x' + c.repeat(64);
const now = () => Math.floor(Date.now() / 1000);

const results: { ac: string; result: 'pass' | 'fail'; evidence: string }[] = [];
function check(ac: string, ok: boolean, evidence: string) {
  results.push({ ac, result: ok ? 'pass' : 'fail', evidence });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${ac}: ${evidence}`);
}

async function call(method: string, path: string, body?: unknown, admin = false) {
  const res = await app.request(path, {
    method,
    headers: { 'content-type': 'application/json', ...(admin ? { authorization: `Bearer ${config.adminToken}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json();
  console.log(`  ${method} ${path} → ${res.status} ${JSON.stringify(json)}`);
  return { status: res.status, json };
}

console.log(`Licensr ${config.licensrAddress}, issuer ${issuer.address}`);
const registered = await call('POST', '/agent-cards', await signAgentCard(holder, {
  name: 'Licensr E2E agent', description: 'Agent used by the Licensr certification E2E checks.',
  services: [{ name: 'web', endpoint: config.publicUrl }],
}, now() + 3600));
if (registered.status !== 201) {
  check('STORY-0006/ac-card-issued', false, JSON.stringify(registered.json));
  process.exit(1);
}
const { agentId } = registered.json as { agentId: string };
const tokenId = BigInt(registered.json.tokenId);
const agentPath = `/agents/8453/${tokenId}`;
const owner = await agentRegistry.ownerOf(tokenId);
const card = await readCardMetadata(await agentRegistry.tokenURI(tokenId));
check('STORY-0006/ac-card-issued', owner === holder.address &&
  card?.type === 'https://eips.ethereum.org/EIPS/eip-8004#registration-v1' &&
  Array.isArray(card.registrations) && card.registrations.some((r) => String(r.agentId) === tokenId.toString()) &&
  Array.isArray(card.services) && card.services.some((s) => s.name === 'Licensr' && s.endpoint.endsWith(agentPath)),
  `${agentId} owner ${owner}; scanner https://8004scan.io/agents/base/${tokenId}`);

const initialProfile = await call('GET', agentPath);
async function feedback(uid: string) {
  return reputation.readAllFeedback(tokenId, [config.licensrAddress], CERTIFICATION_TAG, uid, true);
}

const manifest: Manifest = {
  model: { provider: 'anthropic', snapshot: 'e2e-model-snapshot' }, systemPromptHash: h('1'), tools: [{ name: 'e2e-tool', version: '1.0' }],
  knowledge: [], orchestrationHash: hexlify(randomBytes(32)), config: {}, permissions: [],
};
const digest = manifestDigest(manifest);
const report = (outcome: string) => ({ assessmentId: 'e2e-assessment', assessmentVersion: '1.0', agentId, codeDigest: digest, outcome, results: { quality: 8 } });
const masterFields = (accreditationUid: string, expiresAt = 0): MasterFields => ({
  accreditationUid, assessmentId: 'e2e-assessment', assessmentVersion: '1.0', assessmentHash: h('9'), scope: 'e2e-scope-A', criteria: [{ key: 'quality', min: 5, max: 10 }], expiresAt,
});
const agentFields = (masterCertificateUid: string, outcome = 'passed', expiresAt = 0): AgentFields => ({
  masterCertificateUid, report: report(outcome), agentId, manifest, presentationKey: holder.address, results: { quality: 8 }, expiresAt,
});

/** Issuer-signed agent request plus holder consent (signed by `consentBy`, the holder by default). */
async function agentBody(f: AgentFields, consentBy = holder) {
  const consent = await signHolderConsent(consentBy, {
    masterCertificateUid: f.masterCertificateUid, agentId: f.agentId, codeDigest: digest, issuer: issuer.address, deadline: now() + 3600,
  });
  return { ...(await signAgent(await sign(), f)), ...consent };
}

async function issueAgent(f: AgentFields) {
  const body = await agentBody(f);
  for (let attempt = 0; attempt < 5; attempt++) {
    const issued = await call('POST', '/agent-certificates', body);
    if (issued.status === 201 && issued.json.manifestPublication === 'published') return issued.json;
    if (issued.status !== 202 && issued.status !== 201)
      throw new Error(`Agent issuance returned ${issued.status}`);
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  throw new Error('Agent issuance or manifest publication remained pending');
}

async function chainOf(expiresAt = 0) {
  const acc = await call('POST', '/accreditations', { issuer: issuer.address, methodologyId: 'e2e-methodology', scope: 'e2e-scope-A', expiresAt }, true);
  const master = await call('POST', '/master-certificates', await signMaster(await sign(), masterFields(acc.json.uid, expiresAt)));
  const agent = await issueAgent(agentFields(master.json.uid, 'passed', expiresAt));
  return { accUid: acc.json.uid as string, masterUid: master.json.uid as string, agentUid: agent.uid as string, reputationTxHash: agent.reputationTxHash };
}

const manifestRoute = `/manifests/${digest}`;
const beforeIssue = await app.request(manifestRoute);
if (beforeIssue.status !== 404) throw new Error(`Expected an unused digest, got ${beforeIssue.status}`);

// Expiring chain first, so the wait overlaps with the rest of the scenario.
const expiring = await chainOf(now() + 60);

const main = await chainOf();
const issuedFeedback = await feedback(main.agentUid);
check('STORY-0006/ac-reputation-on-issue', Boolean(main.reputationTxHash) &&
  issuedFeedback.clients[0] === config.licensrAddress && issuedFeedback[2][0] === 100n &&
  issuedFeedback.tag1s[0] === CERTIFICATION_TAG && issuedFeedback.tag2s[0] === main.agentUid &&
  issuedFeedback.revokedStatuses[0] === false, `feedback tx ${main.reputationTxHash}`);
let v = await call('GET', `/certificates/${main.agentUid}/verify`);
check('ac-full-chain-valid', v.json.status === 'valid', `agent ${main.agentUid} → ${v.json.status}`);
check('STORY-0002/ac-digest-from-manifest', v.json.agent.codeDigest === digest, `codeDigest ${v.json.agent.codeDigest}, manifestDigest ${digest}`);
check('STORY-0002/ac-holder-consent', v.json.agent.presentationKey === holder.address, `recipient ${v.json.agent.presentationKey}, holder ${holder.address}`);
const publicManifest = await app.request(manifestRoute);
check('STORY-0005/ac-manifest-stored', publicManifest.status === 200 && digestManifestText(await publicManifest.text()) === digest, `public manifest ${digest}: ${publicManifest.status}`);
check('STORY-0005/ac-verify-returns-manifest', v.json.agent.manifestMatches === true, `certificate ${main.agentUid}, matches=${v.json.agent.manifestMatches}`);

const foreignKey = await call('POST', '/agent-certificates', await agentBody(agentFields(main.masterUid), stranger));
check(
  'STORY-0002/ac-foreign-key',
  foreignKey.status === 403 && foreignKey.json.error?.code === 'holder_consent_invalid',
  `consent by ${stranger.address} for key ${holder.address} → ${foreignKey.status}`,
);

// The EAS indexer lags behind the chain; poll for up to a minute.
let listed: string[] = [];
for (let i = 0; i < 12 && !listed.includes(main.agentUid); i++) {
  if (i) await new Promise((r) => setTimeout(r, 5000));
  const l = await call('GET', `/holders/${holder.address}/certificates`);
  listed = l.status === 200 ? l.json.certificates.map((c: { uid: string }) => c.uid) : [];
}
const empty = await call('GET', `/holders/${stranger.address}/certificates`);
const certifiedProfile = await call('GET', agentPath);
check(
  'STORY-0002/ac-holder-lookup',
  listed.includes(main.agentUid) && empty.status === 200 && empty.json.certificates.length === 0,
  `holder → ${listed.length} UIDs incl. ${main.agentUid}; empty key → ${empty.json.certificates?.length}`,
);

v = await call('GET', `/certificates/${main.agentUid}/verify?scope=e2e-scope-B`);
check('ac-wrong-scope', v.json.status === 'out_of_scope', `scope=B → ${v.json.status}`);

const failed = await call('POST', '/agent-certificates', await agentBody(agentFields(main.masterUid, 'failed')));
check('ac-not-passed', failed.status === 422 && failed.json.error?.code === 'report_not_passed' && !failed.json.uid, `failed → ${failed.status}`);

const foreign = await chain.attest(agentAttestParams(agentFields(main.masterUid), uids));
v = await call('GET', `/certificates/${foreign.uid}/verify`);
check('ac-foreign-signer', v.json.status === 'invalid_chain', `Licensr-signed agent ${foreign.uid} → ${v.json.status}`);

const unaccredited = await call('POST', '/master-certificates', await signMaster(await signStranger(), masterFields(main.accUid)));

const revocation = await call('POST', '/revocations', await signRevocation(await sign(), uids.agent, main.agentUid));
const revokedFeedback = await feedback(main.agentUid);
check('STORY-0006/ac-reputation-on-revoke', Boolean(revocation.json.reputationTxHash) &&
  revokedFeedback.feedbackIndexes[0] === issuedFeedback.feedbackIndexes[0] &&
  revokedFeedback.revokedStatuses[0] === true, `revocation feedback tx ${revocation.json.reputationTxHash}`);
v = await call('GET', `/certificates/${main.agentUid}/verify`);
check('ac-revoked-agent', v.json.status === 'revoked' && v.json.failedLink === 'agent', `${v.json.status}/${v.json.failedLink}`);

const exp = await chain.getAttestation(expiring.accUid);
const sleepS = Math.max(0, Number(exp!.expirationTime) - now() + 5);
if (sleepS) {
  console.log(`waiting ${sleepS}s for expiry…`);
  await new Promise((r) => setTimeout(r, sleepS * 1000));
}
v = await call('GET', `/certificates/${expiring.agentUid}/verify`);
check('ac-expired', v.json.status === 'expired', `${v.json.status}/${v.json.failedLink}`);

const revokedProfile = await call('GET', agentPath);
check('STORY-0006/ac-agent-page-levels', initialProfile.json.level === 'self_declared' &&
  certifiedProfile.json.level === 'certified' && revokedProfile.json.level === 'self_declared' &&
  revokedProfile.json.certificates.some((c: { uid: string; status: string }) => c.uid === main.agentUid && c.status === 'revoked'),
  `${initialProfile.json.level} → ${certifiedProfile.json.level} → ${revokedProfile.json.level}`);

const second = await issueAgent(agentFields(main.masterUid));
await call('POST', `/accreditations/${main.accUid}/revoke`, {}, true);
v = await call('GET', `/certificates/${second.uid}/verify`);
check('ac-revoked-chain', v.json.status === 'revoked' && v.json.failedLink === 'accreditation', `${v.json.status}/${v.json.failedLink}`);

const revokedAcc = await call('POST', '/master-certificates', await signMaster(await sign(), masterFields(main.accUid)));
check(
  'ac-no-accreditation',
  unaccredited.status === 403 && revokedAcc.status >= 400 && !revokedAcc.json.uid,
  `non-accredited → ${unaccredited.status}, revoked accreditation → ${revokedAcc.status}`,
);

console.log('\nSummary:');
console.table(results);
process.exit(results.every((r) => r.result === 'pass') ? 0 : 1);
