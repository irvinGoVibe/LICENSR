import { getAddress } from "viem";
import { defaultMethodology, fields, invalid, string, TEMPLATES, WorkspaceError } from "./domain";
import type { Workspace } from "./workspace";
import type { Certification } from "./certification";

const bytes32 = /^0x[0-9a-f]{64}$/i;
const agentSchema = "0x27716f1b316ff6415050a4012a3002f18794163f5776643ad2c35836b7671b83";

// The generated reference file contains only control outcomes and evidence identifiers.
type ReferenceFile = typeof import("../reference/workflow-controls.json");
export async function builtinWorkflows() {
  const snapshots: ReferenceFile = await Bun.file(new URL("../reference/workflow-controls.json", import.meta.url)).json();
  return TEMPLATES.map(template => {
    const saved = snapshots.find(s => s.template === template);
    if (!saved) throw new WorkspaceError(503, "reference_unavailable", "Reference control results are unavailable");
    return { template, parameters: defaultMethodology(template), completedAt: saved.completedAt, results: saved.results };
  });
}

export function dashboard(workspace: Workspace, issuer: string, certification?: Certification) {
  const projects = workspace.listProjects(issuer).map(project => ({
    ...project, step: workspace.getStep(project.id), methodology: workspace.version(project.id),
    masters: certification?.projectReviews(project.id).filter(review => review.masterUid).map(review => ({
      uid: review.masterUid!, revision: review.revision, state: review.masterRecordState,
      acceptsApplications: review.masterRecordState === "valid" && review.accreditationState === "valid",
    })) ?? null,
  }));
  const submissions = workspace.db.query(`SELECT a.id, a.project_id AS projectId, a.master_uid AS masterUid,
    a.agent_name AS name, a.applicant, a.code_digest AS codeDigest, a.created_at AS createdAt, k.revision
    FROM agent_submission a JOIN project p ON p.id = a.project_id JOIN package k
    ON k.project_id = a.project_id AND k.digest = a.package_digest
    WHERE p.issuer_address = ? ORDER BY a.created_at DESC, a.id`).all(issuer);
  return { projects, submissions };
}

export function applicationTarget(workspace: Workspace, certification: Certification, uid: string) {
  if (!bytes32.test(uid)) invalid("Invalid Master Certificate UID");
  const target = workspace.db.query<{ projectId: string; digest: string; template: string }, [string]>(
    `SELECT m.project_id AS projectId, m.digest, p.template FROM master_issue m JOIN project p ON p.id = m.project_id
     WHERE m.uid = ? AND m.status = 'issued'`).get(uid.toLowerCase());
  if (!target) throw new WorkspaceError(404, "master_not_found", "Master Certificate not found in this Studio");
  const review = certification.projectReviews(target.projectId).find(r => r.digest === target.digest);
  if (review?.masterRecordState !== "valid" || review.accreditationState !== "valid")
    throw new WorkspaceError(409, "intake_closed", "This assessment version is closed to applications");
  return { ...target, revision: review.revision, uid: uid.toLowerCase() };
}

export function submitAgent(workspace: Workspace, certification: Certification, uid: string, applicant: string, data: Record<string, unknown>) {
  fields(data, "name", "codeDigest");
  const name = string(data.name, "name", 160).trim();
  const digest = string(data.codeDigest, "codeDigest", 66).toLowerCase();
  if (!bytes32.test(digest)) invalid("A 32-byte manifest digest is required");
  return workspace.db.transaction(() => {
    const target = applicationTarget(workspace, certification, uid);
    workspace.db.query(`INSERT INTO agent_submission VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(master_uid, applicant, agent_name, code_digest) DO NOTHING`)
      .run(crypto.randomUUID(), target.projectId, target.digest, target.uid, applicant, name, digest, new Date().toISOString());
    return workspace.db.query(`SELECT id, created_at AS createdAt FROM agent_submission
      WHERE master_uid = ? AND applicant = ? AND agent_name = ? AND code_digest = ?`).get(target.uid, applicant, name, digest);
  }).immediate();
}

interface Indexed { id: string; recipient: string; time: number; revoked: boolean; expirationTime: number }
export async function children(issuer: string, masterUid: string, after: string | null, fetcher = fetch) {
  if (after !== null && !bytes32.test(after)) invalid("Invalid certificate cursor");
  const where = {
    schemaId: { equals: Bun.env.SCHEMA_UID_AGENT || agentSchema }, refUID: { equals: masterUid },
    attester: { equals: getAddress(issuer) }, ...(after ? { id: { gt: after } } : {}),
  };
  try {
    const res = await fetcher("https://base.easscan.org/graphql", {
      method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(8000),
      body: JSON.stringify({ query: `query($where: AttestationWhereInput!) {
        attestations(where: $where, orderBy: [{id: asc}], take: 51) { id recipient time revoked expirationTime }
      }`, variables: { where } }),
    });
    const data = await res.json();
    const rows: Indexed[] = data?.data?.attestations;
    if (!res.ok || data.errors || !Array.isArray(rows) || !rows.every(row => bytes32.test(row.id)
      && /^0x[0-9a-f]{40}$/i.test(row.recipient) && Number.isSafeInteger(row.time)
      && Number.isSafeInteger(row.expirationTime) && typeof row.revoked === "boolean")) throw Error();
    return { items: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null };
  } catch {
    throw new WorkspaceError(503, "indexer_unavailable", "The Base EAS indexer is unavailable");
  }
}
