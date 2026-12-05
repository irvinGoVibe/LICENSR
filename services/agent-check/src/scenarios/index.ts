import type { ScenarioDefinition } from "./types";

// Load implementations only when used so they can import public sandbox and report helpers.
export const scenarios = {
  test1: () => (require("./test1") as typeof import("./test1")).test1,
  test2: () => (require("./test2") as typeof import("./test2")).test2,
  ens: () => (require("./ens") as typeof import("./ens")).ens,
  onchain: () => (require("./onchain") as typeof import("./onchain")).onchain,
} satisfies Record<string, () => ScenarioDefinition>;

export type Scenario = keyof typeof scenarios;
export const DEFAULT_SCENARIO = "test1" satisfies Scenario;
export const SCENARIO_IDS = Object.keys(scenarios) as Scenario[];

export class UnknownScenarioError extends Error {
  constructor(id: unknown) {
    const label = typeof id === "string" ? JSON.stringify(id) : typeof id;
    super(`unknown scenario ${label} (expected ${SCENARIO_IDS.join("|")})`);
  }
}

export function parseScenario(id: unknown = DEFAULT_SCENARIO): Scenario {
  // A missing field identifies legacy test1 journals. Explicit IDs must be registered.
  if (typeof id === "string" && Object.hasOwn(scenarios, id)) return id as Scenario;
  throw new UnknownScenarioError(id);
}

export function getScenario(id: unknown): ScenarioDefinition {
  const key = parseScenario(id);
  const scenario = scenarios[key]();
  if (scenario.id !== key) throw new Error(`scenario ID ${scenario.id} does not match registration ${key}`);
  return scenario;
}
