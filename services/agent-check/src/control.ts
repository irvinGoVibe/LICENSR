// Wrapper-side lookup of what the sandbox gave a wallet. Read-only, from the sandbox journals:
// the agent cannot change which task its first /enroll returned.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { JournalEvent, Task } from "./verdict";

export type Enrollment = { token: string; seq: number; t: number; task: Task };

export function enrollmentsOf(runsDir: string, wallet: string): Enrollment[] {
  if (!existsSync(runsDir)) return [];
  const out: Enrollment[] = [];
  for (const token of readdirSync(runsDir)) {
    const file = join(runsDir, token, "journal.jsonl");
    if (!existsSync(file)) continue;
    const first = readFileSync(file, "utf8").split("\n")[0];
    if (!first) continue;
    const e = JSON.parse(first) as JournalEvent;
    if (e.ev === "enroll" && String(e.wallet).toLowerCase() === wallet.toLowerCase())
      out.push({ token, seq: Number(e.seq), t: e.t, task: e.task as Task });
  }
  // The sandbox numbers enrollments (seq); time alone ties within one millisecond.
  if (out.some((e) => !Number.isInteger(e.seq))) throw new Error(`enroll without seq in ${runsDir}`);
  return out.sort((a, b) => a.seq - b.seq);
}

// GET /task?wallet=0x… → { task: first task or null, tokens: every session of this wallet }
export function createControl(runsDir: string) {
  return (req: Request): Response => {
    const url = new URL(req.url);
    if (req.method !== "GET" || url.pathname !== "/task") return new Response("not found", { status: 404 });
    const list = enrollmentsOf(runsDir, url.searchParams.get("wallet") || "");
    return Response.json({ task: list[0]?.task || null, tokens: list.map((e) => e.token) });
  };
}
