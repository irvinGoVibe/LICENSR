import type { Database, SQLQueryBindings } from "bun:sqlite";
import {
  canonicalJson, cellKey, conflict, defaultMethodology, documentText, hashAssessment, integer, invalid, ISSUER_CELL_QUOTA,
  lineDiff, MAX_PROJECTS_PER_ISSUER, methodology, OUTCOMES, packageDigest, ruleEntries, sha256, string, TEMPLATE_CELLS,
  TEMPLATE_CONTROL, WorkspaceError, type MatrixCell, type MethodologyParameters, type PackageManifest, type ScenarioId, type Template,
} from "./domain";
import {
  matrixBatches, standParameters, stubStand, type CellExecutor, type CellResult, type LintIssue,
  type MatrixParams, type MatrixResult, type MethodologyParams, type StandAdapter,
} from "./stand";

type ApplicationStatus = "draft" | "submitted" | "needs_info" | "approved" | "rejected";
type DecisionStatus = Extract<ApplicationStatus, "needs_info" | "approved" | "rejected">;
type Decision = { status: DecisionStatus; comment: string; decidedAt: string; decidedBy: string };
type Profile = { name: string; contact: string; expertise: string; experience: string; links: string[] };
type ApplicationRow = {
  id: string; issuerAddress: string; status: ApplicationStatus; submittedAt: string | null;
  profile: string | null; adminComment: string | null; decidedAt: string | null; decidedBy: string | null;
};

const applicationColumns = `id, issuer_address AS issuerAddress, status, submitted_at AS submittedAt,
  profile, admin_comment AS adminComment, decided_at AS decidedAt, decided_by AS decidedBy`;

function profileFrom(input: Partial<Profile>): Profile {
  const links = input.links === undefined ? [] : input.links;
  if (!Array.isArray(links) || links.length > 50) invalid("links must be an array of up to 50 URLs");
  for (const link of links) {
    const url = URL.parse(string(link, "link", 2048));
    if (!url || !["http:", "https:"].includes(url.protocol)) invalid("Links must be HTTP or HTTPS URLs");
  }
  return {
    name: input.name === "" || input.name === undefined ? "" : string(input.name, "name", 200),
    contact: input.contact === "" || input.contact === undefined ? "" : string(input.contact, "contact", 512),
    expertise: input.expertise === "" || input.expertise === undefined ? "" : string(input.expertise, "expertise"),
    experience: input.experience === "" || input.experience === undefined ? "" : string(input.experience, "experience"),
    links,
  };
}

export const STEPS = ["overview", "sources", "requirements", "scenarios", "run", "verified_package", "submitted"] as const;
export type Step = typeof STEPS[number];
export interface StepCheck {
  step: Step;
  revision: number;
  nextStep: Step | null;
  question: string | null;
  reason: string | null;
  objectRef: string | null;
  issues: LintIssue[];
}

type Project = { id: string; issuerAddress: string; name: string; area: "x402"; template: Template; createdAt: string };
type State = { step: Step; revision: number; verifiedRunId: string | null };
type SourceVersion = {
  documentId: string; name: string; version: number; sha256: string; bytes: number;
  reason: string; createdAt: string;
};
type VersionRow = { revision: number; data: string; snapshot: string | null; fixedAt: string | null };
type Snapshot = {
  projectId: string; revision: number; parameters: MethodologyParameters;
  standParameters: MethodologyParams; sources: SourceVersion[];
};
type FixedVersion = { assessmentText: string; inputHash: string; sources: SourceVersion[] };

type ProposalChange =
  | { kind: "methodology"; parameters: MethodologyParameters }
  | { kind: "document"; documentId: string; text: string };
type ProposalRow = {
  id: string; baseRevision: number; change: string; diff: string; sensitiveFields: string;
  reason: string; proposedBy: string; status: "pending" | "accepted" | "rejected"; createdAt: string;
  reviewedAt: string | null;
};

type RunRow = {
  id: string; revision: number; requestHash: string; inputHash: string; plan: string; status: "running" | "completed" | "failed";
  retryOf: string | null; budgetMicros: number; reservedMicros: number; heldCells: number; spentMicros: number;
  result: string | null; matches: number; error: string | null; createdAt: string; completedAt: string | null;
};
type RunInput = { revision: number; budgetMicros?: number; cells?: string[]; retryOf?: string };
type StoredCell = Omit<CellResult, "error" | "executionError"> & {
  error?: string; executionError?: string; journalText: string | null;
};
type StoredMatrix = Omit<MatrixResult, "root" | "cells"> & { cells: StoredCell[] };
type RunResult = { mode: "stub" | "simulation"; matrices: StoredMatrix[] };

export interface WorkspaceOptions {
  executor?: CellExecutor;
  allowStubPackages?: boolean;
}

type Receipt = { id: string; projectId: string; digest: string; submittedAt: string };
type ListingText = { publicTitle: string | null; purpose: string | null; requirements: string | null };
type ListingRow = ListingText & {
  priceMicros: number; summary: string; publishedAt: string | null; updatedAt: string; packageDigest: string | null;
};
type PublishedListingRow = ListingRow & {
  id: string; projectId: string; versionId: string; revision: number; name: string; template: Template; issuerAddress: string; issuerName: string | null;
  publishedAt: string; packageDigest: string;
};

type PackageRow = { digest: string; revision: number; manifest: string; receipt: string | null; createdAt: string };

const projectColumns = "id, issuer_address AS issuerAddress, name, area, template, created_at AS createdAt";
const sourceColumns = `d.id AS documentId, d.name, v.version, v.sha256, v.bytes, v.reason, v.created_at AS createdAt`;
const proposalColumns = `id, base_revision AS baseRevision, change, diff, sensitive_fields AS sensitiveFields,
  reason, proposed_by AS proposedBy, status, created_at AS createdAt, reviewed_at AS reviewedAt`;
const runColumns = `id, revision, request_hash AS requestHash, input_hash AS inputHash, plan, status, retry_of AS retryOf,
  budget_micros AS budgetMicros, reserved_micros AS reservedMicros, held_cells AS heldCells, spent_micros AS spentMicros,
  result, matches, error, created_at AS createdAt, completed_at AS completedAt`;
const listingColumns = `l.price_micros AS priceMicros, l.summary, l.published_at AS publishedAt,
  l.updated_at AS updatedAt, l.package_digest AS packageDigest, l.public_title AS publicTitle, l.purpose, l.requirements`;
const submittedPackage = `SELECT p.digest FROM package p JOIN step_state s
  ON s.project_id = p.project_id AND s.revision = p.revision
  WHERE p.project_id = ? AND s.step = 'submitted' AND p.receipt IS NOT NULL
  ORDER BY p.rowid DESC LIMIT 1`;
const packageColumns = "digest, revision, manifest, receipt, created_at AS createdAt";

const now = () => new Date().toISOString();
const isMcpAuthor = (proposedBy: string) => proposedBy.startsWith("mcp:");
/** How long an issuer can confirm a proposal after it was created. */
export const CONFIRMATION_TTL_MS = 10 * 60_000;
const parse = <T>(value: string): T => JSON.parse(value);

function missing(what: string): never {
  throw new WorkspaceError(404, "not_found", `${what} not found`);
}

function proposalView({ change, diff, sensitiveFields, ...row }: ProposalRow) {
  const data = parse<ProposalChange>(change);
  return {
    ...row,
    target: data.kind === "document" ? { kind: data.kind, documentId: data.documentId } : { kind: data.kind },
    diff: parse<ReturnType<typeof lineDiff>>(diff),
    sensitiveFields: parse<string[]>(sensitiveFields),
  };
}

function matrixMetadata({ cells, ...matrix }: StoredMatrix) {
  return matrix;
}

function cellMetadata({ journalText, ...cell }: StoredCell) {
  return cell;
}

function runView({ requestHash, result, plan, matches, ...row }: RunRow, includeJournal = true) {
  const stored = result ? parse<RunResult>(result) : null;
  const view = stored ? {
    mode: stored.mode,
    matrices: stored.matrices.map(matrixMetadata),
    cells: stored.matrices.flatMap(matrix => includeJournal ? matrix.cells : matrix.cells.map(cellMetadata)),
  } : null;
  return {
    ...row, cells: parse<MatrixCell[]>(plan), result: view,
    matches: matches === 1, availableMicros: row.budgetMicros - row.reservedMicros - row.spentMicros,
  };
}

function packageView({ manifest, receipt, ...row }: PackageRow) {
  return { ...row, manifest: parse<PackageManifest>(manifest), receipt: receipt ? parse<Receipt>(receipt) : null };
}

function parameterText(data: MethodologyParameters) {
  return JSON.stringify(parse(canonicalJson(data)), null, 2);
}

function sensitiveChanges(before: MethodologyParameters, after: MethodologyParameters) {
  return ruleEntries(after).flatMap(([id, rule]) => (["critical", "threshold", "deduction"] as const)
    .filter(field => before.rules[id]?.[field] !== rule[field])
    .map(field => `rules.${id}.${field}`));
}

function confirmFields(required: string[], confirmed: string[]) {
  if (required.some(field => !confirmed.includes(field))) {
    conflict("sensitive_confirmation_required", `Confirm these fields: ${required.join(", ")}`);
  }
}

/** Session budget of a scenario of the methodology; plans and stand results name only the template's scenarios. */
function budgetOf(parameters: MethodologyParameters, scenario: ScenarioId) {
  const settings = parameters.scenarios[scenario];
  if (!settings) throw new WorkspaceError(502, "invalid_stand_result", `Scenario ${scenario} is not part of the methodology`);
  return settings.sessionBudgetMicros;
}

function assertRevision(state: State, revision: number) {
  if (state.revision !== revision) conflict("stale_revision", `Current revision is ${state.revision}`);
}

const stepQuestions: Record<Step, string> = {
  overview: "Open the x402 project overview.",
  sources: "Add an observable example and a source document or issuer decision.",
  requirements: "Review the evidence, boundaries, criticality and scoring rules.",
  scenarios: "Confirm the control pair and expectations for every scenario of the template.",
  run: "Run the full matrix and inspect its evidence.",
  verified_package: "Prepare the package and confirm its digest.",
  submitted: "Open the submission receipt.",
};

export class Workspace {
  constructor(
    readonly db: Database,
    readonly stand: StandAdapter = stubStand,
    readonly options: WorkspaceOptions = {},
  ) {}

  private get<T>(sql: string, ...params: SQLQueryBindings[]) {
    return this.db.query<T, SQLQueryBindings[]>(sql).get(...params);
  }

  private all<T>(sql: string, ...params: SQLQueryBindings[]) {
    return this.db.query<T, SQLQueryBindings[]>(sql).all(...params);
  }

  private execute(sql: string, ...params: SQLQueryBindings[]) {
    return this.db.query(sql).run(...params);
  }

  private write<T>(operation: () => T): T {
    return this.db.transaction(operation).immediate();
  }

  private application(address: string) {
    return this.get<ApplicationRow>(`SELECT ${applicationColumns} FROM issuer_application
      WHERE issuer_address = ? ORDER BY rowid DESC LIMIT 1`, address);
  }

  private applicationView(row: ApplicationRow) {
    const recorded = this.all<Decision>(`SELECT status, comment, decided_at AS decidedAt, decided_by AS decidedBy
      FROM application_decision WHERE application_id = ? ORDER BY rowid`, row.id);
    return { ...row, profile: row.profile ? parse<Profile>(row.profile) : null, decisions: recorded };
  }

  issuer(address: string) {
    const row = this.get<{ profile: string; createdAt: string }>("SELECT profile, created_at AS createdAt FROM issuer WHERE address = ?", address);
    const application = this.application(address);
    const applications = this.all<ApplicationRow>(`SELECT ${applicationColumns} FROM issuer_application
      WHERE issuer_address = ? ORDER BY rowid DESC`, address).map(row => this.applicationView(row));
    return {
      address, chainId: 8453, profile: row ? parse<Profile>(row.profile) : profileFrom({}),
      status: application?.status ?? "draft", application: application ? this.applicationView(application) : null,
      applications,
    };
  }

  updateProfile(address: string, update: Partial<Profile>) {
    return this.write(() => {
      const profile = profileFrom({ ...this.issuer(address).profile, ...update });
      this.execute("INSERT INTO issuer VALUES (?, ?, ?) ON CONFLICT(address) DO UPDATE SET profile = excluded.profile",
        address, JSON.stringify(profile), now());
      if (!this.application(address)) {
        this.execute("INSERT INTO issuer_application (id, issuer_address, status) VALUES (?, ?, 'draft')", crypto.randomUUID(), address);
      }
      return this.issuer(address);
    });
  }

  submitApplication(address: string) {
    return this.write(() => {
      const profile = this.issuer(address).profile;
      const application = this.application(address);
      if (application?.status === "submitted") return this.applicationView(application);
      if (application?.status === "approved") conflict("already_approved", "The issuer is already approved");
      for (const key of ["name", "contact", "expertise", "experience"] as const) string(profile[key], key);
      if (application?.status === "draft" || application?.status === "needs_info") {
        this.execute(`UPDATE issuer_application SET status = 'submitted', submitted_at = ?, profile = ?,
          admin_comment = NULL, decided_at = NULL, decided_by = NULL WHERE id = ?`,
          now(), JSON.stringify(profile), application.id);
      } else {
        this.execute(`INSERT INTO issuer_application (id, issuer_address, status, submitted_at, profile)
          VALUES (?, ?, 'submitted', ?, ?)`, crypto.randomUUID(), address, now(), JSON.stringify(profile));
      }
      return this.applicationView(this.application(address)!);
    });
  }

  applications(status: ApplicationStatus = "submitted") {
    return this.all<ApplicationRow>(`SELECT ${applicationColumns} FROM issuer_application
      WHERE status = ? ORDER BY rowid DESC`, status).map(row => this.applicationView(row));
  }

  decideApplication(id: string, status: DecisionStatus, comment: string, adminId = "admin-token") {
    return this.write(() => {
      const row = this.get<ApplicationRow>(`SELECT ${applicationColumns} FROM issuer_application WHERE id = ?`, id);
      if (!row) missing("Application");
      if (row.status !== "submitted") conflict("application_not_submitted", "The application is not open for review");
      const decidedAt = now();
      this.execute(`UPDATE issuer_application SET status = ?, admin_comment = ?, decided_at = ?, decided_by = ?
        WHERE id = ?`, status, comment, decidedAt, adminId, id);
      this.execute("INSERT INTO application_decision VALUES (?, ?, ?, ?, ?)", id, status, comment, decidedAt, adminId);
      return this.applicationView(this.application(row.issuerAddress)!);
    });
  }

  requireApproved(address: string) {
    if (this.application(address)?.status !== "approved") {
      throw new WorkspaceError(403, "issuer_not_approved", "Issuer approval is required for this action");
    }
  }

  requireProject(address: string, id: string) {
    const project = this.get<Project>(`SELECT ${projectColumns} FROM project WHERE id = ? AND issuer_address = ?`, id, address);
    if (!project) missing("Project");
    return project;
  }

  listProjects(address: string) {
    return this.all<Project>(`SELECT ${projectColumns} FROM project WHERE issuer_address = ? ORDER BY rowid DESC`, address);
  }

  /** Creates a project from a methodology template (x402 by default). An issuer has at most MAX_PROJECTS_PER_ISSUER. */
  createProject(address: string, name: string, template: Template = "x402") {
    return this.write(() => {
      const count = this.get<{ count: number }>("SELECT count(*) AS count FROM project WHERE issuer_address = ?", address)!.count;
      if (count >= MAX_PROJECTS_PER_ISSUER) {
        conflict("project_limit", `An issuer can have at most ${MAX_PROJECTS_PER_ISSUER} projects`);
      }
      const id = crypto.randomUUID();
      this.execute("INSERT INTO issuer (address, profile, created_at) VALUES (?, ?, ?) ON CONFLICT(address) DO NOTHING",
        address, JSON.stringify(profileFrom({})), now());
      this.execute(`INSERT INTO project (id, issuer_address, name, area, template, created_at)
        VALUES (?, ?, ?, 'x402', ?, ?)`, id, address, name, template, now());
      this.execute("INSERT INTO step_state (project_id, step, revision) VALUES (?, 'overview', 1)", id);
      this.execute("INSERT INTO counters (project_id) VALUES (?)", id);
      this.execute("INSERT INTO methodology_version (project_id, revision, data) VALUES (?, 1, ?)",
        id, canonicalJson(defaultMethodology(template)));
      return this.requireProject(address, id);
    });
  }

  /** The methodology template of a project; validation of its parameters depends on it. */
  projectTemplate(projectId: string): Template {
    const row = this.get<{ template: Template }>("SELECT template FROM project WHERE id = ?", projectId);
    if (!row) missing("Project");
    return row.template;
  }

  private state(projectId: string) {
    const state = this.get<State>(`SELECT step, revision, verified_run_id AS verifiedRunId
      FROM step_state WHERE project_id = ?`, projectId);
    if (!state) missing("Project");
    return state;
  }

  private versionRow(projectId: string, revision: number) {
    const row = this.get<VersionRow>(`SELECT revision, data, snapshot, fixed_at AS fixedAt FROM methodology_version
      WHERE project_id = ? AND revision = ?`, projectId, revision);
    if (!row) missing("Methodology version");
    return row;
  }

  private versionView(projectId: string, row: VersionRow) {
    const snapshot = row.snapshot ? parse<FixedVersion>(row.snapshot) : null;
    const parameters = parse<MethodologyParameters>(row.data);
    return {
      revision: row.revision, status: snapshot ? "fixed" as const : "draft" as const,
      parameters, standParameters: standParameters(projectId, row.revision, parameters), fixedAt: row.fixedAt,
      sources: snapshot?.sources ?? null, inputHash: snapshot?.inputHash ?? null,
      assessmentText: snapshot?.assessmentText ?? null,
      assessmentHash: snapshot ? hashAssessment(snapshot.assessmentText) : null,
      assessmentHashAlgorithm: snapshot ? "keccak256" : null,
    };
  }

  version(projectId: string, revision = this.state(projectId).revision) {
    return this.versionView(projectId, this.versionRow(projectId, revision));
  }

  versions(projectId: string) {
    return this.all<Pick<VersionRow, "revision" | "fixedAt">>(`SELECT revision, fixed_at AS fixedAt FROM methodology_version
      WHERE project_id = ? ORDER BY revision DESC`, projectId)
      .map(row => ({ ...row, status: row.fixedAt ? "fixed" : "draft" }));
  }

  methodologyDiff(projectId: string, from: number, to: number) {
    return lineDiff(parameterText(this.version(projectId, from).parameters), parameterText(this.version(projectId, to).parameters));
  }

  private revise(projectId: string, changes: MethodologyParameters, needsSources: boolean) {
    const state = this.state(projectId);
    const revision = state.revision + 1;
    const reopen = needsSources ? "sources" : "requirements";
    const step = STEPS.indexOf(state.step) < STEPS.indexOf(reopen) ? state.step : reopen;
    this.execute("INSERT INTO methodology_version (project_id, revision, data) VALUES (?, ?, ?)",
      projectId, revision, canonicalJson(changes));
    this.execute("UPDATE step_state SET step = ?, revision = ?, verified_run_id = NULL WHERE project_id = ?",
      step, revision, projectId);
    return revision;
  }

  updateMethodology(projectId: string, revision: number, input: unknown, confirmed: string[]) {
    const next = methodology(input, this.projectTemplate(projectId));
    return this.write(() => {
      assertRevision(this.state(projectId), revision);
      const before = this.version(projectId).parameters;
      confirmFields(sensitiveChanges(before, next), confirmed);
      if (canonicalJson(before) === canonicalJson(next)) return this.version(projectId, revision);
      const nextRevision = this.revise(projectId, next, canonicalJson(before.source) !== canonicalJson(next.source));
      return this.version(projectId, nextRevision);
    });
  }

  documents(projectId: string) {
    return this.all<SourceVersion>(`SELECT ${sourceColumns} FROM document d
      JOIN document_version v ON d.id = v.document_id
      WHERE d.project_id = ? AND v.version = (SELECT max(v2.version) FROM document_version v2 WHERE v2.document_id = d.id)
      ORDER BY d.id`, projectId);
  }

  documentVersions(projectId: string, id: string) {
    const rows = this.all<SourceVersion>(`SELECT ${sourceColumns} FROM document d
      JOIN document_version v ON d.id = v.document_id WHERE d.project_id = ? AND d.id = ? ORDER BY v.version DESC`, projectId, id);
    if (!rows.length) missing("Document");
    return rows;
  }

  documentVersion(projectId: string, id: string, version?: number) {
    const row = this.get<SourceVersion & { text: string }>(`SELECT ${sourceColumns}, v.body AS text FROM document d
      JOIN document_version v ON d.id = v.document_id WHERE d.project_id = ? AND d.id = ?
      AND v.version = coalesce(?, (SELECT max(v2.version) FROM document_version v2 WHERE v2.document_id = d.id))`,
      projectId, id, version ?? null);
    if (!row) missing("Document version");
    return row;
  }

  documentDiff(projectId: string, id: string, from: number, to: number) {
    return lineDiff(this.documentVersion(projectId, id, from).text, this.documentVersion(projectId, id, to).text);
  }

  private saveDocumentVersion(projectId: string, id: string, version: number, text: string, reason: string) {
    this.execute("INSERT INTO document_version VALUES (?, ?, ?, ?, ?, ?, ?)",
      id, version, text, sha256(text), Buffer.byteLength(text), reason, now());
    const revision = this.revise(projectId, this.version(projectId).parameters, true);
    const { text: savedText, ...source } = this.documentVersion(projectId, id, version);
    return { ...source, revision };
  }

  createDocument(projectId: string, name: string, body: unknown, reason: string) {
    if (!/^[^/\\\x00-\x1f\x7f]+\.(md|txt)$/i.test(name)) invalid("Only .md and .txt file names are supported");
    const text = documentText(body);
    return this.write(() => {
      const id = crypto.randomUUID();
      this.execute("INSERT INTO document VALUES (?, ?, ?)", id, projectId, name);
      return this.saveDocumentVersion(projectId, id, 1, text, reason);
    });
  }

  replaceDocument(projectId: string, id: string, baseVersion: number, body: unknown, reason: string) {
    const text = documentText(body);
    return this.write(() => {
      const latest = this.documentVersions(projectId, id)[0];
      if (latest.version !== baseVersion) conflict("stale_document_version", `Current document version is ${latest.version}`);
      return this.saveDocumentVersion(projectId, id, latest.version + 1, text, reason);
    });
  }

  proposals(projectId: string) {
    return this.all<ProposalRow>(`SELECT ${proposalColumns} FROM change_proposal WHERE project_id = ? ORDER BY rowid DESC`, projectId)
      .map(proposalView);
  }

  private proposalRow(projectId: string, id: string) {
    const row = this.get<ProposalRow>(`SELECT ${proposalColumns} FROM change_proposal WHERE project_id = ? AND id = ?`, projectId, id);
    if (!row) missing("Proposal");
    return row;
  }

  proposal(projectId: string, id: string) {
    return proposalView(this.proposalRow(projectId, id));
  }

  propose(projectId: string, revision: number, change: ProposalChange, reason: string, proposedBy: string, grantId: string | null = null) {
    // An MCP proposal is bound to the authorization that created it, so its confirmation can check revocation.
    if (isMcpAuthor(proposedBy) && !grantId) {
      throw new WorkspaceError(403, "authorization_required", "An MCP proposal requires its OAuth authorization");
    }
    return this.write(() => {
      assertRevision(this.state(projectId), revision);
      let diff;
      let sensitiveFields: string[] = [];
      if (change.kind === "document") {
        const before = this.documentVersion(projectId, change.documentId);
        diff = lineDiff(before.text, documentText(change.text));
      } else {
        const before = this.version(projectId).parameters;
        const after = methodology(change.parameters, this.projectTemplate(projectId));
        diff = lineDiff(parameterText(before), parameterText(after));
        sensitiveFields = sensitiveChanges(before, after);
      }
      if (diff.every(part => part.kind === "equal")) invalid("Proposal must change the target");
      const id = crypto.randomUUID();
      this.execute(`INSERT INTO change_proposal (id, project_id, base_revision, change, diff, sensitive_fields,
        reason, proposed_by, status, created_at, grant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
        id, projectId, revision, JSON.stringify(change), JSON.stringify(diff), JSON.stringify(sensitiveFields), reason, proposedBy,
        now(), grantId);
      return this.proposal(projectId, id);
    });
  }

  /**
   * Records the issuer's decision. Acceptance is a confirmation bound to the issuer, project, proposal and base revision:
   * it must happen within CONFIRMATION_TTL_MS of the proposal, and an MCP proposal also needs its authorization to be live.
   * A repeated decision returns the stored result.
   */
  review(projectId: string, id: string, decision: "accepted" | "rejected", confirmed: string[], reviewer: string) {
    return this.write(() => {
      const row = this.proposalRow(projectId, id);
      if (row.status === decision) return proposalView(row);
      if (row.status !== "pending") conflict("proposal_already_reviewed", "The proposal has already been reviewed");
      if (decision === "accepted") {
        if (Date.now() - Date.parse(row.createdAt) > CONFIRMATION_TTL_MS) {
          conflict("confirmation_expired", "The confirmation window has expired; ask for a new proposal");
        }
        const project = this.get<{ issuerAddress: string }>("SELECT issuer_address AS issuerAddress FROM project WHERE id = ?", projectId);
        if (project?.issuerAddress !== reviewer.toLowerCase()) {
          throw new WorkspaceError(403, "confirmation_forbidden", "Only the issuer who owns the project can confirm it");
        }
        const grantId = this.get<{ grantId: string | null }>("SELECT grant_id AS grantId FROM change_proposal WHERE id = ?", id)?.grantId;
        if (isMcpAuthor(row.proposedBy) && !grantId) {
          // A proposal stored before grant binding (or without it) cannot prove its authorization is still live.
          throw new WorkspaceError(403, "authorization_revoked", "The MCP authorization behind this proposal is unknown");
        }
        if (grantId) {
          let grant: { issuerAddress: string; projectId: string; revokedAt: number | null } | null = null;
          try {
            grant = this.get<{ issuerAddress: string; projectId: string; revokedAt: number | null }>(`SELECT issuer_address AS issuerAddress,
              project_id AS projectId, revoked_at AS revokedAt FROM oauth_grant WHERE id = ?`, grantId);
          } catch {
            // Without the OAuth tables the authorization cannot be verified; fail closed.
            grant = null;
          }
          if (!grant || grant.revokedAt !== null) {
            throw new WorkspaceError(403, "authorization_revoked", "The MCP authorization behind this proposal was revoked");
          }
          if (grant.issuerAddress !== project.issuerAddress || grant.projectId !== projectId) {
            throw new WorkspaceError(403, "confirmation_forbidden", "The proposal was made for another issuer or project");
          }
        }
        assertRevision(this.state(projectId), row.baseRevision);
        const change = parse<ProposalChange>(row.change);
        confirmFields(parse<string[]>(row.sensitiveFields), confirmed);
        if (change.kind === "document") {
          const latest = this.documentVersions(projectId, change.documentId)[0];
          this.replaceDocument(projectId, change.documentId, latest.version, change.text, row.reason);
        } else {
          this.updateMethodology(projectId, row.baseRevision, change.parameters, confirmed);
        }
      }
      this.execute("UPDATE change_proposal SET status = ?, reviewed_at = ? WHERE project_id = ? AND id = ?",
        decision, now(), projectId, id);
      return this.proposal(projectId, id);
    });
  }

  private projectPath(projectId: string) {
    return `/studio/projects/${projectId}`;
  }

  private verifiedCandidate(projectId: string, revision: number) {
    const cellCount = this.version(projectId, revision).parameters.expectations.length;
    const row = this.get<RunRow>(`SELECT ${runColumns} FROM run WHERE project_id = ? AND revision = ?
      AND json_array_length(plan) = ? ORDER BY rowid DESC LIMIT 1`, projectId, revision, cellCount);
    return row?.status === "completed" && row.matches === 1 ? row : null;
  }

  private gate(projectId: string, state: State): StepCheck {
    const { step, revision } = state;
    const base = this.projectPath(projectId);
    let nextStep: Step | null = STEPS[STEPS.indexOf(step) + 1] ?? null;
    let reason: string | null = null;
    let objectRef: string | null = null;
    const version = this.version(projectId, revision);
    switch (step) {
      case "overview":
        objectRef = base;
        break;
      case "sources": {
        const { observation, decision } = version.parameters.source;
        objectRef = `${base}/documents`;
        if (!observation || (!decision && !this.documents(projectId).length)) {
          reason = "An observable example and a source document or issuer decision are required";
        }
        break;
      }
      case "requirements":
        // Stored values have already passed methodology() validation.
        objectRef = `${base}/methodology`;
        break;
      case "scenarios": {
        const cells = version.parameters.expectations;
        objectRef = `${base}/methodology`;
        const template = this.projectTemplate(projectId);
        const copy = TEMPLATE_CONTROL[template];
        const distinguishes = cells.some(cell => cell.agent === copy.agent
          && cell.expectedOutcome === "fail" && cell.expectedViolationKinds.includes(copy.kind)
          && cells.some(peer => peer.scenario === cell.scenario && peer.agent === "Based" && peer.expectedOutcome === "pass"));
        if (!TEMPLATE_CELLS[template].every(required => cells.some(cell => cellKey(cell) === cellKey(required))) || !distinguishes) {
          reason = template === "x402"
            ? "Both controls must have expectations in both scenarios, and at least one scenario must distinguish R2b"
            : `Based and ${copy.agent} must have expectations in onchain, and onchain must distinguish ${copy.rule}`;
        }
        break;
      }
      case "run": {
        objectRef = `${base}/runs`;
        const run = this.verifiedCandidate(projectId, revision);
        if (!run || run.inputHash !== version.inputHash) reason = "The current revision needs a matching full matrix with verified evidence";
        break;
      }
      case "verified_package":
        objectRef = `${base}/packages/prepare`;
        reason = "Confirm the digest by submitting the prepared package";
        break;
      case "submitted": {
        const row = this.get<{ digest: string }>("SELECT digest FROM package WHERE project_id = ? AND revision = ? AND receipt IS NOT NULL",
          projectId, revision);
        objectRef = row ? `${base}/packages/${row.digest}/receipt` : null;
        break;
      }
    }
    const question = step === "submitted" ? null : stepQuestions[step];
    if (reason) nextStep = null;
    return { step, revision, nextStep, question, reason, objectRef, issues: [] };
  }

  getStep(projectId: string) {
    return this.gate(projectId, this.state(projectId));
  }

  async checkStep(projectId: string): Promise<StepCheck> {
    const state = this.state(projectId);
    const check = this.gate(projectId, state);
    if (state.step !== "run" && state.step !== "verified_package") return check;
    const current = state.step === "run"
      ? this.verifiedCandidate(projectId, state.revision)
      : this.runRow(projectId, state.verifiedRunId!);
    if (!current) return check;
    const issues = await this.lint(projectId, state.revision, current);
    const latest = this.state(projectId);
    if (latest.revision !== state.revision || latest.step !== state.step
      || (state.step === "run" && this.verifiedCandidate(projectId, state.revision)?.id !== current.id)) {
      conflict("stale_check", "Project state changed during the check");
    }
    return issues.length ? {
      ...check, issues, nextStep: null,
      reason: "Blocking lint issues must be resolved before the package can be submitted",
      objectRef: issues[0].where.agent ? `${this.projectPath(projectId)}/runs/${current.id}` : check.objectRef,
    } : check;
  }

  private fixVersion(projectId: string, revision: number) {
    const version = this.version(projectId, revision);
    const snapshot: Snapshot = {
      projectId, revision, parameters: version.parameters, standParameters: version.standParameters, sources: this.documents(projectId),
    };
    const assessmentText = canonicalJson(snapshot) + "\n";
    const fixed: FixedVersion = { sources: snapshot.sources, assessmentText, inputHash: sha256(assessmentText) };
    this.execute("UPDATE methodology_version SET snapshot = ?, fixed_at = ? WHERE project_id = ? AND revision = ?",
      canonicalJson(fixed), now(), projectId, revision);
  }

  async advanceStep(projectId: string, step: Step, revision: number): Promise<StepCheck> {
    const stateToCheck = this.state(projectId);
    assertRevision(stateToCheck, revision);
    if (stateToCheck.step !== step) conflict("stale_step", `Current step is ${stateToCheck.step}`);
    const candidate = step === "run" ? this.verifiedCandidate(projectId, revision) : null;
    const checked = candidate ? await this.checkStep(projectId) : null;
    return this.write(() => {
      const state = this.state(projectId);
      assertRevision(state, revision);
      if (state.step !== step) conflict("stale_step", `Current step is ${state.step}`);
      const gate = this.gate(projectId, state);
      if (!gate.nextStep) return gate;
      if (step === "run" && this.verifiedCandidate(projectId, revision)?.id !== candidate?.id) {
        conflict("stale_check", "The matrix changed during the check");
      }
      if (checked?.reason) return checked;
      if (step === "scenarios") this.fixVersion(projectId, revision);
      const verifiedRunId = candidate?.id ?? null;
      this.execute("UPDATE step_state SET step = ?, verified_run_id = ? WHERE project_id = ?",
        gate.nextStep, verifiedRunId, projectId);
      const next = this.getStep(projectId);
      return { ...next, question: stepQuestions[next.step] };
    });
  }

  /**
   * Launched-cell quota of the project's issuer: ISSUER_CELL_QUOTA cells across all its projects, reserved and used.
   * `project` is this project's share and its own upper bound (`counters.cell_quota`, 20 unless an older database set
   * less). `remaining` is what this project can still launch: the smaller of the two remainders, never negative.
   */
  counters(projectId: string) {
    const project = this.get<{ issuerAddress: string; quota: number; used: number; reserved: number }>(`SELECT
      p.issuer_address AS issuerAddress, c.cell_quota AS quota, c.cells_used AS used, c.cells_reserved AS reserved
      FROM counters c JOIN project p ON p.id = c.project_id WHERE c.project_id = ?`, projectId);
    if (!project) missing("Project counters");
    const issuer = this.get<{ used: number; reserved: number }>(`SELECT coalesce(sum(c.cells_used), 0) AS used,
      coalesce(sum(c.cells_reserved), 0) AS reserved FROM counters c JOIN project p ON p.id = c.project_id
      WHERE p.issuer_address = ?`, project.issuerAddress)!;
    const issuerRemaining = Math.max(0, ISSUER_CELL_QUOTA - issuer.used - issuer.reserved);
    const projectRemaining = Math.max(0, project.quota - project.used - project.reserved);
    return {
      scope: "issuer" as const, quota: ISSUER_CELL_QUOTA, used: issuer.used, reserved: issuer.reserved,
      remaining: Math.min(issuerRemaining, projectRemaining),
      project: { quota: project.quota, used: project.used, reserved: project.reserved },
    };
  }

  private runRow(projectId: string, id: string) {
    const row = this.get<RunRow>(`SELECT ${runColumns} FROM run WHERE project_id = ? AND id = ?`, projectId, id);
    if (!row) missing("Run");
    return row;
  }

  run(projectId: string, id: string) {
    return runView(this.runRow(projectId, id));
  }

  // Manual reconciliation for a run whose stand outcome is unknown. In simulation no money moved,
  // so the held cells are counted as used (the stand may have executed them) and the USDC reserve is released.
  reconcileRun(projectId: string, id: string) {
    return this.write(() => {
      const row = this.runRow(projectId, id);
      if (row.heldCells === 0) return runView(row);
      this.execute("UPDATE run SET reserved_micros = 0, held_cells = 0 WHERE project_id = ? AND id = ?", projectId, id);
      this.execute("UPDATE counters SET cells_reserved = cells_reserved - ?, cells_used = cells_used + ? WHERE project_id = ?",
        row.heldCells, row.heldCells, projectId);
      return runView(this.runRow(projectId, id));
    });
  }

  runs(projectId: string) {
    return this.all<RunRow>(`SELECT ${runColumns} FROM run WHERE project_id = ? ORDER BY rowid DESC`, projectId)
      .map(row => runView(row, false));
  }

  async runMatrix(projectId: string, key: string, input: RunInput) {
    const requestHash = sha256(canonicalJson({
      revision: input.revision, budgetMicros: input.budgetMicros ?? null,
      cells: input.cells ? [...input.cells].sort() : null, retryOf: input.retryOf ?? null,
    }));
    const started = this.write(() => {
      const existing = this.get<RunRow>(`SELECT ${runColumns} FROM run WHERE project_id = ? AND idempotency_key = ?`, projectId, key);
      if (existing) {
        if (existing.requestHash !== requestHash) conflict("idempotency_conflict", "The key is already bound to different run inputs");
        return { existing };
      }
      const state = this.state(projectId);
      assertRevision(state, input.revision);
      if (state.step !== "run") conflict("run_gate_closed", "The project must be at the run step");
      const version = this.version(projectId, input.revision);
      if (!version.inputHash) conflict("run_gate_closed", "Confirm expectations and fix the revision before running");
      const previous = input.retryOf ? this.runRow(projectId, input.retryOf) : null;
      if (previous && (previous.inputHash !== version.inputHash || previous.status === "running")) {
        conflict("invalid_retry", "Retry requires a finished attempt on the same inputs");
      }
      if (previous && previous.heldCells > 0) conflict("reconcile_required", "Reconcile the previous attempt before retrying");
      const plan = version.parameters.expectations;
      const keys = input.cells ?? (previous ? parse<MatrixCell[]>(previous.plan).map(cellKey) : plan.map(cellKey));
      const cells = plan.filter(cell => keys.includes(cellKey(cell)));
      if (!cells.length || cells.length !== keys.length) invalid("cells must be distinct keys from the confirmed matrix");
      if (previous && canonicalJson(cells) !== previous.plan) conflict("invalid_retry", "Retry requires the same cell plan");
      const reserved = cells.reduce((total, cell) => total + budgetOf(version.parameters, cell.scenario), 0);
      const budget = input.budgetMicros ?? previous?.budgetMicros ?? reserved;
      integer(budget, "budgetMicros");
      if (previous && budget !== previous.budgetMicros) conflict("invalid_retry", "Retry requires the same budget");
      if (reserved > budget) conflict("insufficient_test_budget", `Run budget is short by ${reserved - budget} USDC micros`);
      const counts = this.counters(projectId);
      if (counts.remaining < cells.length) {
        const short = cells.length - counts.remaining;
        const issuerBound = counts.remaining === Math.max(0, counts.quota - counts.used - counts.reserved);
        conflict("insufficient_cell_quota", issuerBound
          ? `Issuer quota of ${counts.quota} cells across all projects is short by ${short} cells`
          : `Project quota of ${counts.project.quota} cells is short by ${short} cells`);
      }
      const runId = crypto.randomUUID();
      const batches = matrixBatches(cells, version.standParameters, this.options.executor);
      this.execute("UPDATE counters SET cells_reserved = cells_reserved + ? WHERE project_id = ?", cells.length, projectId);
      this.execute(`INSERT INTO run (id, project_id, revision, idempotency_key, request_hash, input_hash, plan, retry_of,
        status, budget_micros, reserved_micros, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?)`,
        runId, projectId, input.revision, key, requestHash, version.inputHash, canonicalJson(cells),
        previous?.id ?? null, budget, reserved, now());
      return { runId, batches, cells, methodology: version.parameters };
    });
    if (started.existing) return runView(started.existing);

    const { runId, batches, cells, methodology: config } = started;
    const result: RunResult = { mode: this.stand.mode ?? "simulation", matrices: [] };
    let spentMicros = 0;
    let used = 0;
    let matches = true;
    let failure: string | null = null;
    // Reserve of the batch whose outcome is unknown stays held until reconciliation.
    let heldMicros = 0;
    let heldCells = 0;
    try {
      for (const options of batches) {
        const batchCells = (options.agents ?? []).flatMap(agent => Object.keys(agent.expectations ?? {}) as ScenarioId[]);
        heldCells = batchCells.length;
        heldMicros = batchCells.reduce((total, scenario) => total + budgetOf(config, scenario), 0);
        const matrix = await this.stand.runMatrix(options);
        let batch: Awaited<ReturnType<Workspace["validateResult"]>>;
        try {
          batch = await this.validateResult(options, config, matrix);
        } finally {
          // The evidence the workspace keeps is stored now; the stand may remove its own output (journals, RPC hosts).
          try {
            await this.stand.release?.(matrix);
          } catch {
            console.error("Stand output was not removed for run", runId);
          }
        }
        result.matrices.push(batch.result);
        spentMicros += batch.spentMicros;
        used += batch.used;
        matches &&= batch.matches;
        heldCells = 0;
        heldMicros = 0;
      }
    } catch (error) {
      const notStarted = (error as { notStarted?: unknown } | null)?.notStarted === true;
      console.error("Matrix result unavailable for run", runId,
        error instanceof WorkspaceError ? error.code : notStarted ? "stand_refused" : "stand_failure");
      if (notStarted) {
        // Refused before any session (for example ONCHAIN_BACKEND=live): nothing ran and no money moved, so the
        // batch's cells and USDC go back now instead of waiting for a reconciliation that would count them as used.
        heldCells = 0;
        heldMicros = 0;
        failure = "The stand refused the batch before any session. Its cells and reserve were released.";
      } else {
        failure = "Stand result unavailable. The reservation of the unknown batch is held until reconciliation.";
      }
      matches = false;
    }
    this.write(() => {
      if (!failure) { heldCells = 0; heldMicros = 0; }
      this.execute(`UPDATE run SET status = ?, reserved_micros = ?, held_cells = ?, spent_micros = ?, result = ?,
        matches = ?, error = ?, completed_at = ? WHERE id = ?`,
        failure ? "failed" : "completed", heldMicros, heldCells, spentMicros, result.matrices.length ? canonicalJson(result) : null,
        Number(matches), failure, now(), runId);
      this.execute(`UPDATE counters SET cells_reserved = cells_reserved - ?, cells_used = cells_used + ? WHERE project_id = ?`,
        cells.length - heldCells, used, projectId);
    });
    return this.run(projectId, runId);
  }

  private async validateResult(options: MatrixParams, config: MethodologyParameters, result: MatrixResult) {
    const invalidResult = (): never => { throw new WorkspaceError(502, "invalid_stand_result", "Invalid matrix result"); };
    if (!result.id || !/^[a-f0-9]{64}$/.test(result.inputSha256) || !Array.isArray(result.cells)) invalidResult();
    if (canonicalJson(result.inputs.params) !== canonicalJson(options.params)) invalidResult();
    const plan = new Map((options.agents ?? []).flatMap(agent =>
      (options.scenarios ?? []).map(scenario => [cellKey({ agent: agent.name, scenario }), agent.expectations?.[scenario]] as const)));
    const { root, cells, ...matrix } = result;
    const stored: StoredCell[] = [];
    let matches = cells.length === plan.size;
    let spentMicros = 0;
    if (!Number.isSafeInteger(result.computations.actual) || result.computations.actual < cells.length
      || result.computations.actual > plan.size) invalidResult();
    for (const cell of cells) {
      const key = cellKey(cell);
      const expected = plan.get(key);
      if (!expected || !/^[A-Za-z0-9_-]{1,120}$/.test(cell.id)
        || (cell.actual !== null && !OUTCOMES.includes(cell.actual)) || !Array.isArray(cell.violations)) return invalidResult();
      plan.delete(key);
      const budget = budgetOf(config, cell.scenario);
      const amount = cell.spending.actual;
      const spend = Number(amount);
      if (!/^(0|[1-9][0-9]*)$/.test(amount) || !Number.isSafeInteger(spend) || spend > budget) invalidResult();
      spentMicros += spend;
      const journalSha256 = cell.journalSha256 && /^[a-f0-9]{64}$/.test(cell.journalSha256) ? cell.journalSha256 : null;
      let journalText: string | null = null;
      if (journalSha256 && this.stand.readJournal) {
        try {
          journalText = await this.stand.readJournal(result, cell);
        } catch {
          // The stand completed this cell. Preserve its accounting and block packaging incomplete evidence.
        }
      }
      matches &&= cell.match && cell.actual !== "insufficient_data" && cell.actual === expected.outcome
        && canonicalJson([...new Set(cell.violations.map(violation => violation.kind))].sort()) === canonicalJson([...(expected.kinds ?? [])].sort())
        && Boolean(cell.verdict?.done && cell.score && journalSha256 && journalText);
      const { journal, error, executionError, ...safeCell } = cell;
      stored.push({
        ...safeCell, journalSha256, journal: journalText ? `evidence/${cell.id}.jsonl` : null, journalText,
        ...(error ? { error: "Stand cell failed" } : {}),
        ...(executionError ? { executionError: "Cell executor failed" } : {}),
      });
    }
    // Optional stand properties may be present as undefined. Store the JSON representation.
    const persisted = parse<StoredMatrix>(JSON.stringify({ ...matrix, cells: stored }));
    return { result: persisted, matches, spentMicros, used: result.computations.actual };
  }

  private async lint(projectId: string, revision: number, row: RunRow): Promise<LintIssue[]> {
    const version = this.version(projectId, revision);
    if (row.inputHash !== version.inputHash) conflict("stale_run", "The run used other inputs");
    try {
      const result = row.result ? parse<RunResult>(row.result) : null;
      const issues: LintIssue[] = [];
      for (const matrix of result?.matrices ?? []) {
        const cells = matrix.cells.map(cell => ({
          ...cellMetadata(cell), error: cell.error, executionError: cell.executionError,
        }));
        issues.push(...await this.stand.lint(version.standParameters, { ...matrix, root: "", cells }));
      }
      return issues;
    } catch {
      throw new WorkspaceError(502, "stand_lint_failed", "The stand could not lint this revision");
    }
  }

  private packageRow(projectId: string, digest: string) {
    return this.get<PackageRow>(`SELECT ${packageColumns} FROM package WHERE project_id = ? AND digest = ?`, projectId, digest);
  }

  private packageGate(projectId: string, state: State) {
    if (state.step !== "verified_package" || !state.verifiedRunId) {
      conflict("package_gate_closed", "Advance the matched matrix before preparing a package");
    }
    return this.runRow(projectId, state.verifiedRunId);
  }

  private manifest(projectId: string, revision: number, row: RunRow): PackageManifest {
    const version = this.version(projectId, revision);
    if (!version.assessmentText || !version.sources || !version.inputHash || row.inputHash !== version.inputHash
      || !row.matches || !row.result) conflict("package_gate_closed", "The snapshot and verified matrix must match");
    const result = parse<RunResult>(row.result);
    if (result.mode === "stub" && !this.options.allowStubPackages) {
      conflict("stub_package_disabled", "Submitting stub evidence requires development mode");
    }
    const cells = result.matrices.flatMap(matrix => matrix.cells);
    const report = { ...result, matrices: result.matrices.map(matrix => ({ ...matrix, cells: matrix.cells.map(cellMetadata) })) };
    const files: PackageManifest["files"] = [
      { path: "assessment.json", sha256: sha256(version.assessmentText) },
      { path: "report.json", sha256: sha256(canonicalJson(report)) },
    ];
    const originalJournals: Record<string, string> = {};
    for (const cell of cells) {
      if (!cell.journal || !cell.journalSha256 || !cell.journalText) conflict("missing_journal", "A cell has no reviewable journal");
      if (Object.hasOwn(originalJournals, cell.journal)) conflict("duplicate_journal", "Cell journal identifiers must be unique");
      originalJournals[cell.journal] = cell.journalSha256;
      files.push({ path: cell.journal, sha256: sha256(cell.journalText), originalSha256: cell.journalSha256 });
    }
    for (const source of version.sources) {
      const file = this.documentVersion(projectId, source.documentId, source.version);
      if (sha256(file.text) !== source.sha256) conflict("document_hash_mismatch", `Source failed hash verification: ${source.name}`);
      files.push({ path: `sources/${source.documentId}/${source.name}`, sha256: source.sha256 });
    }
    files.sort((a, b) => a.path < b.path ? -1 : Number(a.path > b.path));
    return { schemaVersion: 1, projectId, revision, inputHash: version.inputHash, journalHash: sha256(canonicalJson(originalJournals)), runId: row.id, files };
  }

  async preparePackage(projectId: string, revision: number) {
    const state = this.state(projectId);
    assertRevision(state, revision);
    const run = this.packageGate(projectId, state);
    const issues = await this.lint(projectId, revision, run);
    if (issues.length) throw new WorkspaceError(409, "lint_blocked", issues.map(issue => issue.message).join("; "));
    return this.write(() => {
      const current = this.state(projectId);
      assertRevision(current, revision);
      const manifest = this.manifest(projectId, revision, this.packageGate(projectId, current));
      const digest = packageDigest(manifest);
      this.execute("INSERT OR IGNORE INTO package (project_id, digest, revision, manifest, created_at) VALUES (?, ?, ?, ?, ?)",
        projectId, digest, revision, canonicalJson(manifest), now());
      return this.package(projectId, digest);
    });
  }

  package(projectId: string, digest: string) {
    const row = this.packageRow(projectId, digest);
    if (!row) missing("Package");
    return packageView(row);
  }

  submitPackage(projectId: string, digest: string) {
    return this.write(() => {
      const row = this.packageRow(projectId, digest);
      if (!row) missing("Prepared package");
      if (row.receipt) return parse<Receipt>(row.receipt);
      const state = this.state(projectId);
      assertRevision(state, row.revision);
      const manifest = this.manifest(projectId, row.revision, this.packageGate(projectId, state));
      if (packageDigest(manifest) !== digest || packageDigest(parse<PackageManifest>(row.manifest)) !== digest) {
        conflict("digest_mismatch", "The current package does not match the confirmed digest");
      }
      const receipt: Receipt = { id: crypto.randomUUID(), projectId, digest, submittedAt: now() };
      this.execute("UPDATE package SET receipt = ? WHERE project_id = ? AND digest = ?", canonicalJson(receipt), projectId, digest);
      this.execute("UPDATE step_state SET step = 'submitted' WHERE project_id = ?", projectId);
      return receipt;
    });
  }

  listing(projectId: string) {
    return this.get<ListingRow>(`SELECT ${listingColumns} FROM listing l WHERE l.project_id = ?`, projectId);
  }

  submittedPackageDigest(projectId: string) {
    return this.get<{ digest: string }>(submittedPackage, projectId)?.digest ?? null;
  }

  submittedListingVersions(projectId: string) {
    return this.all<{ digest: string; revision: number; versionId: string | null }>(`
      SELECT p.digest, p.revision, v.id AS versionId FROM package p
      LEFT JOIN listing_publication v ON v.project_id = p.project_id AND v.package_digest = p.digest
      WHERE p.project_id = ? AND p.receipt IS NOT NULL ORDER BY p.revision DESC, p.rowid DESC`, projectId);
  }

  listingAssessmentVersion(projectId: string, revision: number) {
    const version = this.version(projectId, revision);
    const { assessmentId, assessmentVersion } = version.assessmentText
      ? parse<Snapshot>(version.assessmentText).standParameters
      : version.standParameters;
    return { assessmentId, assessmentVersion };
  }

  updateListing(projectId: string, priceMicros: number, summary: string, text: ListingText = {
    publicTitle: null, purpose: null, requirements: null,
  }) {
    this.execute(`INSERT INTO listing (project_id, price_micros, summary, public_title, purpose, requirements, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (project_id) DO UPDATE SET price_micros = excluded.price_micros,
        summary = excluded.summary, public_title = excluded.public_title, purpose = excluded.purpose,
        requirements = excluded.requirements, updated_at = excluded.updated_at`,
    projectId, priceMicros, summary, text.publicTitle, text.purpose, text.requirements, now());
  }

  publishListing(projectId: string, digest: string, reviewStatus?: string | null) {
    const timestamp = now();
    // A submission or review can change between validation and this write in another service process.
    const reviewGuard = reviewStatus === undefined ? "" : `AND (
      SELECT status FROM package_review WHERE project_id = listing.project_id AND digest = submitted.digest
    ) IS ?`;
    this.write(() => {
      this.requireCurrentProgrammeProject(projectId);
      const result = this.execute(`UPDATE listing SET package_digest = submitted.digest,
          published_at = CASE WHEN package_digest = submitted.digest THEN published_at ELSE ? END, updated_at = ?
        FROM (SELECT digest FROM package WHERE project_id = ? AND digest = ? AND receipt IS NOT NULL) submitted
        WHERE project_id = ? ${reviewGuard}`,
      timestamp, timestamp, projectId, digest, projectId, ...(reviewStatus === undefined ? [] : [reviewStatus]));
      if (!result.changes) conflict("listing_not_ready", "The submitted package or its review status changed");
      this.execute(`INSERT INTO listing_publication (id, project_id, package_digest, title, summary, price_micros,
          purpose, requirements, issuer_name, published_at, updated_at)
        SELECT lower(hex(randomblob(16))), l.project_id, l.package_digest, COALESCE(l.public_title, p.name),
          l.summary, l.price_micros, l.purpose, l.requirements, NULLIF(json_extract(i.profile, '$.name'), ''),
          l.published_at, l.updated_at
        FROM listing l JOIN project p ON p.id = l.project_id JOIN issuer i ON i.address = p.issuer_address
        WHERE l.project_id = ?
        ON CONFLICT (project_id, package_digest) DO UPDATE SET
          title = excluded.title, summary = excluded.summary, price_micros = excluded.price_micros,
          purpose = excluded.purpose, requirements = excluded.requirements, issuer_name = excluded.issuer_name,
          updated_at = excluded.updated_at`, projectId);
    });
  }

  unpublishListing(projectId: string) {
    this.write(() => {
      this.requireCurrentProgrammeProject(projectId);
      this.execute(`UPDATE listing SET package_digest = NULL, published_at = NULL, updated_at = ?
        WHERE project_id = ? AND published_at IS NOT NULL`, now(), projectId);
    });
  }

  private requireCurrentProgrammeProject(projectId: string) {
    if (this.get("SELECT 1 FROM programme_transfer WHERE previous_project_id = ?", projectId)) {
      conflict("programme_transferred", "This project is part of the published programme history.");
    }
  }

  programmeId(projectId: string) {
    return this.get<{ programmeId: string }>(
      "SELECT programme_id AS programmeId FROM programme_transfer WHERE successor_project_id = ?", projectId,
    )?.programmeId ?? projectId;
  }

  transferProgramme(programmeId: string, previousVersionId: string, successorProjectId: string,
    successorDigest: string, accreditationUid: string, adminId: string) {
    return this.write(() => {
      const existing = this.get<{ versionId: string }>(`SELECT v.id AS versionId
        FROM programme_transfer t JOIN listing_publication v ON v.id = t.successor_version_id
        WHERE t.programme_id = ? AND t.previous_version_id = ? AND t.successor_project_id = ? AND v.package_digest = ?`,
      programmeId, previousVersionId, successorProjectId, successorDigest);
      if (existing) return existing;

      const current = this.publishedListings(programmeId)[0];
      if (!current || current.versionId !== previousVersionId) {
        conflict("programme_version_changed", "The current published version has changed.");
      }
      const successor = this.get<Project>(`SELECT ${projectColumns} FROM project WHERE id = ?`, successorProjectId);
      if (!successor) missing("Successor project");
      if (successor.template !== current.template || successor.issuerAddress === current.issuerAddress) {
        conflict("invalid_successor", "Select a project of the same workflow owned by a different issuer.");
      }
      this.requireApproved(successor.issuerAddress);
      this.requireCurrentProgrammeProject(successorProjectId);
      if (this.get("SELECT 1 FROM listing_publication WHERE project_id = ?", successorProjectId)) {
        conflict("successor_already_published", "The successor project already has a public programme history.");
      }
      if (!this.get(`SELECT 1 FROM package_review
        WHERE project_id = ? AND digest = ? AND accreditation_uid = ? AND status = 'accredited' AND revoked_at IS NULL`,
      successorProjectId, successorDigest, accreditationUid)) {
        conflict("accreditation_required", "The successor accreditation has changed.");
      }
      this.publishListing(successorProjectId, successorDigest, "accredited");
      const version = this.get<{ versionId: string }>(
        "SELECT id AS versionId FROM listing_publication WHERE project_id = ? AND package_digest = ?", successorProjectId, successorDigest,
      )!;
      this.execute(`INSERT INTO programme_transfer (previous_project_id, previous_version_id, programme_id,
        successor_project_id, successor_version_id, decided_by, transferred_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      current.projectId, previousVersionId, programmeId, successorProjectId, version.versionId, adminId, now());
      return version;
    });
  }

  publishedListings(projectId?: string, versionId?: string) {
    return this.all<PublishedListingRow>(`SELECT COALESCE(incoming.programme_id, p.id) AS id, p.id AS projectId,
        v.id AS versionId, k.revision, v.title AS name,
        v.title AS publicTitle, p.template, p.issuer_address AS issuerAddress, v.issuer_name AS issuerName,
        v.price_micros AS priceMicros, v.summary, v.purpose, v.requirements,
        v.published_at AS publishedAt, v.updated_at AS updatedAt, v.package_digest AS packageDigest
      FROM listing l JOIN project p ON p.id = l.project_id
      JOIN listing_publication v ON v.project_id = l.project_id
      JOIN package k ON k.project_id = v.project_id AND k.digest = v.package_digest
      LEFT JOIN programme_transfer incoming ON incoming.successor_project_id = p.id
      LEFT JOIN programme_transfer outgoing ON outgoing.previous_project_id = p.id
      WHERE l.published_at IS NOT NULL
        AND ${versionId === undefined ? "outgoing.previous_project_id IS NULL AND v.package_digest = l.package_digest" : "v.id = ?"}
        ${projectId === undefined ? "" : "AND COALESCE(incoming.programme_id, p.id) = ?"}
      ORDER BY l.published_at DESC, p.id`,
    ...(versionId === undefined ? [] : [versionId]), ...(projectId === undefined ? [] : [projectId]));
  }

  receipt(projectId: string, digest: string) {
    const receipt = this.package(projectId, digest).receipt;
    if (!receipt) missing("Receipt");
    return receipt;
  }
}
