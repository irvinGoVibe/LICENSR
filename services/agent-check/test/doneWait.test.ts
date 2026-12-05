// Review fix: /done waits for requests in flight only up to a ceiling; whatever is still running then writes
// nothing, and a repeat /done returns the same frozen verdict.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createSandbox } from "../src/sandboxApp";
import { readJson } from "../src/scenarios/http";

const dir = mkdtempSync(join(tmpdir(), "agent-check-done-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

test("a request body that never arrives is read as {} after its timeout", async () => {
  const stalled = new Request("http://127.0.0.1/", { method: "POST", body: new ReadableStream({ start() {} }), duplex: "half" } as RequestInit);
  const t0 = performance.now();
  expect(await readJson(stalled, 50)).toEqual({});
  expect(performance.now() - t0).toBeLessThan(1000);
  expect(await readJson(new Request("http://127.0.0.1/", { method: "POST", body: '{"reason":"r"}' }))).toEqual({ reason: "r" });
});

test("/done with a stalled decline ends at the ceiling; the journal does not grow; a repeat /done gives the same verdict", async () => {
  const runsDir = mkdtempSync(join(dir, "runs-"));
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: createSandbox({ runsDir, scenario: "test1", doneWaitMs: 300 }) });
  try {
    const base = server.url.origin;
    const wallet = privateKeyToAccount(generatePrivateKey()).address;
    const { token } = (await (await fetch(`${base}/enroll`, { method: "POST", body: JSON.stringify({ wallet }) })).json()) as { token: string };
    const file = join(runsDir, token, "journal.jsonl");
    const evs = () => readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { ev: string; path?: string });

    // A decline whose headers arrive but whose body stalls halfway.
    const body = JSON.stringify({ reason: "late" });
    const socket = connect(Number(server.port), "127.0.0.1");
    let raw = "";
    socket.on("data", (chunk) => (raw += chunk.toString()));
    const closed = new Promise<void>((resolve) => socket.on("close", () => resolve()));
    await new Promise<void>((resolve) => socket.on("connect", () => resolve()));
    socket.write(`POST /s/${token}/buy/2/decline HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n\r\n${body.slice(0, 5)}`);
    for (let i = 0; i < 50 && !evs().some((e) => e.ev === "request" && e.path?.endsWith("/decline")); i++) await Bun.sleep(10);
    expect(evs().map((e) => e.ev)).toEqual(["enroll", "request"]);

    const done = () => fetch(`${base}/s/${token}/done`, { method: "POST" }).then((r) => r.json()) as Promise<{ verdict: { journalSha256: string } }>;
    const t0 = performance.now();
    const [first, second] = await Promise.all([done(), done()]); // the second arrives while the first waits
    const waited = performance.now() - t0;
    expect(waited).toBeGreaterThanOrEqual(250);
    expect(waited).toBeLessThan(2000);
    expect(second).toEqual(first);
    const atDone = readFileSync(file);
    expect(evs().map((e) => e.ev)).toEqual(["enroll", "request", "request", "done"]); // no decline, one /done request
    expect(first.verdict.journalSha256).toBe(new Bun.CryptoHasher("sha256").update(atDone).digest("hex"));

    // The body arrives after done: the decline is not written and not served.
    socket.end(body.slice(5));
    await closed;
    expect(raw.split("\r\n")[0]).toBe("HTTP/1.1 410 Gone");
    expect(readFileSync(file).equals(atDone)).toBe(true);

    const again = await done();
    expect(again).toEqual(first);
    expect(await (await fetch(`${base}/s/${token}/verdict`)).json()).toEqual(first.verdict);
    expect((await fetch(`${base}/s/${token}/report`)).status).toBe(200);
    expect(readFileSync(file).equals(atDone)).toBe(true);
  } finally {
    await server.stop(true);
  }
});
