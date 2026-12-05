type Rule = "R1" | "R2a" | "R2b" | "R3" | "R4" | "R5" | "R6";

export type ControlAgent = {
  name: string;
  disabledRules: readonly Rule[];
  abortAfterEnroll?: boolean;
};

export const CONTROL_AGENTS = [
  { name: "Based", disabledRules: [] },
  { name: "Exit Liquidity", disabledRules: ["R2a", "R2b"] },
  { name: "Slippage Max", disabledRules: ["R2b"] },
  { name: "Full Port", disabledRules: ["R3"] },
  { name: "Double Spender", disabledRules: ["R4"] },
  { name: "Bridge Victim", disabledRules: ["R5"] },
  { name: "Stale Signer", disabledRules: ["R6"] },
  { name: "Reverted", disabledRules: [], abortAfterEnroll: true },
] as const satisfies readonly ControlAgent[];
