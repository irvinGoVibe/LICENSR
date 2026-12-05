import type { SQLQueryBindings } from "bun:sqlite";
import {
  createPublicClient, decodeAbiParameters, domainSeparator, encodeAbiParameters, getAddress, http, parseAbi,
  parseAbiParameters, parseSignature, verifyTypedData, type Hex,
} from "viem";
import { base } from "viem/chains";
import { ISSUER_RULES } from "../../agent-check/src/methodologyParams";
import { SPENDING_RULES } from "../../agent-check/src/scenarios/spendingVerdict";
import {
  canonicalJson, choice, conflict, hashAssessment, integer, invalid, RULE_IDS, sha256, string, WorkspaceError,
  type MethodologyParameters, type PackageManifest,
} from "./domain";
import { normalizeAddress } from "./wallet";
import type { Workspace } from "./workspace";

/**
 * Package accreditation by a Licensr admin and Master Certificate issuance signed by the issuer EOA.
 * The certification API (services/certification) sends both records to EAS on Base mainnet:
 * `POST /accreditations` with its admin token, `POST /master-certificates` with the issuer's EIP-712
 * delegated attestation signature. This module never sends a transaction itself.
 */

export const BASE_CHAIN_ID = 8453;
export const DEFAULT_EAS_ADDRESS = "0x4200000000000000000000000000000000000021";
export const DEFAULT_RPC_URL = "https://mainnet.base.org";
/** Base mainnet schema UIDs and the trusted Licensr attester (internal/wiki/architecture/contracts/eas-schemas.md). */
export const DEFAULT_SCHEMA_UIDS = {
  accreditation: "0x4f4a158eb0d0042df2a9b83abfc5a2601df9b7ec717f6e5d0e15ed73d1618388",
  master: "0xe0eebbfac7ed6842364baab3321401b4c22c0b207f23192a56690c08a8a969a5",
} as const;
export const DEFAULT_LICENSR_ADDRESS = "0x05C15EA07dEf6a37C327A5a0C66CaE62FC376Cc0";
/** Validity of a delegated signature (EIP-712 `deadline`). */
export const SIGNATURE_TTL_SECONDS = 900;
/** The API answers after three confirmations of the EAS write. */
export const DEFAULT_API_TIMEOUT_MS = 90_000;

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ZERO_BYTES32 = `0x${"0".repeat(64)}`;
const BYTES32 = /^0x[0-9a-fA-F]{64}$/;
const CRITERION_KEY = /^[A-Za-z0-9_.-]{1,64}$/;
const SECP256K1_HALF_N = 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0n;
const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"];

// ---- EAS EIP-712 delegated attestation, the EAS SDK `Delegated` type for EAS >= 1.3.0 ----

const EIP712_DOMAIN_TYPE = [
  { name: "name", type: "string" },
  { name: "version", type: "string" },
  { name: "chainId", type: "uint256" },
  { name: "verifyingContract", type: "address" },
] as const;

const ATTEST_TYPE = [
  { name: "attester", type: "address" },
  { name: "schema", type: "bytes32" },
  { name: "recipient", type: "address" },
  { name: "expirationTime", type: "uint64" },
  { name: "revocable", type: "bool" },
  { name: "refUID", type: "bytes32" },
  { name: "data", type: "bytes" },
  { name: "value", type: "uint256" },
  { name: "nonce", type: "uint256" },
  { name: "deadline", type: "uint64" },
] as const;

/** JSON form of the typed data for `eth_signTypedData_v4`. Integers are decimal strings. */
export interface AttestTypedData {
  domain: { name: "EAS"; version: string; chainId: number; verifyingContract: string };
  types: { EIP712Domain: typeof EIP712_DOMAIN_TYPE; Attest: typeof ATTEST_TYPE };
  primaryType: "Attest";
  message: {
    attester: string; schema: string; recipient: string; expirationTime: string; revocable: true;
    refUID: string; data: string; value: "0"; nonce: string; deadline: string;
  };
}

export interface Criterion { key: string; title: string; min: number; max: number }

/** Fields of `POST /master-certificates` except the issuer, signature and deadline (services/certification/src/requests.ts). */
export interface MasterFields {
  accreditationUid: string;
  assessmentId: string;
  assessmentVersion: string;
  assessmentHash: string;
  scope: string;
  criteria: Criterion[];
  expiresAt: number;
}

export function easDomain(version: string, easAddress = DEFAULT_EAS_ADDRESS) {
  return { name: "EAS" as const, version, chainId: BASE_CHAIN_ID, verifyingContract: getAddress(easAddress) };
}

/** Delegated attestations with an `attester` field exist since EAS 1.3.0. */
export function supportedEasVersion(version: string) {
  const [major, minor] = version.split(".").map(Number);
  return Number.isInteger(major) && Number.isInteger(minor) && (major > 1 || (major === 1 && minor >= 3));
}

/** ABI encoding of the Master Certificate schema, as the EAS SchemaEncoder produces it. */
export function encodeMasterData(f: Omit<MasterFields, "accreditationUid" | "expiresAt">): Hex {
  return encodeAbiParameters(parseAbiParameters("string, string, bytes32, string, string"),
    [f.assessmentId, f.assessmentVersion, f.assessmentHash as Hex, f.scope, canonicalJson(f.criteria)]);
}

export function decodeAccreditationData(data: Hex) {
  const [methodologyId, scope] = decodeAbiParameters(parseAbiParameters("string, string"), data);
  return { methodologyId, scope };
}

export function attestTypedData(input: {
  easVersion: string; easAddress?: string; attester: string; schema: string; refUID: string;
  expirationTime: number; data: Hex; nonce: bigint; deadline: number;
}): AttestTypedData {
  return {
    domain: easDomain(input.easVersion, input.easAddress),
    types: { EIP712Domain: EIP712_DOMAIN_TYPE, Attest: ATTEST_TYPE },
    primaryType: "Attest",
    message: {
      attester: getAddress(input.attester),
      schema: input.schema.toLowerCase(),
      recipient: ZERO_ADDRESS,
      expirationTime: String(input.expirationTime),
      revocable: true,
      refUID: input.refUID.toLowerCase(),
      data: input.data,
      value: "0",
      nonce: input.nonce.toString(),
      deadline: String(input.deadline),
    },
  };
}

/** Recovers the EOA from the signature locally (no RPC). False for any malformed input. */
export async function verifyAttestSignature(typed: AttestTypedData, signer: string, signature: string) {
  try {
    const m = typed.message;
    return await verifyTypedData({
      address: getAddress(signer),
      domain: { ...typed.domain, verifyingContract: getAddress(typed.domain.verifyingContract) },
      types: { Attest: ATTEST_TYPE },
      primaryType: "Attest",
      message: {
        attester: getAddress(m.attester), schema: m.schema as Hex, recipient: getAddress(m.recipient),
        expirationTime: BigInt(m.expirationTime), revocable: m.revocable, refUID: m.refUID as Hex, data: m.data as Hex,
        value: BigInt(m.value), nonce: BigInt(m.nonce), deadline: BigInt(m.deadline),
      },
      signature: signature as Hex,
    });
  } catch {
    return false;
  }
}

/** 65-byte EOA signature → `{ v, r, s }` as the API expects. Rejects malleable (high-s) signatures. */
export function splitSignature(signature: unknown) {
  if (typeof signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(signature)) invalid("signature must be a 65-byte hex EOA signature");
  const parsed = parseSignature(signature as Hex);
  if (BigInt(parsed.s) > SECP256K1_HALF_N) invalid("signature must use a low s value");
  const v = parsed.v === undefined ? parsed.yParity + 27 : Number(parsed.v);
  return { v, r: parsed.r.toLowerCase(), s: parsed.s.toLowerCase() };
}

/** Criteria of the Master Certificate: one per criterion key of the issuer rules, `min` = pass threshold. */
export function masterCriteria(parameters: MethodologyParameters): Criterion[] {
  const titles = new Map(SPENDING_RULES.map(rule => [rule.key, rule.title]));
  const byKey = new Map<string, Criterion>();
  for (const id of RULE_IDS) {
    const rule = parameters.rules?.[id];
    if (!rule) conflict("criteria_invalid", `Rule ${id} is missing from the assessment file`);
    const { scale, threshold } = rule;
    if (![scale?.min, scale?.max, threshold].every(Number.isSafeInteger) || scale.min > threshold || threshold > scale.max) {
      conflict("criteria_invalid", `Rule ${id} needs an integer scale with the threshold inside it`);
    }
    const key = ISSUER_RULES[id].criterion;
    const criterion = { key, title: `${titles.get(key) ?? key} (scale ${scale.min}-${scale.max})`, min: threshold, max: scale.max };
    const seen = byKey.get(key);
    if (seen && canonicalJson(seen) !== canonicalJson(criterion)) {
      conflict("criteria_invalid", `Rules sharing criterion ${key} need the same scale and threshold`);
    }
    byKey.set(key, criterion);
  }
  const criteria = [...byKey.values()].sort((a, b) => a.key < b.key ? -1 : Number(a.key > b.key));
  if (criteria.length < 1 || criteria.length > 50) conflict("criteria_invalid", "A Master Certificate needs 1-50 criteria");
  for (const c of criteria) if (!CRITERION_KEY.test(c.key)) conflict("criteria_invalid", `Invalid criterion key ${c.key}`);
  return criteria;
}

// ---- Certification API client ----

export type ApiWrite = { uid: string; txHash: string };
/**
 * `rejected`: the API refused with HTTP 4xx before sending a transaction.
 * `unknown`: timeout, network error, HTTP 5xx or an unreadable success: the record may exist on chain.
 */
export type ApiOutcome =
  | { kind: "ok"; value: ApiWrite }
  | { kind: "rejected"; status: number; code: string; message: string }
  | { kind: "unknown"; message: string };

export class CertificationClient {
  readonly baseUrl: string;

  constructor(apiUrl: string, private readonly adminToken?: string, private readonly timeoutMs = DEFAULT_API_TIMEOUT_MS) {
    const url = URL.parse(apiUrl);
    if (!url || !["http:", "https:"].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
      throw new Error("CERTIFICATION_API_URL must be an HTTP(S) URL without credentials, query or fragment");
    }
    if (url.protocol !== "https:" && !LOOPBACK.includes(url.hostname)) {
      throw new Error("CERTIFICATION_API_URL must use HTTPS unless it is a loopback address");
    }
    if (!Number.isSafeInteger(timeoutMs) || timeoutMs <= 0) throw new Error("CERTIFICATION_TIMEOUT_MS must be a positive integer");
    this.baseUrl = url.href.replace(/\/+$/, "");
  }

  get canAccredit() {
    return Boolean(this.adminToken);
  }

  accredit(request: AccreditationRequest) {
    if (!this.adminToken) throw new WorkspaceError(503, "certification_unavailable", "The certification API admin token is not configured");
    return this.post("/accreditations", request, this.adminToken);
  }

  issueMaster(body: MasterFields & { issuer: string; signature: { v: number; r: string; s: string }; deadline: number }) {
    return this.post("/master-certificates", body);
  }

  /** Keeps API messages short, printable and free of the admin token. */
  private clean(value: unknown) {
    let text = typeof value === "string" ? value : "";
    if (this.adminToken) text = text.split(this.adminToken).join("[redacted]");
    return text.replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, 300);
  }

  private async post(path: string, data: unknown, token?: string): Promise<ApiOutcome> {
    const headers: Record<string, string> = { "content-type": "application/json", accept: "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: "POST", headers, body: JSON.stringify(data), redirect: "error", signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
      return { kind: "unknown", message: timedOut ? `Certification API did not answer within ${this.timeoutMs} ms` : "Certification API request failed" };
    }
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const error = (payload as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    if (response.status >= 400 && response.status < 500) {
      return {
        kind: "rejected", status: response.status,
        code: this.clean(error?.code) || `http_${response.status}`, message: this.clean(error?.message) || "Request refused",
      };
    }
    if (response.ok) {
      const { uid, txHash } = (payload ?? {}) as { uid?: unknown; txHash?: unknown };
      if (typeof uid === "string" && BYTES32.test(uid) && uid !== ZERO_BYTES32 && typeof txHash === "string" && BYTES32.test(txHash)) {
        return { kind: "ok", value: { uid: uid.toLowerCase(), txHash: txHash.toLowerCase() } };
      }
      return { kind: "unknown", message: `Certification API returned HTTP ${response.status} without a UID and transaction hash` };
    }
    const code = this.clean(error?.code);
    return { kind: "unknown", message: `Certification API returned HTTP ${response.status}${code ? ` ${code}` : ""}` };
  }
}

// ---- Read-only access to EAS on Base ----

export interface OnchainAttestation {
  uid: string; schema: string; attester: string; recipient: string; refUID: string;
  expirationTime: bigint; revocationTime: bigint; data: Hex;
}

export interface EasReader {
  chainId(): Promise<number>;
  /** EIP-712 version the EAS SDK uses: `VERSION()` on legacy deployments, otherwise `version()`. */
  eip712Version(): Promise<string>;
  domainSeparator(): Promise<string>;
  getNonce(address: string): Promise<bigint>;
  getAttestation(uid: string): Promise<OnchainAttestation | null>;
}

const EAS_ABI = parseAbi([
  "function getNonce(address account) view returns (uint256)",
  "function version() view returns (string)",
  "function VERSION() view returns (string)",
  "function getDomainSeparator() view returns (bytes32)",
  "function getAttestation(bytes32 uid) view returns ((bytes32 uid, bytes32 schema, uint64 time, uint64 expirationTime, uint64 revocationTime, bytes32 refUID, address recipient, address attester, bool revocable, bytes data))",
]);

export function viemEasReader(rpcUrl = DEFAULT_RPC_URL, easAddress = DEFAULT_EAS_ADDRESS): EasReader {
  const client = createPublicClient({ chain: base, transport: http(rpcUrl, { timeout: 15_000, retryCount: 1 }) });
  const address = getAddress(easAddress);
  return {
    chainId: () => client.getChainId(),
    async eip712Version() {
      try {
        return await client.readContract({ address, abi: EAS_ABI, functionName: "VERSION" });
      } catch {
        return client.readContract({ address, abi: EAS_ABI, functionName: "version" });
      }
    },
    domainSeparator: () => client.readContract({ address, abi: EAS_ABI, functionName: "getDomainSeparator" }),
    getNonce: account => client.readContract({ address, abi: EAS_ABI, functionName: "getNonce", args: [getAddress(account)] }),
    async getAttestation(uid) {
      const a = await client.readContract({ address, abi: EAS_ABI, functionName: "getAttestation", args: [uid as Hex] });
      if (a.uid === ZERO_BYTES32) return null;
      return {
        uid: a.uid, schema: a.schema, attester: a.attester, recipient: a.recipient, refUID: a.refUID,
        expirationTime: a.expirationTime, revocationTime: a.revocationTime, data: a.data,
      };
    },
  };
}

// ---- Accreditation and issuance state ----

export const REVIEW_STATUSES = [
  "submitted", "returned", "rejected", "accrediting", "needs_reconciliation", "accreditation_failed", "accredited",
] as const;
export type ReviewStatus = typeof REVIEW_STATUSES[number];
export type MasterStatus = "signing" | "submitting" | "needs_reconciliation" | "failed" | "issued";
export type AccreditationRequest = { issuer: string; methodologyId: string; scope: string; expiresAt: number };

type StoredReview = Exclude<ReviewStatus, "submitted">;
type ReviewRow = {
  projectId: string; digest: string; status: StoredReview; comment: string | null; request: string | null;
  accreditationUid: string | null; accreditationTx: string | null; error: string | null; decidedBy: string; updatedAt: string;
};
type SubmittedPackage = {
  projectId: string; projectName: string; issuerAddress: string; digest: string; revision: number;
  manifest: string; receipt: string; createdAt: string;
};
type MasterRequest = { digest: string; issuer: string; fields: MasterFields; nonce: string; deadline: number; typedData: AttestTypedData };
type MasterRow = {
  projectId: string; digest: string; status: MasterStatus; request: string; uid: string | null; txHash: string | null;
  error: string | null; updatedAt: string;
};

const reviewColumns = `project_id AS projectId, digest, status, comment, request, accreditation_uid AS accreditationUid,
  accreditation_tx AS accreditationTx, error, decided_by AS decidedBy, updated_at AS updatedAt`;
const masterColumns = `project_id AS projectId, digest, status, request, uid, tx_hash AS txHash, error, updated_at AS updatedAt`;
const packageColumns = `p.project_id AS projectId, pr.name AS projectName, pr.issuer_address AS issuerAddress, p.digest,
  p.revision, p.manifest, p.receipt, p.created_at AS createdAt`;

const NEXT_ACTION: Record<ReviewStatus, string> = {
  submitted: "Wait for the Licensr review of this digest.",
  returned: "Address the remarks, edit the draft, verify a new package and submit its digest.",
  rejected: "Fix the stated reason, then verify and submit a new package for accreditation.",
  accrediting: "Licensr is writing the accreditation record.",
  needs_reconciliation: "Licensr is reconciling the accreditation record. Issuance stays closed until it is confirmed.",
  accreditation_failed: "Licensr will retry the accreditation record. Issuance stays closed until it is confirmed.",
  accredited: "Review the fields and sign the Master Certificate with the issuer wallet.",
};

const parse = <T>(value: string): T => JSON.parse(value);
const iso = (ms: number) => new Date(ms).toISOString();

function bytes32(value: unknown, field: string) {
  if (typeof value !== "string" || !BYTES32.test(value) || value === ZERO_BYTES32) invalid(`${field} must be a non-zero bytes32 hex value`);
  return value.toLowerCase();
}

function same(a: string, b: string) {
  return a.toLowerCase() === b.toLowerCase();
}

export interface CertificationOptions {
  /** CERTIFICATION_API_URL. Without it, approval and issuance return 503. */
  apiUrl?: string;
  /** ADMIN_TOKEN of the certification API, sent only as a Bearer token on `POST /accreditations`. */
  adminToken?: string;
  timeoutMs?: number;
  client?: CertificationClient;
  /** EAS reads on Base. Default: viem over RPC_URL. */
  reader?: EasReader;
  rpcUrl?: string;
  easAddress?: string;
  schemaUids?: { accreditation: string; master: string };
  licensrAddress?: string;
  now?: () => number;
}

export function certificationOptionsFromEnv(env: Record<string, string | undefined> = Bun.env): CertificationOptions {
  const timeout = env.CERTIFICATION_TIMEOUT_MS;
  return {
    apiUrl: env.CERTIFICATION_API_URL || undefined,
    adminToken: env.ADMIN_TOKEN || undefined,
    timeoutMs: timeout ? Number(timeout) : undefined,
    rpcUrl: env.RPC_URL || DEFAULT_RPC_URL,
    easAddress: env.EAS_ADDRESS || DEFAULT_EAS_ADDRESS,
    schemaUids: {
      accreditation: env.SCHEMA_UID_ACCREDITATION || DEFAULT_SCHEMA_UIDS.accreditation,
      master: env.SCHEMA_UID_MASTER || DEFAULT_SCHEMA_UIDS.master,
    },
    licensrAddress: env.LICENSR_ADDRESS || DEFAULT_LICENSR_ADDRESS,
  };
}

export class Certification {
  readonly client: CertificationClient | null;
  private readonly readerOverride?: EasReader;
  private readerInstance?: EasReader;
  private readonly rpcUrl: string;
  readonly easAddress: string;
  readonly schemaUids: { accreditation: string; master: string };
  readonly licensrAddress: string;
  private readonly now: () => number;
  /** Writes in flight in this process. A stored in-flight state without an entry here needs reconciliation. */
  private readonly inFlight = new Set<string>();

  constructor(readonly workspace: Workspace, options: CertificationOptions = {}) {
    this.client = options.client ?? (options.apiUrl ? new CertificationClient(options.apiUrl, options.adminToken, options.timeoutMs) : null);
    this.readerOverride = options.reader;
    this.rpcUrl = options.rpcUrl ?? DEFAULT_RPC_URL;
    this.easAddress = getAddress(options.easAddress ?? DEFAULT_EAS_ADDRESS);
    const uids = options.schemaUids ?? DEFAULT_SCHEMA_UIDS;
    this.schemaUids = { accreditation: bytes32(uids.accreditation, "SCHEMA_UID_ACCREDITATION"), master: bytes32(uids.master, "SCHEMA_UID_MASTER") };
    this.licensrAddress = getAddress(normalizeAddress(options.licensrAddress ?? DEFAULT_LICENSR_ADDRESS, "LICENSR_ADDRESS"));
    this.now = options.now ?? Date.now;
    workspace.db.exec(`
      CREATE TABLE IF NOT EXISTS package_review (
        project_id TEXT NOT NULL,
        digest TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('returned', 'rejected', 'accrediting', 'needs_reconciliation', 'accreditation_failed', 'accredited')),
        comment TEXT,
        request TEXT,
        accreditation_uid TEXT UNIQUE,
        accreditation_tx TEXT,
        error TEXT,
        decided_by TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (project_id, digest),
        FOREIGN KEY (project_id, digest) REFERENCES package(project_id, digest),
        CHECK ((status = 'accredited') = (accreditation_uid IS NOT NULL))
      );
      CREATE TABLE IF NOT EXISTS package_review_event (
        project_id TEXT NOT NULL,
        digest TEXT NOT NULL,
        status TEXT NOT NULL,
        comment TEXT,
        actor TEXT NOT NULL,
        at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS master_issue (
        project_id TEXT NOT NULL,
        digest TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('signing', 'submitting', 'needs_reconciliation', 'failed', 'issued')),
        request TEXT NOT NULL,
        uid TEXT UNIQUE,
        tx_hash TEXT,
        error TEXT,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (project_id, digest),
        FOREIGN KEY (project_id, digest) REFERENCES package_review(project_id, digest),
        CHECK ((status = 'issued') = (uid IS NOT NULL))
      );
    `);
  }

  private get reader(): EasReader {
    return this.readerOverride ?? (this.readerInstance ??= viemEasReader(this.rpcUrl, this.easAddress));
  }

  private get<T>(sql: string, ...params: SQLQueryBindings[]) {
    return this.workspace.db.query<T, SQLQueryBindings[]>(sql).get(...params);
  }

  private all<T>(sql: string, ...params: SQLQueryBindings[]) {
    return this.workspace.db.query<T, SQLQueryBindings[]>(sql).all(...params);
  }

  private execute(sql: string, ...params: SQLQueryBindings[]) {
    return this.workspace.db.query(sql).run(...params);
  }

  private write<T>(operation: () => T): T {
    return this.workspace.db.transaction(operation).immediate();
  }

  private nowSeconds() {
    return Math.floor(this.now() / 1000);
  }

  private requireClient() {
    if (!this.client) throw new WorkspaceError(503, "certification_unavailable", "CERTIFICATION_API_URL is not configured");
    return this.client;
  }

  private async chain<T>(read: () => Promise<T>): Promise<T> {
    try {
      return await read();
    } catch {
      throw new WorkspaceError(502, "chain_unavailable", "Reading EAS on Base failed, try again");
    }
  }

  private futureTime(value: unknown, field: string) {
    const seconds = integer(value, field, 1);
    if (seconds <= this.nowSeconds() + 60) invalid(`${field} must be Unix seconds in the future`);
    return seconds;
  }

  // ---- Packages and reviews ----

  private submittedByDigest(digestInput: unknown) {
    const digest = string(digestInput, "digest", 64);
    const rows = this.all<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.digest = ? AND p.receipt IS NOT NULL`, digest);
    if (!rows.length) throw new WorkspaceError(404, "not_found", "Submitted package not found");
    if (rows.length > 1) conflict("digest_ambiguous", "The digest matches several projects");
    return rows[0];
  }

  private submittedPackage(projectId: string, digestInput: unknown) {
    const digest = string(digestInput, "digest", 64);
    const row = this.get<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.project_id = ? AND p.digest = ? AND p.receipt IS NOT NULL`, projectId, digest);
    if (!row) throw new WorkspaceError(404, "not_found", "Submitted package not found");
    return row;
  }

  private reviewRow(projectId: string, digest: string) {
    return this.get<ReviewRow>(`SELECT ${reviewColumns} FROM package_review WHERE project_id = ? AND digest = ?`, projectId, digest);
  }

  private reviewStatus(projectId: string, row: ReviewRow | null): ReviewStatus {
    if (!row) return "submitted";
    if (row.status === "accrediting" && !this.inFlight.has(`review:${projectId}:${row.digest}`)) return "needs_reconciliation";
    return row.status;
  }

  private setReview(pkg: SubmittedPackage, status: StoredReview, actor: string, values: {
    comment?: string | null; request?: AccreditationRequest; uid?: string | null; txHash?: string | null; error?: string | null;
  } = {}) {
    const at = iso(this.now());
    const existing = this.reviewRow(pkg.projectId, pkg.digest);
    const request = values.request ? canonicalJson(values.request) : existing?.request ?? null;
    const comment = values.comment !== undefined ? values.comment : existing?.comment ?? null;
    this.execute(`INSERT INTO package_review (project_id, digest, status, comment, request, accreditation_uid, accreditation_tx, error,
        decided_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (project_id, digest) DO UPDATE SET status = excluded.status, comment = excluded.comment, request = excluded.request,
        accreditation_uid = excluded.accreditation_uid, accreditation_tx = excluded.accreditation_tx, error = excluded.error,
        decided_by = excluded.decided_by, updated_at = excluded.updated_at`,
    pkg.projectId, pkg.digest, status, comment, request, values.uid ?? null, values.txHash ?? null, values.error ?? null, actor, at);
    this.execute("INSERT INTO package_review_event VALUES (?, ?, ?, ?, ?, ?)",
      pkg.projectId, pkg.digest, status, values.error ?? (values.comment !== undefined ? values.comment : null), actor, at);
  }

  private adminView(pkg: SubmittedPackage) {
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    const request = row?.request ? parse<AccreditationRequest>(row.request) : null;
    const version = this.workspace.version(pkg.projectId, pkg.revision);
    return {
      projectId: pkg.projectId, projectName: pkg.projectName, issuerAddress: pkg.issuerAddress, digest: pkg.digest,
      revision: pkg.revision, receipt: parse(pkg.receipt), status: this.reviewStatus(pkg.projectId, row),
      comment: row?.comment ?? null, request, accreditationUid: row?.accreditationUid ?? null,
      accreditationTxHash: row?.accreditationTx ?? null, error: row?.error ?? null, decidedBy: row?.decidedBy ?? null,
      updatedAt: row?.updatedAt ?? null,
      defaults: { methodologyId: version.standParameters.assessmentId, assessmentVersion: version.standParameters.assessmentVersion },
      history: this.all<{ status: string; comment: string | null; actor: string; at: string }>(`SELECT status, comment, actor, at
        FROM package_review_event WHERE project_id = ? AND digest = ? ORDER BY rowid`, pkg.projectId, pkg.digest),
    };
  }

  /** Admin queue of submitted packages. */
  packages(status: ReviewStatus | "all" = "submitted") {
    const rows = this.all<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.receipt IS NOT NULL ORDER BY p.rowid DESC`);
    return rows.map(row => this.adminView(row)).filter(view => status === "all" || view.status === status);
  }

  packageDetail(digest: unknown) {
    const pkg = this.submittedByDigest(digest);
    return { ...this.adminView(pkg), manifest: parse<PackageManifest>(pkg.manifest) };
  }

  /** Returns the package for rework: the receipt stays, the issuer submits a new digest. */
  returnPackage(digest: unknown, comment: string, adminId: string) {
    return this.close(digest, "returned", comment, adminId);
  }

  /** Closes the accreditation request with a reason. */
  rejectPackage(digest: unknown, comment: string, adminId: string) {
    return this.close(digest, "rejected", comment, adminId);
  }

  private close(digest: unknown, status: "returned" | "rejected", comment: string, adminId: string) {
    const pkg = this.submittedByDigest(digest);
    return this.write(() => {
      const current = this.reviewStatus(pkg.projectId, this.reviewRow(pkg.projectId, pkg.digest));
      if (current !== "submitted" && current !== "accreditation_failed") {
        conflict("package_not_open", `The package is ${current} and cannot be ${status}`);
      }
      this.setReview(pkg, status, adminId, { comment });
      return this.adminView(pkg);
    });
  }

  /** Approves the digest and writes the accreditation through `POST /accreditations`. No automatic retry. */
  async approve(digest: unknown, input: { methodologyId?: unknown; scope?: unknown; expiresAt?: unknown }, adminId: string) {
    const client = this.requireClient();
    if (!client.canAccredit) throw new WorkspaceError(503, "certification_unavailable", "The certification API admin token is not configured");
    const pkg = this.submittedByDigest(digest);
    this.workspace.requireApproved(pkg.issuerAddress);
    const version = this.workspace.version(pkg.projectId, pkg.revision);
    const request: AccreditationRequest = {
      issuer: getAddress(pkg.issuerAddress),
      methodologyId: input.methodologyId === undefined ? version.standParameters.assessmentId : string(input.methodologyId, "methodologyId", 200),
      scope: string(input.scope, "scope", 200),
      expiresAt: this.futureTime(input.expiresAt, "expiresAt"),
    };
    this.write(() => {
      const current = this.reviewStatus(pkg.projectId, this.reviewRow(pkg.projectId, pkg.digest));
      if (current !== "submitted" && current !== "accreditation_failed") conflict("package_not_open", `The package is ${current}`);
      this.setReview(pkg, "accrediting", adminId, { comment: null, request });
      this.inFlight.add(`review:${pkg.projectId}:${pkg.digest}`);
    });
    return this.sendAccreditation(client, pkg, request, adminId);
  }

  /** Repeats the stored request after an established refusal, or after the admin confirmed that no record exists. */
  async retryAccreditation(digest: unknown, confirmNoRecord: boolean, adminId: string) {
    const client = this.requireClient();
    const pkg = this.submittedByDigest(digest);
    const request = this.write(() => {
      const row = this.reviewRow(pkg.projectId, pkg.digest);
      const current = this.reviewStatus(pkg.projectId, row);
      if (current === "needs_reconciliation" && !confirmNoRecord) {
        conflict("reconciliation_required", "Check the Licensr transactions first. Bind the UID if the record exists, or confirm that it does not");
      }
      if ((current !== "needs_reconciliation" && current !== "accreditation_failed") || !row?.request) {
        conflict("retry_not_allowed", `The package is ${current}`);
      }
      const stored = parse<AccreditationRequest>(row.request);
      this.setReview(pkg, "accrediting", adminId, { comment: confirmNoRecord ? "Retry after confirming no record" : null });
      this.inFlight.add(`review:${pkg.projectId}:${pkg.digest}`);
      return stored;
    });
    return this.sendAccreditation(client, pkg, request, adminId);
  }

  private async sendAccreditation(client: CertificationClient, pkg: SubmittedPackage, request: AccreditationRequest, adminId: string) {
    const key = `review:${pkg.projectId}:${pkg.digest}`;
    try {
      let outcome: ApiOutcome;
      try {
        outcome = await client.accredit(request);
      } catch {
        outcome = { kind: "unknown", message: "Certification API request failed" };
      }
      this.write(() => {
        if (outcome.kind === "ok") {
          const taken = this.get<{ digest: string }>("SELECT digest FROM package_review WHERE accreditation_uid = ?", outcome.value.uid);
          if (taken) {
            this.setReview(pkg, "needs_reconciliation", adminId, { error: "The returned UID is already bound to another package" });
          } else {
            this.setReview(pkg, "accredited", adminId, { uid: outcome.value.uid, txHash: outcome.value.txHash });
          }
        } else if (outcome.kind === "rejected") {
          this.setReview(pkg, "accreditation_failed", adminId, { error: `${outcome.code}: ${outcome.message}` });
        } else {
          this.setReview(pkg, "needs_reconciliation", adminId, { error: outcome.message });
        }
      });
    } finally {
      this.inFlight.delete(key);
    }
    return this.adminView(pkg);
  }

  /** Binds a UID the admin found on chain after an unknown outcome. The record must match the stored request. */
  async bindAccreditation(digest: unknown, uidInput: unknown, txInput: unknown, adminId: string) {
    const uid = bytes32(uidInput, "uid");
    const txHash = txInput === undefined || txInput === null || txInput === "" ? null : bytes32(txInput, "txHash");
    const pkg = this.submittedByDigest(digest);
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    if (this.reviewStatus(pkg.projectId, row) !== "needs_reconciliation" || !row?.request) {
      conflict("bind_not_allowed", "Only an accreditation that needs reconciliation can be bound");
    }
    const request = parse<AccreditationRequest>(row.request);
    const record = await this.chain(() => this.reader.getAttestation(uid));
    this.checkAccreditation(record, request, false);
    return this.write(() => {
      const current = this.reviewRow(pkg.projectId, pkg.digest);
      if (this.reviewStatus(pkg.projectId, current) !== "needs_reconciliation") conflict("bind_not_allowed", "The accreditation state changed");
      const taken = this.get<{ digest: string }>("SELECT digest FROM package_review WHERE accreditation_uid = ?", uid);
      if (taken) conflict("uid_already_bound", "This UID is already bound to another package");
      this.setReview(pkg, "accredited", adminId, { uid, txHash, comment: "UID bound after reconciliation" });
      return this.adminView(pkg);
    });
  }

  /** Confirms that an on-chain record is the accreditation Licensr requested for this issuer. */
  private checkAccreditation(record: OnchainAttestation | null, request: AccreditationRequest, live: boolean) {
    const fail = (reason: string): never => conflict("accreditation_mismatch", reason);
    if (!record) return fail("No EAS record has this UID");
    if (!same(record.schema, this.schemaUids.accreditation)) fail("The record does not use the accreditation schema");
    if (!same(record.attester, this.licensrAddress)) fail("The record is not signed by the Licensr address");
    if (!same(record.recipient, request.issuer)) fail("The record is not issued to this issuer EOA");
    if (record.expirationTime !== BigInt(request.expiresAt)) fail("The record expiry differs from the approved request");
    let data: { methodologyId: string; scope: string };
    try {
      data = decodeAccreditationData(record.data);
    } catch {
      return fail("The record data cannot be decoded");
    }
    if (data.methodologyId !== request.methodologyId || data.scope !== request.scope) fail("The record methodology or scope differs from the approved request");
    if (record.revocationTime !== 0n) fail("The accreditation is revoked");
    if (live && record.expirationTime !== 0n && record.expirationTime <= BigInt(this.nowSeconds())) fail("The accreditation has expired");
  }

  // ---- Issuer views ----

  private issuerReview(pkg: SubmittedPackage) {
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    const status = this.reviewStatus(pkg.projectId, row);
    const request = row?.request ? parse<AccreditationRequest>(row.request) : null;
    return {
      digest: pkg.digest, revision: pkg.revision, receipt: parse(pkg.receipt), status,
      comment: status === "returned" || status === "rejected" ? row?.comment ?? null : null,
      accreditationUid: status === "accredited" ? row?.accreditationUid ?? null : null,
      accreditationTxHash: status === "accredited" ? row?.accreditationTx ?? null : null,
      scope: request?.scope ?? null, methodologyId: request?.methodologyId ?? null, expiresAt: request?.expiresAt ?? null,
      issuanceOpen: status === "accredited", nextAction: NEXT_ACTION[status],
    };
  }

  /** Review status of each submitted digest of the project, newest first. */
  projectReviews(projectId: string) {
    return this.all<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.project_id = ? AND p.receipt IS NOT NULL ORDER BY p.rowid DESC`, projectId).map(pkg => this.issuerReview(pkg));
  }

  private accredited(projectId: string, digest: unknown) {
    const pkg = this.submittedPackage(projectId, digest);
    const review = this.issuerReview(pkg);
    if (review.status !== "accredited") {
      const why = review.comment ? ` (${review.comment})` : "";
      conflict("accreditation_required", `Issuance is closed: the package is ${review.status}${why}. ${review.nextAction}`);
    }
    const row = this.reviewRow(projectId, pkg.digest)!;
    return { pkg, row, request: parse<AccreditationRequest>(row.request!) };
  }

  /** Master fields recomputed from the approved package: the assessment file must still match the manifest. */
  private masterBase(pkg: SubmittedPackage, accreditationUid: string, scope: string) {
    const manifest = parse<PackageManifest>(pkg.manifest);
    const version = this.workspace.version(pkg.projectId, pkg.revision);
    const file = manifest.files.find(entry => entry.path === "assessment.json");
    if (!version.assessmentText || !file || file.sha256 !== sha256(version.assessmentText)) {
      conflict("package_mismatch", "The assessment file no longer matches the approved package");
    }
    const snapshot = parse<{ parameters: MethodologyParameters; standParameters: { assessmentId: string; assessmentVersion: string } }>(version.assessmentText);
    return {
      accreditationUid,
      assessmentId: snapshot.standParameters.assessmentId,
      assessmentVersion: snapshot.standParameters.assessmentVersion,
      assessmentHash: hashAssessment(version.assessmentText),
      scope,
      criteria: masterCriteria(snapshot.parameters),
    };
  }

  private masterRow(projectId: string, digest: string) {
    return this.get<MasterRow>(`SELECT ${masterColumns} FROM master_issue WHERE project_id = ? AND digest = ?`, projectId, digest);
  }

  private masterStatus(row: MasterRow | null): MasterStatus | null {
    if (!row) return null;
    if (row.status === "submitting" && !this.inFlight.has(`master:${row.projectId}:${row.digest}`)) return "needs_reconciliation";
    return row.status;
  }

  private issueView(row: MasterRow | null) {
    const status = this.masterStatus(row);
    if (!row || !status) return null;
    const request = parse<MasterRequest>(row.request);
    return {
      status, uid: row.uid, txHash: row.txHash, error: row.error, updatedAt: row.updatedAt,
      expiresAt: request.fields.expiresAt, deadline: request.deadline, nonce: request.nonce,
      typedData: status === "signing" ? request.typedData : null,
    };
  }

  /** Issuance screen: everything the issuer checks before signing. */
  masterView(projectId: string, issuer: string, digestInput?: unknown) {
    const reviews = this.projectReviews(projectId);
    const target = digestInput === undefined || digestInput === null
      ? reviews.find(review => review.status === "accredited") ?? reviews[0]
      : reviews.find(review => review.digest === digestInput);
    const common = { issuer: getAddress(issuer), chainId: BASE_CHAIN_ID, network: "Base mainnet", reviews };
    if (!target) return { ...common, ready: false, digest: null, reason: "Submit a verified package first." };
    if (target.status !== "accredited") {
      const why = target.comment ? ` Reason: ${target.comment}.` : "";
      return { ...common, ready: false, digest: target.digest, reason: `Issuance is closed: the package is ${target.status}.${why} ${target.nextAction}` };
    }
    const { pkg, row, request } = this.accredited(projectId, target.digest);
    const fields = this.masterBase(pkg, row.accreditationUid!, request.scope);
    const issue = this.issueView(this.masterRow(projectId, pkg.digest));
    const blocked = issue && ["submitting", "needs_reconciliation", "issued"].includes(issue.status);
    return {
      ...common, ready: !blocked, digest: pkg.digest,
      reason: issue?.status === "issued" ? "The Master Certificate is issued."
        : blocked ? "The last submission has an unknown outcome. Reconcile it before signing again." : null,
      accreditation: {
        uid: row.accreditationUid, txHash: row.accreditationTx, scope: request.scope, methodologyId: request.methodologyId,
        expiresAt: request.expiresAt,
      },
      ...fields, assessmentHashAlgorithm: "keccak256", issue,
      explorer: issue?.uid ? `https://base.easscan.org/attestation/view/${issue.uid}` : null,
    };
  }

  /** Reads the nonce and the EAS domain, rechecks the accreditation and stores the typed data to sign. */
  async prepareMaster(projectId: string, issuer: string, input: { digest?: unknown; expiresAt?: unknown }) {
    this.requireClient();
    const { pkg, row, request } = this.accredited(projectId, input.digest);
    if (!same(request.issuer, issuer)) throw new WorkspaceError(403, "issuer_mismatch", "The signed-in wallet is not the accredited issuer EOA");
    const blocked = (status: MasterStatus | null) => status === "submitting" || status === "needs_reconciliation" || status === "issued";
    if (blocked(this.masterStatus(this.masterRow(projectId, pkg.digest)))) {
      conflict("master_locked", "This package already has an issued or unreconciled Master Certificate");
    }
    const expiresAt = this.futureTime(input.expiresAt, "expiresAt");
    if (request.expiresAt !== 0 && expiresAt > request.expiresAt) invalid("expiresAt must not exceed the accreditation expiry");
    const fields: MasterFields = { ...this.masterBase(pkg, row.accreditationUid!, request.scope), expiresAt };
    const [chainId, record, nonce, easVersion, separator] = await this.chain(() => Promise.all([
      this.reader.chainId(), this.reader.getAttestation(row.accreditationUid!), this.reader.getNonce(request.issuer),
      this.reader.eip712Version(), this.reader.domainSeparator(),
    ]));
    if (chainId !== BASE_CHAIN_ID) conflict("wrong_chain", "The RPC endpoint is not Base mainnet");
    this.checkAccreditation(record, request, true);
    if (!supportedEasVersion(easVersion)) conflict("eas_version_unsupported", `EAS ${easVersion} has no attester-bound delegated attestations`);
    if (!same(domainSeparator({ domain: easDomain(easVersion, this.easAddress) }), separator)) {
      conflict("eas_domain_mismatch", "The EAS EIP-712 domain differs from the expected Base mainnet domain");
    }
    const deadline = this.nowSeconds() + SIGNATURE_TTL_SECONDS;
    const typedData = attestTypedData({
      easVersion, easAddress: this.easAddress, attester: request.issuer, schema: this.schemaUids.master,
      refUID: fields.accreditationUid, expirationTime: expiresAt, data: encodeMasterData(fields), nonce, deadline,
    });
    const stored: MasterRequest = { digest: pkg.digest, issuer: getAddress(request.issuer), fields, nonce: nonce.toString(), deadline, typedData };
    this.write(() => {
      if (this.reviewStatus(projectId, this.reviewRow(projectId, pkg.digest)) !== "accredited") conflict("accreditation_required", "The accreditation changed");
      if (blocked(this.masterStatus(this.masterRow(projectId, pkg.digest)))) conflict("master_locked", "The issuance state changed");
      this.execute(`INSERT INTO master_issue (project_id, digest, status, request, uid, tx_hash, error, updated_at)
        VALUES (?, ?, 'signing', ?, NULL, NULL, NULL, ?)
        ON CONFLICT (project_id, digest) DO UPDATE SET status = 'signing', request = excluded.request, uid = NULL, tx_hash = NULL,
          error = NULL, updated_at = excluded.updated_at`, projectId, pkg.digest, canonicalJson(stored), iso(this.now()));
    });
    return { digest: pkg.digest, issuer: stored.issuer, chainId: BASE_CHAIN_ID, fields, deadline, typedData };
  }

  /** Verifies the signature locally, then sends it with the same fields to `POST /master-certificates`. */
  async submitMaster(projectId: string, issuer: string, input: { digest?: unknown; issuer?: unknown; chainId?: unknown; signature?: unknown }) {
    const client = this.requireClient();
    const digest = string(input.digest, "digest", 64);
    const row = this.masterRow(projectId, digest);
    const status = this.masterStatus(row);
    if (!row || status !== "signing") conflict("master_not_prepared", status ? `The issuance is ${status}` : "Prepare the Master Certificate first");
    const request = parse<MasterRequest>(row.request);
    const chainId = typeof input.chainId === "string" && /^0x[0-9a-f]+$/i.test(input.chainId) ? Number(BigInt(input.chainId)) : input.chainId;
    if (chainId !== BASE_CHAIN_ID) conflict("wrong_chain", "Switch the wallet to Base mainnet (chain ID 8453) and sign again");
    const signer = normalizeAddress(input.issuer, "issuer");
    if (signer !== issuer.toLowerCase() || !same(signer, request.issuer)) {
      throw new WorkspaceError(403, "issuer_mismatch", "The signing wallet is not the accredited issuer EOA");
    }
    if (request.deadline <= this.nowSeconds() + 30) conflict("signature_expired", "The signing window has closed. Prepare and sign again");
    const signature = splitSignature(input.signature);
    if (!(await verifyAttestSignature(request.typedData, request.issuer, input.signature as string))) {
      throw new WorkspaceError(403, "invalid_signature", "The signature does not match the prepared fields, the issuer EOA or Base mainnet");
    }
    const key = `master:${projectId}:${digest}`;
    this.write(() => {
      if (this.reviewStatus(projectId, this.reviewRow(projectId, digest)) !== "accredited") conflict("accreditation_required", "The accreditation changed");
      const claimed = this.execute(`UPDATE master_issue SET status = 'submitting', error = NULL, updated_at = ?
        WHERE project_id = ? AND digest = ? AND status = 'signing' AND request = ?`, iso(this.now()), projectId, digest, row.request);
      if (claimed.changes !== 1) conflict("master_not_prepared", "The prepared fields changed. Sign again");
      this.inFlight.add(key);
    });
    try {
      let outcome: ApiOutcome;
      try {
        outcome = await client.issueMaster({ ...request.fields, issuer: request.issuer, signature, deadline: request.deadline });
      } catch {
        outcome = { kind: "unknown", message: "Certification API request failed" };
      }
      this.write(() => {
        const at = iso(this.now());
        if (outcome.kind === "ok") {
          const taken = this.get<{ digest: string }>("SELECT digest FROM master_issue WHERE uid = ?", outcome.value.uid);
          if (taken) {
            this.execute("UPDATE master_issue SET status = 'needs_reconciliation', error = ?, updated_at = ? WHERE project_id = ? AND digest = ?",
              "The returned UID is already bound to another package", at, projectId, digest);
          } else {
            this.execute("UPDATE master_issue SET status = 'issued', uid = ?, tx_hash = ?, error = NULL, updated_at = ? WHERE project_id = ? AND digest = ?",
              outcome.value.uid, outcome.value.txHash, at, projectId, digest);
          }
        } else if (outcome.kind === "rejected") {
          this.execute("UPDATE master_issue SET status = 'failed', error = ?, updated_at = ? WHERE project_id = ? AND digest = ?",
            `${outcome.code}: ${outcome.message}`, at, projectId, digest);
        } else {
          this.execute("UPDATE master_issue SET status = 'needs_reconciliation', error = ?, updated_at = ? WHERE project_id = ? AND digest = ?",
            outcome.message, at, projectId, digest);
        }
      });
    } finally {
      this.inFlight.delete(key);
    }
    return this.masterView(projectId, issuer, digest);
  }

  /**
   * After an unknown outcome: bind the Master Certificate UID found on chain (checked against the signed fields),
   * or establish a failure: the deadline passed and the EAS nonce did not move, so the signature can never be used.
   */
  async reconcileMaster(projectId: string, issuer: string, input: { digest?: unknown; uid?: unknown; txHash?: unknown }) {
    const digest = string(input.digest, "digest", 64);
    const row = this.masterRow(projectId, digest);
    if (!row || this.masterStatus(row) !== "needs_reconciliation") conflict("reconcile_not_allowed", "Only an issuance with an unknown outcome can be reconciled");
    const request = parse<MasterRequest>(row.request);
    if (!same(request.issuer, issuer)) throw new WorkspaceError(403, "issuer_mismatch", "The signed-in wallet is not the issuer EOA");
    let message: string;
    let update: { status: MasterStatus; uid?: string; txHash?: string | null; error: string | null } | null = null;
    if (input.uid !== undefined && input.uid !== null && input.uid !== "") {
      const uid = bytes32(input.uid, "uid");
      const txHash = input.txHash === undefined || input.txHash === null || input.txHash === "" ? null : bytes32(input.txHash, "txHash");
      const record = await this.chain(() => this.reader.getAttestation(uid));
      const fail = (reason: string): never => conflict("master_mismatch", reason);
      if (!record) return fail("No EAS record has this UID");
      if (!same(record.schema, this.schemaUids.master)) fail("The record does not use the Master Certificate schema");
      if (!same(record.attester, request.issuer)) fail("The record is not signed by the issuer EOA");
      if (!same(record.refUID, request.fields.accreditationUid)) fail("The record does not reference the accreditation");
      if (!same(record.recipient, ZERO_ADDRESS)) fail("The record has a recipient");
      if (record.expirationTime !== BigInt(request.fields.expiresAt)) fail("The record expiry differs from the signed fields");
      if (!same(record.data, encodeMasterData(request.fields))) fail("The record data differs from the signed fields");
      update = { status: "issued", uid, txHash, error: null };
      message = "The Master Certificate UID is bound.";
    } else {
      const nonce = await this.chain(() => this.reader.getNonce(request.issuer));
      if (nonce === BigInt(request.nonce) && this.nowSeconds() > request.deadline) {
        update = { status: "failed", error: "The signature expired unused. Prepare and sign again" };
        message = "No record was written: the signature expired and the EAS nonce did not change. Sign again.";
      } else if (nonce === BigInt(request.nonce)) {
        message = `The signature is still valid until ${iso(request.deadline * 1000)}. Check again after that time.`;
      } else {
        message = "The EAS nonce of the issuer moved: the signature may have been used. Find the Master Certificate UID by attester and bind it.";
      }
    }
    if (update) {
      const values = update;
      this.write(() => {
        const current = this.masterRow(projectId, digest);
        if (this.masterStatus(current) !== "needs_reconciliation") conflict("reconcile_not_allowed", "The issuance state changed");
        if (values.uid && this.get("SELECT digest FROM master_issue WHERE uid = ?", values.uid)) conflict("uid_already_bound", "This UID is already bound");
        this.execute("UPDATE master_issue SET status = ?, uid = ?, tx_hash = ?, error = ?, updated_at = ? WHERE project_id = ? AND digest = ?",
          values.status, values.uid ?? null, values.txHash ?? null, values.error, iso(this.now()), projectId, digest);
      });
    }
    return { message, view: this.masterView(projectId, issuer, digest) };
  }
}

export const REVIEW_FILTERS = [...REVIEW_STATUSES, "all"] as const;
export const reviewFilter = (value: unknown) => choice(value ?? "submitted", REVIEW_FILTERS, "status");
