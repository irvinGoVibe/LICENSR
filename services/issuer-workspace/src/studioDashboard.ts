import { getAddress, parseSignature, type Hex } from "viem";
import { defaultMethodology, fields, integer, invalid, string, TEMPLATES, WorkspaceError } from "./domain";
import type { Workspace } from "./workspace";
import type { Certification } from "./certification";
import { ax1Intake } from "./ax1Intake";

const baseAgentRegistry = "eip155:8453:0x8004A169FB4a3325136EB29fA0ceB6D2e539a432";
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
  type Submission = { id: string; projectId: string | null; masterUid: string; name: string; applicant: string;
    agentId: string | null; codeDigest: string; createdAt: string; revision: number; assessmentVersion: string | null };
  const submissions = workspace.db.query<Submission, [string]>(`SELECT a.id, a.project_id AS projectId, a.master_uid AS masterUid,
    a.agent_name AS name, a.applicant, a.agent_id AS agentId, a.code_digest AS codeDigest, a.created_at AS createdAt,
    k.revision, NULL AS assessmentVersion
    FROM agent_submission a JOIN project p ON p.id = a.project_id JOIN package k
    ON k.project_id = a.project_id AND k.digest = a.package_digest
    WHERE p.issuer_address = ? ORDER BY a.created_at DESC, a.id`).all(issuer);
  if (issuer.toLowerCase() === ax1Intake.issuer) {
    submissions.push(...workspace.db.query<Submission, [number, string, string]>(`
      SELECT id, NULL AS projectId, master_uid AS masterUid, agent_name AS name, applicant, agent_id AS agentId,
        code_digest AS codeDigest, created_at AS createdAt, ? AS revision, ? AS assessmentVersion
      FROM external_agent_submission WHERE master_uid = ?
    `).all(ax1Intake.revision, ax1Intake.assessmentVersion, ax1Intake.uid));
    submissions.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  }
  return { projects, submissions };
}

async function externalTarget(certification: Certification) {
  if (!await certification.acceptsAx1Applications()) {
    throw new WorkspaceError(409, "intake_closed", "This assessment version is closed to applications");
  }
  return { kind: "external" as const, uid: ax1Intake.uid, template: ax1Intake.template, revision: ax1Intake.revision,
    assessmentVersion: ax1Intake.assessmentVersion };
}

export async function applicationTarget(workspace: Workspace, certification: Certification, uid: string) {
  if (!bytes32.test(uid)) invalid("Invalid Master Certificate UID");
  if (uid.toLowerCase() === ax1Intake.uid) return externalTarget(certification);
  return studioApplicationTarget(workspace, certification, uid);
}

function studioApplicationTarget(workspace: Workspace, certification: Certification, uid: string) {
  const target = workspace.db.query<{ projectId: string; digest: string; template: string }, [string]>(
    `SELECT m.project_id AS projectId, m.digest, p.template FROM master_issue m JOIN project p ON p.id = m.project_id
     WHERE m.uid = ? AND m.status = 'issued'`).get(uid.toLowerCase());
  if (!target) throw new WorkspaceError(404, "master_not_found", "Master Certificate not found in this Studio");
  const review = certification.projectReviews(target.projectId).find(r => r.digest === target.digest);
  if (review?.masterRecordState !== "valid" || review.accreditationState !== "valid")
    throw new WorkspaceError(409, "intake_closed", "This assessment version is closed to applications");
  return { kind: "studio" as const, ...target, revision: review.revision, uid: uid.toLowerCase(), assessmentVersion: null };
}

export function intakeCard(workspace: Workspace, applicant: string) {
  const row = workspace.db.query<{ agentId: string | null }, [string]>(
    "SELECT agent_id AS agentId FROM agent_card_intake WHERE applicant = ?").get(applicant);
  return { agentId: row?.agentId ?? null, pending: !!row && row.agentId === null };
}

export function cardClient(certification: Certification) {
  if (!certification.client) throw new WorkspaceError(503, "identity_unavailable", "ERC-8004 is not configured for this Studio");
  return certification.client;
}

function tokenIdFrom(value: unknown) {
  const id = string(value, "agentId", 150).trim();
  const prefix = baseAgentRegistry.toLowerCase() + ":";
  const tokenId = id.toLowerCase().startsWith(prefix) ? id.slice(prefix.length) : id;
  if (!/^(0|[1-9][0-9]{0,77})$/.test(tokenId) || BigInt(tokenId) >= 2n ** 256n) {
    invalid("Enter a Base ERC-8004 token number or its full Agent ID");
  }
  return tokenId;
}

export async function ownedAgent(certification: Certification, applicant: string, value: unknown) {
  const tokenId = tokenIdFrom(value);
  const agentId = `${baseAgentRegistry}:${tokenId}`;
  const identity = await cardClient(certification).agentIdentity(tokenId);
  if (identity.agentId.toLowerCase() !== agentId.toLowerCase()) {
    throw new WorkspaceError(502, "identity_unavailable", "The registry returned a different Agent ID");
  }
  if (identity.owner.toLowerCase() !== applicant.toLowerCase()) {
    throw new WorkspaceError(403, "card_owner_mismatch", "This ERC-8004 card belongs to a different wallet");
  }
  return { agentId };
}

export async function issueIntakeCard(workspace: Workspace, certification: Certification, applicant: string, data: Record<string, unknown>) {
  fields(data, "card", "deadline", "signature");
  const deadline = integer(data.deadline, "deadline", 1);
  const signed = string(data.signature, "signature", 132);
  if (!/^0x[0-9a-f]{130}$/i.test(signed)) invalid("Invalid wallet signature");
  let signature: ReturnType<typeof parseSignature>;
  try { signature = parseSignature(signed as Hex); } catch { return invalid("Invalid wallet signature"); }
  const client = cardClient(certification);
  const reserved = workspace.db.query("INSERT INTO agent_card_intake (applicant) VALUES (?) ON CONFLICT DO NOTHING").run(applicant);
  if (!reserved.changes) {
    const card = intakeCard(workspace, applicant);
    if (card.agentId) return ownedAgent(certification, applicant, card.agentId);
    throw new WorkspaceError(409, "card_pending", "Registration is still unconfirmed. If you have the Agent ID, use the existing card option.");
  }
  let agentId: string;
  try {
    agentId = await client.issueAgentCard(applicant, data.card, deadline, {
      r: signature.r, s: signature.s, v: signature.yParity === 0 ? 27 : 28,
    });
  } catch (error) {
    if (error instanceof WorkspaceError && ["invalid_request", "card_invalid", "invalid_signature", "card_exists"].includes(error.code)) {
      workspace.db.query("DELETE FROM agent_card_intake WHERE applicant = ? AND agent_id IS NULL").run(applicant);
    }
    throw error;
  }
  workspace.db.query("UPDATE agent_card_intake SET agent_id = ? WHERE applicant = ?").run(agentId, applicant);
  return ownedAgent(certification, applicant, agentId);
}

export async function submitAgent(workspace: Workspace, certification: Certification, uid: string, applicant: string, data: Record<string, unknown>) {
  fields(data, "name", "codeDigest", "agentId");
  const name = string(data.name, "name", 160).trim();
  const digest = string(data.codeDigest, "codeDigest", 66).toLowerCase();
  if (!bytes32.test(digest)) invalid("A 32-byte manifest digest is required");
  const opening = await applicationTarget(workspace, certification, uid);
  const { agentId } = await ownedAgent(certification, applicant, data.agentId);
  if (opening.kind === "external") {
    await externalTarget(certification);
    return workspace.db.transaction(() => {
      workspace.db.query(`INSERT INTO external_agent_submission (id, master_uid, applicant, agent_id, agent_name, code_digest, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (master_uid, applicant, agent_id, code_digest) DO NOTHING`)
        .run(crypto.randomUUID(), opening.uid, applicant, agentId, name, digest, new Date().toISOString());
      return workspace.db.query<{ id: string; createdAt: string; agentId: string }, [string, string, string, string]>(
        `SELECT id, created_at AS createdAt, agent_id AS agentId FROM external_agent_submission
        WHERE master_uid = ? AND applicant = ? AND agent_id = ? AND code_digest = ?`).get(opening.uid, applicant, agentId, digest)!;
    }).immediate();
  }
  return workspace.db.transaction(() => {
    const target = studioApplicationTarget(workspace, certification, uid);
    const receipt = workspace.db.query<{ id: string; createdAt: string; agentId: string | null }, [string, string, string, string, string, string]>(
      `SELECT id, created_at AS createdAt, agent_id AS agentId FROM agent_submission
      WHERE master_uid = ? AND applicant = ? AND code_digest = ? AND (agent_id = ? OR agent_name = ?)
      ORDER BY (agent_id IS ?) DESC LIMIT 1`).get(target.uid, applicant, digest, agentId, name, agentId);
    if (receipt) {
      if (receipt.agentId && receipt.agentId !== agentId) {
        throw new WorkspaceError(409, "application_identity_conflict", "An application with this name and manifest already uses another Agent ID");
      }
      if (!receipt.agentId) workspace.db.query("UPDATE agent_submission SET agent_id = ? WHERE id = ?").run(agentId, receipt.id);
      return { id: receipt.id, createdAt: receipt.createdAt, agentId };
    }
    const id = crypto.randomUUID(), createdAt = new Date().toISOString();
    workspace.db.query(`INSERT INTO agent_submission (id, project_id, package_digest, master_uid, applicant, agent_name, code_digest, created_at, agent_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, target.projectId, target.digest, target.uid, applicant, name, digest, createdAt, agentId);
    return { id, createdAt, agentId };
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
