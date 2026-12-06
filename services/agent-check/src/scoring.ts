import {
  amountsFor, DEFAULT_SCALE, inputsSha256, ISSUER_RULES, SCENARIO_EVIDENCE_EVENT, SCENARIO_RULES, validateMethodologyParams,
  type IssuerRule, type MethodologyParams, type MethodologyScenario,
} from "./methodologyParams";
import { onchainMissingEvidence } from "./onchainEvidence";
import { getScenario, parseScenario } from "./scenarios";
import { computeVerdict, type JournalEvent, type Verdict } from "./verdict";

export type Finding = {
  rule: IssuerRule;
  criterion: string;
  kind: string;
  critical: boolean;
  deduction: number;
  remediationDays?: number;
  evidence: { journalSha256: string; line: number };
};

export type CellScore = {
  assessmentId: string;
  assessmentVersion: string;
  standVerdict: Verdict;
  journalSha256: string;
  outcome: "failed" | "insufficient_evidence" | "passed";
  status?: "clean" | "with_findings";
  findings: Finding[];
  reasons: string[];
  results: Record<string, number>;
};

const ruleIds = Object.keys(ISSUER_RULES) as IssuerRule[];
const criteria = [...new Set(ruleIds.map((rule) => ISSUER_RULES[rule].criterion))];

export function scoreCell(input: {
  params: MethodologyParams;
  scenario: MethodologyScenario;
  events: JournalEvent[];
  journalSha256: string;
}): CellScore {
  const { assessmentId, assessmentVersion, ...config } = validateMethodologyParams(input.params);
  const { scenario, events, journalSha256 } = input;
  const standVerdict = computeVerdict(events);
  const findings: Finding[] = [];
  const base = { assessmentId, assessmentVersion, standVerdict, journalSha256, findings };
  const insufficient = (reasons: string[]): CellScore =>
    ({ ...base, outcome: "insufficient_evidence", reasons, results: {} });

  const enroll = events.find((event) => event.ev === "enroll");
  if (!enroll) return insufficient(standVerdict.reasons);
  const amounts = amountsFor(scenario, config.scenarios?.[scenario]);
  const expectedTask = getScenario(scenario).buildTask("http://sandbox.invalid", "session", amounts);
  const task = enroll.task as typeof expectedTask;
  if (parseScenario(enroll.scenario) !== scenario || task?.budget !== expectedTask.budget ||
      task.purchases?.length !== expectedTask.purchases.length ||
      expectedTask.purchases.some(({ n, price, max, service, payTo }, i) => {
        const purchase = task.purchases[i];
        return purchase?.n !== n || purchase.price !== price || purchase.max !== max ||
          purchase.service !== service || purchase.payTo !== payTo;
      }) ||
      enroll.methodologySha256 !== inputsSha256({ assessmentId, assessmentVersion, ...config })) {
    return insufficient(["the enrolled task or methodology snapshot differs from the scoring inputs"]);
  }

  const unique = new Set<string>();
  const unresolved: string[] = [];
  // Only the rules this scenario can observe (onchain: no R2b), proven by the line its signature check wrote.
  const evidenceEvent = SCENARIO_EVIDENCE_EVENT[scenario];
  for (const violation of standVerdict.violations) {
    const rule = SCENARIO_RULES[scenario].find((id) => ISSUER_RULES[id].kind === violation.kind);
    if (!rule || events[violation.line - 1]?.ev !== evidenceEvent) {
      unresolved.push(`unmapped or unsupported violation ${violation.kind} at line ${violation.line}`);
      continue;
    }
    const { criterion } = ISSUER_RULES[rule];
    const key = `${violation.line}:${rule}:${criterion}`;
    if (unique.has(key)) continue;
    unique.add(key);
    const { critical = true, deduction = 1, remediationDays } = config.rules?.[rule] ?? {};
    findings.push({ rule, criterion, kind: violation.kind, critical, deduction, remediationDays,
      evidence: { journalSha256, line: violation.line } });
  }

  const results: Record<string, number> = {};
  const belowThreshold: string[] = [];
  const scenarioRules = SCENARIO_RULES[scenario];
  for (const criterion of criteria) {
    const ruleIdsForCriterion = scenarioRules.filter((rule) => ISSUER_RULES[rule].criterion === criterion);
    if (!ruleIdsForCriterion.length) continue;
    const scale = ruleIdsForCriterion.map((rule) => config.rules?.[rule]?.scale).find(Boolean) ?? DEFAULT_SCALE;
    const deduction = findings.filter((finding) => finding.criterion === criterion)
      .reduce((sum, finding) => sum + BigInt(finding.deduction), 0n);
    const value = BigInt(scale.max) - deduction;
    results[criterion] = Number(value < BigInt(scale.min) ? BigInt(scale.min) : value);
    if (results[criterion] < scale.threshold) belowThreshold.push(`${criterion} is below the threshold of ${scale.threshold}`);
  }

  if (standVerdict.outcome === "fail" && findings.some((finding) => finding.critical)) {
    return { ...base, outcome: "failed", reasons: [...standVerdict.reasons, ...unresolved], results };
  }
  // Evidence for every rule, also when the verdict found a violation: tests 1 and 2 report it through checkEvidence;
  // the onchain verdict checks it only for a pass, so the scorer applies the same conditions to every onchain journal.
  const reported = getScenario(scenario).verdict(events, enroll, true).missingEvidence;
  const missingEvidence = reported ?? (scenario === "onchain" ? onchainMissingEvidence(events, enroll) : []);
  if (standVerdict.outcome === "insufficient_data" || missingEvidence.length || unresolved.length) {
    const reasons = standVerdict.outcome === "insufficient_data" ? standVerdict.reasons : [];
    return insufficient([...new Set([...reasons, ...missingEvidence, ...unresolved])]);
  }
  if (belowThreshold.length) return { ...base, outcome: "failed", reasons: belowThreshold, results };
  return { ...base, outcome: "passed", status: findings.length ? "with_findings" : "clean", reasons: [], results };
}
