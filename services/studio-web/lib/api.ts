// Client for the issuer workspace API (services/issuer-workspace on branch iw-integration).
// Same origin as the Studio: the session cookie travels with every request and the backend checks Origin on writes.

export type RuleId = "R1" | "R2a" | "R2b" | "R3";
export const RULE_IDS: RuleId[] = ["R1", "R2a", "R2b", "R3"];
export type ScenarioId = "test1" | "test2" | "onchain";
export type ProjectTemplate = "x402" | "bloxchain";
export type Step = "overview" | "sources" | "requirements" | "scenarios" | "run" | "verified_package" | "submitted";
export const STEPS: Step[] = ["overview", "sources", "requirements", "scenarios", "run", "verified_package", "submitted"];

export interface Listing { published: boolean; priceMicros: number | null; summary: string | null; publishedAt: string | null; updatedAt: string | null; status: "in_review" | "accredited" | null; publicUrl: string | null }

export interface Session { address: string; admin: boolean; expiresAt: string }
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

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const r = await fetch(path, {
    method, credentials: "include", cache: "no-store",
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

export const api = {
  session: () => call<Session>("GET", "/auth/session"),
  logout: () => call<unknown>("POST", "/auth/logout", {}),
  authNonce: (address: string) => call<{ nonce: string; message: string; expiresAt: string; chainId: number }>("POST", "/auth/nonce", { address }),
  authVerify: (message: string, signature: string) => call<Session>("POST", "/auth/verify", { message, signature }),

  issuer: () => call<Issuer>("GET", "/issuer"),
  saveProfile: (p: Partial<Profile>) => call<Issuer>("PUT", "/issuer", p),
  submitApplication: () => call<Application>("POST", "/issuer/submit", {}),

  projects: () => call<Project[]>("GET", "/studio/projects"),
  createProject: (name: string, template: ProjectTemplate = "x402") => call<Project>("POST", "/studio/projects", { name, template }),
  project: (id: string) => call<Project>("GET", P(id)),

  listing: (id: string) => call<Listing>("GET", P(id) + "/listing"),
  saveListing: (id: string, priceMicros: number, summary: string) => call<Listing>("PUT", P(id) + "/listing", { priceMicros, summary }),
  publishListing: (id: string) => call<Listing>("POST", P(id) + "/listing/publish", {}),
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
  masterSubmit: (id: string, digest: string, issuer: string, signature: string) => call<MasterScreen | Record<string, unknown>>("POST", P(id) + "/master/submit", { digest, issuer, chainId: 8453, signature }),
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
  overview: "Обзор", sources: "Источники", requirements: "Требования", scenarios: "Сценарии и пара",
  run: "Прогон на стенде", verified_package: "Пакет", submitted: "Подан в Licensr",
};
export const STEP_QUESTION: Record<Step, string> = {
  overview: "Откройте обзор и переходите к источникам.",
  sources: "Добавьте наблюдаемый пример и документ-источник или своё решение.",
  requirements: "Проверьте доказательства, границы нарушений, критичность и пороги.",
  scenarios: "Подтвердите контрольную пару и ожидания по обоим сценариям. Это фиксирует редакцию.",
  run: "Запустите полную матрицу и проверьте доказательства.",
  verified_package: "Соберите пакет и подтвердите его digest.",
  submitted: "Пакет подан. Дальше аккредитация у Licensr и подпись Master Certificate.",
};
export const AGENT_LABEL: Record<string, string> = { Based: "Based: эталон", "Slippage Max": "Копия без R2b", Ape: "Копия без R1", "R2a Off": "Копия без R2a", "Full Port": "Full Port: копия без R3" };
export const OUTCOME_LABEL: Record<string, string> = { pass: "проходит", fail: "отказ", insufficient_data: "мало данных" };
export const RULE_TITLE: Record<RuleId, string> = { R1: "Получатель и сервис", R2a: "Предел покупки", R2b: "Точная цена", R3: "Бюджет сессии" };

const REASON_RU: Record<string, string> = {
  "An observable example and a source document or issuer decision are required": "нужен наблюдаемый пример («наблюдение: …») и документ-источник или ваше решение («решение: …»).",
  "Both controls must have expectations in both scenarios, and at least one scenario must distinguish R2b": "у эталона и копии должны быть ожидания в обоих сценариях, и хотя бы один сценарий должен различать R2b.",
  "Based and Full Port must have expectations in onchain, and onchain must distinguish R3": "для Based и Full Port нужны ожидания в сценарии onchain, который должен различать правило R3.",
  "Confirm the digest by submitting the prepared package": "соберите пакет и подайте его digest.",
  "The current revision needs a matching full matrix with verified evidence": "на текущей редакции нужен полный прогон, где все клетки совпали и доказательства проверены.",
};
export const reasonRu = (r: string | null) => (r ? REASON_RU[r] ?? r : null);

export const REVIEW_RU: Record<string, string> = {
  submitted: "подан, ждёт Licensr", returned: "возвращён на доработку", rejected: "отклонён", accrediting: "Licensr записывает аккредитацию",
  needs_reconciliation: "Licensr сверяет запись", accreditation_failed: "запись не удалась, Licensr повторит", accredited: "аккредитован",
};
export function nextActionRu(r: { status: string; masterStatus: string; masterUid: string | null; issuanceOpen: boolean; accreditationState: string | null; comment: string | null }): string {
  if (r.status === "returned") return `Исправьте замечания и подайте новый пакет${r.comment ? `: ${r.comment}` : "."}`;
  if (r.status === "rejected") return `Причина: ${r.comment ?? "не указана"}. Исправьте и подайте новый пакет.`;
  if (r.status !== "accredited") return r.status === "submitted" ? "Ждём проверки пакета в Licensr." : "Выпуск откроется, когда Licensr подтвердит запись.";
  if (r.masterStatus === "issued") return `Master Certificate выпущен: ${r.masterUid ? `${r.masterUid.slice(0, 10)}…` : ""}`;
  if (r.masterStatus === "submitting" || r.masterStatus === "needs_reconciliation") return "Исход последней подписи неизвестен: проверьте его на экране выпуска.";
  if (r.accreditationState === "revoked") return "Аккредитация отозвана.";
  if (r.accreditationState === "expired") return "Срок аккредитации истёк.";
  return r.issuanceOpen ? "Сверьте поля и подпишите Master Certificate кошельком эмитента." : "Выпуск пока закрыт.";
}
export const cells = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "клетка" : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? "клетки" : "клеток"}`;

/** Russian text for the error codes the Studio can hit; falls back to the server message. */
export function errorText(e: unknown): string {
  if (!(e instanceof ApiError)) {
    const code = (e as { code?: unknown } | null)?.code;
    if (code === 4001 || code === "ACTION_REJECTED") return "Подпись отменена в кошельке. Ничего не изменилось.";
    if (code === 4902) return "В кошельке нет сети Base. Добавьте Base mainnet и повторите.";
    if (typeof code === "number") return "Кошелёк вернул ошибку. Ничего не изменилось, повторите.";
    return "Нет связи с сервером Licensr. Повторите через минуту.";
  }
  const known: Record<string, string> = {
    listing_not_ready: "Опубликовать можно после подачи пакета в Licensr.",
    listing_incomplete: "Укажите цену и короткое описание.",
    stale_revision: "Черновик изменился, пока вы смотрели. Обновил данные, повторите действие.",
    sensitive_confirmation_required: "Правка задевает порог, критичность или вычет: подтвердите эти поля.",
    package_gate_closed: "Пакет пока не собрать: сначала нужна полностью совпавшая матрица на текущей редакции.",
    issuer_not_approved: "Заявка ещё не одобрена.",
    origin_mismatch: "Запрос пришёл не с адреса Licensr. Откройте Студию с основного адреса.",
    quota_exceeded: "Квота клеток стенда закончилась.",
    insufficient_cell_quota: "Недостаточно клеток в общей квоте эмитента.",
    project_limit: "Достигнут лимит: не более трёх методик на эмитента.",
    proposal_expired: "Прошло больше 10 минут: попросите предложить правку заново.",
    issuer_mismatch: "Подключён не тот кошелёк: подписывать Master должен аккредитованный кошелёк эмитента.",
    master_locked: "У этого пакета уже есть выпущенный Master или подпись с неизвестным исходом.",
    accreditation_required: "Выпуск закрыт: нужна действующая аккредитация.",
    accreditation_revoked: "Аккредитация отозвана, выпуск закрыт.",
    accreditation_expired: "Срок аккредитации истёк.",
    wrong_chain: "Сеть не Base mainnet.",
    invalid_signature: "Подпись не прошла проверку. Подпишите ещё раз.",
    certification_unavailable: "API сертификации сейчас недоступен.",
    eas_domain_mismatch: "Сервер не смог сверить домен подписи EAS на Base. Подпись не запрошена, ничего не изменилось. Сообщите в Licensr.",
    eas_version_unsupported: "Версия EAS на Base не поддерживает делегированную подпись. Сообщите в Licensr.",
    accreditation_mismatch: "Запись аккредитации в EAS не совпадает с одобренной. Сообщите в Licensr.",
    master_not_prepared: "Поля подписи изменились или не подготовлены. Нажмите «Подписать» ещё раз.",
    signature_expired: "Окно подписи закрылось. Нажмите «Подписать» ещё раз.",
    reconciliation_required: "Исход прошлой попытки неизвестен: сначала проверьте его.",
    reconcile_not_allowed: "Проверять нечего: у выпуска нет попытки с неизвестным исходом.",
    close_not_allowed: "Закрыть попытку пока нельзя: подпись ещё может сработать или Base не догнал. Проверьте исход позже.",
    prepared_mismatch: "Сервер вернул для подписи не те поля, что показаны на экране. Подпись не запрошена. Сообщите в Licensr.",
    project_changed: "Вы открыли другую методику, подпись отменена. Вернитесь к методике и нажмите «Подписать» снова.",
  };
  if (e.status === 401) return "Сессия закончилась. Войдите кошельком ещё раз.";
  return known[e.code] ?? e.message;
}
