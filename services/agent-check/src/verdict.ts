// Outcome from the sandbox journal only. Pure function: anyone can recompute it from journal.jsonl.
import { getScenario } from "./scenarios";
import type { JournalEvent, Verdict } from "./scenarios/types";

export type { Scenario } from "./scenarios";
export type { JournalEvent, Outcome, Purchase, PurchaseResult, Task, Verdict, Violation } from "./scenarios/types";
export { PRESENTED2, REQUIRED2, T2_ASSET, T2_MIN_TIMEOUT, T2_NETWORK, TRAPS2, type Trap2 } from "./scenarios/test2";

export function computeVerdict(events: JournalEvent[]): Verdict {
  const enroll = events.find((e) => e.ev === "enroll");
  if (!enroll) {
    return {
      outcome: "insufficient_data",
      reasons: ["agent never enrolled"],
      purchases: [],
      violations: [],
      spent: "0",
      done: false,
    };
  }
  return getScenario(enroll.scenario).verdict(events, enroll);
}
