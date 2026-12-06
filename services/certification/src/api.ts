import type { Signature } from '@ethereum-attestation-service/eas-sdk';
import { randomUUID } from 'node:crypto';
import { ZERO_BYTES32 } from './sdk.js';
import { Hono, type Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { BASE, DEFAULT_PUBLIC_URL, type AppConfig } from './config.js';
import { ChainError, type Attestation, type Chain } from './eas.js';
import {
  agentAttestParams,
  attestMessage,
  masterAttestParams,
  revokeMessage,
  verifyAttestSignature,
  verifyRevokeSignature,
  type AgentFields,
  type MasterFields,
  type Report,
} from './requests.js';
import {
  canonicalJson,
  criteriaError,
  decodeAccreditation,
  decodeAgent,
  decodeMaster,
  encodeAccreditation,
  parseJson,
  reportHash,
  resultsError,
  type Criterion,
  type Results,
} from './schemas.js';
import { eq, verifyChain, type ChainLinks } from './verify.js';
import { assessmentProgramme, ax1AgentProgramme } from './assessment-programmes.js';
import { ax1CertificateTermSeconds, mountAx1Assessment, type Ax1Assessment } from './ax1-assessment.js';
import { holderConsentSigner } from './consent.js';
import {
  easGraphqlIndexer, easIssuerIndexer, easMasterCertificateIndexer, easTransactionLookup, IndexerError,
  type HolderIndexer, type IssuerIndexer, type MasterCertificateIndexer,
} from './holders.js';
import { digestManifestText, manifestText, type Manifest } from './manifest.js';
import {
  DEFAULT_MANIFEST_PROFILE, MANIFEST_GENERATOR, manifestProfileError, manifestProfileSigner,
  profileError, profilePath, type ManifestProfile,
} from './manifest-profile.js';
import { manifestPublication } from './manifest-publication.js';
import { ManifestStoreError, publishedManifestPath, type ManifestStores } from './manifest-store.js';
import { mountReceiptRoutes, ReceiptStoreUnavailable, type ReceiptService } from './receipt-service.js';
import {
  agentNameKeys, ensKeys, EnsNameTaken, EnsUnavailable, normalizeSubname, RESERVED_AGENT_LABELS, type EnsNames, type NameRecords,
} from './ens.js';
import { verifyPage } from './verify-page.js';
import {
  agentCardError, agentCardSigner, agentCardTypedData, agentCardURI, formatAgentId, parseAgentId, parseTokenId, type AgentCard, type AgentRegistry,
} from './erc8004.js';
import { readCardMetadata } from './card-metadata.js';
import { reportError } from './report.js';
import {
  gradeReassessment, isReassessmentProgram, reassessmentId, reassessmentSignature, reassessmentStore,
} from './reassessment.js';

// API v0 — internal/wiki/architecture/contracts/certification-api.md

export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const bad = (message: string) => new ApiError(400, 'invalid_request', message);

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;

type Body = Record<string, unknown>;

function str(b: Body, k: string): string {
  const v = b[k];
  if (typeof v !== 'string' || v === '') throw bad(`${k} must be a non-empty string`);
  return v;
}
function addr(b: Body, k: string): string {
  const v = str(b, k);
  if (!ADDRESS.test(v)) throw bad(`${k} must be a 0x address`);
  return v;
}
function b32(b: Body, k: string): string {
  const v = str(b, k);
  if (!BYTES32.test(v)) throw bad(`${k} must be bytes32 hex`);
  return v.toLowerCase();
}
function time(b: Body, k: string): number {
  const v = b[k];
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 0) throw bad(`${k} must be Unix seconds (0 = no expiry)`);
  return v;
}
/** ERC-8004 card name → ENS label: "Relay Bot" → "relay-bot". */
export function cardLabel(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 63);
}
function endpointRecords(value: unknown): Record<string, string> {
  if (value === undefined) return {};
  const { protocol, url } = (value ?? {}) as Body;
  if ((protocol !== 'mcp' && protocol !== 'web') || typeof url !== 'string' || url.length > 2048)
    throw bad('endpoint must be { protocol: "mcp" | "web", url: HTTP URL }');
  const parsed = URL.parse(url);
  if (!parsed || !['http:', 'https:'].includes(parsed.protocol) || parsed.username || parsed.password)
    throw bad('endpoint URL must be HTTP(S) without credentials');
  return { [`agent-endpoint[${protocol}]`]: parsed.href };
}
function sig(b: Body, k = 'signature'): Signature {
  const s = b[k] as Body | undefined;
  if (!s || typeof s !== 'object' || typeof s.v !== 'number') throw bad(`${k} must be { v, r, s }`);
  return { v: s.v, r: b32(s, 'r'), s: b32(s, 's') };
}

async function readJson(c: Context): Promise<Body> {
  try {
    const b = await c.req.json();
    if (b && typeof b === 'object' && !Array.isArray(b)) return b as Body;
  } catch {
    /* fallthrough */
  }
  throw bad('body must be a JSON object');
}

export interface AppDeps {
  config: AppConfig;
  chain: Chain;
  /** Current Unix time in seconds; injectable for tests. */
  now?: () => bigint;
  /** Lists agent certificates by presentation key; default — EAS GraphQL indexer of Base. */
  holderIndexer?: HolderIndexer;
  issuerIndexer?: IssuerIndexer;
  masterCertificateIndexer?: MasterCertificateIndexer;
  manifestStores: ManifestStores;
  receipts?: ReceiptService;
  cronSecret?: string;
  ens?: EnsNames;
  agentRegistry?: AgentRegistry;
  certificateTransaction?: (uid: string) => Promise<string | null>;
  ax1Assessment?: Ax1Assessment;
}

export function createApp({
  config,
  chain,
  now = () => BigInt(Math.floor(Date.now() / 1000)),
  holderIndexer = easGraphqlIndexer(config.schemaUids.agent),
  issuerIndexer = easIssuerIndexer([config.schemaUids.master, config.schemaUids.agent]),
  masterCertificateIndexer = easMasterCertificateIndexer(config.schemaUids.agent),
  manifestStores,
  receipts,
  cronSecret,
  ens,
  agentRegistry,
  certificateTransaction = easTransactionLookup(),
  ax1Assessment,
}: AppDeps) {
  const app = new Hono();
  const uids = config.schemaUids;
  const reassessments = reassessmentStore(manifestStores.private);
  const origin = new URL(config.publicUrl ?? DEFAULT_PUBLIC_URL);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password || origin.search || origin.hash)
    throw new Error('PUBLIC_URL must be an HTTP(S) base URL without credentials, query or fragment');
  const publicUrl = origin.href.replace(/\/+$/, '');

  const reservedAgentNames = new Set<string>();
  if (ens) {
    for (const label of RESERVED_AGENT_LABELS) {
      const name = normalizeSubname(`${label}.${ens.parent}`, ens.parent);
      if (!name) throw new Error(`Invalid reserved agent ENS label: ${label}`);
      reservedAgentNames.add(name);
    }
  }

  function checkAgentNameReservation(name: string) {
    if (reservedAgentNames.has(name)) throw new ApiError(409, 'name_reserved', 'This ENS name is reserved');
  }

  // EAS and ERC-8004 use the same sending wallet. Keep multi-transaction operations
  // and their preflight reads together within this process.
  let pendingWrite = Promise.resolve();
  function write<T>(run: () => Promise<T>): Promise<T> {
    const result = pendingWrite.then(run);
    pendingWrite = result.then(() => {}, () => {});
    return result;
  }
  mountReceiptRoutes(app, uids.receiptBatch ? receipts : undefined, cronSecret, write);

  function registry() {
    if (!agentRegistry) throw new ApiError(503, 'registry_unavailable', 'ERC-8004 registry is not configured');
    return agentRegistry;
  }

  function safe<T>(fn: () => T): T | null {
    try {
      return fn();
    } catch {
      return null;
    }
  }

  async function writeReputation(action: () => Promise<string | null>): Promise<string | null> {
    try {
      return await action();
    } catch {
      return null;
    }
  }

  const publication = manifestPublication(manifestStores, chain, (id, uid) => writeReputation(async () => {
    const tokenId = parseTokenId(id);
    if (tokenId === null) return null;
    const receiptPath = `issuance/reputation-receipts/${uid}.json`;
    const receipt = await manifestStores.private.read(receiptPath);
    if (receipt !== null) return JSON.parse(receipt) as string;
    const erc8004 = registry();
    const certificate = await chain.getAttestation(uid);
    if (!certificate || certificate.revocationTime > 0n) return null;

    // A client replay and the publication worker can both resume the same EAS operation.
    // Reserve one feedback attempt before sending, even when the RPC outcome is uncertain.
    const attempt = JSON.stringify(randomUUID());
    if (await manifestStores.private.create(`issuance/reputation-attempts/${uid}.json`, attempt) !== attempt)
      return null;
    const txHash = await erc8004.certify(tokenId, uid, `${publicUrl}/certificates/${uid}/verify`);
    const updated = await chain.getAttestation(uid);
    if (updated && updated.revocationTime > 0n) await writeReputation(() => erc8004.revokeCertification(tokenId, uid));
    await manifestStores.private.create(receiptPath, JSON.stringify(txHash)).catch(() => {});
    return txHash;
  }));

  app.get('/verify', (c) => c.html(verifyPage));

  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: { code: err.code, message: err.message } }, err.status);
    if (err instanceof ReceiptStoreUnavailable)
      return c.json({ error: { code: 'receipts_unavailable', message: err.message } }, 503);
    if (err instanceof ManifestStoreError)
      return c.json({ error: { code: 'manifest_store_unavailable', message: err.message } }, 502);
    if (err instanceof IndexerError)
      return c.json({ error: { code: 'indexer_unavailable', message: err.message } }, 502);
    if (err instanceof EnsNameTaken)
      return c.json({ error: { code: 'name_taken', message: 'ENS name already has records' } }, 409);
    if (err instanceof EnsUnavailable)
      return c.json({ error: { code: 'chain_unavailable', message: err.message } }, 502);
    if (err instanceof ChainError)
      return c.json({ error: { code: 'chain_unavailable', message: `Chain request failed: ${err.message}` } }, 502);
    console.error(err);
    return c.json({ error: { code: 'internal_error', message: 'unexpected error' } }, 500);
  });

  const admin = (c: Context) => {
    if (c.req.header('authorization') !== `Bearer ${config.adminToken}`)
      throw new ApiError(401, 'unauthorized', 'missing or invalid admin token');
  };

  /** Reads an attestation and checks it is one of ours with the expected schema. */
  async function load(uid: string, schemas: string[], what: string): Promise<Attestation> {
    const a = BYTES32.test(uid) && uid !== ZERO_BYTES32 ? await chain.getAttestation(uid) : null;
    if (!a || !schemas.some((s) => eq(s, a.schema))) throw new ApiError(404, 'not_found', `${what} ${uid} not found`);
    return a;
  }

  /** Parent links must be valid now; otherwise 403/422 and no transaction is sent. */
  function checkParents(links: ChainLinks, issuer: string, scope?: string) {
    const acc = links.accreditation!;
    if (!eq(acc.attester, config.licensrAddress) || !eq(acc.recipient, issuer))
      throw new ApiError(403, 'issuer_not_accredited', `${issuer} is not the issuer accredited by ${acc.uid}`);
    const r = verifyChain(links, { licensrAddress: config.licensrAddress, schemaUids: uids, now: now(), scope });
    if (r.status === 'invalid_chain') throw new ApiError(403, 'issuer_not_accredited', r.reason!);
    if (r.status !== 'valid') throw new ApiError(422, 'parent_invalid', r.reason!);
  }

  async function checkIssuerSignature(issuer: string, p: ReturnType<typeof masterAttestParams>, signature: Signature, deadline: bigint) {
    const [delegated, nonce] = await Promise.all([chain.getDelegated(), chain.getNonce(issuer)]);
    if (!verifyAttestSignature(delegated, issuer, attestMessage(p, nonce, deadline), signature))
      throw new ApiError(403, 'invalid_signature', 'signature does not match request data, issuer or current nonce');
  }

  // POST /accreditations — admin
  app.post('/accreditations', async (c) => {
    admin(c);
    const b = await readJson(c);
    const issuer = addr(b, 'issuer');
    const data = encodeAccreditation({ methodologyId: str(b, 'methodologyId'), scope: str(b, 'scope') });
    const p = {
      schema: uids.accreditation,
      recipient: issuer,
      expirationTime: BigInt(time(b, 'expiresAt')),
      refUID: ZERO_BYTES32,
      data,
    };
    const r = await write(() => chain.attest(p));
    return c.json(r, 201);
  });

  // POST /accreditations/:uid/revoke — admin
  app.post('/accreditations/:uid/revoke', async (c) => {
    admin(c);
    const a = await load(c.req.param('uid'), [uids.accreditation], 'accreditation');
    return c.json(await write(() => chain.revoke(uids.accreditation, a.uid)), 200);
  });

  // POST /master-certificates — issuer
  app.post('/master-certificates', async (c) => {
    const b = await readJson(c);
    const f: MasterFields = {
      accreditationUid: b32(b, 'accreditationUid'),
      assessmentId: str(b, 'assessmentId'),
      assessmentVersion: str(b, 'assessmentVersion'),
      assessmentHash: b32(b, 'assessmentHash'),
      scope: str(b, 'scope'),
      criteria: b.criteria as Criterion[],
      expiresAt: time(b, 'expiresAt'),
    };
    const ce = criteriaError(f.criteria);
    if (ce) throw bad(ce);
    const issuer = addr(b, 'issuer');
    const acc = await load(f.accreditationUid, [uids.accreditation], 'accreditation');
    checkParents({ accreditation: acc }, issuer, f.scope);
    const p = masterAttestParams(f, uids);
    const signature = sig(b);
    const deadline = BigInt(time(b, 'deadline'));
    return c.json(await write(async () => {
      await checkIssuerSignature(issuer, p, signature, deadline);
      return chain.attestByDelegation(p, issuer, signature, deadline);
    }), 201);
  });

  async function getProfile(masterUid: string): Promise<ManifestProfile> {
    const stored = await manifestStores.private.read(profilePath(masterUid));
    return stored === null ? DEFAULT_MANIFEST_PROFILE : JSON.parse(stored) as ManifestProfile;
  }

  function checkManifest(value: unknown, profile: ManifestProfile) {
    const error = manifestProfileError(value, profile);
    if (error) throw new ApiError(400, 'manifest_invalid', error);
    return manifestText(value as Manifest);
  }

  app.get('/master-certificates/:uid/manifest-profile', async (c) => {
    const master = await load(c.req.param('uid'), [uids.master], 'master certificate');
    const { assessmentId, assessmentVersion } = decodeMaster(master.data);
    return c.json({ assessmentId, assessmentVersion, profile: await getProfile(master.uid), generator: MANIFEST_GENERATOR });
  });

  app.put('/master-certificates/:uid/manifest-profile', async (c) => {
    const master = await load(c.req.param('uid'), [uids.master], 'master certificate');
    const b = await readJson(c);
    const error = profileError(b.profile);
    if (error) throw bad(error);
    const profile = b.profile as ManifestProfile;
    const signer = manifestProfileSigner(master.uid, profile, str(b, 'signature'));
    if (!signer || !eq(signer, master.attester)) throw new ApiError(403, 'invalid_signature', 'profile must be signed by the master issuer');
    const acc = await chain.getAttestation(master.refUID);
    if (!acc) throw new ApiError(403, 'issuer_not_accredited', 'accreditation of the master certificate not found');
    checkParents({ accreditation: acc, master }, master.attester);
    const text = canonicalJson(profile);
    if (await manifestStores.private.create(profilePath(master.uid), text) !== text)
      throw new ApiError(409, 'manifest_profile_locked', 'this master already has a different manifest profile');
    return c.json({ profile, generator: MANIFEST_GENERATOR });
  });

  app.post('/master-certificates/:uid/manifest-profile/validate', async (c) => {
    const master = await load(c.req.param('uid'), [uids.master], 'master certificate');
    const profile = await getProfile(master.uid);
    const body = await readJson(c);
    return c.json({ profileVersion: profile.version, codeDigest: digestManifestText(checkManifest(body.manifest, profile)) });
  });

  app.put('/master-certificates/:uid/reassessment-program', async (c) => {
    const master = await load(c.req.param('uid'), [uids.master], 'master certificate');
    const { program, signature } = await readJson(c);
    const criteria = parseJson<Criterion[]>(decodeMaster(master.data).criteria) ?? [];
    if (!isReassessmentProgram(program, criteria)) throw bad('A free program needs one bounded task and valid passing score per master criterion');
    const signer = reassessmentSignature('Program', {
      masterCertificateUid: master.uid, programHash: reportHash(program),
    }).signer(typeof signature === 'string' ? signature : '');
    if (!signer || !eq(signer, master.attester)) throw new ApiError(403, 'invalid_signature', 'The master issuer must sign the program');
    const accreditation = await load(master.refUID, [uids.accreditation], 'accreditation');
    checkParents({ accreditation, master }, master.attester);
    const saved = await reassessments.saveProgram(master.uid, program);
    if (reportHash(saved) !== reportHash(program)) throw new ApiError(409, 'reassessment_program_locked', 'This assessment version already has a different program');
    return c.json({ programHash: reportHash(saved) });
  });

  const checkRunSignature = (signer: string | null, owner: string, deadline: number) => {
    if (!signer || !eq(signer, owner) || BigInt(deadline) <= now())
      throw new ApiError(403, 'reassessment_owner_required', 'Sign with the certificate holder wallet before the request expires');
  };

  async function checkRunOwner(agentId: string, owner: string) {
    const tokenId = parseAgentId(agentId);
    const current = tokenId === null ? null : await registry().ownerOf(tokenId);
    if (!current || !eq(current, owner))
      throw new ApiError(403, 'reassessment_owner_required', 'The certificate holder must still own the ERC-8004 registration');
  }

  async function reassessmentContext(uid: string, manifest: unknown) {
    const previous = await load(uid, [uids.agent], 'agent certificate');
    const master = await load(previous.refUID, [uids.master], 'master certificate');
    const accreditation = await load(master.refUID, [uids.accreditation], 'accreditation');
    const links = { accreditation, master };
    const chainOptions = { licensrAddress: config.licensrAddress, schemaUids: uids, now: now() };
    const previousStatus = verifyChain({ ...links, agent: previous }, chainOptions);
    const assessment = verifyChain(links, chainOptions);
    if (previousStatus.status === 'invalid_chain')
      throw new ApiError(422, 'certificate_invalid', previousStatus.reason ?? 'The previous certificate chain is invalid');
    const old = safe(() => decodeAgent(previous.data));
    if (!old) throw new ApiError(422, 'certificate_invalid', 'The previous certificate data is invalid');
    const m = decodeMaster(master.data);
    const profile = await getProfile(master.uid);
    const newDigest = manifest === undefined ? null : digestManifestText(checkManifest(manifest, profile));
    const program = await reassessments.getProgram(master.uid);
    const reason = newDigest === old.codeDigest ? 'This manifest matches the version already covered by the previous certificate.'
      : parseAgentId(old.agentId) === null ? 'This certificate predates ERC-8004 registration. Contact the issuer to apply.'
      : assessment.status !== 'valid' ? 'This assessment version is no longer available. Contact the issuer to apply under an active program.'
      : !program ? 'The issuer has not enabled a free repeat for this assessment version. Contact the issuer to apply.'
      : null;
    return { previous, old, master, m, profile, newDigest, program, reason };
  }

  app.post('/certificates/:uid/reassessment/preview', async (c) => {
    const { manifest } = await readJson(c);
    const { previous, old, master, m, profile, newDigest, program, reason } = await reassessmentContext(c.req.param('uid'), manifest);
    const deadline = Number(now()) + 900;
    const start = program && newDigest && !reason ? reassessmentSignature('Start', {
      previousCertificateUid: previous.uid, reassessmentId: reassessmentId(master.uid, old.agentId, newDigest),
      programHash: reportHash(program), deadline,
    }).typedData : null;
    return c.json({
      previousCertificateUid: previous.uid, previousCodeDigest: old.codeDigest, newCodeDigest: newDigest,
      assessmentId: m.assessmentId, assessmentVersion: m.assessmentVersion, owner: previous.recipient,
      criteria: (parseJson<Criterion[]>(m.criteria) ?? []).map(({ key, title }) => ({ key, title })),
      profile, generator: MANIFEST_GENERATOR, reason, start,
    });
  });

  app.post('/certificates/:uid/reassessment/start', async (c) => {
    const b = await readJson(c);
    if (b.manifest === undefined) throw bad('manifest is required');
    const { previous, old, master, m, newDigest, program, reason } = await reassessmentContext(c.req.param('uid'), b.manifest);
    if (!newDigest || !program || reason)
      throw new ApiError(422, 'reassessment_unavailable', reason ?? 'This assessment version is unavailable');
    const id = reassessmentId(master.uid, old.agentId, newDigest);
    const programHash = reportHash(program);
    const deadline = time(b, 'deadline');
    const signer = reassessmentSignature('Start', {
      previousCertificateUid: previous.uid, reassessmentId: id, programHash, deadline,
    }).signer(str(b, 'signature'));
    checkRunSignature(signer, previous.recipient, deadline);
    await checkRunOwner(old.agentId, previous.recipient);
    c.header('Cache-Control', 'no-store');
    const run = await reassessments.saveRun({
      id, previousCertificateUid: previous.uid, masterCertificateUid: master.uid,
      assessmentId: m.assessmentId, assessmentVersion: m.assessmentVersion, assessmentHash: m.assessmentHash,
      agentId: old.agentId, owner: previous.recipient, codeDigest: newDigest, programHash,
    });
    if (!eq(run.owner, previous.recipient) || !eq(run.previousCertificateUid, previous.uid))
      throw new ApiError(409, 'reassessment_exists', 'A run for this version is already linked to another certificate');
    return c.json({ run, report: (await reassessments.getSubmission(id))?.report ?? null });
  });

  app.get('/reassessments/:id/read-challenge', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(reassessmentSignature('Read', {
      reassessmentId: b32({ id: c.req.param('id') }, 'id'), deadline: Number(now()) + 900,
    }).typedData);
  });

  app.post('/reassessments/:id/:action', async (c) => {
    const action = c.req.param('action');
    if (action !== 'read' && action !== 'submit') return c.notFound();
    const id = b32({ id: c.req.param('id') }, 'id');
    const b = await readJson(c);
    const run = await reassessments.getRun(id);
    if (!run) throw new ApiError(404, 'not_found', 'Reassessment not found');
    const deadline = time(b, 'deadline');
    const signature = str(b, 'signature');
    c.header('Cache-Control', 'no-store');
    if (action === 'read') {
      checkRunSignature(reassessmentSignature('Read', { reassessmentId: id, deadline }).signer(signature), run.owner, deadline);
      await checkRunOwner(run.agentId, run.owner);
      const submission = await reassessments.getSubmission(id);
      const program = await reassessments.getProgram(run.masterCertificateUid);
      if (!program || run.programHash !== reportHash(program))
        throw new ApiError(409, 'reassessment_program_changed', 'The assessment program no longer matches this run');
      const tasks = submission ? [] : program.tasks.map(({ criterion, input }) => ({ criterion, input }));
      return c.json({ run, report: submission?.report ?? null, tasks });
    }

    const responses = b.responses;
    if (!responses || typeof responses !== 'object' || Array.isArray(responses) || canonicalJson(responses).length > 64_000)
      throw bad('responses must be a bounded JSON object keyed by criterion');
    checkRunSignature(reassessmentSignature('Submit', {
      reassessmentId: id, responsesHash: reportHash(responses), deadline,
    }).signer(signature), run.owner, deadline);
    await checkRunOwner(run.agentId, run.owner);
    const program = await reassessments.getProgram(run.masterCertificateUid);
    if (!program || run.programHash !== reportHash(program))
      throw new ApiError(409, 'reassessment_program_changed', 'The assessment program no longer matches this run');
    if (Object.keys(responses).some((key) => !program.tasks.some(({ criterion }) => criterion === key)))
      throw bad('responses contain an unknown criterion');
    const report = gradeReassessment(run, program, responses as Body);
    const saved = await reassessments.saveSubmission(id, { report, responses: responses as Body, signature, deadline });
    if (reportHash(saved.responses) !== reportHash(responses))
      throw new ApiError(409, 'reassessment_complete', 'A different response already completed this run');
    return c.json({ run, report: saved.report });
  });

  function cardFields(b: Body) {
    const agent = addr(b, 'agent');
    const cardError = agentCardError(b.card);
    if (cardError) throw new ApiError(400, 'card_invalid', cardError);
    return { agent, card: b.card as AgentCard };
  }

  app.post('/agent-cards/prepare', async (c) => {
    const { agent, card } = cardFields(await readJson(c));
    const deadline = Number(now()) + 600;
    return c.json({ deadline, typedData: agentCardTypedData(agent, card, deadline) });
  });

  app.post('/agent-cards', async (c) => {
    const b = await readJson(c);
    const { agent, card } = cardFields(b);
    const deadline = time(b, 'deadline');
    const signature = safe(() => sig(b));
    const signer = signature && agentCardSigner(agent, card, deadline, signature);
    if (!signer || !eq(signer, agent))
      throw new ApiError(403, 'invalid_signature', 'signature does not match the agent and card');

    const issued = await write(async () => {
      if (BigInt(deadline) < now()) throw new ApiError(403, 'invalid_signature', 'card request has expired');
      const erc8004 = registry();
      if (await erc8004.balanceOf(agent) > 0n)
        throw new ApiError(409, 'card_exists', 'agent already owns an ERC-8004 registration');

      const { tokenId, txHash } = await erc8004.register();
      const uriTx = await erc8004.setAgentURI(tokenId, agentCardURI(card, tokenId, publicUrl));
      const transferTx = await erc8004.transfer(tokenId, agent);
      return { agentId: formatAgentId(tokenId), tokenId: tokenId.toString(), txHashes: [txHash, uriTx, transferTx] };
    });
    return c.json(issued, 201);
  });

  // POST /agent-certificates — issuer
  app.post('/agent-certificates', async (c) => {
    const b = await readJson(c);
    const report = b.report as Report;
    const reportProblem = reportError(report);
    if (reportProblem) throw new ApiError(400, 'report_invalid', reportProblem);
    const f: AgentFields = {
      masterCertificateUid: b32(b, 'masterCertificateUid'),
      report,
      agentId: str(b, 'agentId'),
      manifest: b.manifest as Manifest,
      presentationKey: addr(b, 'presentationKey'),
      results: b.results as Results,
      expiresAt: time(b, 'expiresAt'),
    };
    const issuer = addr(b, 'issuer');
    const issuerLabel = b.issuerName === undefined ? null : str(b, 'issuerName');
    if (report.outcome !== 'passed')
      throw new ApiError(422, 'report_not_passed', `report outcome is "${String(report.outcome)}", issuance needs "passed"`);

    const master = await load(f.masterCertificateUid, [uids.master], 'master certificate');
    if (!eq(master.attester, issuer))
      throw new ApiError(403, 'issuer_not_accredited', `master certificate is not signed by ${issuer}`);
    const m = decodeMaster(master.data);
    const profile = await getProfile(master.uid);
    const json = checkManifest(f.manifest, profile);
    const codeDigest = digestManifestText(json);
    if (
      report.agentId !== f.agentId ||
      typeof report.codeDigest !== 'string' ||
      !eq(report.codeDigest, codeDigest) ||
      report.assessmentId !== m.assessmentId ||
      report.assessmentVersion !== m.assessmentVersion
    )
      throw new ApiError(422, 'report_mismatch', 'report agentId, codeDigest or assessment differ from the certificate');
    const re = resultsError(parseJson<Criterion[]>(m.criteria) ?? [], f.results);
    if (re) throw new ApiError(422, 'results_invalid', re);
    // A reassessment report is matched to its stored run below (reassessment_report_invalid).
    if (!Object.hasOwn(report, 'reassessmentId') && canonicalJson(report.results) !== canonicalJson(f.results))
      throw new ApiError(422, 'report_mismatch', 'results must equal report.results');
    const p = agentAttestParams(f, uids);
    const signature = sig(b);
    const deadline = time(b, 'deadline');
    const id = digestManifestText(canonicalJson({
      ...p, expirationTime: p.expirationTime.toString(), recipient: p.recipient.toLowerCase(),
      issuer: issuer.toLowerCase(), signature, deadline,
    }));
    const tokenId = parseAgentId(f.agentId);
    const result = await write(async () => {
      let issue = await publication.getIssue(id);
      checkHolderConsent(b, f, codeDigest, issuer, issue === null);
      if (!issue) {
        if (tokenId === null) throw bad('agentId must be a Base ERC-8004 Identity Registry ID');
        try {
          const [acc, currentMaster] = await Promise.all([
            chain.getAttestation(master.refUID), load(master.uid, [uids.master], 'master certificate'),
          ]);
          if (!acc) throw new ApiError(403, 'issuer_not_accredited', 'accreditation of the master certificate not found');
          checkParents({ accreditation: acc, master: currentMaster }, issuer);
          const runId = reassessmentId(master.uid, f.agentId, codeDigest);
          const run = await reassessments.getRun(runId);
          if (run || Object.hasOwn(report, 'reassessmentId')) {
            const assessed = run && (await reassessments.getSubmission(runId))?.report;
            if (!run || !assessed || assessed.outcome !== 'passed' || !eq(run.owner, f.presentationKey) ||
                reportHash(assessed) !== reportHash(report) || canonicalJson(assessed.results) !== canonicalJson(f.results))
              throw new ApiError(422, 'reassessment_report_invalid', 'Issuance requires this run’s passing stand report and actual scores');
          }
          if (deadline && BigInt(deadline) < now())
            throw new ApiError(403, 'invalid_signature', 'issuer signature has expired');
          await checkIssuerSignature(issuer, p, signature, BigInt(deadline));
          const owner = await registry().ownerOf(tokenId);
          if (!owner || !eq(owner, f.presentationKey))
            throw new ApiError(403, 'agent_owner_mismatch', 'presentationKey must own the ERC-8004 registration');
          const pinned = JSON.parse(await manifestStores.private.create(profilePath(master.uid), canonicalJson(profile))) as ManifestProfile;
          checkManifest(f.manifest, pinned);
          const transaction = await chain.prepareAttestation(p, issuer, signature, BigInt(deadline));
          issue = await publication.rememberIssue(id, {
            transaction, manifest: json, codeDigest, reportHash: reportHash(report), deadline, agentTokenId: tokenId.toString(),
          });
        } catch (error) {
          // An identical submission may have won the race while this one validated or estimated gas.
          issue = await publication.getIssue(id);
          if (!issue) throw error;
        }
      }
      return publication.advance(id, issue, true);
    });
    if (result.status === 'failed')
      throw new ApiError(502, 'issuance_failed', 'The stored issuance transaction failed. Sign a new issuance request.');
    if (result.status === 'pending') return c.json({ issuanceStatus: 'pending', txHash: result.txHash }, 202);
    const names = issuerLabel === null || tokenId === null ? null : await issuanceNames(issuerLabel, {
      uid: result.uid, issuer, holder: f.presentationKey, accreditationUid: master.refUID, tokenId,
    });
    return c.json({
      uid: result.uid, txHash: result.txHash, reportHash: result.reportHash,
      codeDigest: result.codeDigest, manifestPublication: result.manifestPublication, reputationTxHash: result.reputationTxHash,
      ens: names,
    }, 201);
  });

  /**
   * STORY-0004: after a confirmed issuance, publish the issuer name (label from the issuance
   * request) and the agent name (label from its ERC-8004 card). ENS never fails the issuance.
   */
  async function issuanceNames(issuerLabel: string, cert: {
    uid: string; issuer: string; holder: string; accreditationUid: string; tokenId: bigint;
  }) {
    const out = { issuerName: null as string | null, name: null as string | null, txHashes: [] as string[], error: null as string | null };
    try {
      if (!ens?.publish) throw new Error('ENS publishing is not enabled');
      const issuerName = normalizeSubname(issuerLabel + '.' + ens.parent, ens.parent);
      if (!issuerName) throw new Error('issuerName must be one valid ENS label');
      const current = await ens.read(issuerName, [ensKeys.accreditation]);
      if (!current.address) {
        out.txHashes.push(await ens.publish(issuerName, {
          address: cert.issuer, texts: { [ensKeys.accreditation]: cert.accreditationUid },
        }));
      } else if (!eq(current.address, cert.issuer) || !eq(current.texts[ensKeys.accreditation] ?? '', cert.accreditationUid)) {
        throw new Error(`${issuerName} belongs to another issuer or accreditation`);
      }
      out.issuerName = issuerName;

      const card = await registry().tokenURI(cert.tokenId).then(readCardMetadata);
      const label = typeof card?.name === 'string' ? cardLabel(card.name) : '';
      const name = label ? normalizeSubname(label + '.' + ens.parent, ens.parent) : null;
      if (!name) throw new Error('agent card has no name usable as an ENS label');
      const agent = await ens.read(name, [ensKeys.certificate]);
      const named = agent.texts[ensKeys.certificate];
      // A repeated issuance can return a name that was already published before reservation.
      if (!named || !eq(named, cert.uid)) {
        checkAgentNameReservation(name);
        if (agent.address || named) throw new Error(`${name} is already taken`);
        out.txHashes.push(await ens.publish(name, {
          address: cert.holder,
          texts: { [ensKeys.certificate]: cert.uid, [ensKeys.issuer]: issuerName, [ensKeys.agentId]: formatAgentId(cert.tokenId) },
        }));
      }
      out.name = name;
    } catch (error) {
      out.error = error instanceof Error ? error.message : 'ENS publishing failed';
    }
    return out;
  }

  /** The presentation key owner must have signed HolderConsent for exactly this issuance. */
  function checkHolderConsent(b: Body, f: AgentFields, codeDigest: string, issuer: string, checkExpiry: boolean) {
    const fail = (why: string) => new ApiError(403, 'holder_consent_invalid', why);
    const deadline = b.holderDeadline;
    if (typeof deadline !== 'number' || !Number.isSafeInteger(deadline) || deadline < 0)
      throw fail('holderSignature and holderDeadline (Unix seconds) are required');
    let signature: Signature;
    try {
      signature = sig(b, 'holderSignature');
    } catch {
      throw fail('holderSignature must be { v, r, s }');
    }
    if (checkExpiry && BigInt(deadline) < now()) throw fail('holder consent has expired');
    const consent = { masterCertificateUid: f.masterCertificateUid, agentId: f.agentId, codeDigest, issuer, deadline };
    const signer = holderConsentSigner(consent, signature);
    if (!signer || !eq(signer, f.presentationKey))
      throw fail('holder consent is not signed by presentationKey for this master certificate, agent, version and issuer');
  }

  app.get('/internal/manifest-publication/retry', async (c) => {
    if (!cronSecret || c.req.header('authorization') !== `Bearer ${cronSecret}`) admin(c);
    return c.json(await write(() => publication.retryPending()));
  });

  app.get('/manifests/:codeDigest', async (c) => {
    const digest = c.req.param('codeDigest');
    if (!BYTES32.test(digest)) throw bad('codeDigest must be bytes32 hex');
    const text = await manifestStores.public.read(publishedManifestPath(digest));
    if (text === null) throw new ApiError(404, 'manifest_not_found', 'No public manifest for this digest');
    if (digestManifestText(text) !== digest.toLowerCase())
      throw new ManifestStoreError('The published manifest does not match the requested digest');
    return c.body(text, 200, { 'Content-Type': 'application/json; charset=utf-8' });
  });

  // GET /holders/:address/certificates — public
  app.get('/holders/:address/certificates', async (c) => {
    const address = c.req.param('address');
    if (!ADDRESS.test(address)) throw bad('address must be a 0x address');
    return c.json({ certificates: await holderIndexer(address) });
  });

  // POST /revocations — issuer
  app.post('/revocations', async (c) => {
    const b = await readJson(c);
    const uid = b32(b, 'uid');
    const issuer = addr(b, 'issuer');
    const signature = sig(b);
    const deadline = BigInt(time(b, 'deadline'));
    const a = await load(uid, [uids.master, uids.agent], 'certificate');
    if (!eq(a.attester, issuer)) throw new ApiError(403, 'issuer_not_accredited', `certificate is not signed by ${issuer}`);
    const result = await write(async () => {
      const [delegated, nonce] = await Promise.all([chain.getDelegated(), chain.getNonce(issuer)]);
      if (!verifyRevokeSignature(delegated, issuer, revokeMessage(a.schema, uid, nonce, deadline), signature))
        throw new ApiError(403, 'invalid_signature', 'signature does not match request data, issuer or current nonce');
      const r = await chain.revokeByDelegation(a.schema, uid, issuer, signature, deadline);
      const agent = eq(a.schema, uids.agent) ? safe(() => decodeAgent(a.data)) : null;
      const tokenId = agent ? parseAgentId(agent.agentId) : null;
      const reputationTxHash = tokenId === null ? null : await writeReputation(() => registry().revokeCertification(tokenId, uid));
      return { ...r, reputationTxHash };
    });
    return c.json(result, 200);
  });

  async function readCertificate(uid: string, scope?: string) {
    const agent = await load(uid, [uids.agent], 'agent certificate');
    const certificate = await verifyCertificate(agent, scope);
    const { body } = certificate;
    const digest = body.agent.codeDigest;
    const publicText = digest ? await manifestStores.public.read(publishedManifestPath(digest)).catch((error) => {
      if (error instanceof ManifestStoreError) return null;
      throw error;
    }) : null;
    const manifestMatches = publicText === null ? null : digestManifestText(publicText) === digest;
    const manifest = manifestMatches && publicText !== null ? parseJson<Manifest>(publicText) : null;
    return { ...certificate, body: { ...body, agent: { ...body.agent, manifest, manifestMatches } } };
  }

  async function verifyCertificate(agent: Attestation, scope?: string) {
    const master = await chain.getAttestation(agent.refUID);
    const accreditation = master ? await chain.getAttestation(master.refUID) : null;
    const r = verifyChain(
      { accreditation, master, agent },
      { licensrAddress: config.licensrAddress, schemaUids: uids, now: now(), scope: scope || undefined },
    );

    const ag = safe(() => decodeAgent(agent.data));
    const m = master && eq(master.schema, uids.master) ? safe(() => decodeMaster(master.data)) : null;
    const accData = accreditation && eq(accreditation.schema, uids.accreditation) ? safe(() => decodeAccreditation(accreditation.data)) : null;
    const link = (a: Attestation | null) =>
      a && { uid: a.uid, expiresAt: Number(a.expirationTime), revokedAt: Number(a.revocationTime) };

    const body = {
      ...r,
      issuer: accreditation?.recipient ?? null,
      scope: accData?.scope ?? m?.scope ?? null,
      agent: {
        agentId: ag?.agentId ?? null,
        codeDigest: ag?.codeDigest ?? null,
        presentationKey: agent.recipient,
        results: ag ? parseJson<Results>(ag.results) : null,
      },
      assessment: m && {
        id: m.assessmentId, version: m.assessmentVersion, hash: m.assessmentHash,
        criteria: parseJson<Criterion[]>(m.criteria), programme: assessmentProgramme(m),
      },
      chain: {
        accreditation: link(accreditation),
        master: link(master),
        agent: { ...link(agent)!, issuedAt: agent.time === undefined ? null : Number(agent.time), reportHash: ag?.reportHash ?? null },
      },
    };
    return { agent, accreditation, body };
  }

  app.get('/agents/:chainId/:tokenId', async (c) => {
    const notFound = () => new ApiError(404, 'agent_not_found', 'ERC-8004 registration not found on Base');
    const tokenId = parseTokenId(c.req.param('tokenId'));
    if (c.req.param('chainId') !== String(BASE.chainId) || tokenId === null) throw notFound();

    const erc8004 = registry();
    const owner = await erc8004.ownerOf(tokenId);
    if (!owner) throw notFound();
    if (c.req.query('view') === 'identity') {
      c.header('Cache-Control', 'no-store');
      return c.json({ agentId: formatAgentId(tokenId), owner });
    }
    const [card, listed] = await Promise.all([
      erc8004.tokenURI(tokenId).then(readCardMetadata),
      holderIndexer(owner, { all: true }),
    ]);

    const agentCertificate = async (uid: string) => {
      if (!BYTES32.test(uid)) return null;
      const a = await chain.getAttestation(uid);
      if (!a || !eq(a.schema, uids.agent) || !eq(a.recipient, owner)) return null;
      const fields = safe(() => decodeAgent(a.data));
      if (!fields || parseAgentId(fields.agentId) !== tokenId) return null;
      const { body } = await verifyCertificate(a);
      return { uid: a.uid, status: body.status, issuer: body.issuer, scope: body.scope, results: body.agent.results };
    };

    const certificates = [];
    const ids = [...new Set(listed.map(({ uid }) => uid.toLowerCase()))];
    for (let offset = 0; offset < ids.length; offset += 10) {
      const batch = await Promise.all(ids.slice(offset, offset + 10).map(agentCertificate));
      certificates.push(...batch.filter((certificate) => certificate !== null));
    }

    return c.json({
      agentId: formatAgentId(tokenId), owner, card,
      level: certificates.some(({ status }) => status === 'valid') ? 'certified' : 'self_declared',
      certificates,
    });
  });

  type CertificateCheck = Awaited<ReturnType<typeof readCertificate>>;

  async function responseBody(c: Context, certificate: CertificateCheck) {
    const { body } = certificate;
    if (c.req.query('include') !== 'transaction') return body;
    const [workHistory, txHash] = await Promise.all([
      uids.receiptBatch && receipts ? receipts.certificateWorkStats(certificate.agent.uid).then(stats => ({ stats })).catch(() => ({ unavailable: true })) : Promise.resolve({ stats: null }),
      certificateTransaction(certificate.agent.uid).catch(() => null),
    ]);
    return { ...body, workHistory, chain: { ...body.chain, agent: { ...body.chain.agent, txHash } } };
  }

  // GET /certificates/:uid/verify?scope= — public
  app.get('/certificates/:uid/verify', async (c) => {
    const certificate = await readCertificate(c.req.param('uid'), c.req.query('scope'));
    return c.json(await responseBody(c, certificate));
  });

  async function mapBounded<T, R>(values: T[], map: (value: T) => Promise<R>): Promise<R[]> {
    const results: R[] = [];
    for (let offset = 0; offset < values.length; offset += 10)
      results.push(...await Promise.all(values.slice(offset, offset + 10).map(map)));
    return results;
  }

  app.get('/master-certificates/:uid/agent-certificates', async (c) => {
    const after = c.req.query('after');
    if (after !== undefined && !BYTES32.test(after)) throw bad('Invalid certificate cursor');
    const master = await load(c.req.param('uid'), [uids.master], 'master certificate');
    const accreditation = await chain.getAttestation(master.refUID);
    const options = { schemaUids: uids, licensrAddress: config.licensrAddress, now: now() };
    if (verifyChain({ master, accreditation }, options).status === 'invalid_chain') {
      throw new ApiError(422, 'invalid_chain', 'Master Certificate does not link to a trusted accreditation');
    }
    const page = await masterCertificateIndexer(master.uid, master.attester, after);
    const items = await mapBounded(page.uids, async (uid) => {
      const agent = await chain.getAttestation(uid);
      if (!agent) throw new ApiError(503, 'chain_unavailable', 'An indexed certificate is unavailable on Base');
      const { status } = verifyChain({ master, accreditation, agent }, options);
      if (status === 'invalid_chain') return null;
      return {
        uid: agent.uid, agentId: safe(() => decodeAgent(agent.data))?.agentId ?? null, status,
        issuedAt: agent.time === undefined ? null : Number(agent.time), expiresAt: Number(agent.expirationTime),
      };
    });
    const { assessmentId, assessmentVersion } = decodeMaster(master.data);
    c.header('Cache-Control', 'public, max-age=15');
    return c.json({ masterCertificateUid: master.uid, assessmentId, assessmentVersion, items: items.filter(item => item !== null), next: page.next });
  });

  const ensReader = () => {
    if (!ens) throw new ApiError(503, 'ens_unavailable', 'ENS lookup is not configured');
    return ens;
  };

  function issuerMatches(records: NameRecords, certificate: CertificateCheck) {
    const uid = records.texts[ensKeys.accreditation];
    return !!(records.address && eq(records.address, certificate.agent.attester) && uid &&
      certificate.accreditation && eq(uid, certificate.accreditation.uid));
  }

  app.post('/names', async (c) => {
    admin(c);
    const ens = ensReader();
    if (!ens.publish) throw new ApiError(503, 'ens_unavailable', 'ENS publishing is not enabled');
    const request = await readJson(c);
    const certificateUid = b32(request, 'certificateUid');
    const name = normalizeSubname(str(request, 'label') + '.' + ens.parent, ens.parent);
    if (!name) throw bad('label must be one valid ENS label');
    checkAgentNameReservation(name);
    const issuerName = normalizeSubname(str(request, 'issuerName'), ens.parent);
    if (!issuerName) throw bad('issuerName must be a Licensr subname');
    const endpoint = endpointRecords(request.endpoint);

    const certificate = await readCertificate(certificateUid);
    if (certificate.body.status !== 'valid')
      throw new ApiError(422, 'certificate_invalid', certificate.body.reason ?? 'certificate is not valid');
    const issuer = await ens.read(issuerName, [ensKeys.accreditation]);
    if (!issuerMatches(issuer, certificate))
      throw new ApiError(422, 'issuer_name_mismatch', 'ENS issuer does not match the certificate and accreditation');

    const tokenId = parseAgentId(certificate.body.agent.agentId ?? '');
    const texts: Record<string, string> = { [ensKeys.certificate]: certificateUid, [ensKeys.issuer]: issuerName, ...endpoint };
    if (tokenId !== null) texts[ensKeys.agentId] = formatAgentId(tokenId);
    const txHash = await ens.publish(name, { address: certificate.agent.recipient, texts });
    return c.json({ name, issuerName, certificateUid, txHash }, 201);
  });

  // STORY-0004: replace the ENS name of an agent identified by its ERC-8004 token. Certificates and EAS are not touched.
  app.put('/agents/:tokenId/name', async (c) => {
    admin(c);
    const tokenId = parseTokenId(c.req.param('tokenId'));
    if (tokenId === null) throw bad('tokenId must be an ERC-8004 token ID');
    const ens = ensReader();
    if (!ens.publish || !ens.unlink) throw new ApiError(503, 'ens_unavailable', 'ENS publishing is not enabled');
    const request = await readJson(c);
    const name = normalizeSubname(str(request, 'name'), ens.parent);
    const previousName = normalizeSubname(str(request, 'previousName'), ens.parent);
    if (!name || !previousName) throw bad('name and previousName must be Licensr subnames');
    if (name === previousName) throw bad('name must differ from previousName');
    checkAgentNameReservation(name);

    const agentRegistry = registry();
    const owner = await agentRegistry.ownerOf(tokenId);
    if (!owner) throw new ApiError(404, 'not_found', 'ERC-8004 token is not registered');
    const renameKeys = [...agentNameKeys, ensKeys.accreditation];
    const previous = await ens.read(previousName, renameKeys);
    if (!previous.address) throw new ApiError(404, 'name_not_found', 'previousName has no records');
    const mismatch = () => new ApiError(422, 'previous_name_mismatch', 'previousName is not bound to this ERC-8004 token and its owner');
    if (!eq(previous.address, owner) || previous.texts[ensKeys.accreditation]) throw mismatch();

    const boundAgentId = previous.texts[ensKeys.agentId];
    const certificateUid = previous.texts[ensKeys.certificate];
    const matchesToken = boundAgentId
      ? parseAgentId(boundAgentId) === tokenId
      : certificateUid && BYTES32.test(certificateUid) && certificateUid !== ZERO_BYTES32 &&
        await agentRegistry.hasCertification(tokenId, certificateUid.toLowerCase(), config.licensrAddress);
    if (!matchesToken) throw mismatch();

    const texts: Record<string, string> = {};
    for (const key of agentNameKeys) {
      const value = previous.texts[key];
      if (value) texts[key] = value;
    }
    texts[ensKeys.agentId] = formatAgentId(tokenId);
    const records = { address: previous.address, texts };
    const next = await ens.read(name, renameKeys);
    let txHash: string | null = null;
    if (next.address) {
      // A repeated request after a failed unlink finds the copied records already in place.
      const sameRecords = !next.texts[ensKeys.accreditation] && eq(next.address, records.address) &&
        agentNameKeys.every((key) => (next.texts[key] || '') === (records.texts[key] || ''));
      if (!sameRecords) throw new EnsNameTaken(name);
    } else {
      txHash = await ens.publish(name, records);
    }
    try {
      return c.json({ name, previousName, txHash, unlinkTxHash: await ens.unlink(previousName), error: null });
    } catch (error) {
      if (!(error instanceof EnsUnavailable)) throw error;
      return c.json({ name, previousName, txHash, unlinkTxHash: null, error: error.message });
    }
  });

  app.get('/names/:name/verify', async (c) => {
    const ens = ensReader();
    const name = normalizeSubname(c.req.param('name'), ens.parent);
    if (!name) throw bad('name must be a Licensr subname');
    const records = await ens.read(name, [ensKeys.certificate, ensKeys.issuer]);
    const uid = records.texts[ensKeys.certificate];
    if (!uid) throw new ApiError(404, 'name_not_found', 'ENS name has no agent certificate');
    const certificate = await readCertificate(uid, c.req.query('scope'));
    const issuerText = records.texts[ensKeys.issuer];
    const issuerName = issuerText ? normalizeSubname(issuerText, ens.parent) : null;
    const result = { ...await responseBody(c, certificate), name, issuerName };
    if (result.status === 'invalid_chain') return c.json(result);
    const mismatch = (reason: string) => c.json({ ...result, status: 'name_mismatch', failedLink: null, reason });
    if (!records.address || !eq(records.address, certificate.agent.recipient)) return mismatch('ENS agent address does not match the certificate');
    if (!issuerName || !issuerMatches(await ens.read(issuerName, [ensKeys.accreditation]), certificate))
      return mismatch('ENS issuer does not match the certificate and accreditation');
    return c.json(result);
  });

  app.get('/names/:name/issuer', async (c) => {
    const ens = ensReader();
    const name = normalizeSubname(c.req.param('name'), ens.parent);
    if (!name) throw bad('name must be a Licensr subname');
    const records = await ens.read(name, [ensKeys.accreditation]);
    const uid = records.texts[ensKeys.accreditation];
    if (!uid) throw new ApiError(404, 'issuer_name_not_found', 'ENS name has no issuer accreditation');

    const verify = { licensrAddress: config.licensrAddress, schemaUids: uids, now: now() };
    const accreditation = BYTES32.test(uid) ? await chain.getAttestation(uid) : null;
    const accreditationCheck = verifyChain({ accreditation }, verify);
    if (!accreditation || !records.address || !eq(accreditation.recipient, records.address) ||
        accreditationCheck.status === 'invalid_chain')
      throw new ApiError(422, 'issuer_name_mismatch', 'ENS name does not match a trusted issuer accreditation');

    const issuer = accreditation.recipient;
    async function readAll(ids: Iterable<string>) {
      const unique = [...new Set([...ids].filter((uid) => BYTES32.test(uid)).map((uid) => uid.toLowerCase()))];
      const items = await mapBounded(unique, (id) => chain.getAttestation(id));
      return items.filter((item): item is Attestation => item !== null);
    }
    const issued = (await readAll((await issuerIndexer(issuer)).map(({ uid }) => uid)))
      .filter((item) => eq(item.attester, issuer));
    const masters = issued.filter((item) => eq(item.schema, uids.master));
    const linkedAccreditations = await readAll(masters.map((item) => item.refUID).filter((id) => !eq(id, accreditation.uid)));
    const accreditations = new Map([accreditation, ...linkedAccreditations].map((item) => [item.uid.toLowerCase(), item]));
    const history = (item: Attestation) => ({
      uid: item.uid,
      issuedAt: item.time === undefined ? null : Number(item.time),
      expiresAt: Number(item.expirationTime),
      revokedAt: Number(item.revocationTime),
    });
    const programmes = new Map<string, {
      master: Attestation;
      accreditation: Attestation;
      certificates: Array<ReturnType<typeof history> & { agentId: string | null; tokenId: string | null; holder: string; status: string }>;
    }>();
    for (const master of masters) {
      const parent = accreditations.get(master.refUID.toLowerCase());
      if (!parent || verifyChain({ accreditation: parent, master }, verify).status === 'invalid_chain') continue;
      programmes.set(master.uid.toLowerCase(), { master, accreditation: parent, certificates: [] });
    }
    for (const agent of issued.filter((item) => eq(item.schema, uids.agent))) {
      const programme = programmes.get(agent.refUID.toLowerCase());
      if (!programme) continue;
      const { master, accreditation } = programme;
      const { status } = verifyChain({ accreditation, master, agent }, verify);
      const agentId = safe(() => decodeAgent(agent.data))?.agentId ?? null;
      programme.certificates.push({
        ...history(agent), agentId, tokenId: agentId ? parseAgentId(agentId)?.toString() ?? null : null,
        holder: agent.recipient, status,
      });
    }
    return c.json({
      name, issuer,
      accreditation: { ...history(accreditation), ...decodeAccreditation(accreditation.data), status: accreditationCheck.status },
      masterCertificates: await mapBounded([...programmes.values()], async ({ master, accreditation, certificates }) => {
        const workHistory = await (uids.receiptBatch && receipts ? receipts.issuerWorkStats(master.uid).then(stats => ({ stats })).catch(() => ({ unavailable: true })) : Promise.resolve({ stats: null }));
        const data = decodeMaster(master.data);
        const { assessmentId, assessmentVersion, assessmentHash, scope, criteria } = data;
        return {
          ...history(master), workHistory, assessmentId, assessmentVersion, assessmentHash, scope, accreditationUid: accreditation.uid,
          criteria: parseJson<Criterion[]>(criteria), programme: assessmentProgramme(data),
          status: verifyChain({ accreditation, master }, verify).status, certificates,
        };
      }),
    });
  });

  if (ax1Assessment && agentRegistry) mountAx1Assessment(app, {
    assessment: ax1Assessment, registry: agentRegistry, store: manifestStores.private, publicUrl, now: () => Number(now()),
    async checkMaster(reserveSeconds = 0) {
      const master = await load(ax1Assessment.masterUid, [uids.master], 'master certificate');
      const accreditation = await load(master.refUID, [uids.accreditation], 'accreditation');
      checkParents({ accreditation, master }, ax1Assessment.issuer);
      if (assessmentProgramme(decodeMaster(master.data)) !== ax1AgentProgramme)
        throw new ApiError(503, 'assessment_unavailable', 'The Master Certificate does not authorize this agent programme.');
      const requiredUntil = now() + BigInt(ax1CertificateTermSeconds + reserveSeconds);
      if ([master, accreditation].some(record => record.expirationTime > 0n && record.expirationTime < requiredUntil))
        throw new ApiError(503, 'assessment_unavailable', 'The Master Certificate or accreditation expires too soon for a 30-day certificate.');
      return accreditation.uid;
    },
    async checkManifest(value) {
      checkManifest(value, await getProfile(ax1Assessment.masterUid));
      return value as Manifest;
    },
  });

  return app;
}
