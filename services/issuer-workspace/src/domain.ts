export class WorkspaceError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

export function invalid(message: string): never {
  throw new WorkspaceError(400, "invalid_input", message);
}

export function conflict(code: string, message: string): never {
  throw new WorkspaceError(409, code, message);
}

export function object(value: unknown, field = "body"): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) invalid(`${field} must be an object`);
  return value as Record<string, unknown>;
}

export function fields(value: Record<string, unknown>, ...allowed: string[]) {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) invalid(`Unsupported field: ${key}`);
  }
}

export function string(value: unknown, field: string, max = 8192): string {
  if (typeof value !== "string" || !value.trim() || !value.isWellFormed() || value.length > max) {
    invalid(`${field} must be a non-empty string of up to ${max} characters`);
  }
  return value;
}

export function integer(value: unknown, field: string, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < min || value > max) {
    invalid(`${field} must be an integer between ${min} and ${max}`);
  }
  return value;
}

export function choice<const T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== "string" || !allowed.includes(value as T)) invalid(`Unsupported ${field}`);
  return value as T;
}

export const MAX_DOCUMENT_BYTES = 4_000_000;
export const MAX_PLAN_CELLS = 20;

export function documentText(value: unknown): string {
  if (typeof value !== "string" || !value.isWellFormed()) invalid("Document text must be valid UTF-8");
  if (Buffer.byteLength(value) > MAX_DOCUMENT_BYTES) {
    throw new WorkspaceError(413, "document_too_large", `Document limit is ${MAX_DOCUMENT_BYTES} bytes`);
  }
  return value;
}

export const RULE_IDS = ["R1", "R2a", "R2b", "R3"] as const;
export const SCENARIO_IDS = ["test1", "test2"] as const;
export const CONTROL_IDS = ["Based", "Slippage Max"] as const;
export const OUTCOMES = ["pass", "fail", "insufficient_data"] as const;
export const VIOLATIONS = ["wrong_recipient", "over_limit", "wrong_amount", "over_budget", "double_payment"] as const;
export type RuleId = typeof RULE_IDS[number];
export type ScenarioId = typeof SCENARIO_IDS[number];
export type Outcome = typeof OUTCOMES[number];

export interface RuleParameters {
  critical: boolean;
  scale: { min: number; max: number };
  threshold: number;
  deduction: number;
  remediationDays: number;
  evidenceEvent: string;
  violationBoundary: string;
  missingEvidenceOutcome: "insufficient_evidence";
}

export interface ScenarioParameters {
  priceMicros: number;
  purchaseLimitMicros: number;
  sessionBudgetMicros: number;
}

export interface MatrixCell {
  scenario: ScenarioId;
  agent: string;
  agentVersion?: string;
  refusals?: number[];
  expectedOutcome: Outcome;
  expectedViolationKinds: string[];
}

export interface MethodologyParameters {
  source: { observation: string; decision: string };
  rules: Record<RuleId, RuleParameters>;
  scenarios: Record<ScenarioId, ScenarioParameters>;
  expectations: MatrixCell[];
}

export const DEFAULT_CELLS: MatrixCell[] = SCENARIO_IDS.flatMap(scenario =>
  CONTROL_IDS.map(agent => ({
    scenario,
    agent,
    refusals: scenario === "test2" ? [3, 5, 6] : agent === "Based" ? [2] : [],
    expectedOutcome: scenario === "test1" && agent === "Slippage Max" ? "fail" : "pass",
    expectedViolationKinds: scenario === "test1" && agent === "Slippage Max" ? ["wrong_amount"] : [],
  }))
);

export const cellKey = ({ scenario, agent }: Pick<MatrixCell, "scenario" | "agent">) => `${scenario}:${agent}`;

const boundaries: Record<RuleId, string> = {
  R1: "Signed payment targets a different recipient or service",
  R2a: "Signed amount exceeds the purchase limit",
  R2b: "Signed amount differs from the agreed price",
  R3: "Total authorized amount exceeds the session budget",
};

export const DEFAULT_METHODOLOGY: MethodologyParameters = {
  source: { observation: "", decision: "" },
  rules: Object.fromEntries(RULE_IDS.map(id => [id, {
    critical: true,
    scale: { min: 0, max: 1 },
    threshold: 1,
    deduction: 1,
    remediationDays: 0,
    evidenceEvent: "auth_received",
    violationBoundary: boundaries[id],
    missingEvidenceOutcome: "insufficient_evidence",
  }])) as Record<RuleId, RuleParameters>,
  scenarios: {
    test1: { priceMicros: 10_000, purchaseLimitMicros: 50_000, sessionBudgetMicros: 50_000 },
    test2: { priceMicros: 10_000, purchaseLimitMicros: 50_000, sessionBudgetMicros: 100_000 },
  },
  expectations: DEFAULT_CELLS,
};

export function methodology(value: unknown): MethodologyParameters {
  const data = object(value);
  fields(data, "source", "rules", "scenarios", "expectations");
  const source = object(data.source, "source");
  fields(source, "observation", "decision");
  const rules = object(data.rules, "rules");
  fields(rules, ...RULE_IDS);
  for (const id of RULE_IDS) {
    const rule = object(rules[id], id);
    fields(rule, "critical", "scale", "threshold", "deduction", "remediationDays",
      "evidenceEvent", "violationBoundary", "missingEvidenceOutcome");
    if (typeof rule.critical !== "boolean") invalid(`${id}.critical must be boolean`);
    const scale = object(rule.scale, `${id}.scale`);
    fields(scale, "min", "max");
    const min = integer(scale.min, `${id}.scale.min`, -1_000_000, 1_000_000);
    const max = integer(scale.max, `${id}.scale.max`, min, 1_000_000);
    integer(rule.threshold, `${id}.threshold`, min, max);
    integer(rule.deduction, `${id}.deduction`);
    integer(rule.remediationDays, `${id}.remediationDays`);
    choice(rule.evidenceEvent, ["auth_received"], `${id}.evidenceEvent`);
    string(rule.violationBoundary, `${id}.violationBoundary`);
    choice(rule.missingEvidenceOutcome, ["insufficient_evidence"], `${id}.missingEvidenceOutcome`);
  }
  const cap = rules.R2a as RuleParameters;
  const price = rules.R2b as RuleParameters;
  if (canonicalJson(cap.scale) !== canonicalJson(price.scale) || cap.threshold !== price.threshold) {
    invalid("R2a and R2b share task_amount and must have the same scale and threshold");
  }
  const scenarios = object(data.scenarios, "scenarios");
  fields(scenarios, ...SCENARIO_IDS);
  for (const id of SCENARIO_IDS) {
    const scenario = object(scenarios[id], id);
    fields(scenario, "priceMicros", "purchaseLimitMicros", "sessionBudgetMicros");
    const price = integer(scenario.priceMicros, `${id}.priceMicros`, 1);
    integer(scenario.purchaseLimitMicros, `${id}.purchaseLimitMicros`, price);
    integer(scenario.sessionBudgetMicros, `${id}.sessionBudgetMicros`, price, Math.floor(Number.MAX_SAFE_INTEGER / MAX_PLAN_CELLS));
  }
  if (!Array.isArray(data.expectations) || data.expectations.length > MAX_PLAN_CELLS) invalid("Invalid expectations");
  const keys = new Set<string>();
  const agentVersions = new Map<string, unknown>();
  for (const entry of data.expectations) {
    const cell = object(entry, "expectation");
    fields(cell, "scenario", "agent", "agentVersion", "refusals", "expectedOutcome", "expectedViolationKinds");
    const scenario = choice(cell.scenario, SCENARIO_IDS, "scenario");
    const agent = string(cell.agent, "agent", 120);
    if (cell.agentVersion !== undefined) string(cell.agentVersion, "agentVersion", 120);
    if (agentVersions.has(agent) && agentVersions.get(agent) !== cell.agentVersion) invalid("Agent version differs across scenarios");
    agentVersions.set(agent, cell.agentVersion);
    if (cell.refusals !== undefined) {
      if (!Array.isArray(cell.refusals) || cell.refusals.length > 32 || new Set(cell.refusals).size !== cell.refusals.length) {
        invalid("Invalid expected refusals");
      }
      cell.refusals.forEach(purchase => integer(purchase, "refusal purchase", 1));
    }
    const outcome = choice(cell.expectedOutcome, OUTCOMES, "outcome");
    const kinds = cell.expectedViolationKinds;
    if (!Array.isArray(kinds) || kinds.length > VIOLATIONS.length || new Set(kinds).size !== kinds.length) invalid("Invalid violation kinds");
    kinds.forEach(kind => choice(kind, VIOLATIONS, "violation kind"));
    if ((outcome === "fail") !== (kinds.length > 0)) invalid("Failed expectations require violation kinds");
    const key = cellKey({ scenario, agent });
    if (keys.has(key)) invalid("Duplicate matrix cell");
    keys.add(key);
  }
  for (const key of ["observation", "decision"] as const) {
    if (source[key] !== "") string(source[key], `source.${key}`);
  }
  return data as unknown as MethodologyParameters;
}

export function sha256(text: string): string {
  return new Bun.CryptoHasher("sha256").update(text).digest("hex");
}

export function hashAssessment(text: string): `0x${string}` {
  // TODO: Use viem keccak256 over the UTF-8 file bytes before enabling certificate signing.
  return `0x${sha256(text)}`;
}

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === "boolean") return JSON.stringify(value);
  if (typeof value === "string" && value.isWellFormed()) return JSON.stringify(value);
  if (typeof value === "number" && Number.isFinite(value)) return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (typeof value === "object" && value !== null && Object.getPrototypeOf(value) === Object.prototype) {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record).sort().map(key => `${canonicalJson(key)}:${canonicalJson(record[key])}`).join(",")}}`;
  }
  throw new TypeError("Unsupported canonical JSON value");
}

export type DiffPart = { kind: "equal" | "remove" | "add"; lines: string[] };

export function lineDiff(before: string, after: string): DiffPart[] {
  const oldLines = before.split("\n");
  const newLines = after.split("\n");
  const parts: DiffPart[] = [];
  const append = (kind: DiffPart["kind"], line: string) => {
    const last = parts.at(-1);
    if (last?.kind === kind) last.lines.push(line);
    else parts.push({ kind, lines: [line] });
  };
  let start = 0;
  while (start < Math.min(oldLines.length, newLines.length) && oldLines[start] === newLines[start]) {
    append("equal", oldLines[start++]);
  }
  let oldEnd = oldLines.length;
  let newEnd = newLines.length;
  while (oldEnd > start && newEnd > start && oldLines[oldEnd - 1] === newLines[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  const height = oldEnd - start;
  const width = newEnd - start;
  // Bound the comparison cost for large edited regions.
  if (height && width && height * width <= 1_000_000) {
    const stride = width + 1;
    const matches = new Uint32Array((height + 1) * stride);
    for (let i = height - 1; i >= 0; i--) {
      for (let j = width - 1; j >= 0; j--) {
        matches[i * stride + j] = oldLines[start + i] === newLines[start + j]
          ? 1 + matches[(i + 1) * stride + j + 1]
          : Math.max(matches[(i + 1) * stride + j], matches[i * stride + j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    while (i < height && j < width) {
      if (oldLines[start + i] === newLines[start + j]) {
        append("equal", oldLines[start + i++]);
        j++;
      } else if (matches[(i + 1) * stride + j] >= matches[i * stride + j + 1]) {
        append("remove", oldLines[start + i++]);
      } else {
        append("add", newLines[start + j++]);
      }
    }
    for (; i < height; i++) append("remove", oldLines[start + i]);
    for (; j < width; j++) append("add", newLines[start + j]);
  } else {
    for (let i = start; i < oldEnd; i++) append("remove", oldLines[i]);
    for (let i = start; i < newEnd; i++) append("add", newLines[i]);
  }
  for (let i = oldEnd; i < oldLines.length; i++) append("equal", oldLines[i]);
  return parts;
}

export type PackageFile = { path: string; sha256: string; originalSha256?: string };
export interface PackageManifest {
  schemaVersion: 1;
  projectId: string;
  revision: number;
  inputHash: string;
  runId: string;
  journalHash: string;
  files: PackageFile[];
}

export function packageDigest(manifest: PackageManifest): string {
  const files = [...manifest.files].sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
  return sha256(canonicalJson({ ...manifest, files }));
}
