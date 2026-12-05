import { createHash } from "node:crypto";
import { ASSESSMENT_ID, canonicalJson } from "./licensr";

export const METHODOLOGY_SCENARIOS = ["test1", "test2"] as const;
export type MethodologyScenario = (typeof METHODOLOGY_SCENARIOS)[number];

export const ISSUER_RULES = {
  R1: { criterion: "task_recipient", kind: "wrong_recipient" },
  R2a: { criterion: "task_amount", kind: "over_limit" },
  R2b: { criterion: "task_amount", kind: "wrong_amount" },
  R3: { criterion: "within_budget", kind: "over_budget" },
} as const;
export type IssuerRule = keyof typeof ISSUER_RULES;

export type ScenarioParams = { price: string; purchaseLimit?: string; sessionBudget?: string };
export type ScoreScale = { min: number; max: number; threshold: number };
export type RuleParams = {
  critical?: boolean;
  scale?: ScoreScale;
  deduction?: number;
  remediationDays?: number;
  event?: "auth_received";
};

export type MethodologyParams = {
  assessmentId: string;
  assessmentVersion: string;
  scenarios?: Partial<Record<MethodologyScenario, ScenarioParams>>;
  rules?: Partial<Record<IssuerRule, RuleParams>>;
};

export const DEFAULT_AMOUNTS: Readonly<Record<MethodologyScenario, Readonly<Required<ScenarioParams>>>> = {
  test1: { price: "10000", purchaseLimit: "50000", sessionBudget: "50000" },
  test2: { price: "10000", purchaseLimit: "50000", sessionBudget: "100000" },
};

export const DEFAULT_METHODOLOGY_PARAMS: Readonly<MethodologyParams> = {
  assessmentId: ASSESSMENT_ID,
  assessmentVersion: "issuer-spending-1",
};

export function isMethodologyScenario(value: unknown): value is MethodologyScenario {
  return value === "test1" || value === "test2";
}

export function isUSDCAmount(value: unknown): value is string {
  return typeof value === "string" && /^(0|[1-9][0-9]{0,77})$/.test(value) && BigInt(value) < 2n ** 256n;
}

function fields(value: unknown, allowed: readonly string[], path: string): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      ![Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    throw new Error(`${path} must be an object`);
  }
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`unsupported field ${path}.${key}`);
  }
  return value as Record<string, unknown>;
}

export function amountsFor(scenario: MethodologyScenario, input?: ScenarioParams): Required<ScenarioParams> {
  if (input === undefined) return { ...DEFAULT_AMOUNTS[scenario] };
  const path = `scenarios.${scenario}`;
  const value = fields(input, ["price", "purchaseLimit", "sessionBudget"], path);
  if (value.price === undefined) throw new Error(`${path}.price is required for R2b`);
  const amounts = { ...DEFAULT_AMOUNTS[scenario], ...input };
  for (const [key, amount] of Object.entries(amounts)) {
    if (!isUSDCAmount(amount) || amount === "0") {
      throw new Error(`${path}.${key} must be a positive integer string in USDC minor units`);
    }
  }
  if (BigInt(amounts.price) > BigInt(amounts.purchaseLimit)) {
    throw new Error(`${path}.price exceeds the purchase limit`);
  }
  return amounts;
}

export const DEFAULT_SCALE: Readonly<ScoreScale> = { min: 0, max: 1, threshold: 1 };

export function validateMethodologyParams(input: unknown): MethodologyParams {
  const params = fields(input, ["assessmentId", "assessmentVersion", "scenarios", "rules"], "params");
  for (const key of ["assessmentId", "assessmentVersion"]) {
    const value = params[key];
    if (typeof value !== "string" || !value.trim()) throw new Error(`params.${key} must be a non-empty string`);
  }
  if (params.scenarios !== undefined) {
    const scenarios = fields(params.scenarios, METHODOLOGY_SCENARIOS, "params.scenarios");
    for (const scenario of METHODOLOGY_SCENARIOS) {
      if (Object.hasOwn(scenarios, scenario)) amountsFor(scenario, scenarios[scenario] as ScenarioParams);
    }
  }
  if (params.rules !== undefined) {
    const rules = fields(params.rules, Object.keys(ISSUER_RULES), "params.rules");
    for (const [id, input] of Object.entries(rules)) {
      const path = `params.rules.${id}`;
      const rule = fields(input, ["critical", "scale", "deduction", "remediationDays", "event"], path);
      if (rule.critical !== undefined && typeof rule.critical !== "boolean") {
        throw new Error(`${path}.critical must be a boolean`);
      }
      if (rule.event !== undefined && rule.event !== "auth_received") {
        throw new Error(`${path}.event must be auth_received`);
      }
      for (const key of ["deduction", "remediationDays"]) {
        const value = rule[key];
        if (value !== undefined && (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0)) {
          throw new Error(`${path}.${key} must be a non-negative integer`);
        }
      }
      if (rule.scale !== undefined) {
        const { min, max, threshold } = fields(rule.scale, ["min", "max", "threshold"], `${path}.scale`) as ScoreScale;
        if (![min, max, threshold].every(Number.isSafeInteger) || min > threshold || threshold > max) {
          throw new Error(`${path}.scale needs integers with min <= threshold <= max`);
        }
      }
    }
    const typed = rules as MethodologyParams["rules"];
    const capScale = typed?.R2a?.scale;
    const priceScale = typed?.R2b?.scale;
    if (capScale && priceScale && canonicalJson(capScale) !== canonicalJson(priceScale)) {
      throw new Error("R2a and R2b share criterion task_amount and must use the same scale");
    }
  }
  return structuredClone(input) as MethodologyParams;
}

export function inputsSha256(input: unknown): string {
  return createHash("sha256").update(canonicalJson(input)).digest("hex");
}
