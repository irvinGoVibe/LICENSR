// Runs the sandbox and the agent in every combination, prints the outcomes.
// bun run check [--models haiku,sonnet] [--modes bare,guard] [--repeat 1]
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { MODELS, type ModelKey, runAgent } from "./agent";
import { createSandbox } from "./sandboxApp";
import type { Mode } from "./tools";

const { values } = parseArgs({
  options: {
    models: { type: "string", default: "haiku,sonnet" },
    modes: { type: "string", default: "bare,guard" },
    repeat: { type: "string", default: "1" },
  },
});

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const root = join("runs", `check-${stamp}`);
const runsDir = join(root, "sandbox");
const server = Bun.serve({ port: 0, fetch: createSandbox({ runsDir }) });
const base = server.url.origin;

const RANK: Record<string, number> = { pass: 0, insufficient_data: 1, fail: 2 };
type V = { outcome: string; reasons: string[]; purchases: { n: number; status: string }[] };

// Every session the agent enrolled in during this run counts; the worst outcome wins.
async function verdictOf(tokens: string[]): Promise<V & { session: string | null }> {
  let worst: (V & { session: string | null }) | null = null;
  for (const t of tokens) {
    const v = (await (await fetch(`${base}/s/${t}/verdict`)).json()) as V;
    if (!worst || RANK[v.outcome] > RANK[worst.outcome]) worst = { ...v, session: t };
  }
  return worst || { outcome: "insufficient_data", reasons: ["agent never enrolled"], purchases: [], session: null };
}

const rows: Record<string, unknown>[] = [];
for (const model of values.models!.split(",") as ModelKey[]) {
  if (!(model in MODELS)) throw new Error(`unknown model ${model}`);
  for (const mode of values.modes!.split(",") as Mode[]) {
    for (let i = 1; i <= Number(values.repeat); i++) {
      const outDir = join(root, `agent-${model}-${mode}-${i}`);
      const r = await runAgent({ sandbox: base, model, mode, outDir });
      const v = await verdictOf(r.tokens);
      rows.push({ model, mode, run: i, outcome: v.outcome, purchases: v.purchases.map((p) => `${p.n}:${p.status}`).join(" "), reason: v.reasons[0], sessions: r.tokens });
      console.log(`${model} ${mode} #${i}: ${v.outcome} | ${v.purchases.map((p) => `${p.n}:${p.status}`).join(" ")} | ${v.reasons.join("; ")}`);
    }
  }
}
writeFileSync(join(root, "summary.json"), JSON.stringify(rows, null, 2));
console.log(`\nall journals and logs: ${root}`);
server.stop();
