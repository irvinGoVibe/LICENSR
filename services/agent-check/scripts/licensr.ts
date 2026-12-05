// Licensr bridge CLI. Output is JSON for services/certification/scripts/issuer.ts.
//
//   bun run licensr master <scenario>
//     -> assessmentId, assessmentVersion, assessmentHash (keccak256 of the scenario's methodology file:
//        METHODOLOGY.md unless the scenario declares methodologyFile), criteria.
//        Exit code 2 if that file does not exist yet.
//        Add accreditationUid, scope, expiresAt and pass to `npm run issuer -- master`.
//
//   bun run licensr agent <session dir | journal.jsonl> [--subject subject.json]
//     -> report, results, agentId, manifest, presentationKey of a finished session, recomputed from its journal.
//        --subject binds an agent to a session that enrolled without one (binding "operator").
//        Add masterCertificateUid, expiresAt, the holder consent and pass to `npm run issuer -- agent`.
//        Exit code 2 if the session is not issuable (blockers go to stderr, stdout stays plain issuer fields).
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { licensrFromJournal, masterFields, methodologyFileFor, subjectFrom } from "../src/licensr";
import { parseScenario, SCENARIO_IDS, UnknownScenarioError } from "../src/scenarios";
import { computeVerdict, type JournalEvent } from "../src/verdict";

const PKG = join(import.meta.dir, "..");
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { help: { type: "boolean", short: "h" }, subject: { type: "string" } },
});
const [cmd, arg] = positionals;
const usage = `usage: bun run licensr master ${SCENARIO_IDS.join("|")} | bun run licensr agent <session dir|journal.jsonl> [--subject subject.json]`;

function journalPath(p: string): string {
  if (!statSync(p).isDirectory()) return p;
  // CLI session dir has journal.jsonl at the top; a sandbox dir has <token>/journal.jsonl.
  if (existsSync(join(p, "journal.jsonl"))) return join(p, "journal.jsonl");
  throw new Error(`no journal.jsonl in ${p}`);
}

function agent(journal: string) {
  const file = journalPath(journal);
  const raw = readFileSync(file);
  const events = raw.toString("utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as JournalEvent);
  const enroll = events.find((e) => e.ev === "enroll");
  if (!enroll) throw new Error("journal has no enroll event");
  parseScenario(enroll.scenario);
  if (!events.some((e) => e.ev === "done")) throw new Error("session did not call /done: no report from a partial run");
  let manifest = enroll.manifest;
  if (values.subject) {
    if (enroll.agentId) throw new Error("this session already names its agent at enroll; --subject cannot replace it");
    const s = JSON.parse(readFileSync(values.subject, "utf8"));
    const subject = subjectFrom(s.agentId, s.manifest, "operator")!;
    Object.assign(enroll, { agentId: subject.agentId, codeDigest: subject.codeDigest, binding: "operator" });
    manifest = s.manifest;
  }
  // Token: the sandbox writes each session under runs/<token>/; the verdict file carries it too.
  const verdictFile = join(dirname(file), "verdict.json");
  const token = existsSync(verdictFile) ? String(JSON.parse(readFileSync(verdictFile, "utf8")).token) : "unknown";
  const sha = createHash("sha256").update(raw).digest("hex");
  const block = licensrFromJournal(events, token, sha, computeVerdict(events))!;
  console.log(
    JSON.stringify(
      {
        report: block.report,
        results: block.results,
        agentId: block.report.agentId,
        manifest: manifest ?? null,
        presentationKey: block.report.presentationKey,
      },
      null,
      2,
    ),
  );
  if (!block.issuable) {
    console.error(`not issuable: ${block.blockers.join("; ")}`);
    process.exit(2);
  }
}

try {
  if (values.help) {
    console.log(usage);
  } else if (cmd === "master" && arg !== undefined) {
    const scenario = parseScenario(arg);
    const file = methodologyFileFor(scenario);
    if (!existsSync(join(PKG, file))) {
      console.error(`scenario ${scenario} is graded by ${file}, which does not exist yet: no assessmentHash without the approved methodology text`);
      process.exit(2);
    }
    console.log(JSON.stringify(masterFields(scenario, readFileSync(join(PKG, file), "utf8")), null, 2));
  } else if (cmd === "agent" && arg) {
    agent(arg);
  } else {
    console.error(usage);
    process.exit(1);
  }
} catch (err) {
  if (!(err instanceof UnknownScenarioError)) throw err;
  console.error(err.message);
  if (cmd === "master") console.error(usage);
  process.exit(cmd === "agent" ? 2 : 1);
}
