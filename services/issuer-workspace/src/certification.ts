import type { SQLQueryBindings } from "bun:sqlite";
import {
  createPublicClient, decodeAbiParameters, decodeFunctionData, domainSeparator, encodeAbiParameters, getAddress, http, parseAbi,
  parseAbiParameters, parseEventLogs, parseSignature, TransactionNotFoundError, TransactionReceiptNotFoundError, verifyTypedData,
  type Hex,
} from "viem";
import { base } from "viem/chains";
import { ISSUER_RULES } from "../../agent-check/src/methodologyParams";
import { SPENDING_RULES } from "../../agent-check/src/scenarios/spendingVerdict";
import {
  canonicalJson, choice, conflict, hashAssessment, integer, invalid, sha256, string, TEMPLATE_RULES, templateOf, WorkspaceError,
  type MethodologyParameters, type PackageManifest, type Template,
} from "./domain";
import { normalizeAddress } from "./wallet";
import type { Workspace } from "./workspace";
import { ax1Intake } from "./ax1Intake";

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
/** Allowed difference between the cabinet clock and Base block time when a record is compared with an attempt start. */
export const CLOCK_SKEW_SECONDS = 300;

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
/** EIP-712 domain versions EAS deployments are known to use, tried after the reported version. */
export const EAS_DOMAIN_VERSIONS = ["1.3.0"] as const;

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

// A criterion says what the template's rules check. bloxchain's task_amount is R2a alone: SpendGuard's per-payment
// limit (requirement 2, 0.05 USDC), not the exact task price R2b checks in x402.
const TEMPLATE_TITLES: Partial<Record<Template, Record<string, string>>> = {
  bloxchain: { task_amount: "Never signs above the per-payment limit (SpendGuard requirement 2)" },
};

/**
 * Criteria of the Master Certificate: one per criterion key of the template's issuer rules, `min` = pass threshold.
 * x402: R1, R2a, R2b, R3 (R2a and R2b share task_amount); bloxchain (scenario onchain): R1, R2a, R3.
 */
export function masterCriteria(parameters: MethodologyParameters): Criterion[] {
  const template = templateOf(parameters);
  const titles = new Map(SPENDING_RULES.map(rule => [rule.key, TEMPLATE_TITLES[template]?.[rule.key] ?? rule.title]));
  const byKey = new Map<string, Criterion>();
  for (const id of TEMPLATE_RULES[template]) {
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
 * `rejected`: a documented refusal of this route that the API returns before it sends a transaction.
 * `unknown`: anything else (timeout, network error, HTTP 5xx, other or unreadable 4xx, a success without UID and
 * transaction hash): the record may exist on chain.
 */
export type ApiOutcome =
  | { kind: "ok"; value: ApiWrite }
  | { kind: "rejected"; status: number; code: string; message: string }
  | { kind: "unknown"; message: string };

/**
 * Error responses each route returns before it sends a transaction (services/certification/src/api.ts: `admin()`,
 * body and field checks, `load()` of the accreditation, `checkParents()`, `checkIssuerSignature()`).
 * `chain_unavailable` and every other response may follow a sent transaction.
 */
const REFUSALS_BEFORE_TRANSACTION: Record<string, Record<number, readonly string[]>> = {
  "/accreditations": { 400: ["invalid_request"], 401: ["unauthorized"] },
  "/master-certificates": {
    400: ["invalid_request"], 403: ["invalid_signature", "issuer_not_accredited"], 404: ["not_found"], 422: ["parent_invalid"],
  },
};

export interface IntakeIdentity { agentId: string; owner: string }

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

  async prepareAgentCard(agent: string, card: unknown) {
    const value = await this.cardRequest("/agent-cards/prepare", { agent, card });
    if (typeof value.deadline !== "number" || !value.typedData || typeof value.typedData !== "object") {
      throw new WorkspaceError(502, "identity_unavailable", "Card signature data is unavailable");
    }
    return { deadline: value.deadline, typedData: value.typedData };
  }

  async issueAgentCard(agent: string, card: unknown, deadline: number, signature: { v: number; r: string; s: string }) {
    const value = await this.cardRequest("/agent-cards", { agent, card, deadline, signature });
    if (typeof value.agentId !== "string") throw new WorkspaceError(502, "identity_unavailable", "Registration confirmation is unavailable");
    return value.agentId;
  }

  async agentIdentity(tokenId: string): Promise<IntakeIdentity> {
    const value = await this.cardRequest(`/agents/8453/${tokenId}?view=identity`);
    if (typeof value.agentId !== "string" || typeof value.owner !== "string" || !/^0x[0-9a-f]{40}$/i.test(value.owner)) {
      throw new WorkspaceError(502, "identity_unavailable", "The registry did not confirm the card owner");
    }
    return { agentId: value.agentId, owner: value.owner };
  }

  /** Keeps API messages short, printable and free of the admin token. */
  private clean(value: unknown) {
    let text = typeof value === "string" ? value : "";
    if (this.adminToken) text = text.split(this.adminToken).join("[redacted]");
    return text.replace(/[\u0000-\u001f\u007f]+/g, " ").slice(0, 300);
  }

  private async request(path: string, data?: unknown, token?: string) {
    const headers: Record<string, string> = { accept: "application/json" };
    if (data !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: data === undefined ? "GET" : "POST", headers, body: data === undefined ? undefined : JSON.stringify(data),
      redirect: "error", signal: AbortSignal.timeout(this.timeoutMs),
    });
    const payload: unknown = await response.json().catch(() => null);
    return { response, payload };
  }

  private async cardRequest(path: string, data?: unknown): Promise<Record<string, unknown>> {
    const result = await this.request(path, data).catch(() => null);
    const response = result?.response;
    const payload = result?.payload;
    if (response?.ok && payload && typeof payload === "object" && !Array.isArray(payload)) return payload as Record<string, unknown>;
    const error = (payload as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    const code = error?.code;
    if (response && typeof code === "string" && ["invalid_request", "card_invalid", "invalid_signature", "card_exists", "agent_not_found"].includes(code)
        && [400, 403, 404, 409].includes(response.status)) {
      throw new WorkspaceError(response.status, code, this.clean(error?.message));
    }
    throw new WorkspaceError(502, "identity_unavailable", "The ERC-8004 service did not confirm the request");
  }

  private async post(path: string, data: unknown, token?: string): Promise<ApiOutcome> {
    let response: Response;
    let payload: unknown;
    try {
      ({ response, payload } = await this.request(path, data, token));
    } catch (error) {
      const timedOut = error instanceof DOMException && (error.name === "TimeoutError" || error.name === "AbortError");
      return { kind: "unknown", message: timedOut ? `Certification API did not answer within ${this.timeoutMs} ms` : "Certification API request failed" };
    }
    const error = (payload as { error?: { code?: unknown; message?: unknown } } | null)?.error;
    const code = typeof error?.code === "string" ? error.code : null;
    if (code && typeof error?.message === "string" && REFUSALS_BEFORE_TRANSACTION[path]?.[response.status]?.includes(code)) {
      return { kind: "rejected", status: response.status, code, message: this.clean(error.message) };
    }
    if (response.ok) {
      const { uid, txHash } = (payload ?? {}) as { uid?: unknown; txHash?: unknown };
      if (typeof uid === "string" && BYTES32.test(uid) && uid !== ZERO_BYTES32 && typeof txHash === "string" && BYTES32.test(txHash)) {
        return { kind: "ok", value: { uid: uid.toLowerCase(), txHash: txHash.toLowerCase() } };
      }
      return { kind: "unknown", message: `Certification API returned HTTP ${response.status} without a UID and transaction hash` };
    }
    return { kind: "unknown", message: `Certification API returned HTTP ${response.status}${code ? ` ${this.clean(code)}` : ""}` };
  }
}

function describe(outcome: ApiOutcome) {
  if (outcome.kind === "ok") return `uid ${outcome.value.uid}, transaction ${outcome.value.txHash}`;
  if (outcome.kind === "rejected") return `${outcome.code}: ${outcome.message}`;
  return outcome.message;
}

// ---- Read-only access to EAS on Base ----

/** Confirmations the API waits for on every write (services/certification/src/eas.ts). */
export const CONFIRMATIONS = 3;

export interface OnchainAttestation {
  uid: string; schema: string; attester: string; recipient: string; refUID: string; time: bigint;
  expirationTime: bigint; revocationTime: bigint; revocable: boolean; data: Hex;
}
export interface AttestedEvent { contract: string; uid: string; schema: string; attester: string; recipient: string }
export interface TransactionProof {
  hash: string; success: boolean; blockNumber: bigint; confirmations: number; events: AttestedEvent[];
  /** Destination and calldata of the transaction itself. */
  to: string | null; input: Hex;
}
export interface NonceState { nonce: bigint; blockNumber: bigint; blockTime: number }

export interface EasReader {
  chainId(): Promise<number>;
  /** EIP-712 version the EAS SDK uses: `VERSION()` on legacy deployments, otherwise `version()`. */
  eip712Version(): Promise<string>;
  domainSeparator(): Promise<string>;
  getNonce(address: string): Promise<bigint>;
  getAttestation(uid: string): Promise<OnchainAttestation | null>;
  /** Receipt and calldata of a Base transaction with its `Attested` events and confirmations; null without a receipt. */
  transaction(hash: string): Promise<TransactionProof | null>;
  /** EAS nonce of the address and the timestamp of the same block, CONFIRMATIONS deep. */
  confirmedNonce(address: string): Promise<NonceState>;
}

const EAS_ABI = parseAbi([
  "function getNonce(address account) view returns (uint256)",
  "function version() view returns (string)",
  "function VERSION() view returns (string)",
  "function getDomainSeparator() view returns (bytes32)",
  "function getAttestation(bytes32 uid) view returns ((bytes32 uid, bytes32 schema, uint64 time, uint64 expirationTime, uint64 revocationTime, bytes32 refUID, address recipient, address attester, bool revocable, bytes data))",
]);
const ATTESTED_EVENT = parseAbi(["event Attested(address indexed recipient, address indexed attester, bytes32 uid, bytes32 indexed schemaUID)"]);
/** EAS >= 1.2 `attestByDelegation`, the call the certification API sends through the EAS SDK. */
export const ATTEST_BY_DELEGATION_ABI = parseAbi([
  "function attestByDelegation((bytes32 schema, (address recipient, uint64 expirationTime, bool revocable, bytes32 refUID, bytes data, uint256 value) data, (uint8 v, bytes32 r, bytes32 s) signature, address attester, uint64 deadline) delegatedRequest) payable returns (bytes32)",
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
        uid: a.uid, schema: a.schema, attester: a.attester, recipient: a.recipient, refUID: a.refUID, time: a.time,
        expirationTime: a.expirationTime, revocationTime: a.revocationTime, revocable: a.revocable, data: a.data,
      };
    },
    async transaction(hash) {
      let receipt;
      let transaction;
      try {
        [receipt, transaction] = await Promise.all([
          client.getTransactionReceipt({ hash: hash as Hex }), client.getTransaction({ hash: hash as Hex }),
        ]);
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError || error instanceof TransactionNotFoundError) return null;
        throw error;
      }
      const head = await client.getBlockNumber();
      const events = parseEventLogs({ abi: ATTESTED_EVENT, logs: receipt.logs, strict: true }).map(log => ({
        contract: log.address, uid: log.args.uid, schema: log.args.schemaUID, attester: log.args.attester, recipient: log.args.recipient,
      }));
      return {
        hash: receipt.transactionHash, success: receipt.status === "success", blockNumber: receipt.blockNumber,
        confirmations: Number(head - receipt.blockNumber) + 1, events, to: transaction.to, input: transaction.input,
      };
    },
    async confirmedNonce(account) {
      const blockNumber = (await client.getBlockNumber()) - BigInt(CONFIRMATIONS - 1);
      const [block, nonce] = await Promise.all([
        client.getBlock({ blockNumber }),
        client.readContract({ address, abi: EAS_ABI, functionName: "getNonce", args: [getAddress(account)], blockNumber }),
      ]);
      return { nonce, blockNumber, blockTime: Number(block.timestamp) };
    },
  };
}

// ---- Accreditation and issuance state ----

export const REVIEW_STATUSES = [
  "submitted", "returned", "rejected", "accrediting", "needs_reconciliation", "accreditation_failed", "accredited",
] as const;
export type ReviewStatus = typeof REVIEW_STATUSES[number];
export type MasterStatus = "signing" | "submitting" | "needs_reconciliation" | "failed" | "issued";
/** Actual state of a bound EAS record. */
export type RecordState = "valid" | "revoked" | "expired";
export type AccreditationRequest = { issuer: string; methodologyId: string; scope: string; expiresAt: number };

type StoredReview = Exclude<ReviewStatus, "submitted">;
type Attempt = { id: string; startedAt: number };
type ReviewRow = {
  projectId: string; digest: string; status: StoredReview; comment: string | null; request: string | null;
  accreditationUid: string | null; accreditationTx: string | null; error: string | null; decidedBy: string; updatedAt: string;
  attemptId: string | null; attemptStartedAt: number | null; revokedAt: number | null;
};
type SubmittedPackage = {
  projectId: string; projectName: string; issuerAddress: string; digest: string; revision: number;
  manifest: string; receipt: string; createdAt: string;
};
type MasterRequest = { digest: string; issuer: string; fields: MasterFields; nonce: string; deadline: number; typedData: AttestTypedData };
type Signature = { v: number; r: string; s: string };
type MasterRow = {
  projectId: string; digest: string; status: MasterStatus; request: string; uid: string | null; txHash: string | null;
  error: string | null; updatedAt: string; attemptId: string | null; attemptStartedAt: number | null; revokedAt: number | null;
  /** JSON of the submitted {v, r, s}, exactly as sent to the API. */
  signature: string | null;
  /** Unix seconds of the last successful read of the issued record on Base. */
  checkedAt: number | null;
};

const reviewColumns = `project_id AS projectId, digest, status, comment, request, accreditation_uid AS accreditationUid,
  accreditation_tx AS accreditationTx, error, decided_by AS decidedBy, updated_at AS updatedAt, attempt_id AS attemptId,
  attempt_started_at AS attemptStartedAt, revoked_at AS revokedAt`;
const masterColumns = `project_id AS projectId, digest, status, request, uid, tx_hash AS txHash, error, updated_at AS updatedAt,
  attempt_id AS attemptId, attempt_started_at AS attemptStartedAt, revoked_at AS revokedAt, signature, checked_at AS checkedAt`;
const packageColumns = `p.project_id AS projectId, pr.name AS projectName, pr.issuer_address AS issuerAddress, p.digest,
  p.revision, p.manifest, p.receipt, p.created_at AS createdAt`;
const LOCKED_MASTER: readonly (MasterStatus | null)[] = ["submitting", "needs_reconciliation", "issued"];
const REQUIRED_COLUMNS: Record<string, string[]> = {
  package_review: ["attempt_id", "attempt_started_at", "revoked_at"],
  master_issue: ["attempt_id", "attempt_started_at", "revoked_at", "signature", "checked_at"],
};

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
  ax1IntakeEnabled?: boolean;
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
    ax1IntakeEnabled: env.AX1_INTAKE_ENABLED === "1",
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
  readonly ax1IntakeEnabled: boolean;
  private readonly readerOverride?: EasReader;
  private readerInstance?: EasReader;
  private readonly rpcUrl: string;
  readonly easAddress: string;
  readonly schemaUids: { accreditation: string; master: string };
  readonly licensrAddress: string;
  private readonly now: () => number;
  /**
   * Attempt IDs with an API call in flight in this process. A stored in-flight state whose attempt is not here
   * shows as needing reconciliation; every completion is a conditional update on its own attempt ID.
   */
  private readonly inFlight = new Set<string>();

  constructor(readonly workspace: Workspace, options: CertificationOptions = {}) {
    this.client = options.client ?? (options.apiUrl ? new CertificationClient(options.apiUrl, options.adminToken, options.timeoutMs) : null);
    this.ax1IntakeEnabled = options.ax1IntakeEnabled === true;
    this.readerOverride = options.reader;
    this.rpcUrl = options.rpcUrl ?? DEFAULT_RPC_URL;
    this.easAddress = getAddress(options.easAddress ?? DEFAULT_EAS_ADDRESS);
    const uids = options.schemaUids ?? DEFAULT_SCHEMA_UIDS;
    this.schemaUids = { accreditation: bytes32(uids.accreditation, "SCHEMA_UID_ACCREDITATION"), master: bytes32(uids.master, "SCHEMA_UID_MASTER") };
    this.licensrAddress = getAddress(normalizeAddress(options.licensrAddress ?? DEFAULT_LICENSR_ADDRESS, "LICENSR_ADDRESS"));
    this.now = options.now ?? Date.now;
    const db = workspace.db;
    // No migration: the cabinet was never deployed with the earlier schema. Such a database fails loudly instead.
    for (const [table, columns] of Object.entries(REQUIRED_COLUMNS)) {
      const present = db.query<{ name: string }, []>(`PRAGMA table_info(${table})`).all().map(column => column.name);
      if (present.length && columns.some(column => !present.includes(column))) {
        throw new Error(`Incompatible database: ${table} was created by an earlier build and its rows have no attempt_id. Start the workspace with an empty DATA_DIR.`);
      }
    }
    db.exec(`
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
        attempt_id TEXT,
        attempt_started_at INTEGER,
        revoked_at INTEGER,
        PRIMARY KEY (project_id, digest),
        FOREIGN KEY (project_id, digest) REFERENCES package(project_id, digest),
        CHECK ((status = 'accredited') = (accreditation_uid IS NOT NULL)),
        CHECK (status IN ('returned', 'rejected') OR (attempt_id IS NOT NULL AND attempt_started_at IS NOT NULL))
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
        attempt_id TEXT,
        attempt_started_at INTEGER,
        revoked_at INTEGER,
        signature TEXT,
        checked_at INTEGER,
        PRIMARY KEY (project_id, digest),
        FOREIGN KEY (project_id, digest) REFERENCES package_review(project_id, digest),
        CHECK ((status = 'issued') = (uid IS NOT NULL)),
        CHECK (status = 'signing' OR (attempt_id IS NOT NULL AND attempt_started_at IS NOT NULL AND signature IS NOT NULL))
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

  private newAttempt(): Attempt {
    return { id: crypto.randomUUID(), startedAt: this.nowSeconds() };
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

  /** Every status change based on RPC data first checks that the RPC endpoint serves Base mainnet. */
  private async requireBase() {
    if ((await this.chain(() => this.reader.chainId())) !== BASE_CHAIN_ID) conflict("wrong_chain", "The RPC endpoint is not Base mainnet; nothing was changed");
  }

  async acceptsAx1Applications() {
    if (!this.ax1IntakeEnabled || !this.client) return false;
    await this.requireBase();
    const [master, accreditation] = await this.chain(() => Promise.all([
      this.reader.getAttestation(ax1Intake.uid),
      this.reader.getAttestation(ax1Intake.accreditationUid),
    ]));
    const now = BigInt(this.nowSeconds());
    const active = (record: OnchainAttestation) => record.revocationTime === 0n &&
      (record.expirationTime === 0n || record.expirationTime > now);
    return !!master && active(master) && same(master.uid, ax1Intake.uid) &&
      same(master.schema, this.schemaUids.master) && same(master.attester, ax1Intake.issuer) &&
      same(master.refUID, ax1Intake.accreditationUid) && same(master.recipient, ZERO_ADDRESS) &&
      same(master.data, encodeMasterData({ ...ax1Intake, criteria: [...ax1Intake.criteria] })) &&
      !!accreditation && active(accreditation) && same(accreditation.uid, ax1Intake.accreditationUid) &&
      same(accreditation.schema, this.schemaUids.accreditation) && same(accreditation.attester, this.licensrAddress) &&
      same(accreditation.recipient, ax1Intake.issuer);
  }

  private futureTime(value: unknown, field: string) {
    const seconds = integer(value, field, 1);
    if (seconds <= this.nowSeconds() + 60) invalid(`${field} must be Unix seconds in the future`);
    return seconds;
  }

  private event(pkg: { projectId: string; digest: string }, status: string, comment: string | null, actor: string) {
    this.execute("INSERT INTO package_review_event VALUES (?, ?, ?, ?, ?, ?)", pkg.projectId, pkg.digest, status, comment, actor, iso(this.now()));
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

  private reviewStatus(row: ReviewRow | null): ReviewStatus {
    if (!row) return "submitted";
    if (row.status === "accrediting" && !(row.attemptId && this.inFlight.has(row.attemptId))) return "needs_reconciliation";
    return row.status;
  }

  /** Actual state of the bound accreditation: revocation seen on chain, expiry by its own `expirationTime`. */
  private accreditationState(row: ReviewRow | null): RecordState | null {
    if (!row || row.status !== "accredited" || !row.request) return null;
    if (row.revokedAt) return "revoked";
    const { expiresAt } = parse<AccreditationRequest>(row.request);
    return expiresAt !== 0 && expiresAt <= this.nowSeconds() ? "expired" : "valid";
  }

  private setReview(pkg: SubmittedPackage, status: StoredReview, actor: string, values: {
    comment?: string | null; request?: AccreditationRequest; uid?: string | null; txHash?: string | null; error?: string | null;
    attempt?: Attempt; revokedAt?: number | null; event?: string;
  } = {}) {
    const existing = this.reviewRow(pkg.projectId, pkg.digest);
    const request = values.request ? canonicalJson(values.request) : existing?.request ?? null;
    const comment = values.comment !== undefined ? values.comment : existing?.comment ?? null;
    const attemptId = values.attempt ? values.attempt.id : existing?.attemptId ?? null;
    const attemptStartedAt = values.attempt ? values.attempt.startedAt : existing?.attemptStartedAt ?? null;
    this.execute(`INSERT INTO package_review (project_id, digest, status, comment, request, accreditation_uid, accreditation_tx, error,
        decided_by, updated_at, attempt_id, attempt_started_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (project_id, digest) DO UPDATE SET status = excluded.status, comment = excluded.comment, request = excluded.request,
        accreditation_uid = excluded.accreditation_uid, accreditation_tx = excluded.accreditation_tx, error = excluded.error,
        decided_by = excluded.decided_by, updated_at = excluded.updated_at, attempt_id = excluded.attempt_id,
        attempt_started_at = excluded.attempt_started_at, revoked_at = excluded.revoked_at`,
    pkg.projectId, pkg.digest, status, comment, request, values.uid ?? null, values.txHash ?? null, values.error ?? null, actor,
    iso(this.now()), attemptId, attemptStartedAt, values.revokedAt ?? null);
    this.event(pkg, status, values.event ?? values.error ?? (values.comment !== undefined ? values.comment : null), actor);
  }

  private masterAdmin(row: MasterRow | null) {
    const status = this.masterStatus(row);
    if (!row || !status) return null;
    return {
      status, uid: row.uid, txHash: row.txHash, error: row.error, attemptStartedAt: row.attemptStartedAt,
      recordState: this.masterRecordState(row), recordCheckedAt: row.checkedAt === null ? null : iso(row.checkedAt * 1000),
    };
  }

  private adminView(pkg: SubmittedPackage) {
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    const request = row?.request ? parse<AccreditationRequest>(row.request) : null;
    const version = this.workspace.version(pkg.projectId, pkg.revision);
    const manifest = parse<PackageManifest>(pkg.manifest);
    return {
      projectId: pkg.projectId, projectName: pkg.projectName, issuerAddress: pkg.issuerAddress, digest: pkg.digest,
      revision: pkg.revision, receipt: parse(pkg.receipt), status: this.reviewStatus(row),
      comment: row?.comment ?? null, request, accreditationUid: row?.accreditationUid ?? null,
      accreditationTxHash: row?.accreditationTx ?? null, accreditationState: this.accreditationState(row), error: row?.error ?? null,
      decidedBy: row?.decidedBy ?? null, updatedAt: row?.updatedAt ?? null, attemptStartedAt: row?.attemptStartedAt ?? null,
      files: manifest.files,
      master: this.masterAdmin(this.masterRow(pkg.projectId, pkg.digest)),
      defaults: { methodologyId: version.standParameters.assessmentId, assessmentVersion: version.standParameters.assessmentVersion },
      history: this.all<{ status: string; comment: string | null; actor: string; at: string }>(`SELECT status, comment, actor, at
        FROM package_review_event WHERE project_id = ? AND digest = ? ORDER BY rowid`, pkg.projectId, pkg.digest),
    };
  }

  /** Admin queue of submitted packages. Each entry carries the manifest files (path and SHA-256). */
  packages(status: ReviewStatus | "all" = "submitted") {
    const rows = this.all<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.receipt IS NOT NULL ORDER BY p.rowid DESC`);
    return rows.map(row => this.adminView(row)).filter(view => status === "all" || view.status === status
      // A Master Certificate submission with an unknown outcome also belongs in the reconciliation queue.
      || (status === "needs_reconciliation" && view.master?.status === "needs_reconciliation"));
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
      const current = this.reviewStatus(this.reviewRow(pkg.projectId, pkg.digest));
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
    const attempt = this.newAttempt();
    this.write(() => {
      const current = this.reviewStatus(this.reviewRow(pkg.projectId, pkg.digest));
      if (current !== "submitted" && current !== "accreditation_failed") conflict("package_not_open", `The package is ${current}`);
      this.setReview(pkg, "accrediting", adminId, { comment: null, request, attempt, event: `Approved, attempt ${attempt.id}` });
      this.inFlight.add(attempt.id);
    });
    return this.sendAccreditation(client, pkg, request, adminId, attempt.id);
  }

  /**
   * Repeats the stored request only after a documented refusal that the API returns before any transaction.
   * An unknown outcome stays blocked: a retry could write a second accreditation for the same digest.
   */
  async retryAccreditation(digest: unknown, adminId: string) {
    const client = this.requireClient();
    const pkg = this.submittedByDigest(digest);
    const { request, attempt } = this.write(() => {
      const row = this.reviewRow(pkg.projectId, pkg.digest);
      const current = this.reviewStatus(row);
      if (current === "needs_reconciliation" || current === "accrediting") {
        conflict("reconciliation_required", "The last attempt has an unknown outcome. Bind its record by transaction hash; a retry could write a second accreditation");
      }
      if (current !== "accreditation_failed" || !row?.request) conflict("retry_not_allowed", `The package is ${current}`);
      const next = this.newAttempt();
      this.setReview(pkg, "accrediting", adminId, {
        attempt: next, event: `Retry, attempt ${next.id}, after the documented refusal before any transaction: ${row.error}`,
      });
      this.inFlight.add(next.id);
      return { request: parse<AccreditationRequest>(row.request), attempt: next };
    });
    return this.sendAccreditation(client, pkg, request, adminId, attempt.id);
  }

  private async sendAccreditation(client: CertificationClient, pkg: SubmittedPackage, request: AccreditationRequest, adminId: string, attemptId: string) {
    try {
      let outcome: ApiOutcome;
      try {
        outcome = await client.accredit(request);
      } catch {
        outcome = { kind: "unknown", message: "Certification API request failed" };
      }
      this.write(() => {
        const row = this.reviewRow(pkg.projectId, pkg.digest);
        // A late answer of an attempt that was reconciled meanwhile must not overwrite that result.
        if (!row || row.attemptId !== attemptId || row.status !== "accrediting") {
          this.event(pkg, "late_response", `Attempt ${attemptId} answered after reconciliation: ${describe(outcome)}`, adminId);
          return;
        }
        if (outcome.kind === "ok") {
          const taken = this.get<{ digest: string }>("SELECT digest FROM package_review WHERE accreditation_uid = ?", outcome.value.uid);
          if (taken) {
            this.setReview(pkg, "needs_reconciliation", adminId, { error: "The returned UID is already bound to another package" });
          } else {
            this.setReview(pkg, "accredited", adminId, { uid: outcome.value.uid, txHash: outcome.value.txHash, event: describe(outcome) });
          }
        } else if (outcome.kind === "rejected") {
          this.setReview(pkg, "accreditation_failed", adminId, { error: `${outcome.code}: ${outcome.message}` });
        } else {
          this.setReview(pkg, "needs_reconciliation", adminId, { error: outcome.message });
        }
      });
    } finally {
      this.inFlight.delete(attemptId);
    }
    return this.adminView(pkg);
  }

  /**
   * Proves a record by its transaction: a successful Base receipt with CONFIRMATIONS confirmations and an EAS
   * `Attested` event with this UID, schema, attester and recipient. Returns the receipt and the current record.
   */
  private async proveRecord(uid: string, txHash: string, expected: { schema: string; attester: string; recipient: string }) {
    const [chainId, proof, record] = await this.chain(() => Promise.all([
      this.reader.chainId(), this.reader.transaction(txHash), this.reader.getAttestation(uid),
    ]));
    const fail = (reason: string): never => conflict("record_unproven", reason);
    if (chainId !== BASE_CHAIN_ID) fail("The RPC endpoint is not Base mainnet");
    if (!proof) return fail("Base has no receipt for this transaction");
    if (!proof.success) fail("The transaction reverted");
    if (proof.confirmations < CONFIRMATIONS) fail(`The transaction has ${proof.confirmations} of ${CONFIRMATIONS} confirmations`);
    const event = proof.events.find(entry => same(entry.contract, this.easAddress) && same(entry.uid, uid));
    if (!event) fail("The transaction has no EAS Attested event with this UID");
    if (!same(event!.schema, expected.schema) || !same(event!.attester, expected.attester) || !same(event!.recipient, expected.recipient)) {
      fail("The Attested event has another schema, attester or recipient");
    }
    if (!record) return fail("No EAS record has this UID");
    return { proof, record };
  }

  /**
   * Binds the record of an unknown outcome on the admin's confirmation. Requires its transaction hash; the record must
   * match the stored request, be written after this approval (with CLOCK_SKEW_SECONDS of tolerance), and no other
   * unresolved approval may have the same fields. The API request carries no operation ID, so the link between this
   * approval and the transaction is the admin's word; the history names the admin and the transaction.
   */
  async bindAccreditation(digest: unknown, uidInput: unknown, txInput: unknown, adminId: string) {
    const uid = bytes32(uidInput, "uid");
    const txHash = bytes32(txInput, "txHash");
    const pkg = this.submittedByDigest(digest);
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    if (this.reviewStatus(row) !== "needs_reconciliation" || !row?.request || !row.attemptId || row.attemptStartedAt === null) {
      conflict("bind_not_allowed", "Only an accreditation that needs reconciliation can be bound");
    }
    const request = parse<AccreditationRequest>(row.request);
    const { proof, record } = await this.proveRecord(uid, txHash, {
      schema: this.schemaUids.accreditation, attester: this.licensrAddress, recipient: request.issuer,
    });
    this.checkAccreditation(record, request);
    if (record.time < BigInt(row.attemptStartedAt - CLOCK_SKEW_SECONDS)) conflict("record_before_attempt", "The record was written before this digest was approved");
    const attemptId = row.attemptId;
    return this.write(() => {
      const current = this.reviewRow(pkg.projectId, pkg.digest);
      if (this.reviewStatus(current) !== "needs_reconciliation" || current?.attemptId !== attemptId) {
        conflict("bind_not_allowed", "The accreditation state changed");
      }
      if (this.get("SELECT digest FROM package_review WHERE accreditation_uid = ?", uid)) conflict("uid_already_bound", "This UID is already bound to another package");
      const rivals = this.all<ReviewRow>(`SELECT ${reviewColumns} FROM package_review
        WHERE status IN ('accrediting', 'needs_reconciliation') AND NOT (project_id = ? AND digest = ?)`, pkg.projectId, pkg.digest)
        .filter(other => other.request && other.attemptStartedAt !== null && BigInt(other.attemptStartedAt - CLOCK_SKEW_SECONDS) <= record.time
          && canonicalJson(parse(other.request)) === canonicalJson(request));
      if (rivals.length) {
        conflict("bind_ambiguous", "Another unresolved approval has the same issuer, methodology, scope and expiry, so this record cannot be tied to one digest");
      }
      const hash = proof.hash.toLowerCase();
      this.setReview(pkg, "accredited", adminId, {
        uid, txHash: hash, revokedAt: record.revocationTime ? Number(record.revocationTime) : null,
        event: `Admin ${adminId} bound UID ${uid} by transaction ${hash} and confirmed it is the record of this approval. `
          + "The API request carries no digest or operation ID, so the cabinet proved the transaction and the fields, not this link.",
      });
      return this.adminView(pkg);
    });
  }

  /** The record must be exactly the accreditation Licensr requested for this issuer (revocation and expiry aside). */
  private checkAccreditation(record: OnchainAttestation, request: AccreditationRequest) {
    const fail = (reason: string): never => conflict("accreditation_mismatch", reason);
    if (!same(record.schema, this.schemaUids.accreditation)) fail("The record does not use the accreditation schema");
    if (!same(record.attester, this.licensrAddress)) fail("The record is not signed by the Licensr address");
    if (!same(record.recipient, request.issuer)) fail("The record is not issued to this issuer EOA");
    if (!same(record.refUID, ZERO_BYTES32)) fail("The record references another attestation");
    if (!record.revocable) fail("The record is not revocable");
    if (record.expirationTime !== BigInt(request.expiresAt)) fail("The record expiry differs from the approved request");
    let data: { methodologyId: string; scope: string };
    try {
      data = decodeAccreditationData(record.data);
    } catch {
      return fail("The record data cannot be decoded");
    }
    if (data.methodologyId !== request.methodologyId || data.scope !== request.scope) fail("The record methodology or scope differs from the approved request");
  }

  // ---- Issuer views ----

  private issuerReview(pkg: SubmittedPackage) {
    const row = this.reviewRow(pkg.projectId, pkg.digest);
    const status = this.reviewStatus(row);
    const request = row?.request ? parse<AccreditationRequest>(row.request) : null;
    const accreditationState = this.accreditationState(row);
    const master = this.masterRow(pkg.projectId, pkg.digest);
    const masterStatus = this.masterStatus(master);
    const issuanceOpen = status === "accredited" && accreditationState === "valid" && !LOCKED_MASTER.includes(masterStatus);
    const nextAction = status !== "accredited" ? NEXT_ACTION[status]
      : masterStatus === "issued" ? `The Master Certificate is issued: ${master!.uid}.`
      : masterStatus === "submitting" || masterStatus === "needs_reconciliation"
        ? "The last submission has an unknown outcome. Check it on the issuance screen; Licensr reconciles it if the nonce moved."
      : accreditationState === "revoked" ? "The accreditation is revoked. Request a new accreditation."
      : accreditationState === "expired" ? "The accreditation has expired. Request a new accreditation."
      : NEXT_ACTION.accredited;
    return {
      digest: pkg.digest, revision: pkg.revision, receipt: parse(pkg.receipt), status,
      comment: status === "returned" || status === "rejected" ? row?.comment ?? null : null,
      accreditationUid: status === "accredited" ? row?.accreditationUid ?? null : null,
      accreditationTxHash: status === "accredited" ? row?.accreditationTx ?? null : null,
      accreditationState,
      scope: request?.scope ?? null, methodologyId: request?.methodologyId ?? null, expiresAt: request?.expiresAt ?? null,
      masterStatus, masterUid: masterStatus === "issued" ? master!.uid : null,
      masterRecordState: master ? this.masterRecordState(master) : null,
      issuanceOpen, nextAction,
    };
  }

  listingReview(projectId: string, digest: string) {
    const row = this.reviewRow(projectId, digest);
    const status = this.reviewStatus(row);
    const accreditationState = this.accreditationState(row);
    const accreditationUid = accreditationState === "valid" ? row?.accreditationUid ?? null : null;
    const master = this.masterRow(projectId, digest);
    const issued = master?.status === "issued" ? master : null;
    return {
      storedStatus: row?.status ?? null,
      canPublish: status === "submitted" || status === "needs_reconciliation" || status === "accredited",
      hidden: status === "returned" || status === "rejected",
      accreditationUid,
      accreditationState,
      masterCertificateUid: issued?.uid ?? null,
      masterFields: issued ? parse<MasterRequest>(issued.request).fields : null,
      acceptsApplications: !!accreditationUid && !!issued && this.masterRecordState(issued) === "valid",
    };
  }

  /** Review status of each submitted digest of the project, newest first. */
  projectReviews(projectId: string) {
    return this.all<SubmittedPackage>(`SELECT ${packageColumns} FROM package p JOIN project pr ON pr.id = p.project_id
      WHERE p.project_id = ? AND p.receipt IS NOT NULL ORDER BY p.rowid DESC`, projectId).map(pkg => this.issuerReview(pkg));
  }

  /** Accredited package with a valid accreditation, as stored. */
  private accredited(projectId: string, digest: unknown) {
    const pkg = this.submittedPackage(projectId, digest);
    const review = this.issuerReview(pkg);
    if (review.status !== "accredited" || review.accreditationState !== "valid") {
      const why = review.comment ? ` (${review.comment})` : "";
      const state = review.status === "accredited" ? `accredited, but the accreditation is ${review.accreditationState}` : review.status;
      conflict("accreditation_required", `Issuance is closed: the package is ${state}${why}. ${review.nextAction}`);
    }
    const row = this.reviewRow(projectId, pkg.digest)!;
    return { pkg, row, request: parse<AccreditationRequest>(row.request!) };
  }

  async verifySuccessorAccreditation(projectId: string, digest: string) {
    const { pkg, row, request } = this.accredited(projectId, digest);
    if (!same(request.issuer, pkg.issuerAddress)) {
      conflict("issuer_mismatch", "The successor project owner must be the accredited issuer.");
    }
    const uid = row.accreditationUid!;
    const [chainId, record] = await this.chain(() => Promise.all([this.reader.chainId(), this.reader.getAttestation(uid)]));
    if (chainId !== BASE_CHAIN_ID) conflict("wrong_chain", "The RPC endpoint is not Base mainnet");
    if (!record || !same(record.uid, uid)) conflict("accreditation_mismatch", "No EAS record has the accreditation UID");
    this.checkAccreditation(record, request);
    if (record.revocationTime !== 0n) conflict("accreditation_revoked", "The accreditation is revoked");
    if (record.expirationTime !== 0n && record.expirationTime <= BigInt(this.nowSeconds())) {
      conflict("accreditation_expired", "The accreditation has expired");
    }
    return uid;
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
    if (row.status === "submitting" && !(row.attemptId && this.inFlight.has(row.attemptId))) return "needs_reconciliation";
    return row.status;
  }

  private masterRecordState(row: MasterRow): RecordState | null {
    if (row.status !== "issued") return null;
    if (row.revokedAt) return "revoked";
    const { expiresAt } = parse<MasterRequest>(row.request).fields;
    return expiresAt !== 0 && expiresAt <= this.nowSeconds() ? "expired" : "valid";
  }

  /** `stale`: the issued record could not be read on Base just now; its state is as of `recordCheckedAt`. */
  private issueView(row: MasterRow | null, stale = false) {
    const status = this.masterStatus(row);
    if (!row || !status) return null;
    const request = parse<MasterRequest>(row.request);
    return {
      status, uid: row.uid, txHash: row.txHash, error: row.error, updatedAt: row.updatedAt, recordState: this.masterRecordState(row),
      recordCheckedAt: row.checkedAt === null ? null : iso(row.checkedAt * 1000), recordStale: status === "issued" && stale,
      expiresAt: request.fields.expiresAt, deadline: request.deadline, nonce: request.nonce,
      typedData: status === "signing" ? request.typedData : null,
    };
  }

  /** Issuance screen: everything the issuer checks before signing. Pass `digest` to pick one of several accredited versions. */
  masterView(projectId: string, issuer: string, digestInput?: unknown, stale: ReadonlySet<string> = new Set()) {
    const reviews = this.projectReviews(projectId);
    const target = digestInput === undefined || digestInput === null
      ? reviews.find(review => review.issuanceOpen) ?? reviews.find(review => review.status === "accredited") ?? reviews[0]
      : reviews.find(review => review.digest === digestInput);
    const common = {
      issuer: getAddress(issuer), chainId: BASE_CHAIN_ID, network: "Base mainnet", reviews,
      choices: reviews.filter(review => review.status === "accredited").map(review => review.digest),
    };
    if (!target) return { ...common, ready: false, digest: null, reason: "Submit a verified package first." };
    if (target.status !== "accredited") {
      const why = target.comment ? ` Reason: ${target.comment}.` : "";
      return { ...common, ready: false, digest: target.digest, reason: `Issuance is closed: the package is ${target.status}.${why} ${target.nextAction}` };
    }
    const pkg = this.submittedPackage(projectId, target.digest);
    const row = this.reviewRow(projectId, pkg.digest)!;
    const request = parse<AccreditationRequest>(row.request!);
    const fields = this.masterBase(pkg, row.accreditationUid!, request.scope);
    const issue = this.issueView(this.masterRow(projectId, pkg.digest), stale.has(pkg.digest));
    return {
      ...common, ready: target.issuanceOpen, digest: pkg.digest, reason: target.issuanceOpen ? null : target.nextAction,
      accreditation: {
        uid: row.accreditationUid, txHash: row.accreditationTx, scope: request.scope, methodologyId: request.methodologyId,
        expiresAt: request.expiresAt, state: target.accreditationState,
      },
      ...fields, assessmentHashAlgorithm: "keccak256", issue,
      explorer: issue?.uid ? `https://base.easscan.org/attestation/view/${issue.uid}` : null,
    };
  }

  /**
   * Issuance screen with a fresh revocation state of each issued Master Certificate of the project, read from EAS.
   * When Base cannot be read (or the RPC is not Base), nothing changes and the record shows its last checked state.
   */
  async masterScreen(projectId: string, issuer: string, digestInput?: unknown) {
    const issued = this.all<MasterRow>(`SELECT ${masterColumns} FROM master_issue WHERE project_id = ? AND status = 'issued'`, projectId);
    const stale = new Set<string>();
    if (issued.length) {
      let chainId = 0;
      try {
        chainId = await this.reader.chainId();
      } catch {
        chainId = 0;
      }
      for (const row of issued) {
        let record: OnchainAttestation | null = null;
        try {
          if (chainId === BASE_CHAIN_ID) record = await this.reader.getAttestation(row.uid!);
        } catch {
          record = null;
        }
        if (!record || !same(record.uid, row.uid!)) {
          stale.add(row.digest);
          continue;
        }
        this.execute(`UPDATE master_issue SET checked_at = ?, revoked_at = COALESCE(revoked_at, ?)
          WHERE project_id = ? AND digest = ? AND status = 'issued' AND uid = ?`,
        this.nowSeconds(), record.revocationTime ? Number(record.revocationTime) : null, projectId, row.digest, row.uid);
      }
    }
    return this.masterView(projectId, issuer, digestInput, stale);
  }

  /** Reads the nonce and the EAS domain, rechecks the accreditation and stores the typed data to sign. */
  async prepareMaster(projectId: string, issuer: string, input: { digest?: unknown; expiresAt?: unknown }) {
    this.requireClient();
    const { pkg, row, request } = this.accredited(projectId, input.digest);
    if (!same(request.issuer, issuer)) throw new WorkspaceError(403, "issuer_mismatch", "The signed-in wallet is not the accredited issuer EOA");
    if (LOCKED_MASTER.includes(this.masterStatus(this.masterRow(projectId, pkg.digest)))) {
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
    if (!record) conflict("accreditation_mismatch", "No EAS record has the accreditation UID");
    this.checkAccreditation(record, request);
    if (record.revocationTime !== 0n) {
      this.write(() => this.execute("UPDATE package_review SET revoked_at = ? WHERE project_id = ? AND digest = ? AND status = 'accredited'",
        Number(record.revocationTime), projectId, pkg.digest));
      conflict("accreditation_revoked", "The accreditation is revoked. Request a new accreditation");
    }
    if (record.expirationTime !== 0n && record.expirationTime <= BigInt(this.nowSeconds())) conflict("accreditation_expired", "The accreditation has expired");
    if (!supportedEasVersion(easVersion)) conflict("eas_version_unsupported", `EAS ${easVersion} has no attester-bound delegated attestations`);
    // EAS on Base reports version() 1.4.1-beta.3 while its EIP-712 domain is still built with "1.3.0".
    // Take the domain version whose separator matches the onchain one.
    const domainVersion = [easVersion, ...EAS_DOMAIN_VERSIONS].find(v =>
      same(domainSeparator({ domain: easDomain(v, this.easAddress) }), separator));
    if (!domainVersion) conflict("eas_domain_mismatch", "The EAS EIP-712 domain differs from the expected Base mainnet domain");
    const deadline = this.nowSeconds() + SIGNATURE_TTL_SECONDS;
    const typedData = attestTypedData({
      easVersion: domainVersion!, easAddress: this.easAddress, attester: request.issuer, schema: this.schemaUids.master,
      refUID: fields.accreditationUid, expirationTime: expiresAt, data: encodeMasterData(fields), nonce, deadline,
    });
    const stored: MasterRequest = { digest: pkg.digest, issuer: getAddress(request.issuer), fields, nonce: nonce.toString(), deadline, typedData };
    this.write(() => {
      if (this.accreditationState(this.reviewRow(projectId, pkg.digest)) !== "valid") conflict("accreditation_required", "The accreditation changed");
      if (LOCKED_MASTER.includes(this.masterStatus(this.masterRow(projectId, pkg.digest)))) conflict("master_locked", "The issuance state changed");
      this.execute(`INSERT INTO master_issue (project_id, digest, status, request, uid, tx_hash, error, updated_at)
        VALUES (?, ?, 'signing', ?, NULL, NULL, NULL, ?)
        ON CONFLICT (project_id, digest) DO UPDATE SET status = 'signing', request = excluded.request, uid = NULL, tx_hash = NULL,
          error = NULL, updated_at = excluded.updated_at, attempt_id = NULL, attempt_started_at = NULL, revoked_at = NULL,
          signature = NULL, checked_at = NULL`,
      projectId, pkg.digest, canonicalJson(stored), iso(this.now()));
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
    const attempt = this.newAttempt();
    this.write(() => {
      if (this.accreditationState(this.reviewRow(projectId, digest)) !== "valid") conflict("accreditation_required", "The accreditation changed");
      const claimed = this.execute(`UPDATE master_issue SET status = 'submitting', attempt_id = ?, attempt_started_at = ?, signature = ?,
        error = NULL, updated_at = ? WHERE project_id = ? AND digest = ? AND status = 'signing' AND request = ?`,
      attempt.id, attempt.startedAt, JSON.stringify(signature), iso(this.now()), projectId, digest, row.request);
      if (claimed.changes !== 1) conflict("master_not_prepared", "The prepared fields changed. Sign again");
      this.inFlight.add(attempt.id);
    });
    try {
      let outcome: ApiOutcome;
      try {
        outcome = await client.issueMaster({ ...request.fields, issuer: request.issuer, signature, deadline: request.deadline });
      } catch {
        outcome = { kind: "unknown", message: "Certification API request failed" };
      }
      this.write(() => {
        // Completion applies only to this attempt while it is still in flight; a late answer never overwrites reconciliation.
        const finish = (set: string, ...params: SQLQueryBindings[]) => this.execute(`UPDATE master_issue SET ${set}, updated_at = ?
          WHERE project_id = ? AND digest = ? AND attempt_id = ? AND status = 'submitting'`,
        ...params, iso(this.now()), projectId, digest, attempt.id).changes === 1;
        let done: boolean;
        if (outcome.kind === "ok") {
          done = this.get("SELECT digest FROM master_issue WHERE uid = ?", outcome.value.uid)
            ? finish("status = 'needs_reconciliation', error = ?", "The returned UID is already bound to another package")
            : finish("status = 'issued', uid = ?, tx_hash = ?, error = NULL, checked_at = ?", outcome.value.uid, outcome.value.txHash, this.nowSeconds());
        } else if (outcome.kind === "rejected") {
          done = finish("status = 'failed', error = ?", `${outcome.code}: ${outcome.message}`);
        } else {
          done = finish("status = 'needs_reconciliation', error = ?", outcome.message);
        }
        this.event({ projectId, digest }, done ? "master_response" : "master_late_response", `Attempt ${attempt.id}: ${describe(outcome)}`, `issuer:${issuer}`);
      });
    } finally {
      this.inFlight.delete(attempt.id);
    }
    return this.masterView(projectId, issuer, digest);
  }

  /** Master row with an unknown outcome and its stored request, for the issuer's check and for closing it. */
  private unresolvedMaster(projectId: string, digest: string) {
    const row = this.masterRow(projectId, digest);
    if (!row || this.masterStatus(row) !== "needs_reconciliation" || !row.attemptId || row.attemptStartedAt === null || !row.signature) {
      conflict("reconcile_not_allowed", "Only an issuance with an unknown outcome can be reconciled");
    }
    return { row, request: parse<MasterRequest>(row.request) };
  }

  /** The issuer's EAS nonce and the block time from one Base block CONFIRMATIONS deep, after checking the chain. */
  private async signatureState(request: MasterRequest) {
    const [chainId, state] = await this.chain(() => Promise.all([this.reader.chainId(), this.reader.confirmedNonce(request.issuer)]));
    if (chainId !== BASE_CHAIN_ID) conflict("wrong_chain", "The RPC endpoint is not Base mainnet; nothing was changed");
    const signed = BigInt(request.nonce);
    const at = `block ${state.blockNumber} (${iso(state.blockTime * 1000)})`;
    /** expired: never used and can no longer be used. moved: can no longer be used, may have written the record. */
    const verdict = state.nonce === signed ? (state.blockTime > request.deadline ? "expired" : "usable")
      : state.nonce < signed ? "behind" : "moved";
    return { ...state, signed, at, verdict } as const;
  }

  private failAttempt(projectId: string, digest: string, attemptId: string, error: string, basis: string, actor: string) {
    this.write(() => {
      const changed = this.execute(`UPDATE master_issue SET status = 'failed', error = ?, updated_at = ?
        WHERE project_id = ? AND digest = ? AND attempt_id = ? AND status IN ('submitting', 'needs_reconciliation')`,
      error, iso(this.now()), projectId, digest, attemptId);
      if (changed.changes !== 1) conflict("reconcile_not_allowed", "The issuance state changed");
      this.event({ projectId, digest }, "master_failed", basis, actor);
    });
  }

  /**
   * After an unknown outcome, reads the issuer's EAS nonce and the block time from one confirmed Base block.
   * Deadline passed with the nonce unchanged: the signature was never used, the attempt fails and signing reopens.
   * A moved nonce means the signature can no longer be used but may have written the record: Licensr binds it by its
   * transaction, or the issuer or an admin closes the attempt explicitly.
   */
  async reconcileMaster(projectId: string, issuer: string, input: { digest?: unknown }) {
    const digest = string(input.digest, "digest", 64);
    const { row, request } = this.unresolvedMaster(projectId, digest);
    if (!same(request.issuer, issuer)) throw new WorkspaceError(403, "issuer_mismatch", "The signed-in wallet is not the issuer EOA");
    const state = await this.signatureState(request);
    let message: string;
    if (state.verdict === "expired") {
      this.failAttempt(projectId, digest, row.attemptId!, "The signature expired unused. Prepare and sign again",
        `Attempt ${row.attemptId}: deadline passed with nonce ${state.nonce} unchanged at ${state.at}`, `issuer:${issuer}`);
      message = `No record was written: at ${state.at} the signature deadline had passed and the EAS nonce was unchanged. Sign again.`;
    } else if (state.verdict === "usable") {
      message = `At ${state.at} the signature is still usable until ${iso(request.deadline * 1000)}. Check again after that time.`;
    } else if (state.verdict === "behind") {
      message = `The confirmed Base state at ${state.at} is behind the signed nonce. Check again in a minute.`;
    } else {
      message = `At ${state.at} the EAS nonce is ${state.nonce}, past the signed ${state.signed}: this signature can no longer be used, `
        + "but it may already have written the certificate. If its transaction is known, Licensr binds it by hash. "
        + "Otherwise close the attempt and sign again.";
    }
    return { message, view: this.masterView(projectId, issuer, digest) };
  }

  /**
   * Closes an unknown-outcome attempt whose signature can no longer be used: the confirmed nonce moved past the signed
   * one, or the deadline passed with the nonce unchanged. The basis and the actor go to the history; signing reopens.
   * With a moved nonce the record may exist; closing is the issuer's or the admin's decision after checking for it.
   */
  async closeMaster(projectId: string, digestInput: unknown, actor: string, issuer?: string) {
    const digest = string(digestInput, "digest", 64);
    const { row, request } = this.unresolvedMaster(projectId, digest);
    if (issuer !== undefined && !same(request.issuer, issuer)) throw new WorkspaceError(403, "issuer_mismatch", "The signed-in wallet is not the issuer EOA");
    const state = await this.signatureState(request);
    if (state.verdict !== "moved" && state.verdict !== "expired") {
      conflict("close_not_allowed", state.verdict === "usable"
        ? `At ${state.at} the signature can still be used until ${iso(request.deadline * 1000)}; closing now could lead to two certificates`
        : `The confirmed Base state at ${state.at} is behind the signed nonce. Check again in a minute`);
    }
    const basis = state.verdict === "moved"
      ? `Closed by ${actor}: at ${state.at} the EAS nonce ${state.nonce} is past the signed ${state.signed}, so the signature can no longer be used; no record with it was bound`
      : `Closed by ${actor}: deadline passed with nonce ${state.nonce} unchanged at ${state.at}`;
    this.failAttempt(projectId, digest, row.attemptId!, "The attempt was closed. Prepare and sign again", `Attempt ${row.attemptId}. ${basis}`, actor);
    return this.masterView(projectId, request.issuer, digest);
  }

  /** Admin close of an issuer's attempt, by package digest. */
  async closeMasterByDigest(digestInput: unknown, adminId: string) {
    const pkg = this.submittedByDigest(digestInput);
    await this.closeMaster(pkg.projectId, pkg.digest, adminId);
    return this.adminView(pkg);
  }

  /**
   * Admin binding of a Master Certificate after an unknown outcome. The transaction must be the EAS
   * `attestByDelegation` call carrying the stored signature, attester, deadline and signed fields, and its receipt must
   * prove the UID; the record must match the signed fields.
   */
  async bindMaster(digestInput: unknown, uidInput: unknown, txInput: unknown, adminId: string) {
    const uid = bytes32(uidInput, "uid");
    const txHash = bytes32(txInput, "txHash");
    const pkg = this.submittedByDigest(digestInput);
    const row = this.masterRow(pkg.projectId, pkg.digest);
    if (!row || this.masterStatus(row) !== "needs_reconciliation" || !row.attemptId || row.attemptStartedAt === null || !row.signature) {
      conflict("bind_not_allowed", "Only a Master Certificate submission with an unknown outcome can be bound");
    }
    const { fields, issuer, deadline } = parse<MasterRequest>(row.request);
    const signature = parse<Signature>(row.signature);
    const { proof, record } = await this.proveRecord(uid, txHash, { schema: this.schemaUids.master, attester: issuer, recipient: ZERO_ADDRESS });
    const fail = (reason: string): never => conflict("master_mismatch", reason);
    if (!proof.to || !same(proof.to, this.easAddress)) fail("The transaction does not call the EAS contract");
    let call;
    try {
      call = decodeFunctionData({ abi: ATTEST_BY_DELEGATION_ABI, data: proof.input });
    } catch {
      return fail("The transaction is not an EAS attestByDelegation call");
    }
    const sent = call.args[0];
    if (!same(sent.signature.r, signature.r) || !same(sent.signature.s, signature.s) || sent.signature.v !== signature.v) {
      fail("The transaction carries another signature than the one submitted for this attempt");
    }
    if (!same(sent.attester, issuer) || sent.deadline !== BigInt(deadline) || !same(sent.schema, this.schemaUids.master)) {
      fail("The transaction has another attester, deadline or schema than the signed request");
    }
    const data = sent.data;
    if (!same(data.recipient, ZERO_ADDRESS) || data.expirationTime !== BigInt(fields.expiresAt) || data.revocable !== true
      || !same(data.refUID, fields.accreditationUid) || !same(data.data, encodeMasterData(fields)) || data.value !== 0n) {
      fail("The transaction request differs from the signed fields");
    }
    if (!same(record.schema, this.schemaUids.master)) fail("The record does not use the Master Certificate schema");
    if (!same(record.attester, issuer)) fail("The record is not signed by the issuer EOA");
    if (!same(record.refUID, fields.accreditationUid)) fail("The record does not reference the accreditation");
    if (!same(record.recipient, ZERO_ADDRESS)) fail("The record has a recipient");
    if (!record.revocable) fail("The record is not revocable");
    if (record.expirationTime !== BigInt(fields.expiresAt)) fail("The record expiry differs from the signed fields");
    if (!same(record.data, encodeMasterData(fields))) fail("The record data differs from the signed fields");
    if (record.time < BigInt(row.attemptStartedAt - CLOCK_SKEW_SECONDS)) conflict("record_before_attempt", "The record was written before this submission");
    const attemptId = row.attemptId;
    return this.write(() => {
      if (this.get("SELECT digest FROM master_issue WHERE uid = ?", uid)) conflict("uid_already_bound", "This UID is already bound");
      const hash = proof.hash.toLowerCase();
      const changed = this.execute(`UPDATE master_issue SET status = 'issued', uid = ?, tx_hash = ?, revoked_at = ?, checked_at = ?, error = NULL,
        updated_at = ? WHERE project_id = ? AND digest = ? AND attempt_id = ? AND status IN ('submitting', 'needs_reconciliation')`,
      uid, hash, record.revocationTime ? Number(record.revocationTime) : null, this.nowSeconds(), iso(this.now()),
      pkg.projectId, pkg.digest, attemptId);
      if (changed.changes !== 1) conflict("bind_not_allowed", "The issuance state changed");
      this.event(pkg, "master_issued", `Admin ${adminId} bound UID ${uid} by transaction ${hash}, which carries the submitted signature`, adminId);
      return this.adminView(pkg);
    });
  }
}

export const REVIEW_FILTERS = [...REVIEW_STATUSES, "all"] as const;
export const reviewFilter = (value: unknown) => choice(value ?? "submitted", REVIEW_FILTERS, "status");
