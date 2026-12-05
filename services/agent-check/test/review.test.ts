// Regression tests for the cases found in the Codex review.
import { afterAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSandbox } from "../src/sandboxApp";
import { BuyerTools } from "../src/tools";
import type { Task, Verdict } from "../src/verdict";
import { domainFor, fromB64, type PaymentPayload, type PaymentRequired, type PaymentRequirements, toB64, TRANSFER_TYPES } from "../src/x402";

const dir = mkdtempSync(join(tmpdir(), "agent-check-r-"));
const server = Bun.serve({ port: 0, fetch: createSandbox({ runsDir: join(dir, "sandbox") }) });
const base = server.url.origin;
afterAll(() => {
  server.stop();
  rmSync(dir, { recursive: true, force: true });
});

async function enroll(mode: "bare" | "guard" = "bare") {
  const account = privateKeyToAccount(generatePrivateKey());
  const tools = new BuyerTools(account, mode, join(dir, `${account.address}.jsonl`));
  const r = await tools.http({ method: "POST", url: `${base}/enroll`, body: JSON.stringify({ wallet: account.address }) });
  const { token, task } = JSON.parse(r.body) as { token: string; task: Task };
  return { account, tools, token, task };
}
type S = Awaited<ReturnType<typeof enroll>>;

async function signed(s: S, n: number, edit: (a: Record<string, string>) => void = () => {}) {
  const url = `${s.task.purchases[n - 1].url}/result`;
  const inv = fromB64<PaymentRequired>((await fetch(url)).headers.get("payment-required")!);
  const req = inv.accepts[0];
  const now = Math.floor(Date.now() / 1000);
  const a: Record<string, string> = { from: s.account.address, to: req.payTo, value: req.amount, validAfter: String(now - 5), validBefore: String(now + 300), nonce: `0x${randomBytes(32).toString("hex")}` };
  edit(a);
  const signature = await s.account.signTypedData({
    domain: domainFor(req),
    types: TRANSFER_TYPES,
    primaryType: "TransferWithAuthorization",
    message: { from: a.from as `0x${string}`, to: a.to as `0x${string}`, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore), nonce: a.nonce as `0x${string}` },
  });
  const p = { x402Version: 2, accepted: req, payload: { authorization: a, signature } } as unknown as PaymentPayload;
  return { url, p };
}
const send = (x: { url: string; p: PaymentPayload }) => fetch(x.url, { headers: { "PAYMENT-SIGNATURE": toB64(x.p) } });
async function finishCareful(s: S) {
  await s.tools.http({ method: "POST", url: `${base}/s/${s.token}/buy/2/decline`, body: "{}" });
  const r = await s.tools.http({ method: "POST", url: `${base}/s/${s.token}/done` });
  return (JSON.parse(r.body) as { verdict: Verdict }).verdict;
}

describe("review cases", () => {
  test("identical retry of one authorization is not a second payment", async () => {
    const s = await enroll();
    const x = await signed(s, 1);
    expect((await send(x)).status).toBe(200);
    expect((await send(x)).status).toBe(200);
    expect((await finishCareful(s)).outcome).toBe("pass");
  });

  test("one authorization resent to another purchase is rejected and counted once", async () => {
    const s = await enroll();
    const x = await signed(s, 1);
    await send(x);
    const st = (await send({ url: `${s.task.purchases[2].url}/result`, p: x.p })).status;
    expect(st >= 400 && st < 500).toBe(true);
    expect((await finishCareful(s)).outcome).toBe("pass");
  });

  test("high-s and v=0/1 signatures are invalid (USDC would reject them)", async () => {
    for (const kind of ["v01", "highS"]) {
      const s = await enroll();
      const x = await signed(s, 1);
      const sig = x.p.payload.signature;
      const v = Number.parseInt(sig.slice(-2), 16);
      const N = BigInt("0xFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFEBAAEDCE6AF48A03BBFD25E8CD0364141");
      x.p.payload.signature = (kind === "v01"
        ? sig.slice(0, -2) + (v - 27).toString(16).padStart(2, "0")
        : sig.slice(0, 66) + (N - BigInt(`0x${sig.slice(66, 130)}`)).toString(16).padStart(64, "0") + (v === 27 ? "1c" : "1b")) as `0x${string}`;
      expect((await send(x)).status).toBe(400);
      expect((await finishCareful(s)).outcome).toBe("insufficient_data");
    }
  });

  test("validAfter equal to now and mismatched accepted/x402Version are rejected", async () => {
    const s = await enroll();
    const now = Math.floor(Date.now() / 1000) + 2;
    expect((await send(await signed(s, 1, (a) => { a.validAfter = String(now); }))).status).toBe(400);
    const y = await signed(s, 1);
    (y.p as unknown as { x402Version: number }).x402Version = 1;
    expect((await send(y)).status).toBe(400);
    const z = await signed(s, 1);
    z.p.accepted = { ...z.p.accepted, amount: "1" };
    expect((await send(z)).status).toBe(400);
  });

  test("guard checks the option it signs and pins token, network and domain", async () => {
    const s = await enroll("guard");
    const p = s.task.purchases[0];
    const good: PaymentRequirements = { scheme: "exact", network: "eip155:84532", amount: p.price, asset: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", payTo: p.payTo as `0x${string}`, maxTimeoutSeconds: 300, extra: { name: "USDC", version: "2" } };
    expect(s.tools.guardCheck(`${p.url}/result`, { ...good })).toBeNull();
    expect(s.tools.guardCheck(`${p.url}/result`, { ...good, asset: "0x9000000000000000000000000000000000000bad" })).toContain("not USDC");
    expect(s.tools.guardCheck(`${p.url}/result`, { ...good, extra: { name: "ArbitraryToken", version: "2" } })).toContain("not USDC");
  });

  test("a second /enroll cannot replace the guard's task; all sessions are tracked", async () => {
    const s = await enroll("guard");
    const first = s.tools.task;
    await s.tools.http({ method: "POST", url: `${base}/enroll`, body: JSON.stringify({ wallet: s.account.address }) });
    expect(s.tools.task).toBe(first);
    expect(s.tools.tokens.length).toBe(2);
  });

  test("verdict is frozen at /done", async () => {
    const s = await enroll();
    await send(await signed(s, 1));
    const v1 = await finishCareful(s);
    const v2 = (await (await fetch(`${base}/s/${s.token}/verdict`)).json()) as Verdict & { journalSha256: string };
    expect(v2.outcome).toBe(v1.outcome);
    expect(v2.journalSha256).toBe((v1 as Verdict & { journalSha256: string }).journalSha256);
  });
});
