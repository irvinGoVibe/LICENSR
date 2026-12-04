// Issuer script: signs Master Certificate / Agent Certificate / revocation with the issuer key (EIP-712)
// and calls the API. The key stays with the issuer; the service only receives the signature.
//
// Usage (env: ISSUER_PRIVATE_KEY, API_URL, RPC_URL, EAS_ADDRESS, SCHEMA_UID_*):
//   npm run issuer -- master <fields.json>   — MasterFields: accreditationUid, assessmentId, assessmentVersion, assessmentHash, scope, criteria, expiresAt
//   npm run issuer -- agent  <fields.json>   — AgentFields: masterCertificateUid, report, agentId, manifest, presentationKey, results, expiresAt,
//                                              plus holderSignature and holderDeadline from the holder (see `consent`)
//   npm run issuer -- revoke <uid> master|agent
// Holder side (env: HOLDER_PRIVATE_KEY = presentation key; no API call, prints the consent fields):
//   npm run issuer -- consent <fields.json> <issuerAddress> [ttlSeconds]
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { Wallet } from 'ethers';
import { requireEnv } from '../src/config.js';
import { signHolderConsent } from '../src/consent.js';
import { signAgent, signMaster, signRevocation } from '../src/issuer.js';
import { manifestDigest } from '../src/manifest.js';
import { issuerSigner } from './common.js';

const [cmd, arg, kind, ttl] = process.argv.slice(2);

if (cmd === 'consent') {
  const f = JSON.parse(readFileSync(arg, 'utf8'));
  const holder = new Wallet(requireEnv('HOLDER_PRIVATE_KEY'));
  const consent = await signHolderConsent(holder, {
    masterCertificateUid: f.masterCertificateUid,
    agentId: f.agentId,
    codeDigest: manifestDigest(f.manifest),
    issuer: kind,
    deadline: Math.floor(Date.now() / 1000) + Number(ttl || 3600),
  });
  console.log(JSON.stringify(consent, null, 2));
  process.exit(0);
}

const wallet = new Wallet(requireEnv('ISSUER_PRIVATE_KEY'));
const ctx = await issuerSigner(wallet)();
const api = process.env.API_URL || 'http://localhost:3000';

let path: string;
let body: unknown;
if (cmd === 'master') [path, body] = ['/master-certificates', await signMaster(ctx, JSON.parse(readFileSync(arg, 'utf8')))];
else if (cmd === 'agent') [path, body] = ['/agent-certificates', await signAgent(ctx, JSON.parse(readFileSync(arg, 'utf8')))];
else if (cmd === 'revoke' && (kind === 'master' || kind === 'agent'))
  [path, body] = ['/revocations', await signRevocation(ctx, ctx.schemaUids[kind], arg)];
else {
  console.error('usage: issuer master <file> | agent <file> | revoke <uid> master|agent | consent <file> <issuer>');
  process.exit(2);
}

console.log(`issuer ${wallet.address} → POST ${path}`);
const res = await fetch(api + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
console.log(res.status, JSON.stringify(await res.json(), null, 2));
process.exit(res.ok ? 0 : 1);
