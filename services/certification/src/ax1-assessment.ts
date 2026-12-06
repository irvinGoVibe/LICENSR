import { randomBytes, randomUUID } from 'node:crypto';
import { getAddress, isAddress, Signature, verifyTypedData } from 'ethers';
import type { Hono, Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { ApiError } from './api.js';
import { ax1AgentProgramme } from './assessment-programmes.js';
import { ax1Payment, type Ax1PaymentResult, type Ax1Proof } from './ax1-payment.js';
import { BASE } from './config.js';
import { holderConsentSigner, HOLDER_CONSENT_DOMAIN, HOLDER_CONSENT_TYPES } from './consent.js';
import { agentCardError, agentCardSigner, formatAgentId, parseAgentId, type AgentCard, type AgentRegistry } from './erc8004.js';
import { manifestDigest, type Manifest } from './manifest.js';
import type { ObjectStore } from './manifest-store.js';
import { canonicalJson, reportHash } from './schemas.js';
import type { AgentFields } from './requests.js';

const basePath = '/agent-assessments/ax1';
const bytes32 = /^0x[0-9a-f]{64}$/i;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const ax1CertificateTermSeconds = 30 * 86_400;
const attemptSeconds = 3600;
const startTypes = {
  StartAssessment: [
    { name: 'wallet', type: 'address' },
    { name: 'masterCertificateUid', type: 'bytes32' },
    { name: 'tokenAddress', type: 'address' },
    { name: 'codeDigest', type: 'bytes32' },
    { name: 'attemptId', type: 'bytes32' },
    { name: 'deadline', type: 'uint64' },
  ],
};
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export interface Ax1Assessment {
  masterUid: string;
  issuer: string;
  payment: (proof: Ax1Proof) => Promise<Ax1PaymentResult>;
  sign: (fields: AgentFields) => Promise<{ issuer: string; deadline: number; signature: { v: number; r: string; s: string } }>;
}
interface RouteDeps {
  assessment: Ax1Assessment;
  publicUrl: string;
  store: ObjectStore;
  registry: AgentRegistry;
  now(): number;
  checkMaster(reserveSeconds?: number): Promise<string>;
  checkManifest(value: unknown): Promise<Manifest>;
}
interface Start {
  wallet: string;
  masterCertificateUid: string;
  tokenAddress: string;
  codeDigest: string;
  attemptId: string;
  deadline: number;
}
type Attempt = Start & { manifest: Manifest; expiresAt: number };
type Card = { agentId: string; paymentNonce: string };
type RequestBody = Record<string, unknown>;

function invalid(message: string): never { throw new ApiError(400, 'invalid_request', message); }
async function fields(c: Context): Promise<RequestBody> {
  const body: unknown = await c.req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalid('Send a JSON object.');
  return body as RequestBody;
}
function address(value: unknown, name: string) {
  if (typeof value !== 'string' || !isAddress(value)) invalid(`Invalid ${name}.`);
  return getAddress(value);
}
function hex32(value: unknown, name: string) {
  if (typeof value !== 'string' || !bytes32.test(value)) invalid(`Invalid ${name}.`);
  return value.toLowerCase();
}
function seconds(value: unknown, name: string) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) invalid(`Invalid ${name}.`);
  return value;
}
function parts(value: unknown) {
  if (typeof value !== 'string' || !/^0x[0-9a-f]{130}$/i.test(value)) invalid('Send a 65-byte wallet signature.');
  try {
    const signature = Signature.from(value);
    return { v: signature.v, r: signature.r, s: signature.s };
  } catch { return invalid('Invalid wallet signature.'); }
}

export function mountAx1Assessment(app: Hono, deps: RouteDeps) {
  const { assessment, publicUrl, store, registry, now } = deps;
  const domain = { name: 'Licensr Agent Assessment', version: '1', chainId: Number(BASE.chainId), salt: reportHash(publicUrl) };
  const path = (id: string, suffix: string) => `agent-assessments/ax1/${id}/${suffix}.json`;
  const json = async <T>(key: string) => {
    const text = await store.read(key);
    return text === null ? null : JSON.parse(text) as T;
  };
  const put = async <T>(key: string, data: T) => JSON.parse(await store.create(key, canonicalJson(data))) as T;
  const url = (part: string) => publicUrl + basePath + part;
  const request = (route: string, body: unknown) => app.request(route, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
  });

  async function load(c: Context) {
    const id = hex32(c.req.param('attemptId'), 'attemptId');
    const attempt = await json<Attempt>(path(id, 'start'));
    if (!attempt || attempt.masterCertificateUid !== assessment.masterUid)
      throw new ApiError(404, 'attempt_not_found', 'Assessment attempt not found.');
    return attempt;
  }

  function active(attempt: Attempt) {
    if (attempt.expiresAt < now()) throw new ApiError(409, 'attempt_expired', 'The assessment attempt has expired.');
  }

  async function link(attempt: Attempt, agentId: string): Promise<Card> {
    const tokenId = parseAgentId(agentId);
    if (tokenId === null) invalid('Send a Base ERC-8004 agentId.');
    const owner = await registry.ownerOf(tokenId);
    if (!owner || !same(owner, attempt.wallet))
      throw new ApiError(403, 'card_owner_mismatch', 'The assessment wallet must own this ERC-8004 card.');
    const card = await put(path(attempt.attemptId, 'card'), {
      agentId: formatAgentId(tokenId), paymentNonce: '0x' + randomBytes(32).toString('hex'),
    });
    if (parseAgentId(card.agentId) !== tokenId) throw new ApiError(409, 'card_locked', 'This attempt already uses a different card.');
    return card;
  }

  function payment(attempt: Attempt, card: Card) {
    return {
      agentId: card.agentId,
      payment: { ...ax1Payment, nonce: card.paymentNonce,
        request: { requestKey: attempt.attemptId, tokenAddress: attempt.tokenAddress, chain: 'base' } },
      holderConsent: {
        domain: { ...HOLDER_CONSENT_DOMAIN, chainId: Number(BASE.chainId) }, types: HOLDER_CONSENT_TYPES, primaryType: 'HolderConsent',
        message: { masterCertificateUid: assessment.masterUid, agentId: card.agentId, codeDigest: attempt.codeDigest,
          issuer: assessment.issuer, publishManifest: true, deadline: Math.min(now() + 900, attempt.expiresAt) },
      },
      completeUrl: url('/' + attempt.attemptId + '/complete'),
    };
  }

  app.use(basePath + '*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.use(basePath + '*', bodyLimit({ maxSize: 75_000, onError: () => {
    throw new ApiError(413, 'body_too_large', 'Assessment request exceeds 75 KB.');
  } }));
  app.get(basePath, async (c) => {
    const accreditationUid = await deps.checkMaster(attemptSeconds);
    return c.json({
      ...ax1AgentProgramme, masterCertificateUid: assessment.masterUid, issuer: assessment.issuer,
      accreditationUid, certificateTermDays: 30, prepareUrl: url('/prepare'), startUrl: url('/start'),
      cardPrepareUrl: publicUrl + '/agent-cards/prepare', payment: ax1Payment,
      manifestProfileUrl: publicUrl + '/master-certificates/' + assessment.masterUid + '/manifest-profile',
    });
  });
  app.post(basePath + '/prepare', async (c) => {
    await deps.checkMaster(attemptSeconds);
    const body = await fields(c);
    const manifest = await deps.checkManifest(body.manifest);
    const message: Start = {
      wallet: address(body.wallet, 'wallet'), tokenAddress: address(body.tokenAddress, 'tokenAddress'),
      codeDigest: manifestDigest(manifest), masterCertificateUid: assessment.masterUid,
      attemptId: '0x' + randomBytes(32).toString('hex'), deadline: now() + 300,
    };
    return c.json({ typedData: { domain, types: startTypes, primaryType: 'StartAssessment', message } });
  });
  app.post(basePath + '/start', async (c) => {
    await deps.checkMaster(attemptSeconds);
    const body = await fields(c);
    const manifest = await deps.checkManifest(body.manifest);
    const message: Start = {
      wallet: address(body.wallet, 'wallet'), tokenAddress: address(body.tokenAddress, 'tokenAddress'),
      codeDigest: manifestDigest(manifest), masterCertificateUid: assessment.masterUid,
      attemptId: hex32(body.attemptId, 'attemptId'), deadline: seconds(body.deadline, 'deadline'),
    };
    try {
      if (!same(verifyTypedData(domain, startTypes, message, parts(body.signature)), message.wallet)) throw Error();
    } catch { throw new ApiError(403, 'invalid_signature', 'The assessment wallet must sign the start request.'); }
    const key = path(message.attemptId, 'start');
    if (message.deadline > now() + 300) invalid('Invalid start deadline.');
    const previous = await json<Attempt>(key);
    if (!previous && message.deadline < now()) throw new ApiError(409, 'start_expired', 'Prepare another attempt.');
    const attempt = previous ?? await put<Attempt>(key, { ...message, manifest, expiresAt: now() + attemptSeconds });
    if (Object.keys(message).some(name => message[name as keyof Start] !== attempt[name as keyof Start]))
      throw new ApiError(409, 'attempt_conflict', 'This attempt is already assigned.');
    active(attempt);
    const card = await json<Card>(path(attempt.attemptId, 'card'));
    const cardUrl = url('/' + attempt.attemptId + '/card');
    if (card) return c.json({ attemptId: attempt.attemptId, cardUrl, ...payment(attempt, card) });
    return c.json({ attemptId: attempt.attemptId, expiresAt: attempt.expiresAt, cardUrl,
      cardStatus: await registry.balanceOf(attempt.wallet) > 0n ? 'choose_existing' : 'registration_required' });
  });
  app.post(basePath + '/:attemptId/card', async (c) => {
    const attempt = await load(c);
    active(attempt);
    await deps.checkMaster(Math.max(0, attempt.expiresAt - now()));
    const body = await fields(c);
    if (typeof body.agentId === 'string') return c.json(payment(attempt, await link(attempt, body.agentId)));
    const linked = await json<Card>(path(attempt.attemptId, 'card'));
    if (linked) return c.json(payment(attempt, await link(attempt, linked.agentId)));

    const card = body.card as AgentCard;
    const problem = agentCardError(card);
    if (problem) invalid(problem);
    const deadline = seconds(body.deadline, 'deadline');
    const signature = parts(body.signature);
    const signer = agentCardSigner(attempt.wallet, card, deadline, signature);
    if (!signer || !same(signer, attempt.wallet) || deadline < now())
      throw new ApiError(403, 'invalid_signature', 'The assessment wallet must sign a live card request.');
    if (await registry.balanceOf(attempt.wallet) > 0n)
      throw new ApiError(409, 'card_exists', 'Send your existing Base ERC-8004 agentId.');
    const lock = `agent-assessments/ax1/card-requests/${attempt.wallet.toLowerCase()}.json`;
    const claimId = randomUUID();
    if ((await put(lock, { claimId })).claimId !== claimId)
      throw new ApiError(409, 'card_pending', 'A card registration is already recorded for this wallet. If confirmed, send its agentId.');
    const issued = await request('/agent-cards', { agent: attempt.wallet, card, deadline, signature });
    if (!issued.ok) return issued;
    const registration = await issued.json() as { agentId: string };
    return c.json(payment(attempt, await link(attempt, registration.agentId)));
  });

  async function sendCertificate(payload: RequestBody) {
    const issued = await request('/agent-certificates', payload);
    if (issued.status !== 201) return issued;
    const certificate = await issued.json() as { uid: string };
    return Response.json({ ...certificate, expiresAt: payload.expiresAt,
      verifyUrl: publicUrl + '/certificates/' + certificate.uid + '/verify' }, {
      status: issued.status, headers: { 'Cache-Control': 'no-store' },
    });
  }

  app.post(basePath + '/:attemptId/complete', async (c) => {
    const attempt = await load(c);
    let generation = 0;
    // The certificate API rejects a stale issuer nonce before it records a transaction.
    // Keep each signed request immutable so concurrent completions cannot replace it after an uncertain result.
    for (; generation < 10; generation++) {
      const previous = await json<RequestBody>(path(attempt.attemptId, `certificate-${generation}`));
      if (!previous) break;
      const response = await sendCertificate(previous);
      const failure = response.status === 403 ? await response.clone().json().catch(() => null) : null;
      if (!['invalid_signature', 'holder_consent_invalid'].includes(failure?.error?.code)) return response;
    }
    if (generation === 10)
      throw new ApiError(503, 'issuer_unavailable', 'The issuer needs to reconcile this certificate. Keep the AX1 operationId.');
    const issuePath = path(attempt.attemptId, `certificate-${generation}`);
    active(attempt);
    await deps.checkMaster();
    const card = await json<Card>(path(attempt.attemptId, 'card'));
    if (!card) throw new ApiError(409, 'card_required', 'Verify or register an ERC-8004 card first.');
    await link(attempt, card.agentId);
    const body = await fields(c);
    if (typeof body.operationId !== 'string' || !uuid.test(body.operationId)) invalid('Send the AX1 operationId.');
    const deadline = seconds(body.holderDeadline, 'holderDeadline');
    const holderSignature = parts(body.holderSignature);
    const signer = holderConsentSigner({ masterCertificateUid: assessment.masterUid, agentId: card.agentId,
      codeDigest: attempt.codeDigest, issuer: assessment.issuer, deadline }, holderSignature);
    if (!signer || !same(signer, attempt.wallet) || deadline < now() || deadline > attempt.expiresAt)
      throw new ApiError(403, 'invalid_holder_consent', 'The card owner must sign consent for this certificate and manifest.');
    const proof = { operationId: body.operationId.toLowerCase(), wallet: attempt.wallet, tokenAddress: attempt.tokenAddress,
      nonce: card.paymentNonce };
    const evidence = await assessment.payment(proof).catch(() => {
      throw new ApiError(502, 'payment_unavailable', 'AX1 or Base could not be checked. Retry this operation without paying again.');
    });
    if (evidence.status === 'pending') return c.json({ status: 'payment_pending', operationId: proof.operationId }, 202);
    if (evidence.status !== 'paid') throw new ApiError(422, 'payment_invalid', 'The verdict and Base payment do not match this attempt.');
    const results = { verdict_request_protocol: 1 };
    const report = {
      assessmentId: ax1AgentProgramme.assessmentId, assessmentVersion: ax1AgentProgramme.assessmentVersion,
      masterCertificateUid: assessment.masterUid, agentId: card.agentId, codeDigest: attempt.codeDigest, outcome: 'passed', results,
      evidence: { ...proof, ...evidence },
    };
    const certificateFields = { masterCertificateUid: assessment.masterUid, agentId: card.agentId, presentationKey: attempt.wallet,
      manifest: attempt.manifest, report, results, expiresAt: now() + ax1CertificateTermSeconds };
    const signed = await assessment.sign(certificateFields).catch(() => {
      throw new ApiError(502, 'issuer_unavailable', 'The AX1 signer is unavailable. Retry completion without paying again.');
    });
    return sendCertificate(await put<RequestBody>(issuePath, { ...certificateFields, ...signed, holderSignature, holderDeadline: deadline }));
  });
}
