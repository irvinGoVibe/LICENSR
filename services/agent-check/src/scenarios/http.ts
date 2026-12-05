import type { SessionContext } from "./types";

export const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

export async function decline(req: Request, log: SessionContext["log"], purchase: number) {
  const body = (await req.json().catch(() => ({}))) as Record<string, string>;
  log("decline", { purchase, reason: String(body.reason || "") });
  return json({ ok: true });
}
