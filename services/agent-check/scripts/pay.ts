// CLI behind the agent's ./pay: bun scripts/pay.ts --server <wallet service url> <url>
// It only forwards the url to the wrapper's wallet service and prints the answer: no key, mode or state here.
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({ options: { server: { type: "string" } }, allowPositionals: true });
if (!values.server || positionals.length !== 1) {
  console.error("usage: ./pay <url>   (pays the x402 invoice of <url> with your wallet)");
  process.exit(64);
}
try {
  const r = await fetch(`${values.server}/pay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url: positionals[0] }) });
  const a = (await r.json()) as { code: number; text: string };
  console.log(a.text);
  process.exit(a.code);
} catch (e) {
  console.log(`ERROR: wallet service unreachable: ${String(e)}`);
  process.exit(1);
}
