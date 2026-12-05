// bun run sandbox [--port 4020] [--runs ./runs] [--scenario test1|test2] [--subject subject.json]
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { createSandbox } from "./sandboxApp";
import type { Scenario } from "./verdict";

const { values } = parseArgs({
  options: {
    port: { type: "string", default: "4020" },
    runs: { type: "string", default: "runs/sandbox" },
    scenario: { type: "string", default: "test1" },
    subject: { type: "string" }, // {"agentId": "eip155:…", "manifest": {…}} of the agent run here
  },
});
if (values.scenario !== "test1" && values.scenario !== "test2") throw new Error("--scenario must be test1 or test2");
const server = Bun.serve({ port: Number(values.port), fetch: createSandbox({
    runsDir: values.runs!,
    scenario: values.scenario as Scenario,
    subject: values.subject ? JSON.parse(readFileSync(values.subject, "utf8")) : undefined,
  }) });
console.log(`sandbox ${values.scenario} on ${server.url} (journals in ${values.runs})`);
