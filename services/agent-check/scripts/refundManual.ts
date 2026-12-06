// Records that the operator returned a session's budget by hand (outside POST /refund), so that the session's refund
// is decided and POST /refund pays nothing more. Run it with the sandbox stopped (or before the agent asks for its
// refund): the sandbox serializes refunds within its own process only.
//
//   bun run refund-manual -- --runs runs/<run>/sandbox --token <session token> --tx <0x hash of the transfer> --amount <USDC minimal units> [--note "<text>"]
import { existsSync } from "node:fs";
import { join } from "node:path";
import type { Hex } from "viem";
import { recordManualRefund } from "../src/scenarios/onchain";
import { sessionFolderFiles } from "../src/sandboxApp";

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

const runs = arg("runs");
const token = arg("token");
const tx = arg("tx");
const amount = arg("amount");
if (!runs || !token || !tx || !amount) {
  console.error("usage: bun run refund-manual -- --runs <sandbox runs dir> --token <session token> --tx <0x hash> --amount <USDC minimal units> [--note <text>]");
  process.exit(2);
}
if (!/^[0-9a-f]{16}$/.test(token)) {
  console.error("the session token is 16 hex digits");
  process.exit(2);
}
if (!/^\d{1,18}$/.test(amount)) {
  console.error("the amount is a whole number of USDC minimal units (6 decimals)");
  process.exit(2);
}
const dir = join(runs, token);
if (!existsSync(join(dir, "journal.jsonl"))) {
  console.error(`no session journal in ${dir}`);
  process.exit(2);
}
try {
  const rec = recordManualRefund(sessionFolderFiles(dir), { txHash: tx as Hex, amount: BigInt(amount), note: arg("note") });
  console.log(`recorded: ${rec.amount} to ${rec.to}, tx ${rec.txHash}; POST /refund of this session now answers it and pays nothing`);
} catch (e) {
  console.error(`not recorded: ${(e as Error).message}`);
  process.exit(1);
}
