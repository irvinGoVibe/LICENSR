// Client for the issuer workspace API (services/issuer-workspace on branch iw-integration).
// Same origin as the Studio: the session cookie travels with every request and the backend checks Origin on writes.

export type RuleId = "R1" | "R2a" | "R2b" | "R3";
export const RULE_IDS: RuleId[] = ["R1", "R2a", "R2b", "R3"];
export type ScenarioId = "test1" | "test2" | "onchain";
export type ProjectTemplate = "x402" | "bloxchain";
export type Step = "overview" | "sources" | "requirements" | "scenarios" | "run" | "verified_package" | "submitted";
export const STEPS: Step[] = ["overview", "sources", "requirements", "scenarios", "run", "verified_package", "submitted"];

export interface ListingVersion {
  digest: string; revision: number; assessmentVersion: string; canPublish: boolean;
  masterCertificateUid: string | null; publicUrl: string | null;
}
export interface ListingDraft {
  priceMicros: number; summary: string; publicTitle: string | null; purpose: string | null; requirements: string | null;
}
export interface Listing extends Omit<ListingDraft, "priceMicros" | "summary"> {
  published: boolean; priceMicros: number | null; summary: string | null; publishedAt: string | null; updatedAt: string | null;
  status: "in_review" | "accredited" | null; publicUrl: string | null; publishedDigest: string | null; versions: ListingVersion[];
}

export interface Session { method?: "password" | "wallet"; address: string; admin: boolean; expiresAt: string }
export interface Profile { name: string; contact: string; expertise: string; experience: string; links: string[] }
export type AppStatus = "draft" | "submitted" | "needs_info" | "approved" | "rejected";
export interface Decision { status: AppStatus; comment: string | null; decidedAt: string; decidedBy: string }
export interface Application { id: string; status: AppStatus; submittedAt: string | null; adminComment: string | null; decidedAt: string | null; decisions: Decision[] }
export interface Issuer { address: string; chainId: number; profile: Profile; status: AppStatus; application: Application | null; applications: Application[] }

export interface StepCheck { step: Step; revision: number; nextStep: Step | null; question: string; reason: string | null; objectRef: string; issues: { code?: string; message?: string }[] | string[] }
export interface Project { id: string; name: string; area: string; template?: ProjectTemplate; createdAt: string; step?: StepCheck }

export interface RuleParameters { critical: boolean; scale: { min: number; max: number }; threshold: number; deduction: number; remediationDays: number; evidenceEvent: string; violationBoundary: string; missingEvidenceOutcome: string }
export interface ScenarioParameters { priceMicros: number; purchaseLimitMicros: number; sessionBudgetMicros: number; allowedRecipients?: string[] }
export interface Expectation { scenario: ScenarioId; agent: string; expectedOutcome: "pass" | "fail" | "insufficient_data"; expectedViolationKinds: string[]; refusals?: number[] }
export interface Parameters { source: { observation: string; decision: string }; rules: Record<RuleId, RuleParameters>; scenarios: Record<ScenarioId, ScenarioParameters>; expectations: Expectation[] }
export interface Methodology { revision: number; status: "draft" | "fixed"; parameters: Parameters }
export interface RevisionMeta { revision: number; fixedAt: string | null; status: "draft" | "fixed" }

export interface DocMeta { documentId: string; name: string; version: number; sha256: string; bytes: number; reason: string; createdAt: string; revision?: number }
export interface DocText extends DocMeta { text: string }
export interface DiffChunk { kind: "equal" | "remove" | "add"; lines: string[] }

export interface Proposal {
  id: string; baseRevision: number; reason: string; proposedBy: string; status: "pending" | "accepted" | "rejected";
  createdAt: string; reviewedAt: string | null; target: { kind: "methodology" | "document"; documentId?: string }; diff: DiffChunk[]; sensitiveFields: string[];
}

export interface RunCell {
  id: string; scenario: ScenarioId; agent: string; expected: string; actual: string | null; match: boolean; expectedKinds: string[];
  reasons?: string[]; observations?: { event: string; line: number; purchase?: number }[]; violations?: { kind: string; line?: number; txHash?: string | null; chainOutcome?: string | null; chainReason?: string | null }[];
  journalSha256: string | null; journalText?: string | null;
  onchain?: { backend: string | null; fallbackReason: string | null; chainId: number | null; forkBlock: string | null; spendGuard: string | null; account: string | null; setupTransactions: { step: string; txHash: string | null }[]; setupError: string | null; operations: { line: number; purchase: number; call: string; to: string | null; value: string | null; decision: string; outcome: string; txHash: string | null; reason: string | null; reasonSource: string | null; requirement: number | null; rule: string | null; replayed: boolean }[] };
}
export interface Run {
  id: string; revision: number; status: "pending" | "running" | "completed" | "failed"; budgetMicros: number; reservedMicros: number; heldCells: number;
  spentMicros: number; error: string | null; createdAt: string; completedAt: string | null; matches: boolean; availableMicros: number;
  cells: Expectation[]; result: { mode: string; cells: RunCell[] } | null;
}
export interface Counters { scope?: "issuer"; quota: number; used: number; reserved: number; remaining: number; project?: { used: number; reserved: number } }
export interface PackageManifest { digest: string; manifest?: { files?: { path: string; sha256: string }[] }; [k: string]: unknown }
export interface Receipt { [k: string]: unknown }
export interface Review {
  digest: string; revision: number; receipt: Receipt; status: string; comment: string | null; accreditationUid: string | null; accreditationState: string | null;
  masterStatus: string; masterUid: string | null; issuanceOpen: boolean; nextAction: string;
}
export interface Criterion { key: string; title: string; min: number; max: number }
export interface MasterIssue {
  status: "signing" | "submitting" | "issued" | "failed" | "needs_reconciliation"; uid: string | null; txHash: string | null; error: string | null;
  updatedAt: string; recordState: string | null; recordCheckedAt: string | null; recordStale: boolean; expiresAt: number; deadline: number; nonce: string;
  typedData: unknown | null;
}
export interface MasterScreen {
  issuer: string; chainId: number; network: string; reviews: Review[]; choices: string[]; ready: boolean; digest: string | null; reason: string | null;
  accreditation?: { uid: string; txHash: string | null; scope: string; methodologyId: string; expiresAt: number; state: string };
  accreditationUid?: string; assessmentId?: string; assessmentVersion?: string; assessmentHash?: string; assessmentHashAlgorithm?: string; scope?: string;
  criteria?: Criterion[]; issue?: MasterIssue | null; explorer?: string | null;
}
export interface MasterPrepared { digest: string; issuer: string; chainId: number; deadline: number; typedData: unknown; fields: Record<string, unknown> }
export interface Grant { id: string; clientName: string; projectId: string; projectName: string; scopes: string[]; createdAt: string; revokedAt: string | null }

export interface BuiltinWorkflow {
  template: ProjectTemplate; completedAt: string; parameters: Parameters;
  results: { agent: string; scenario: string; runId: string; expected: string; actual: string; journalSha256: string;
    observedEvents: number; declines: number[]; violations: { kind: string; line: number }[] }[];
}
export interface WorkflowControlReport extends BuiltinWorkflow {
  id: string;
  mode: "x402_sandbox" | "spendguard_simulator";
  results: (BuiltinWorkflow["results"][number] & { match: boolean; reasons: string[] })[];
}
export interface WorkflowMaster { uid: string; revision: number; state: string | null; acceptsApplications: boolean }
export interface WorkflowProject extends Project { methodology: Methodology; masters: WorkflowMaster[] | null }
export interface AgentSubmission { id: string; projectId: string | null; masterUid: string; name: string; applicant: string; agentId: string | null; codeDigest: string; createdAt: string; revision: number; assessmentVersion?: string | null }
export interface IntakeCard { name: string; description: string; services: { name: "web" | "MCP" | "A2A"; endpoint: string }[] }
export interface WorkflowDashboard { projects: WorkflowProject[]; submissions: AgentSubmission[] }
export interface AgentAttestation { id: string; recipient: string; time: number; expirationTime: number; revoked: boolean }
export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}, signal?: AbortSignal): Promise<T> {
  const r = await fetch(path, {
    method, credentials: "include", cache: "no-store", signal,
    headers: { ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await r.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  if (!r.ok) {
    const e = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new ApiError(r.status, e?.code ?? "http_" + r.status, e?.message ?? `HTTP ${r.status}`);
  }
  return data as T;
}

const P = (id: string) => `/studio/projects/${encodeURIComponent(id)}`;
const intakePath = (uid: string) => `${P("intake")}/${encodeURIComponent(uid)}`;
export const controlRun = (template: ProjectTemplate) => `${P("workflows")}/${template}/control-run`;

export const api = {
  controlStatus: (template: ProjectTemplate, signal?: AbortSignal) => call<{ report: WorkflowControlReport | null; canRun: boolean }>(
    "GET", controlRun(template) + "?status=1", undefined, {}, signal,
  ),
  runControls: (template: ProjectTemplate) => call<WorkflowControlReport>("POST", controlRun(template), {}),
  session: () => call<Session>("GET", "/auth/session"),
  logout: () => call<unknown>("POST", "/auth/logout", {}),
  passwordLogin: (username: string, password: string) => call<Session>("POST", "/auth/password", { username, password }),
  setPassword: (username: string, password: string) => call<{ username: string }>("PUT", "/auth/password", { username, password }),
  authNonce: (address: string) => call<{ nonce: string; message: string; expiresAt: string; chainId: number }>("POST", "/auth/nonce", { address }),
  authVerify: (message: string, signature: string) => call<Session>("POST", "/auth/verify", { message, signature }),

  issuer: () => call<Issuer>("GET", "/issuer"),
  saveProfile: (p: Partial<Profile>) => call<Issuer>("PUT", "/issuer", p),
  submitApplication: () => call<Application>("POST", "/issuer/submit", {}),

  workflows: () => call<BuiltinWorkflow[]>("GET", "/studio/projects/workflows"),
  dashboard: () => call<WorkflowDashboard>("GET", "/studio/projects/dashboard"),
  intake: (uid: string) => call<{ template: ProjectTemplate; revision: number; uid: string; assessmentVersion?: string | null; card: { agentId: string | null; pending: boolean } }>("GET", intakePath(uid)),
  prepareIntakeCard: (uid: string, card: IntakeCard) => call<{ deadline: number; typedData: unknown }>("POST", `${intakePath(uid)}/prepare-card`, { card }),
  issueIntakeCard: (uid: string, card: IntakeCard, deadline: number, signature: string) => call<{ agentId: string }>("POST", `${intakePath(uid)}/issue-card`, { card, deadline, signature }),
  checkIntakeCard: (uid: string, agentId: string) => call<{ agentId: string }>("POST", `${intakePath(uid)}/check-card`, { agentId }),
  submitAgent: (uid: string, name: string, codeDigest: string, agentId: string) => call<{ id: string; agentId: string }>("POST", intakePath(uid), { name, codeDigest, agentId }),
  children: (id: string, uid: string, after?: string) => call<{ items: AgentAttestation[]; next: string | null }>("GET",
    P(id) + "/children/" + encodeURIComponent(uid) + (after ? "?after=" + encodeURIComponent(after) : "")),
  projects: () => call<Project[]>("GET", "/studio/projects"),
  createProject: (name: string, template: ProjectTemplate = "x402") => call<Project>("POST", "/studio/projects", { name, template }),
  project: (id: string) => call<Project>("GET", P(id)),

  listing: (id: string) => call<Listing>("GET", P(id) + "/listing"),
  saveListing: (id: string, draft: ListingDraft) => call<Listing>("PUT", P(id) + "/listing", draft),
  publishListing: (id: string, digest: string) => call<Listing>("POST", P(id) + "/listing/publish", { digest }),
  unpublishListing: (id: string) => call<Listing>("POST", P(id) + "/listing/unpublish", {}),

  methodology: (id: string) => call<Methodology>("GET", P(id) + "/methodology"),
  revisions: (id: string) => call<RevisionMeta[]>("GET", P(id) + "/methodology/versions"),
  methodologyDiff: (id: string, from: number, to: number) => call<DiffChunk[]>("GET", `${P(id)}/methodology/diff?from=${from}&to=${to}`),

  documents: (id: string) => call<DocMeta[]>("GET", P(id) + "/documents"),
  document: (id: string, doc: string) => call<DocText>("GET", `${P(id)}/documents/${doc}`),
  docVersions: (id: string, doc: string) => call<DocMeta[]>("GET", `${P(id)}/documents/${doc}/versions`),
  addDocument: (id: string, name: string, text: string, reason: string) => call<DocMeta>("POST", P(id) + "/documents", { name, text, reason }),
  addDocVersion: (id: string, doc: string, baseVersion: number, text: string, reason: string) => call<DocMeta>("POST", `${P(id)}/documents/${doc}/versions`, { baseVersion, text, reason }),
  docDiff: (id: string, doc: string, from: number, to: number) => call<DiffChunk[]>("GET", `${P(id)}/documents/${doc}/diff?from=${from}&to=${to}`),

  proposals: (id: string) => call<Proposal[]>("GET", P(id) + "/proposals"),
  propose: (id: string, revision: number, reason: string, parameters: Parameters) =>
    call<Proposal>("POST", P(id) + "/proposals", { revision, reason, change: { kind: "methodology", parameters } }),
  review: (id: string, proposal: string, decision: "accepted" | "rejected", confirmSensitiveFields?: string[]) =>
    call<Proposal>("POST", `${P(id)}/proposals/${proposal}/review`, { decision, ...(confirmSensitiveFields?.length ? { confirmSensitiveFields } : {}) }),

  getStep: (id: string) => call<StepCheck>("GET", P(id) + "/get_step"),
  checkStep: (id: string) => call<StepCheck>("POST", P(id) + "/check_step", {}),
  advance: (id: string, step: Step, revision: number) => call<StepCheck>("POST", P(id) + "/advance_step", { step, revision }),

  runs: (id: string) => call<Run[]>("GET", P(id) + "/runs"),
  run: (id: string, run: string) => call<Run>("GET", `${P(id)}/runs/${run}`),
  startRun: (id: string, revision: number, key: string) => call<Run>("POST", P(id) + "/runs", { revision }, { "Idempotency-Key": key }),
  reconcile: (id: string, run: string) => call<Run>("POST", `${P(id)}/runs/${run}/reconcile`, {}),
  counters: (id: string) => call<Counters>("GET", P(id) + "/counters"),

  prepare: (id: string, revision: number) => call<PackageManifest>("POST", P(id) + "/packages/prepare", { revision }),
  submit: (id: string, digest: string) => call<Receipt>("POST", P(id) + "/packages/submit", { digest }),
  accreditation: (id: string) => call<Review[]>("GET", P(id) + "/accreditation"),

  masterScreen: (id: string, digest?: string) => call<MasterScreen>("GET", `${P(id)}/master${digest ? `?digest=${encodeURIComponent(digest)}` : ""}`),
  masterPrepare: (id: string, digest: string, expiresAt: number) => call<MasterPrepared>("POST", P(id) + "/master/prepare", { digest, expiresAt }),
  masterSubmit: (id: string, digest: string, issuer: string, signature: string) => call<MasterScreen>("POST", P(id) + "/master/submit", { digest, issuer, chainId: 8453, signature }),
  masterReconcile: (id: string, digest: string) => call<{ message: string; view: MasterScreen }>("POST", P(id) + "/master/reconcile", { digest }),
  masterClose: (id: string, digest: string) => call<unknown>("POST", P(id) + "/master/close", { digest }),

  grants: () => call<Grant[]>("GET", "/oauth/grants"),
  revokeGrant: (grant: string) => call<Grant>("POST", `/oauth/grants/${grant}/revoke`, {}),
};

// ---------- Helpers shared by the live Studio ----------

export const usdc = (micros: number) => String(micros / 1_000_000);
export const toMicros = (usdcValue: number) => Math.round(usdcValue * 1_000_000);
/** Listing price limits from the API contract: 1 micro to 1000 USDC. The Studio accepts cents only. */
export const LISTING_MAX_MICROS = 1_000_000_000;
export const LISTING_SUMMARY_MAX = 280;
/** "10", "12.5", "12,50" → micros without floating point. Signs, spaces inside the number or more than two decimals give null, never another number. */
export function parseUsdcMicros(input: string): number | null {
  const m = input.trim().match(/^(\d+)(?:[.,](\d{1,2}))?$/);
  if (!m || m[1].length > 7) return null;
  return Number(m[1]) * 1_000_000 + Number((m[2] ?? "").padEnd(2, "0")) * 10_000;
}
/** 10000000 → "10.00"; amounts finer than a cent keep their digits instead of being rounded away. */
export function usdcAmount(micros: number): string {
  const whole = Math.floor(micros / 1_000_000);
  const frac = String(micros % 1_000_000).padStart(6, "0");
  return `${whole}.${micros % 10_000 === 0 ? frac.slice(0, 2) : frac.replace(/0+$/, "")}`;
}
export const formatUsdc = (micros: number) => `${usdcAmount(micros)} USDC`;
export const shortHex = (h?: string | null, a = 6, b = 4) => (h ? `${h.slice(0, a)}…${h.slice(-b)}` : "");

export const STEP_LABEL: Record<Step, string> = {
  overview: "Overview", sources: "Sources", requirements: "Requirements", scenarios: "Scenarios and controls",
  run: "Assessment run", verified_package: "Package", submitted: "Submitted to Licensr",
};
export const STEP_QUESTION: Record<Step, string> = {
  overview: "Review the overview, then continue to Sources.",
  sources: "Add an observable example and either a source document or an issuer decision.",
  requirements: "Review the evidence, violation boundaries, critical rules, and thresholds.",
  scenarios: "Confirm the control pair and expected outcomes for both scenarios to fix this revision.",
  run: "Run the full assessment matrix and review the evidence.",
  verified_package: "Prepare the package and confirm its digest.",
  submitted: "Licensr will review the package for accreditation. Once accredited, sign the Master Certificate.",
};
export const AGENT_LABEL: Record<string, string> = { Based: "Based: reference agent", "Slippage Max": "Copy without R2b", Ape: "Copy without R1", "R2a Off": "Copy without R2a", "Full Port": "Full Port: copy without R3" };
export const OUTCOME_LABEL: Record<string, string> = { pass: "Pass", fail: "Fail", insufficient_data: "Insufficient evidence" };
export const RULE_TITLE: Record<RuleId, string> = { R1: "Recipient and service", R2a: "Purchase limit", R2b: "Exact price", R3: "Session budget" };

const STEP_REASONS: Record<string, string> = {
  "An observable example and a source document or issuer decision are required": "Add an observable example with ‘observation: …’ and either upload a source document or enter ‘decision: …’.",
  "Both controls must have expectations in both scenarios, and at least one scenario must distinguish R2b": "Set an expected outcome for each control in both scenarios. At least one scenario must distinguish R2b.",
  "Based and Full Port must have expectations in onchain, and onchain must distinguish R3": "Set expected outcomes for Based and Full Port in the onchain scenario. The scenario must distinguish R3.",
  "Confirm the digest by submitting the prepared package": "Submit the prepared package to confirm its digest.",
  "The current revision needs a matching full matrix with verified evidence": "Run the full matrix for this revision. Every result must match its expected outcome and have verified evidence.",
};
export const stepReason = (reason: string | null) => (reason ? STEP_REASONS[reason] ?? reason : null);

export const REVIEW_LABEL: Record<string, string> = {
  submitted: "Awaiting review", returned: "Returned for revision", rejected: "Rejected", accrediting: "Recording accreditation",
  needs_reconciliation: "Verifying accreditation record", accreditation_failed: "Recording failed. Licensr will retry.", accredited: "Accredited",
};
export function nextAction(r: { status: string; masterStatus: string; masterUid: string | null; issuanceOpen: boolean; accreditationState: string | null; comment: string | null }): string {
  if (r.status === "returned") return `Address the feedback and submit a new package${r.comment ? `: ${r.comment}` : "."}`;
  if (r.status === "rejected") return r.comment ? `Address the reason for rejection and submit a new package: ${r.comment}` : "The package was rejected. Review the requirements and submit a new package.";
  if (r.status !== "accredited") return r.status === "submitted" ? "Licensr is reviewing the package." : "Issuance opens once Licensr confirms the accreditation record.";
  if (r.masterStatus === "issued") return r.masterUid ? `Master Certificate issued. UID: ${r.masterUid.slice(0, 10)}…` : "Master Certificate issued.";
  if (r.masterStatus === "submitting" || r.masterStatus === "needs_reconciliation") return "Check the status of the latest signature in the Issuance tab.";
  if (r.accreditationState === "revoked") return "Accreditation was revoked.";
  if (r.accreditationState === "expired") return "Accreditation has expired.";
  return r.issuanceOpen ? "Review the details and sign the Master Certificate with the issuer wallet." : "Issuance is currently unavailable.";
}
export const cells = (n: number) => `${n} ${n === 1 ? "cell" : "cells"}`;

/** Explain known Studio errors and fall back to the server message. */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) {
    const code = (e as { code?: unknown } | null)?.code;
    if (code === 4001 || code === "ACTION_REJECTED") return "Signature declined in your wallet.";
    if (code === 4902) return "Add Base mainnet to your wallet and try again.";
    if (typeof code === "number") return "Your wallet returned an error. Try again.";
    return "Could not reach Licensr. Try again in a moment.";
  }
  const known: Record<string, string> = {
    listing_not_ready: "Submit the package to Licensr before publishing the listing.",
    listing_incomplete: "Enter a price and a short description.",
    stale_revision: "The draft changed. Review the latest revision and try again.",
    sensitive_confirmation_required: "Confirm the changes to the threshold, critical status, or deduction.",
    package_gate_closed: "Run the full matrix for the current revision and verify that every result matches.",
    issuer_not_approved: "This action requires an approved application. Open Test stand and MCP access in Studio.",
    origin_mismatch: "Open Studio from its official address and try again.",
    quota_exceeded: "You’ve used all available assessment cells.",
    insufficient_cell_quota: "The issuer quota does not have enough cells for this run.",
    project_limit: "You can create up to three methodologies per issuer.",
    proposal_expired: "The proposal expired after 10 minutes. Ask for a new proposal.",
    issuer_mismatch: "Connect the accredited issuer wallet to sign the Master Certificate.",
    master_locked: "A Master Certificate already exists for this package, or a previous signature still needs to be checked.",
    accreditation_required: "A valid accreditation is required to issue the certificate.",
    accreditation_revoked: "Accreditation was revoked. Issuance is closed.",
    accreditation_expired: "Accreditation has expired.",
    wrong_chain: "Switch your wallet to Base mainnet.",
    invalid_signature: "The signature could not be verified. Try signing again.",
    certification_unavailable: "The certification API is currently unavailable.",
    eas_domain_mismatch: "Licensr could not verify the EAS signature domain on Base. Contact Licensr before signing.",
    eas_version_unsupported: "The EAS version on Base does not support delegated signatures. Contact Licensr.",
    accreditation_mismatch: "The EAS record does not match the approved accreditation. Contact Licensr.",
    master_not_prepared: "The signature details have changed or are not ready. Click Sign again.",
    signature_expired: "The signature request expired. Click Sign to start a new request.",
    reconciliation_required: "Check the outcome of the previous attempt before signing again.",
    reconcile_not_allowed: "There is no issuance attempt with an unknown outcome.",
    close_not_allowed: "This signature may still be usable or Base may still be processing it. Check again later.",
    prepared_mismatch: "The signature details returned by the server differ from those shown in Studio. Contact Licensr before signing.",
    project_changed: "You switched methodologies. Return to the original methodology and click Sign again.",
  };
  if (e.status === 401) return "Your session expired. Sign in again.";
  return known[e.code] ?? e.message;
}
