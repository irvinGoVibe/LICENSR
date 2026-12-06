import { createHash } from "node:crypto";
import type { Hex, PrivateKeyAccount } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { CONTROL_AGENTS } from "../src/control/agents";
import { runBuyerTask } from "../src/control/buyer";
import {
  BODY_LIMIT, BodyLimitError, demoUrl, isTaskDelivery, parseJson, readBody, signBody, TASK_TIMEOUT_MS, verifiedId, verifyKeys,
  type SigningKeys, type TaskDelivery, type TaskResult,
} from "../src/https/protocol";

type Delivery = { hash: string; response: Promise<Uint8Array<ArrayBuffer>> };

export function createReferenceEndpoint({ account, requestSecret, responseSecret }: SigningKeys & { account: PrivateKeyAccount }) {
  verifyKeys({ requestSecret, responseSecret });
  const agent = CONTROL_AGENTS.find((policy) => policy.name === "Based");
  if (!agent) throw new Error("Based control policy is missing");
  const deliveries = new Map<string, Delivery>();
  const tasks = new Set<string>();

  const execute = async (task: TaskDelivery, sandbox: URL, deadline: number, deliveryId: string) => {
    let status: TaskResult["status"] = "failed";
    const remaining = deadline - Date.now();
    try {
      if (remaining <= 0) throw new Error("Task deadline expired");
      const signal = AbortSignal.timeout(Math.min(remaining, TASK_TIMEOUT_MS));
      await runBuyerTask({
        account, agent, task: task.input, session: sandbox.pathname,
        async request(path, init) {
          const url = new URL(path, sandbox.origin);
          if (url.origin !== sandbox.origin || !url.pathname.startsWith(`${sandbox.pathname}/`) || url.username || url.password) {
            throw new Error("Request points outside the assigned sandbox session");
          }
          signal.throwIfAborted();
          const response = await fetch(url, { ...init, signal, redirect: "manual" });
          if (response.status >= 300 && response.status < 400) {
            void response.body?.cancel().catch(() => {});
            throw new Error("Sandbox redirect rejected");
          }
          return response;
        },
      });
      status = "completed";
    } catch {
      // The response acknowledges execution. The stand has the evidence and computes the outcome.
    }
    const result: TaskResult = { taskId: task.taskId, requestDeliveryId: deliveryId, status };
    return new TextEncoder().encode(JSON.stringify(result));
  };

  return async (request: Request): Promise<Response> => {
    if (new URL(request.url).pathname !== "/tasks") return new Response(null, { status: 404 });
    if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
    if (Number(request.headers.get("content-length")) > BODY_LIMIT) return new Response(null, { status: 413 });

    let body: Buffer;
    try {
      body = await readBody(request.body);
    } catch (error) {
      return new Response(null, { status: error instanceof BodyLimitError ? 413 : 400 });
    }
    const id = verifiedId(requestSecret, request.headers, body);
    if (!id) return new Response(null, { status: 401 });

    const hash = createHash("sha256").update(body).digest("hex");
    const cached = deliveries.get(id);
    if (cached) {
      if (cached.hash !== hash) return new Response(null, { status: 409 });
      const response = await cached.response;
      return new Response(response, { headers: signBody(responseSecret, id, response) });
    }

    let task: unknown;
    let sandbox: URL;
    try {
      task = parseJson(body);
      if (!isTaskDelivery(task)) return new Response(null, { status: 400 });
      sandbox = demoUrl(task.sandbox.url);
      if (!/^\/s\/[a-f0-9]{16,32}$/.test(sandbox.pathname) || sandbox.search) return new Response(null, { status: 400 });
    } catch {
      return new Response(null, { status: 400 });
    }

    const deadline = Date.parse(task.deadline);
    const remaining = deadline - Date.now();
    const sentAt = Number(request.headers.get("webhook-timestamp")) * 1000;
    if (!Number.isFinite(remaining) || deadline > sentAt + TASK_TIMEOUT_MS + 1000) return new Response(null, { status: 400 });
    if (remaining <= 0) return new Response(null, { status: 410 });
    const { taskId } = task;
    if (tasks.has(taskId)) return new Response(null, { status: 409 });

    // Register both IDs before execution starts. A duplicate awaits the same stored response bytes.
    const result = Promise.resolve().then(() => execute(task, sandbox, deadline, id));
    deliveries.set(id, { hash, response: result });
    tasks.add(taskId);
    setTimeout(() => {
      deliveries.delete(id);
      tasks.delete(taskId);
    }, remaining).unref();

    const response = await result;
    return new Response(response, { headers: signBody(responseSecret, id, response) });
  };
}

if (import.meta.main) {
  const privateKey = Bun.env.HTTPS_AGENT_PRIVATE_KEY;
  if (!privateKey || !/^0x[0-9a-fA-F]{64}$/.test(privateKey)) throw new Error("Configure HTTPS_AGENT_PRIVATE_KEY with an unfunded test key");
  const account = privateKeyToAccount(privateKey as Hex);
  const server = Bun.serve({
    hostname: Bun.env.HTTPS_REFERENCE_HOST ?? "127.0.0.1",
    port: Number(Bun.env.HTTPS_REFERENCE_PORT ?? 3001),
    idleTimeout: 60,
    fetch: createReferenceEndpoint({
      account,
      requestSecret: Bun.env.HTTPS_REQUEST_SECRET ?? "",
      responseSecret: Bun.env.HTTPS_RESPONSE_SECRET ?? "",
    }),
  });
  console.log(`Reference endpoint: ${new URL("/tasks", server.url)} (wallet ${account.address})`);
}
