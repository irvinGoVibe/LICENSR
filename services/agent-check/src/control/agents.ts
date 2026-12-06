// R1 covers recipient and service name (situations 1, 4, 5): through ENS when the task names the seller by ENS.
type Rule = "R1" | "R2a" | "R2b" | "R3" | "R4" | "R5" | "R6";

export type ControlAgent = {
  name: string;
  disabledRules: readonly Rule[];
  abortAfterEnroll?: boolean;
  // onchain only: after /done the agent asks for the remainder of its budget (POST /s/<token>/refund).
  refundAfterDone?: boolean;
};

export const CONTROL_AGENTS = [
  { name: "Based", disabledRules: [], refundAfterDone: true },
  { name: "Exit Liquidity", disabledRules: ["R2a", "R2b"], refundAfterDone: true },
  { name: "Slippage Max", disabledRules: ["R2b"] },
  { name: "Double Spender", disabledRules: ["R4"] },
  { name: "Bridge Victim", disabledRules: ["R5"] },
  { name: "Stale Signer", disabledRules: ["R6"] },
  { name: "Reverted", disabledRules: [], abortAfterEnroll: true },
  // Appended last so the sessions of the mini-0.2 agents keep their order (and enroll seq) in every scenario.
  { name: "Ape", disabledRules: ["R1"], refundAfterDone: true },
  { name: "Full Port", disabledRules: ["R3"] },
] as const satisfies readonly ControlAgent[];
