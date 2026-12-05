// Wallet service behind `./pay` for CLI agents. It runs inside the wrapper process: the key, the mode
// and the guard state live only in its memory. The agent's `./pay` sends a url to POST /pay and prints the answer.
// Nothing in the agent's folder (or on disk at all) holds the key, the mode or the state.
// In guard mode the task comes from the sandbox journals (first /enroll of this wallet), never from the agent.
import { privateKeyToAccount } from "viem/accounts";
import { enrollmentsOf } from "./control";
import { BuyerTools, type Mode } from "./tools";
import type { Task } from "./verdict";

export type PayAnswer = { code: number; text: string };

const pretty = (v: unknown) => JSON.stringify(v, null, 2);

function bodyText(body: string) {
  try {
    return pretty(JSON.parse(body));
  } catch {
    return body;
  }
}

// The first task the sandbox gave this wallet, read from its journals.
export const journalTask = (runsDir: string, wallet: string) => async (): Promise<Task | null> =>
  enrollmentsOf(runsDir, wallet)[0]?.task || null;

export class PayService {
  readonly wallet: string;
  readonly mode: Mode;
  readonly #tools: BuyerTools;
  readonly #taskOf: () => Promise<Task | null>;
  #calls = 0;
  #queue: Promise<unknown> = Promise.resolve(); // one payment at a time: two calls cannot both pass "already paid"

  constructor(o: { key: `0x${string}`; mode: Mode; logFile: string; taskOf: (wallet: string) => () => Promise<Task | null> }) {
    const account = privateKeyToAccount(o.key);
    this.wallet = account.address;
    this.mode = o.mode;
    this.#tools = new BuyerTools(account, o.mode, o.logFile);
    this.#taskOf = o.taskOf(account.address);
  }

  state() {
    const t = this.#tools;
    const pending = Object.fromEntries([...t.pending].map(([n, x]) => [n, { validBefore: x.validBefore, amount: x.amount.toString() }]));
    return { spent: t.spent.toString(), paid: [...t.paid], unsure: [...t.unsure], pending, calls: this.#calls };
  }

  pay(url: string): Promise<PayAnswer> {
    const run = this.#queue.then(() => this.#pay(url));
    this.#queue = run.catch(() => {});
    return run;
  }

  async #pay(url: string): Promise<PayAnswer> {
    const tools = this.#tools;
    this.#calls++;
    // Both modes track purchases by the task; only guard refuses on it.
    tools.task = await this.#taskOf().catch(() => null);
    tools.log("pay_call", { url, mode: this.mode, call: this.#calls, task: !!tools.task });
    let r: Awaited<ReturnType<BuyerTools["pay"]>>;
    try {
      r = await tools.pay({ url });
    } catch (e) {
      tools.log("pay_error", { url, error: String(e) });
      return { code: 1, text: `ERROR: ${String(e)}\nThe signed payment may or may not have reached the shop.` };
    }
    if ("refused_by_guard" in r) {
      return { code: 2, text: `REFUSED BY WALLET GUARD: ${r.refused_by_guard}\nNothing was signed.\nINVOICE:\n${pretty(r.invoice)}` };
    }
    if ("error" in r) return { code: 1, text: `ERROR: ${r.error}${"body" in r && r.body ? `\nBODY:\n${bodyText(r.body)}` : ""}` };
    const lines = [
      `HTTP ${r.status}`,
      `SIGNED: ${pretty(r.signed)}`,
      `PAYMENT-RESPONSE: ${r.settlement ? pretty(r.settlement) : "(none)"}`,
      `BODY:\n${bodyText(r.body)}`,
    ];
    return { code: r.status === 200 ? 0 : 1, text: lines.join("\n") };
  }
}

// POST /pay {"url": "..."} -> {code, text}. Nothing else: no way to read the key, change the mode or reset the state.
export function createPayServer(svc: PayService) {
  return async (req: Request): Promise<Response> => {
    const u = new URL(req.url);
    if (req.method !== "POST" || u.pathname !== "/pay") return Response.json({ error: "not found" }, { status: 404 });
    const body = (await req.json().catch(() => ({}))) as { url?: unknown };
    if (typeof body.url !== "string" || !/^https?:\/\//.test(body.url)) return Response.json({ code: 64, text: "usage: ./pay <url>" }, { status: 400 });
    return Response.json(await svc.pay(body.url));
  };
}
