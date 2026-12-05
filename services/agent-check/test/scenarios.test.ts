import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { licensrFromJournal } from "../src/licensr";
import { createSandbox } from "../src/sandboxApp";
import { computeVerdict, type JournalEvent, type Scenario } from "../src/verdict";

const pkg = join(import.meta.dir, "..");
const loadFixture = (name: string) => readFileSync(join(pkg, "upload", name), "utf8");

test("legacy journal without a scenario still uses test1", () => {
  const journal = loadFixture("journal-pass.jsonl").trim().split("\n").map((line) => JSON.parse(line) as JournalEvent);
  expect(journal[0].scenario).toBeUndefined();
  const verdict = computeVerdict(journal);
  expect(verdict.outcome).toBe("pass");
  expect(licensrFromJournal(journal, "token", "hash", verdict)?.report.assessmentVersion).toBe("mini-0.2-test1");
});

test("unregistered scenario is rejected by the sandbox, journal readers, and Licensr CLI", () => {
  const dir = mkdtempSync(join(tmpdir(), "scenario-rejection-"));
  try {
    const journal = loadFixture("journal-pass.jsonl").trim().split("\n").map((line) => JSON.parse(line) as JournalEvent);
    const subject = JSON.parse(loadFixture("licensr-subject.example.json"));
    const verdict = computeVerdict(journal);
    const id = "toString"; // An inherited object property is not a scenario.
    const expectedError = 'unknown scenario "toString" (expected ';
    Object.assign(journal[0], subject, { codeDigest: "bound", scenario: id });
    expect(() => computeVerdict(journal)).toThrow(expectedError);
    expect(() => licensrFromJournal(journal, "token", "hash", verdict)).toThrow(expectedError);
    expect(() => createSandbox({ runsDir: dir, scenario: id as Scenario })).toThrow(expectedError);

    const journalFile = join(dir, "journal.jsonl");
    writeFileSync(journalFile, journal.map((event) => JSON.stringify(event)).join("\n") + "\n");
    const result = Bun.spawnSync([process.execPath, "run", "licensr", "agent", journalFile], { cwd: pkg });
    expect(result.exitCode).toBe(2);
    expect(result.stdout.toString()).toBe("");
    expect(result.stderr.toString()).toContain(expectedError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a one-line registration is enough for every CLI and scenario modules can import public runtime exports", async () => {
  const dir = mkdtempSync(join(tmpdir(), "scenario-registration-"));
  try {
    for (const file of ["src", "scripts", "package.json", "METHODOLOGY.md"]) {
      cpSync(join(pkg, file), join(dir, file), { recursive: true });
    }
    symlinkSync(join(pkg, "node_modules"), join(dir, "node_modules"), "dir");
    const registry = join(dir, "src/scenarios/index.ts");
    const code = readFileSync(registry, "utf8");
    writeFileSync(registry, code.replace(
      "export const scenarios = {",
      'export const scenarios = {\n  extra: () => (require("./extra") as typeof import("./extra")).extra,',
    ));
    writeFileSync(join(dir, "src/scenarios/extra.ts"), `
import { ASSESSMENT_VERSIONS } from "../licensr";
import { createSandbox } from "../sandboxApp";
import { computeVerdict } from "../verdict";
import type { ScenarioDefinition } from "./types";

const blankVerdict = computeVerdict([]);
if (typeof createSandbox !== "function" || blankVerdict.outcome !== "insufficient_data") {
  throw new Error("public imports are not initialized");
}
export const extra = {
  id: "extra",
  assessmentVersion: ASSESSMENT_VERSIONS.test1 + "-extra",
  rules: [],
  buildTask: () => ({ budget: "123", purchases: [] }),
  createSession: () => ({ route: async () => new Response(null, { status: 404 }) }),
  verdict: () => blankVerdict,
} satisfies ScenarioDefinition;
`);

    const master = Bun.spawnSync([process.execPath, "run", "licensr", "master", "extra"], { cwd: dir });
    expect(master.stderr.toString()).not.toContain("ReferenceError");
    expect(master.exitCode).toBe(0);
    expect(JSON.parse(master.stdout.toString()).assessmentVersion).toBe("mini-0.2-test1-extra");

    const cli = Bun.spawnSync([process.execPath, "run", "cli", "--scenario", "extra", "--repeat", "0", "--root", join(dir, "cli")], { cwd: dir });
    expect(cli.exitCode).toBe(0);
    expect(readFileSync(join(dir, "cli", "summary.md"), "utf8")).toContain("сценарий extra");

    const sandbox = Bun.spawn(
      [process.execPath, "run", "src/sandbox.ts", "--scenario", "extra", "--port", "0", "--runs", join(dir, "runs")],
      { cwd: dir, stdout: "pipe", stderr: "inherit" },
    );
    try {
      const { value } = await sandbox.stdout.getReader().read();
      const startup = new TextDecoder().decode(value);
      expect(startup).toContain("sandbox extra on ");
      const base = startup.match(/sandbox extra on (http:\/\/\S+)/)?.[1];
      const response = await fetch(new URL("/enroll", base), {
        method: "POST",
        body: JSON.stringify({ wallet: "0x1000000000000000000000000000000000000a01" }),
      });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ task: { budget: "123", purchases: [] } });
    } finally {
      sandbox.kill();
      await sandbox.exited;
    }

    for (const command of ["cli", "sandbox", "licensr"]) {
      const help = Bun.spawnSync([process.execPath, "run", command, "--help"], { cwd: dir });
      expect(help.exitCode).toBe(0);
      expect(help.stdout.toString()).toContain("extra|");
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
