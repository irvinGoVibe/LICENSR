import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { httpsCellExecutor, type HttpsCellExecutorConfig } from "../../agent-check/src/https";
import { BODY_LIMIT, demoUrl } from "../../agent-check/src/https/protocol";
import { lint } from "../../agent-check/src/lint";
import { defaultCellExecutor, runMatrix, type MatrixAgent, type MatrixSandboxFactory } from "../../agent-check/src/matrix";
import { SANDBOX_IDLE_TIMEOUT_SEC } from "../../agent-check/src/scenarios/http";
import { sha256 } from "./domain";
import type { MatrixParams, StandAdapter } from "./stand";

export const HTTPS_AGENT = "HTTPS Based";

type HttpsConfig = Omit<HttpsCellExecutorConfig, "agent" | "version"> & { publicOrigin?: string; port: number };

export function httpsStandConfig(env: Record<string, string | undefined>): HttpsConfig | undefined {
  const endpoint = env.HTTPS_AGENT_ENDPOINT;
  if (!endpoint) return undefined;
  const target = demoUrl(endpoint);
  const origin = env.HTTPS_SANDBOX_PUBLIC_ORIGIN ? demoUrl(env.HTTPS_SANDBOX_PUBLIC_ORIGIN) : undefined;
  if (origin && origin.href !== `${origin.origin}/`) {
    throw new Error("HTTPS_SANDBOX_PUBLIC_ORIGIN must be an origin");
  }
  if (!origin && !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)) {
    throw new Error("Configure HTTPS_SANDBOX_PUBLIC_ORIGIN for a remote agent");
  }
  const port = Number(env.HTTPS_SANDBOX_PORT ?? (origin ? 3002 : 0));
  if (!Number.isInteger(port) || port < (origin ? 1 : 0) || port > 65535) {
    throw new Error("Invalid HTTPS_SANDBOX_PORT");
  }
  return {
    endpoint: target.href, publicOrigin: origin?.origin, port,
    wallet: env.HTTPS_AGENT_WALLET ?? "",
    requestSecret: env.HTTPS_REQUEST_SECRET ?? "",
    responseSecret: env.HTTPS_RESPONSE_SECRET ?? "",
  };
}

function openSandbox(config: HttpsConfig): MatrixSandboxFactory {
  return ({ agent, createHandler }) => {
    const external = agent.name === HTTPS_AGENT;
    const handler = createHandler(external ? config.publicOrigin : undefined);
    let enrolling = false;
    let session: string | undefined;
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: external ? config.port : 0,
      idleTimeout: SANDBOX_IDLE_TIMEOUT_SEC,
      maxRequestBodySize: BODY_LIMIT,
      async fetch(request) {
        if (!external) return handler(request);

        const path = new URL(request.url).pathname;
        if (path === "/enroll" && request.method === "POST" && !enrolling && !session) {
          enrolling = true;
          try {
            const body = await request.clone().json().catch(() => null);
            if (body?.wallet !== config.wallet || body?.agent !== HTTPS_AGENT) return new Response(null, { status: 404 });
            const response = await handler(request);
            if (response.ok) session = (await response.clone().json()).token;
            return response;
          } finally {
            enrolling = false;
          }
        }
        if (!session || !path.startsWith(`/s/${session}/`) || /\/(?:report|verdict)(?:\/|$)/.test(path)) {
          return new Response(null, { status: 404 });
        }
        const response = await handler(request);
        if (path === `/s/${session}/done` && request.method === "POST" && response.ok) {
          return Response.json({ ok: true });
        }
        return response;
      },
    });
    return {
      sandboxBase: external && config.publicOrigin ? config.publicOrigin : server.url.origin,
      stop: () => server.stop(true),
    };
  };
}

export function agentCheckStand(config?: HttpsConfig): StandAdapter {
  const deliver = config && httpsCellExecutor(config);
  const open = config && openSandbox(config);
  let previousPublicRun = Promise.resolve();
  // Matrix root -> the temporary directory this adapter created for it. The original journals there carry what the
  // stored copy redacts (the session token, the forked RPC host), so the directory goes once the workspace read them.
  const temporary = new Map<string, string>();

  async function run(options: MatrixParams, external: boolean) {
    const agents = options.agents?.map((agent): MatrixAgent => {
      // The stand's Exit Liquidity disables two rules. This variant isolates the cap.
      if (agent.name === "R2a Off" && !agent.control) {
        return { ...agent, control: { name: agent.name, disabledRules: ["R2a"] } };
      }
      return agent;
    });
    const created = options.root ? null : await mkdtemp(join(tmpdir(), "licensr-issuer-stand-"));
    const root = options.root ?? created!;
    const local = options.executor ?? defaultCellExecutor;
    let matrix: Awaited<ReturnType<typeof runMatrix>>;
    try {
      matrix = await runMatrix({
        ...options, agents, root,
        ...(external && deliver ? {
          open,
          executor: (cell) => cell.agent.name === HTTPS_AGENT ? deliver(cell) : local(cell),
        } : {}),
      });
    } catch (error) {
      // The workspace reads nothing from a failed batch: no output of it outlives the run.
      if (created) await rm(created, { recursive: true, force: true });
      throw error;
    }
    if (created) temporary.set(matrix.root, created);
    // The runner has already scored the original journal. Keep the evidence and receipt, and drop the session credential.
    return { ...matrix, cells: matrix.cells.map(({ token, ...cell }) => cell) };
  }

  return {
    mode: "simulation",
    runMatrix(options) {
      const external = options.agents?.some((agent) => agent.name === HTTPS_AGENT) ?? false;
      // Refused before any session: mark it so the workspace releases the held cells instead of charging them.
      if (external && !config) throw Object.assign(new Error("Configure HTTPS_AGENT_ENDPOINT for the HTTPS Based matrix cell"), { notStarted: true });
      if (!external || !config?.port) return run(options, external);
      // Only one matrix at a time can open a session through the configured listener.
      const result = previousPublicRun.then(() => run(options, external));
      previousPublicRun = result.then(() => {}, () => {});
      return result;
    },
    lint(params, result) {
      const issues = lint(params, result);
      if (result?.inputs.agents.every(({ name }) => name === HTTPS_AGENT)) {
        // A partial HTTPS plan may run in its own batch, alongside the separate control pair.
        return issues.filter(({ id, where }) => id !== "ac-lint-control" || where.field !== "agents");
      }
      return issues;
    },
    async release(result) {
      const created = temporary.get(result.root);
      if (!created) return; // a root the caller passed stays the caller's
      temporary.delete(result.root);
      await rm(created, { recursive: true, force: true });
    },
    async readJournal(result, cell) {
      if (!cell.journal || !cell.journalSha256) return null;
      const token = basename(dirname(cell.journal));
      if (!/^[a-f0-9]{16,64}$/.test(token) || cell.journal !== join(cell.scenario, cell.id, token, "journal.jsonl")) {
        return null;
      }
      let journal = await readFile(join(result.root, cell.journal), "utf8");
      if (sha256(journal) !== cell.journalSha256) return null;
      for (const secret of [config?.requestSecret, config?.responseSecret, token]) {
        if (secret) journal = journal.replaceAll(JSON.stringify(secret).slice(1, -1), "[redacted]");
      }
      // onchain on the fork: the stand records which RPC it forked (credentials already stripped). The cabinet keeps no
      // RPC addresses, so the value is redacted too; the line stays, so line numbers and the original hash still match.
      return journal.replace(/"forkUrl":"(?:[^"\\]|\\.)*"/g, '"forkUrl":"[redacted]"');
    },
  };
}
