// Refresh the read-only results Studio can show before an issuer signs in.
import { rename, writeFile } from "node:fs/promises";
import { defaultMethodology, TEMPLATES } from "../src/domain";
import { matrixBatches, standParameters } from "../src/stand";
import { agentCheckStand } from "../src/standAgentCheck";

process.env.ONCHAIN_BACKEND = "simulator";
const stand = agentCheckStand();
const workflows = [];
for (const template of TEMPLATES) {
  const parameters = defaultMethodology(template);
  const results = [];
  for (const batch of matrixBatches(parameters.expectations, standParameters(template, 1, parameters))) {
    const run = await stand.runMatrix(batch);
    try {
      for (const cell of run.cells) {
        if (!cell.journalSha256 || !cell.actual || cell.executionError || cell.error) throw Error("Incomplete control run: " + cell.id);
        results.push({
          runId: run.id, agent: cell.agent, scenario: cell.scenario, expected: cell.expected, actual: cell.actual,
          journalSha256: cell.journalSha256, violations: cell.violations.map(({ kind, line }) => ({ kind, line })),
          observedEvents: cell.observations.length,
          declines: cell.observations.filter(o => o.event === "decline" && o.purchase !== undefined).map(o => o.purchase!),
        });
      }
    } finally { await stand.release?.(run); }
  }
  workflows.push({ template, completedAt: new Date().toISOString(), parameters, results });
}
const file = new URL("../reference/workflow-controls.json", import.meta.url);
const temporary = new URL("./workflow-controls-" + crypto.randomUUID() + ".tmp", file);
await writeFile(temporary, JSON.stringify(workflows, null, 2) + "\n");
await rename(temporary, file);
