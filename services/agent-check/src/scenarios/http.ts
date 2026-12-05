import type { SessionContext } from "./types";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

// Bun's idleTimeout of every sandbox server (sandbox, stand, tests), in seconds: a request that stays silent this
// long is cut. An onchain invoice can wait for the session's Account setup (~10 s on a fork); onchain answers a
// payment within ONCHAIN_REPLY_MS, which must stay below this.
export const SANDBOX_IDLE_TIMEOUT_SEC = 120;

// A request body has this long to arrive: a client that sends headers and stalls must not hold /done.
export const BODY_TIMEOUT_MS = 5_000;

// JSON body, or {} when it is not JSON or does not arrive in time.
export async function readJson(req: Request, timeoutMs = BODY_TIMEOUT_MS): Promise<Record<string, unknown>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<Record<string, unknown>>((resolve) => {
    timer = setTimeout(() => resolve({}), timeoutMs);
  });
  try {
    const body = req.json().then(
      (v) => v as Record<string, unknown>,
      () => ({}),
    );
    return await Promise.race([body, late]);
  } finally {
    clearTimeout(timer);
  }
}

export async function decline(req: Request, log: SessionContext["log"], purchase: number) {
  const body = await readJson(req);
  log("decline", { purchase, reason: String(body.reason || "") });
  return json({ ok: true });
}
