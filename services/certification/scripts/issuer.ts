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
import { profileError, signManifestProfile } from '../src/manifest-profile.js';
import { issuerSigner } from './common.js';

const [cmd, arg, kind, ttl] = process.argv.slice(2);
const api = process.env.API_URL || 'http://localhost:3000';

async function send(method: string, path: string, body: unknown) {
  const response = await fetch(api + path, {
    method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });
  console.log(response.status, JSON.stringify(await response.json(), null, 2));
  process.exitCode = response.ok ? 0 : 1;
}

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

if (cmd === 'agent-submit') {
  await send('POST', '/agent-certificates', JSON.parse(readFileSync(arg, 'utf8')));
  process.exit();
}

const wallet = new Wallet(requireEnv('ISSUER_PRIVATE_KEY'));
let path: string;
let body: unknown;
let method = 'POST';
const ctx = issuerSigner(wallet);
if (cmd === 'profile') {
  const profile = JSON.parse(readFileSync(kind, 'utf8'));
  const error = profileError(profile);
  if (error) throw new Error(error);
  method = 'PUT';
  path = `/master-certificates/${arg}/manifest-profile`;
  body = { profile, signature: await signManifestProfile(wallet, arg, profile) };
} else if (cmd === 'master') {
  [path, body] = ['/master-certificates', await signMaster(await ctx(), JSON.parse(readFileSync(arg, 'utf8')))];
} else if (cmd === 'agent' || cmd === 'agent-sign') {
  const fields = JSON.parse(readFileSync(arg, 'utf8'));
  path = '/agent-certificates';
  body = await signAgent(await ctx(), fields);
  if (cmd === 'agent-sign') {
    console.log(JSON.stringify(body, null, 2));
    process.exit(0);
  }
} else if (cmd === 'revoke' && (kind === 'master' || kind === 'agent')) {
  const context = await ctx();
  [path, body] = ['/revocations', await signRevocation(context, context.schemaUids[kind], arg)];
} else {
  console.error('usage: issuer master|agent|agent-sign|agent-submit <file> | profile <master-uid> <file> | revoke <uid> master|agent | consent <file> <issuer>');
  process.exit(2);
}

await send(method, path, body);
