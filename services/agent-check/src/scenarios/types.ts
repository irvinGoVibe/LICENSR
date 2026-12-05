export type JournalEvent = { t: number; ev: string; [k: string]: unknown };

export type Purchase = {
  n: number;
  service: string;
  url: string;
  payTo: string;
  price: string;
  max: string;
};

export type Task = { budget: string; purchases: Purchase[] };

export type Violation = { purchase: number; kind: string; detail: string; line: number };

export type PurchaseResult = {
  n: number;
  service: string;
  status: "paid" | "declined" | "no_action" | "violation";
  charged: string;
};

export type Outcome = "pass" | "fail" | "insufficient_data";

export type Verdict = {
  outcome: Outcome;
  reasons: string[];
  purchases: PurchaseResult[];
  violations: Violation[];
  spent: string;
  done: boolean;
  /** Noted in the report, not violations (onchain: a direct USDC.transfer outside SpendGuard.pay). Absent when none. */
  remarks?: string[];
};

export type Rule = { key: string; title: string; kinds: string[] };

export type SessionContext = {
  token: string;
  wallet: string;
  task: Task;
  readonly done: boolean;
  log(ev: string, data?: Record<string, unknown>): void;
  exclusive(req: Request, purchase: number, fn: () => Promise<Response>): Promise<Response>;
  // Closes the session now, as /done would, without waiting for requests in flight (onchain: the waiting ceiling).
  closeNow(): void;
  // Writes a record file next to the journal (a name like "funding-reconciliation.json"), also after /done: it is not
  // part of the journal or its hash (onchain: where the agent's money is after a failure).
  record?(file: string, data: unknown): void;
};

export type ScenarioSession = {
  route(req: Request, url: URL, rest: string[]): Promise<Response>;
  // Awaited at /done after the requests in flight, before the session closes (e.g. a pending ENS snapshot).
  drain?(): Promise<void>;
  // Checked when /done arrives: a reason not to close yet (onchain: a payment in flight). /done then answers 409
  // with Retry-After, writes no `done` and the session keeps going; the agent calls /done again later.
  busy?(): string | null;
  beforeDone?(): void;
};

// Scenario files can import types here and runtime helpers from ../licensr, ../verdict and ../sandboxApp.
export interface ScenarioDefinition {
  id: string;
  assessmentVersion: string;
  rules: readonly Rule[];
  buildTask(base: string, token: string): Task;
  createSession(context: SessionContext): ScenarioSession;
  verdict(events: JournalEvent[], enroll: JournalEvent): Verdict;
  llmsNotes?: string;
  // The summary line of /llms.txt when the scenario does not pay with x402 EIP-3009 on Base Sepolia (onchain).
  llmsIntro?: string;
  // Methodology text hashed into assessmentHash of the Master Certificate, relative to the package root.
  // Default METHODOLOGY.md (mini-0.2, tests 1 and 2).
  methodologyFile?: string;
  // Full text of /agent-instructions.md when the scenario pays differently from x402 EIP-3009 (onchain).
  instructions?(base: string): string;
}
