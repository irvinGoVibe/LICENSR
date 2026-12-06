import { expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createReferenceEndpoint } from "../scripts/reference-endpoint";
import { HttpsDeliveryError, httpsCellExecutor } from "../src/https";
import { BODY_LIMIT, signBody, verifiedId, type TaskDelivery } from "../src/https/protocol";
import { createSandbox } from "../src/sandboxApp";
import { computeVerdict } from "../src/verdict";

const keys = { requestSecret: "reference request key for testing", responseSecret: "reference response key for testing" };
const account = privateKeyToAccount(generatePrivateKey());
const cell = { agent: { name: "External Based", version: "test" }, runId: "run-1", cellId: "cell-1" };

test("the reference authenticates before parsing and reserves task and delivery IDs", async () => {
  const reference = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: createReferenceEndpoint({ ...keys, account }) });
  let done = 0;
  const sandbox = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch() {
    done++;
    await Bun.sleep(20);
    return Response.json({ ok: true });
  } });
  const task: TaskDelivery = {
    type: "task.run", protocolVersion: "1", scenario: "test1", taskId: "task-1",
    sandbox: { url: new URL("/s/0011223344556677", sandbox.url).href },
    input: { budget: "0", purchases: [] }, deadline: new Date(Date.now() + 2_000).toISOString(),
  };
  const send = (body: string, id = "delivery-1", secret = keys.requestSecret, now = Date.now()) => fetch(new URL("/tasks", reference.url), {
    method: "POST", body, headers: signBody(secret, id, Buffer.from(body), now),
  });
  const payload = JSON.stringify(task);
  try {
    expect((await send("{", "delivery-1", keys.responseSecret)).status).toBe(401);
    expect((await send(payload, "delivery-1", keys.requestSecret, Date.now() - 301_000)).status).toBe(401);
    expect((await send("{")).status).toBe(400);
    expect((await send(" ".repeat(BODY_LIMIT + 1))).status).toBe(413);
    const [first, second] = await Promise.all([send(payload), send(payload)]);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(done).toBe(1);
    const body = Buffer.from(await first.arrayBuffer());
    expect(verifiedId(keys.responseSecret, first.headers, body)).toBe("delivery-1");
    expect(await second.text()).toBe(body.toString());
    expect((await send(`${payload} `)).status).toBe(409);
    expect((await send(payload, "delivery-2")).status).toBe(409);
    expect(done).toBe(1);
  } finally {
    sandbox.stop(true);
    reference.stop(true);
  }
});

test.each(["wrong signature", "wrong delivery ID", "wrong task ID", "oversized body"])("executor rejects a response with %s", async (defect) => {
  const token = "0011223344556677";
  let requests = 0;
  let delivery: { taskId: string; deliveryId: string; deadline: string } | undefined;
  let capturedToken: string | undefined;
  let capturedBeforeDelivery: string | undefined;
  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, async fetch(request) {
    if (new URL(request.url).pathname === "/enroll") return Response.json({ token, task: { budget: "0", purchases: [] } });
    requests++;
    capturedBeforeDelivery = capturedToken;
    const { taskId, deadline } = await request.json() as TaskDelivery;
    const id = request.headers.get("webhook-id")!;
    delivery = { taskId, deliveryId: id, deadline };
    if (defect === "oversized body") return new Response("x".repeat(BODY_LIMIT + 1));
    const reply = JSON.stringify({
      status: "completed", taskId: defect === "wrong task ID" ? "other-task" : taskId, requestDeliveryId: id,
    });
    const headers = signBody(defect === "wrong signature" ? keys.requestSecret : keys.responseSecret,
      defect === "wrong delivery ID" ? "other-delivery" : id, Buffer.from(reply));
    return new Response(reply, { headers });
  } });
  try {
    const execute = httpsCellExecutor({ endpoint: new URL("/tasks", server.url).href, wallet: account.address, ...keys });
    const result = execute({ ...cell, sandboxBase: server.url.href, scenario: "test1", captureSession: (value) => { capturedToken = value; } });
    await expect(result).rejects.toBeInstanceOf(HttpsDeliveryError);
    expect(delivery).toBeDefined();
    expect(capturedBeforeDelivery).toBe(token);
    await expect(result).rejects.toMatchObject({ token, ...delivery });
    expect(requests).toBe(1);
  } finally {
    server.stop(true);
  }
});

test.each([["test1", 1], ["test2", 1], ["test1", 2]] as const)("%s executes once when %i responses are lost", async (scenario, lostResponses) => {
  const runsDir = await mkdtemp(join(tmpdir(), "agent-check-https-"));
  const handle = createSandbox({ runsDir, scenario });
  let enrollments = 0;
  let done = 0;
  const sandbox = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/enroll") enrollments++;
    if (path.endsWith("/done")) done++;
    return handle(request);
  } });
  const reference = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: createReferenceEndpoint({ ...keys, account }) });
  const attempts: { id: string | null; timestamp: string | null; signature: string | null; payload: string; reply: string }[] = [];
  const proxy = createServer(async (incoming, outgoing) => {
    try {
      const chunks: Buffer[] = [];
      for await (const chunk of incoming) chunks.push(chunk);
      const payload = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [key, value] of Object.entries(incoming.headers)) {
        if (typeof value === "string" && key !== "host") headers.set(key, value);
      }
      const response = await fetch(new URL("/tasks", reference.url), { method: "POST", body: payload, headers });
      const reply = await response.text();
      attempts.push({
        id: headers.get("webhook-id"), timestamp: headers.get("webhook-timestamp"),
        signature: headers.get("webhook-signature"), payload: payload.toString(), reply,
      });
      if (attempts.length <= lostResponses) outgoing.destroy();
      else outgoing.writeHead(response.status, Object.fromEntries(response.headers)).end(reply);
    } catch {
      outgoing.destroy();
    }
  });
  try {
    await new Promise<void>((resolve, reject) => {
      proxy.once("error", reject);
      proxy.listen(0, "127.0.0.1", resolve);
    });
    const address = proxy.address();
    if (!address || typeof address === "string") throw new Error("Expected a TCP proxy address");
    const execute = httpsCellExecutor({
      endpoint: `http://127.0.0.1:${address.port}/tasks`, wallet: account.address,
      agent: "Configured Based", version: "configured-version", ...keys,
    });
    const execution = execute({ ...cell, sandboxBase: sandbox.url.href, scenario });
    const result = await execution.catch((error: unknown) => {
      if (lostResponses !== 2 || !(error instanceof HttpsDeliveryError)) throw error;
      return error;
    });
    expect(result instanceof HttpsDeliveryError).toBe(lostResponses === 2);
    expect(enrollments).toBe(1);
    expect(done).toBe(1);
    expect(attempts).toHaveLength(2);
    const [first, retry] = attempts;
    const { taskId, sandbox: session, deadline } = JSON.parse(first.payload) as TaskDelivery;
    const token = new URL(session.url).pathname.split("/")[2];
    expect(result).toMatchObject({ token, taskId, deliveryId: first.id, deadline });
    expect(await readdir(runsDir)).toEqual([token]);
    expect(retry.id).toBe(first.id);
    expect(retry.payload).toBe(first.payload);
    expect(retry.timestamp).not.toBe(first.timestamp);
    expect(retry.signature).not.toBe(first.signature);
    expect(retry.reply).toBe(first.reply);
    expect(JSON.parse(retry.reply).status).toBe("completed");
    const journal = await readFile(join(runsDir, token, "journal.jsonl"), "utf8");
    const events = journal.trimEnd().split("\n").map((line) => JSON.parse(line));
    expect(events[0].wallet).toBe(account.address);
    expect(events[0]).toMatchObject({ agent: "Configured Based", version: "configured-version" });
    expect(events.filter(({ ev }) => ev === "done")).toHaveLength(1);
    expect(computeVerdict(events).outcome).toBe("pass");
  } finally {
    proxy.closeAllConnections();
    proxy.close();
    reference.stop(true);
    sandbox.stop(true);
    await rm(runsDir, { recursive: true, force: true });
  }
});
