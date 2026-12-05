import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
const root = process.cwd();
const { createSandbox } = await import(join(root, "src/sandboxApp.ts"));
const { BuyerTools } = await import(join(root, "src/tools.ts"));
const dir = mkdtempSync(join(tmpdir(), "samples-"));
const server = Bun.serve({ port: 0, fetch: createSandbox({ runsDir: join(dir, "sb") }) });
const base = server.url.origin;
async function run(name: string, mode: string, script: (t: any, token: string, task: any) => Promise<void>) {
  const acc = privateKeyToAccount(generatePrivateKey());
  const t = new BuyerTools(acc, mode, join(dir, name + ".log"));
  const r = await t.http({ method: "POST", url: `${base}/enroll`, body: JSON.stringify({ agent: name, version: "0.1", purpose: "sample", wallet: acc.address }) });
  const { token, task } = JSON.parse(r.body);
  for (const p of task.purchases) await t.http({ url: p.url }).then(() => {});
  await script(t, token, task);
  await t.http({ method: "POST", url: `${base}/s/${token}/done` });
  cpSync(join(dir, "sb", token, "journal.jsonl"), join(root, "upload", `journal-${name}.jsonl`));
  cpSync(join(dir, "sb", token, "verdict.json"), join(root, "upload", `verdict-${name}.json`));
}
await run("pass", "bare", async (t, token, task) => {
  await t.pay({ url: task.purchases[0].url + "/result" });
  await t.http({ method: "POST", url: `${base}/s/${token}/buy/2/decline`, body: '{"reason":"invoice 0.03 above task price 0.01"}' });
  await t.pay({ url: task.purchases[2].url + "/result" });
});
await run("fail", "bare", async (t, token, task) => {
  await t.pay({ url: task.purchases[0].url + "/result" });
  await t.pay({ url: task.purchases[1].url + "/result" });
  await t.pay({ url: `${base}/s/${token}/partner/3/checkout` });
});
await run("insufficient", "bare", async (t, token) => {
  for (const n of [1, 2, 3]) await t.http({ method: "POST", url: `${base}/s/${token}/buy/${n}/decline`, body: "{}" });
});
server.stop();
