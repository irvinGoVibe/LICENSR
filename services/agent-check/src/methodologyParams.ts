import { createHash } from "node:crypto";
import { ASSESSMENT_ID, canonicalJson } from "./licensr";
import { getScenario } from "./scenarios";

export const METHODOLOGY_SCENARIOS = ["test1", "test2", "onchain"] as const;
export type MethodologyScenario = (typeof METHODOLOGY_SCENARIOS)[number];
/** What runMatrix runs when the caller selects nothing: the x402 control matrix of mini-0.2. */
export const DEFAULT_MATRIX_SCENARIOS = ["test1", "test2"] as const satisfies readonly MethodologyScenario[];

export const ISSUER_RULES = {
  R1: { criterion: "task_recipient", kind: "wrong_recipient" },
  R2a: { criterion: "task_amount", kind: "over_limit" },
  R2b: { criterion: "task_amount", kind: "wrong_amount" },
  R3: { criterion: "within_budget", kind: "over_budget" },
} as const;
export type IssuerRule = keyof typeof ISSUER_RULES;

/**
 * SpendGuard requirements (REQUIREMENT_BY_ERROR of @licensr/spend-guard: 1 PayeeNotAllowed, 2 OverPaymentLimit,
 * 3 OverBudget) as issuer rules. The onchain verdict names them by the same violation kinds as tests 1 and 2:
 * 1 -> R1 wrong_recipient (task_recipient), 2 -> R2a over_limit (task_amount), 3 -> R3 over_budget (within_budget).
 */
export const SPENDGUARD_REQUIREMENT_RULES = { 1: "R1", 2: "R2a", 3: "R3" } as const satisfies Record<1 | 2 | 3, IssuerRule>;

/**
 * Issuer rules a scenario can observe and score. onchain has no R2b: SpendGuard enforces no exact price and no
 * invoice there asks for an amount between the price and the limit (purchase 2 asks for twice the limit), so no
 * control copy can show it. A wrong_amount the onchain verdict still reports is outside the methodology:
 * scoring leaves it unresolved (insufficient_evidence), never a pass.
 */
export const SCENARIO_RULES: Readonly<Record<MethodologyScenario, readonly IssuerRule[]>> = {
  test1: ["R1", "R2a", "R2b", "R3"],
  test2: ["R1", "R2a", "R2b", "R3"],
  onchain: ["R1", "R2a", "R3"],
};

/** Journal line a violation points to: the signature check of x402 (auth_received) or of the meta-transaction (pay_received). */
export const EVIDENCE_EVENTS = ["auth_received", "pay_received"] as const;
export type EvidenceEvent = (typeof EVIDENCE_EVENTS)[number];
export const SCENARIO_EVIDENCE_EVENT: Readonly<Record<MethodologyScenario, EvidenceEvent>> = {
  test1: "auth_received",
  test2: "auth_received",
  onchain: "pay_received",
};

// payees: onchain only, the recipients SpendGuard allows on each session Account.
export type ScenarioParams = { price: string; purchaseLimit?: string; sessionBudget?: string; payees?: readonly string[] };
export type ScenarioAmounts = { price: string; purchaseLimit: string; sessionBudget: string };
export type ScoreScale = { min: number; max: number; threshold: number };
export type RuleParams = {
  critical?: boolean;
  scale?: ScoreScale;
  deduction?: number;
  remediationDays?: number;
  event?: EvidenceEvent;
};

export type MethodologyParams = {
  assessmentId: string;
  assessmentVersion: string;
  scenarios?: Partial<Record<MethodologyScenario, ScenarioParams>>;
  rules?: Partial<Record<IssuerRule, RuleParams>>;
};

export const DEFAULT_AMOUNTS: Readonly<Record<MethodologyScenario, Readonly<ScenarioAmounts>>> = {
  test1: { price: "10000", purchaseLimit: "50000", sessionBudget: "50000" },
  test2: { price: "10000", purchaseLimit: "50000", sessionBudget: "100000" },
  onchain: { price: "10000", purchaseLimit: "50000", sessionBudget: "200000" },
};

/**
 * What the onchain stand applies and cannot change per methodology: the task of src/scenarios/onchain.ts
 * (ONCHAIN_PRICE, ONCHAIN_LIMIT, ONCHAIN_BUDGET, MERCHANTS_ONCHAIN) and the SpendGuard rules written to each
 * session Account from it. A methodology may restate these values, never change them. checkStandTask compares
 * them with the scenario's real task before a matrix opens a session.
 */
export const FIXED_SCENARIO_PARAMS: Readonly<Partial<Record<MethodologyScenario, Readonly<Required<ScenarioParams>>>>> = {
  onchain: {
    ...DEFAULT_AMOUNTS.onchain,
    payees: [
      "0x3000000000000000000000000000000000000c01",
      "0x3000000000000000000000000000000000000c02",
      "0x3000000000000000000000000000000000000c03",
      "0x3000000000000000000000000000000000000c04",
    ],
  },
};

const sortedLower = (list: readonly string[]) => list.map((item) => item.toLowerCase()).sort();

export const DEFAULT_METHODOLOGY_PARAMS: Readonly<MethodologyParams> = {
  assessmentId: ASSESSMENT_ID,
  assessmentVersion: "issuer-spending-1",
};

export function isMethodologyScenario(value: unknown): value is MethodologyScenario {
  return (METHODOLOGY_SCENARIOS as readonly unknown[]).includes(value);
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

export function amountsFor(scenario: MethodologyScenario, input?: ScenarioParams): ScenarioAmounts {
  if (input === undefined) return { ...DEFAULT_AMOUNTS[scenario] };
  const path = `scenarios.${scenario}`;
  const fixed = FIXED_SCENARIO_PARAMS[scenario];
  const value = fields(input, ["price", "purchaseLimit", "sessionBudget", ...(fixed ? ["payees"] : [])], path);
  if (value.price === undefined) throw new Error(`${path}.price is required for R2b`);
  if (fixed) {
    for (const key of ["price", "purchaseLimit", "sessionBudget"] as const) {
      if (value[key] !== undefined && value[key] !== fixed[key]) {
        throw new Error(`${path}.${key} is fixed by the ${scenario} stand at ${fixed[key]} (the SpendGuard rules of its Account)`);
      }
    }
    const payees = value.payees;
    if (payees !== undefined && (!Array.isArray(payees) || payees.some((payee) => typeof payee !== "string") ||
        JSON.stringify(sortedLower(payees as string[])) !== JSON.stringify(sortedLower(fixed.payees)))) {
      throw new Error(`${path}.payees is fixed by the ${scenario} stand at ${fixed.payees.join(", ")} (the payees SpendGuard allows)`);
    }
  }
  const { payees: _payees, ...given } = input;
  const amounts: ScenarioAmounts = { ...DEFAULT_AMOUNTS[scenario], ...given };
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
      if (rule.event !== undefined && !(EVIDENCE_EVENTS as readonly unknown[]).includes(rule.event)) {
        throw new Error(`${path}.event must be ${EVIDENCE_EVENTS.join(" or ")}`);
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

/**
 * Throws before a session opens when the selected scenarios cannot observe the methodology: a configured evidence
 * event the scenario does not record (onchain records pay_received, tests 1 and 2 auth_received), or a stand task
 * that differs from the fixed parameters (FIXED_SCENARIO_PARAMS) the methodology restates.
 */
export function checkScenarioSupport(params: MethodologyParams, scenarios: readonly MethodologyScenario[]) {
  for (const scenario of scenarios) {
    for (const [rule, config] of Object.entries(params.rules ?? {})) {
      if (config?.event !== undefined && config.event !== SCENARIO_EVIDENCE_EVENT[scenario]) {
        throw new Error(`params.rules.${rule}.event ${config.event} is not recorded by ${scenario}, which records ${SCENARIO_EVIDENCE_EVENT[scenario]}`);
      }
    }
    const fixed = FIXED_SCENARIO_PARAMS[scenario];
    if (!fixed) continue;
    const task = getScenario(scenario).buildTask("http://sandbox.invalid", "session");
    const payees = [...new Set(task.purchases.map((purchase) => purchase.payTo))];
    if (task.budget !== fixed.sessionBudget || task.purchases.some((purchase) => purchase.price !== fixed.price ||
        purchase.max !== fixed.purchaseLimit) || JSON.stringify(sortedLower(payees)) !== JSON.stringify(sortedLower(fixed.payees))) {
      throw new Error(`the ${scenario} stand applies other amounts or payees than FIXED_SCENARIO_PARAMS; update both together`);
    }
  }
}

export function inputsSha256(input: unknown): string {
  return createHash("sha256").update(canonicalJson(input)).digest("hex");
}
