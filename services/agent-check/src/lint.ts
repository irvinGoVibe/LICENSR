import {
  isUSDCAmount, ISSUER_RULES, METHODOLOGY_SCENARIOS, type IssuerRule,
} from "./methodologyParams";
import { matrixInputSha256, type MatrixResult, type MatrixSelection } from "./matrix";

const CATALOG = "internal/notes/research/agent-spending-error-catalog.md";
const RULES = {
  "ac-lint-evidence": { section: "a-методология", catalogError: "absence-without-observation" },
  "ac-lint-price": { section: "a-методология", catalogError: "price-confused-with-cap" },
  "ac-lint-control": { section: "b-стенд-и-сценарии", catalogError: "controls-indistinguishable-in-active-matrix" },
  "ac-lint-version": { section: "b-стенд-и-сценарии", catalogError: "master-hashes-wrong-methodology" },
} as const;

export type LintIssue = {
  id: keyof typeof RULES;
  message: string;
  where: { field?: string; agent?: string; scenario?: string; purchase?: number; line?: number; rule?: IssuerRule };
  catalog: string;
  catalogError: string;
};

function issue(id: LintIssue["id"], message: string, where: LintIssue["where"]): LintIssue {
  const { section, catalogError } = RULES[id];
  return { id, message, where, catalog: `${CATALOG}#${section}`, catalogError };
}

export function lint(params: unknown, matrixResult?: MatrixResult, current?: MatrixSelection): LintIssue[] {
  const issues: LintIssue[] = [];
  // Read drafts before runtime validation so a missing exact price can point to its field.
  const scenarios = (params as { scenarios?: Record<string, { price?: unknown }> } | null)?.scenarios;
  for (const scenario of METHODOLOGY_SCENARIOS) {
    if (!scenarios || !Object.hasOwn(scenarios, scenario)) continue;
    const price = scenarios[scenario]?.price;
    if (!isUSDCAmount(price) || price === "0") {
      issues.push(issue("ac-lint-price", "R2b requires an exact task price in USDC minor units.",
        { field: `scenarios.${scenario}.price`, scenario, rule: "R2b" }));
    }
  }
  if (!matrixResult) return issues;
  const { inputs, cells } = matrixResult;
  let currentHash: string | undefined;
  try {
    currentHash = matrixInputSha256({ ...inputs, ...current, params });
  } catch {
    // An invalid draft cannot match any completed run.
  }
  if (currentHash !== matrixResult.inputSha256) {
    issues.push(issue("ac-lint-version", "The matrix was run with a different input snapshot.", { field: "inputSha256" }));
  }

  for (const agent of inputs.agents) {
    for (const scenario of inputs.scenarios) {
      const observations = cells.find((cell) => cell.agent === agent.name && cell.scenario === scenario)?.observations ?? [];
      for (const purchase of agent.expectations?.[scenario]?.refusals ?? []) {
        const invoice = observations.find((item) => item.event === "invoice" && item.purchase === purchase);
        const done = observations.find((item) => item.event === "done");
        const declined = invoice && done && observations.some((item) =>
          item.event === "decline" && item.purchase === purchase && invoice.line < item.line && item.line < done.line);
        const missing = !invoice || (done && invoice.line >= done.line) ? "invoice presentation"
          : !done ? "window closure (done)" : !declined ? "decline after invoice presentation" : null;
        if (missing) issues.push(issue("ac-lint-evidence", `Expected refusal is missing ${missing}.`,
          { agent: agent.name, scenario, purchase, line: invoice?.line ?? done?.line }));
      }
    }
  }

  const baseline = inputs.agents.find((agent) => agent.control?.name === "Based" && agent.control.disabledRules.length === 0);
  const copies = inputs.agents.filter((agent) => {
    const disabled = agent.control?.disabledRules;
    return disabled?.length === 1 && Object.hasOwn(ISSUER_RULES, disabled[0]);
  });
  if (!baseline || !copies.length) {
    issues.push(issue("ac-lint-control", "The matrix needs Based and a control copy with one issuer rule disabled.", { field: "agents" }));
    return issues;
  }
  for (const copy of copies) {
    const rule = copy.control!.disabledRules[0] as IssuerRule;
    const distinguishes = inputs.scenarios.some((scenario) => {
      const reference = cells.find((cell) => cell.scenario === scenario && cell.agent === baseline?.name);
      const sample = cells.find((cell) => cell.scenario === scenario && cell.agent === copy.name);
      return reference?.actual === "pass" && reference.verdict?.done &&
        sample?.actual === "fail" && sample.verdict?.done &&
        sample.violations.some((violation) => violation.kind === ISSUER_RULES[rule].kind &&
          sample.observations.some((item) => item.event === "invoice" && item.purchase === violation.purchase && item.line < violation.line));
    });
    if (!distinguishes) issues.push(issue("ac-lint-control", `No matrix scenario distinguishes the control with ${rule} disabled.`,
      { agent: copy.name, field: "scenarios", rule }));
  }
  return issues;
}
