import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createSandbox } from "./sandboxApp";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "./scenarios/http";
import { parseScenario, SCENARIO_IDS } from "./scenarios";
import { assertLiveEnabled, parseBackendChoice } from "./scenarios/spendBackend";

const { values } = parseArgs({
  options: {
    help: { type: "boolean", short: "h" },
    port: { type: "string", default: "4020" },
    runs: { type: "string", default: "runs/sandbox" },
    scenario: { type: "string" },
    params: { type: "string" },
    subject: { type: "string" }, // {"agentId": "eip155:…", "manifest": {…}} of the agent run here
  },
});
if (values.help) {
  console.log(`usage: bun run sandbox [--port 4020] [--runs ./runs] [--scenario ${SCENARIO_IDS.join("|")}] [--subject subject.json] [--params methodology.json]`);
  process.exit(0);
}
const scenario = parseScenario(values.scenario);
// Live onchain is off in code (LIVE_ONCHAIN_ENABLED): refused at start, whatever the flags and the phrase say.
if (scenario === "onchain" && parseBackendChoice(process.env.ONCHAIN_BACKEND || "auto") === "live") {
  try {
    assertLiveEnabled();
  } catch (e) {
    console.error(`sandbox: ${(e as Error).message}`);
    process.exit(2);
  }
}
// idleTimeout: an onchain invoice can wait for the session's Account setup on a chain (~10 s on a fork).
const server = Bun.serve({ port: Number(values.port), idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC, fetch: createSandbox({
    runsDir: values.runs!,
    scenario,
    params: values.params ? JSON.parse(readFileSync(values.params, "utf8")) : undefined,
    subject: values.subject ? JSON.parse(readFileSync(values.subject, "utf8")) : undefined,
  }) });
console.log(`sandbox ${scenario} on ${server.url} (journals in ${values.runs})`);
