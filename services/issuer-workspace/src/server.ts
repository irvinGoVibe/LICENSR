import { applicationTarget, builtinWorkflows, cardClient, children, dashboard, intakeCard, issueIntakeCard, ownedAgent, submitAgent } from "./studioDashboard";
import { ax1Intake } from "./ax1Intake";
import { requireAdmin, requireHuman, requireIssuer, requireScope, type AuthOptions, type IssuerPrincipal } from "./auth";
import { reviewFilter, type Certification } from "./certification";
import {
  choice, conflict, fields, integer, invalid, MAX_DOCUMENT_BYTES, MAX_PLAN_CELLS, methodology, object, RULE_TITLES, string,
  TEMPLATE_RULES, TEMPLATE_SCENARIOS, TEMPLATES, WorkspaceError,
} from "./domain";
import { STEPS, Workspace } from "./workspace";
import { WorkflowControls } from "./workflowControls";

const JSON_LIMIT = 256_000;
export const DOCUMENT_JSON_LIMIT = MAX_DOCUMENT_BYTES + JSON_LIMIT;
const APPLICATION_STATUSES = ["draft", "submitted", "needs_info", "approved", "rejected"] as const;

function notFound(): never {
  throw new WorkspaceError(404, "not_found", "Route not found");
}

export function json(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function utf8(req: Request, limit: number) {
  const tooLarge = () => new WorkspaceError(413, "body_too_large", `Request limit is ${limit} bytes`);
  if (Number(req.headers.get("content-length")) > limit) throw tooLarge();
  const reader = req.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
  let bytes = 0;
  const chunks: string[] = [];
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw tooLarge();
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return chunks.join("");
  } catch (error) {
    void reader.cancel().catch(() => {});
    if (error instanceof WorkspaceError) throw error;
    invalid("Request body must contain valid UTF-8");
  } finally {
    reader.releaseLock();
  }
}

export function mediaType(req: Request) {
  return req.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase();
}

export async function body(req: Request, limit = JSON_LIMIT) {
  if (mediaType(req) !== "application/json") {
    throw new WorkspaceError(415, "unsupported_media_type", "Expected Content-Type: application/json");
  }
  const text = await utf8(req, limit);
  if (!text) return {};
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    invalid("Request body must contain valid JSON");
  }
  return object(value);
}

function queryInteger(url: URL, field: string) {
  const value = url.searchParams.get(field);
  return integer(value === null ? undefined : Number(value), field, 1);
}

function stringArray(value: unknown, field: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max) invalid(`${field} must be an array of up to ${max} strings`);
  return value.map(item => string(item, field, 200));
}

async function documentInput(req: Request, url: URL, replacing: boolean) {
  const type = mediaType(req);
  if (type === "text/plain" || type === "text/markdown") {
    const origin = req.headers.get("Origin");
    if (origin !== null && origin !== url.origin) {
      throw new WorkspaceError(403, "origin_mismatch", "Document uploads require a same-origin browser request");
    }
    return {
      name: replacing ? undefined : string(url.searchParams.get("name"), "name", 200),
      baseVersion: replacing ? queryInteger(url, "baseVersion") : undefined,
      text: await utf8(req, MAX_DOCUMENT_BYTES),
      reason: string(url.searchParams.get("reason"), "reason"),
    };
  }
  const data = await body(req, DOCUMENT_JSON_LIMIT);
  fields(data, replacing ? "baseVersion" : "name", "text", "reason");
  return {
    name: replacing ? undefined : string(data.name, "name", 200),
    baseVersion: replacing ? integer(data.baseVersion, "baseVersion", 1) : undefined,
    text: data.text,
    reason: string(data.reason, "reason"),
  };
}

const confirmedFields = (data: Record<string, unknown>) => data.confirmSensitiveFields === undefined
  ? [] : stringArray(data.confirmSensitiveFields, "confirmSensitiveFields", 12);

async function issuerRoute(workspace: Workspace, req: Request, address: string, path: string[]) {
  if (path.length === 1 && req.method === "GET") return json(workspace.issuer(address));
  if (path.length === 1 && req.method === "PUT") {
    const data = await body(req);
    fields(data, "name", "contact", "expertise", "experience", "links");
    return json(workspace.updateProfile(address, data));
  }
  if (path.join("/") === "issuer/submit" && req.method === "POST") {
    fields(await body(req));
    return json(workspace.submitApplication(address));
  }
  return notFound();
}

function requireCertification(certification?: Certification): Certification {
  if (!certification) throw new WorkspaceError(503, "certification_unavailable", "Accreditation and issuance are not configured");
  return certification;
}

async function packageAdminRoute(certification: Certification, req: Request, url: URL, path: string[], adminId: string) {
  const [, , digest, action] = path;
  if (path.length === 2 && req.method === "GET") return json(certification.packages(reviewFilter(url.searchParams.get("status") ?? undefined)));
  if (path.length === 3 && req.method === "GET") return json(certification.packageDetail(digest));
  if (path.length === 5 && action === "master" && req.method === "POST") {
    const data = await body(req);
    if (path[4] === "bind") {
      fields(data, "uid", "txHash");
      return json(await certification.bindMaster(digest, data.uid, data.txHash, adminId));
    }
    if (path[4] === "close") {
      fields(data);
      return json(await certification.closeMasterByDigest(digest, adminId));
    }
    return notFound();
  }
  if (path.length !== 4 || req.method !== "POST") return notFound();
  const data = await body(req);
  switch (action) {
    case "return":
    case "reject": {
      fields(data, "comment");
      const comment = string(data.comment, "comment", 4000);
      return json(action === "return" ? certification.returnPackage(digest, comment, adminId) : certification.rejectPackage(digest, comment, adminId));
    }
    case "approve":
      fields(data, "methodologyId", "scope", "expiresAt");
      return json(await certification.approve(digest, data, adminId));
    case "retry":
      fields(data);
      return json(await certification.retryAccreditation(digest, adminId));
    case "bind":
      fields(data, "uid", "txHash");
      return json(await certification.bindAccreditation(digest, data.uid, data.txHash, adminId));
    default:
      return notFound();
  }
}

async function adminRoute(workspace: Workspace, req: Request, url: URL, path: string[], adminId: string, certification?: Certification) {
  if (path[1] === "packages") return packageAdminRoute(requireCertification(certification), req, url, path, adminId);
  if (path[1] === "programmes" && path.length === 4 && path[3] === "transfer" && req.method === "POST") {
    const data = await body(req);
    fields(data, "currentVersionId", "successorProjectId", "successorDigest");
    const currentVersionId = string(data.currentVersionId, "currentVersionId", 32);
    const successorProjectId = string(data.successorProjectId, "successorProjectId", 36);
    const successorDigest = string(data.successorDigest, "successorDigest", 64);
    const uid = await requireCertification(certification).verifySuccessorAccreditation(successorProjectId, successorDigest);
    const { versionId } = workspace.transferProgramme(path[2], currentVersionId, successorProjectId, successorDigest, uid, adminId);
    return json({ programmeId: path[2], versionId });
  }
  if (path[1] !== "applications") return notFound();
  if (path.length === 2 && req.method === "GET") {
    const status = choice(url.searchParams.get("status") ?? "submitted", APPLICATION_STATUSES, "status");
    return json(workspace.applications(status));
  }
  if (path.length === 4 && req.method === "POST") {
    const action = choice(path[3], ["approve", "reject", "needs_info"], "application action");
    const data = await body(req);
    fields(data, "comment");
    const status = action === "approve" ? "approved" : action === "reject" ? "rejected" : "needs_info";
    return json(workspace.decideApplication(path[2], status, string(data.comment, "comment"), adminId));
  }
  return notFound();
}

async function documentRoute(workspace: Workspace, req: Request, url: URL, projectId: string, path: string[]) {
  const [, id, action, version] = path;
  if (path.length === 1 && req.method === "GET") return json(workspace.documents(projectId));
  if (path.length === 1 && req.method === "POST") {
    const data = await documentInput(req, url, false);
    return json(workspace.createDocument(projectId, data.name!, data.text, data.reason), 201);
  }
  if (path.length === 3 && action === "versions" && req.method === "GET") return json(workspace.documentVersions(projectId, id));
  if (path.length === 3 && action === "versions" && req.method === "POST") {
    const data = await documentInput(req, url, true);
    return json(workspace.replaceDocument(projectId, id, data.baseVersion!, data.text, data.reason), 201);
  }
  if (path.length === 3 && action === "diff" && req.method === "GET") {
    return json(workspace.documentDiff(projectId, id, queryInteger(url, "from"), queryInteger(url, "to")));
  }
  if (req.method === "GET" && (path.length === 2 || (path.length === 4 && action === "versions"))) {
    const item = workspace.documentVersion(projectId, id, version === undefined ? undefined : integer(Number(version), "version", 1));
    const range = url.searchParams.has("startLine") || url.searchParams.has("endLine");
    if (!range) return json({ ...item, sourceLabel: "Untrusted source data" });
    const startLine = queryInteger(url, "startLine");
    const endLine = queryInteger(url, "endLine");
    const lines = item.text.split("\n");
    if (startLine > endLine || endLine > lines.length) invalid("Document line range is outside the version");
    return json({ ...item, text: lines.slice(startLine - 1, endLine).join("\n"), sourceLabel: "Untrusted source data", startLine, endLine });
  }
  return notFound();
}

async function methodologyRoute(workspace: Workspace, req: Request, url: URL, projectId: string, path: string[]) {
  const [, action, version] = path;
  if (path.length === 1 && req.method === "GET") return json(workspace.version(projectId));
  if (path.length === 1 && req.method === "PUT") {
    const data = await body(req);
    fields(data, "revision", "parameters", "confirmSensitiveFields");
    return json(workspace.updateMethodology(projectId, integer(data.revision, "revision", 1), data.parameters, confirmedFields(data)));
  }
  if (action === "versions" && path.length === 2 && req.method === "GET") return json(workspace.versions(projectId));
  if (action === "versions" && path.length === 3 && req.method === "GET") {
    return json(workspace.version(projectId, integer(Number(version), "revision", 1)));
  }
  if (action === "diff" && path.length === 2 && req.method === "GET") {
    return json(workspace.methodologyDiff(projectId, queryInteger(url, "from"), queryInteger(url, "to")));
  }
  return notFound();
}

async function proposalRoute(workspace: Workspace, req: Request, projectId: string, path: string[], principal: IssuerPrincipal) {
  const [, id, action] = path;
  if (path.length === 1 && req.method === "GET") return json(workspace.proposals(projectId));
  if (path.length === 1 && req.method === "POST") {
    const data = await body(req, DOCUMENT_JSON_LIMIT);
    fields(data, "revision", "change", "reason");
    const revision = integer(data.revision, "revision", 1);
    const reason = string(data.reason, "reason");
    const change = object(data.change, "change");
    const kind = choice(change.kind, ["document", "methodology"], "change kind");
    const by = `${principal.kind}:${principal.address}`;
    const grantId = principal.kind === "mcp" ? principal.grantId ?? null : null;
    if (kind === "document") {
      fields(change, "kind", "documentId", "text");
      if (typeof change.text !== "string") invalid("text must be a string");
      const target = { kind, documentId: string(change.documentId, "documentId"), text: change.text };
      return json(workspace.propose(projectId, revision, target, reason, by, grantId), 201);
    }
    fields(change, "kind", "parameters");
    const parameters = methodology(change.parameters, workspace.projectTemplate(projectId));
    return json(workspace.propose(projectId, revision, { kind, parameters }, reason, by, grantId), 201);
  }
  if (path.length === 2 && req.method === "GET") return json(workspace.proposal(projectId, id));
  if (path.length === 3 && action === "review" && req.method === "POST") {
    const data = await body(req);
    fields(data, "decision", "confirmSensitiveFields");
    const decision = choice(data.decision, ["accepted", "rejected"], "proposal decision");
    return json(workspace.review(projectId, id, decision, confirmedFields(data), principal.address));
  }
  return notFound();
}

async function masterRoute(certification: Certification, req: Request, url: URL, projectId: string, path: string[], issuer: string) {
  const [, action] = path;
  if (path.length === 1 && req.method === "GET") return json(await certification.masterScreen(projectId, issuer, url.searchParams.get("digest") ?? undefined));
  if (path.length !== 2 || req.method !== "POST") return notFound();
  const data = await body(req);
  if (action === "prepare") {
    fields(data, "digest", "expiresAt");
    return json(await certification.prepareMaster(projectId, issuer, data));
  }
  if (action === "submit") {
    fields(data, "digest", "issuer", "chainId", "signature");
    return json(await certification.submitMaster(projectId, issuer, data));
  }
  if (action === "reconcile") {
    fields(data, "digest");
    return json(await certification.reconcileMaster(projectId, issuer, data));
  }
  if (action === "close") {
    fields(data, "digest");
    return json(await certification.closeMaster(projectId, data.digest, `issuer:${issuer}`, issuer));
  }
  return notFound();
}

async function projectAction(
  workspace: Workspace, projectId: string, path: string[], req: Request, url: URL, principal: IssuerPrincipal, certification?: Certification,
) {
  const method = req.method;
  const [resource, action, detail] = path;
  if (path.length === 1 && resource === "accreditation" && method === "GET") {
    return json(requireCertification(certification).projectReviews(projectId));
  }
  if (resource === "master") return masterRoute(requireCertification(certification), req, url, projectId, path, principal.address);
  if (resource === "documents") return documentRoute(workspace, req, url, projectId, path);
  if (resource === "methodology") return methodologyRoute(workspace, req, url, projectId, path);
  if (resource === "proposals") return proposalRoute(workspace, req, projectId, path, principal);
  if (path.length === 1 && resource === "get_step" && method === "GET") return json(workspace.getStep(projectId));
  if (path.length === 1 && resource === "check_step" && method === "POST") return json(await workspace.checkStep(projectId));
  if (path.length === 1 && resource === "advance_step" && method === "POST") {
    const data = await body(req);
    fields(data, "step", "revision");
    return json(await workspace.advanceStep(projectId, choice(data.step, STEPS, "step"), integer(data.revision, "revision", 1)));
  }
  if (path.length === 1 && resource === "counters" && method === "GET") return json(workspace.counters(projectId));
  if (resource === "runs") {
    if (path.length === 1 && method === "GET") return json(workspace.runs(projectId));
    if (path.length === 2 && method === "GET") return json(workspace.run(projectId, action));
    if (path.length === 3 && detail === "reconcile" && method === "POST") {
      workspace.requireApproved(principal.address);
      return json(workspace.reconcileRun(projectId, action));
    }
    if (path.length === 1 && method === "POST") {
      workspace.requireApproved(principal.address);
      const key = string(req.headers.get("Idempotency-Key"), "Idempotency-Key", 200);
      const data = await body(req);
      fields(data, "revision", "budgetMicros", "cells", "retryOf");
      const run = await workspace.runMatrix(projectId, key, {
        revision: integer(data.revision, "revision", 1),
        budgetMicros: data.budgetMicros === undefined ? undefined : integer(data.budgetMicros, "budgetMicros"),
        cells: data.cells === undefined ? undefined : stringArray(data.cells, "cells", MAX_PLAN_CELLS),
        retryOf: data.retryOf === undefined ? undefined : string(data.retryOf, "retryOf", 200),
      });
      return json(run, run.status === "running" ? 202 : 200);
    }
  }
  if (resource === "packages") {
    if (path.length === 2 && action === "prepare" && method === "POST") {
      const data = await body(req);
      fields(data, "revision");
      return json(await workspace.preparePackage(projectId, integer(data.revision, "revision", 1)));
    }
    if (path.length === 2 && action === "submit" && method === "POST") {
      workspace.requireApproved(principal.address);
      const data = await body(req);
      fields(data, "digest");
      return json(workspace.submitPackage(projectId, string(data.digest, "digest", 64)));
    }
    if (path.length === 2 && method === "GET") return json(workspace.package(projectId, action));
    if (path.length === 3 && detail === "receipt" && method === "GET") return json(workspace.receipt(projectId, action));
  }
  return notFound();
}

async function listingRoute(
  workspace: Workspace, req: Request, projectId: string, path: string[], siteUrl: string, certification?: Certification,
) {
  if (path.length === 1 && req.method === "PUT") {
    const data = await body(req);
    fields(data, "priceMicros", "summary", "publicTitle", "purpose", "requirements");
    const priceMicros = integer(data.priceMicros, "priceMicros", 10_000, 1_000_000_000);
    if (priceMicros % 10_000 !== 0) invalid("priceMicros must be a multiple of 10000");
    const summary = string(data.summary, "summary", 560);
    if ([...summary].length > 280) invalid("summary must be at most 280 characters");
    const existing = workspace.listing(projectId);
    function optionalText(key: "publicTitle" | "purpose" | "requirements", max: number) {
      const value = data[key];
      if (value === undefined) return existing?.[key] ?? null;
      return value === null || (typeof value === "string" && !value.trim()) ? null : string(value, key, max);
    }
    workspace.updateListing(projectId, priceMicros, summary, {
      publicTitle: optionalText("publicTitle", 200), purpose: optionalText("purpose", 2000),
      requirements: optionalText("requirements", 2000),
    });
  } else if (path.length === 2 && path[1] === "publish" && req.method === "POST") {
    if (!workspace.listing(projectId)) conflict("listing_incomplete", "Set a price and summary before publishing");
    const data = req.body ? await body(req) : {};
    fields(data, "digest");
    const digest = data.digest === undefined
      ? workspace.submittedPackageDigest(projectId)
      : string(data.digest, "digest", 64);
    if (!digest) conflict("listing_not_ready", "Submit a verified package before publishing");
    const review = certification?.listingReview(projectId, digest);
    if (review && !review.canPublish) conflict("listing_not_ready", "The package review status does not allow publication");
    workspace.publishListing(projectId, digest, review?.storedStatus);
  } else if (path.length === 2 && path[1] === "unpublish" && req.method === "POST") {
    workspace.unpublishListing(projectId);
  } else if (path.length !== 1 || req.method !== "GET") {
    return notFound();
  }

  const row = workspace.listing(projectId);
  const digest = row?.packageDigest ?? workspace.submittedPackageDigest(projectId);
  const review = digest ? certification?.listingReview(projectId, digest) : undefined;
  const published = row?.publishedAt != null && !review?.hidden;
  const programmeId = workspace.programmeId(projectId);
  const versions = workspace.submittedListingVersions(projectId).map(version => {
    const checked = certification?.listingReview(projectId, version.digest);
    const { assessmentId, assessmentVersion } = checked?.masterFields ?? workspace.listingAssessmentVersion(projectId, version.revision);
    return {
      ...version, assessmentId, assessmentVersion, canPublish: checked?.canPublish ?? true,
      masterCertificateUid: checked?.masterCertificateUid ?? null,
      publicUrl: row?.publishedAt && version.versionId && !checked?.hidden && siteUrl
        ? `${siteUrl}/methodologies/${programmeId}?version=${version.versionId}`
        : null,
    };
  });
  return json({
    published, priceMicros: row?.priceMicros ?? null, summary: row?.summary ?? null,
    publishedAt: published ? row.publishedAt : null, updatedAt: row?.updatedAt ?? null,
    status: digest && !review?.hidden ? (review?.accreditationUid ? "accredited" : "in_review") : null,
    publicUrl: published && siteUrl ? `${siteUrl}/methodologies#${programmeId}` : null,
    publicTitle: row?.publicTitle ?? null, purpose: row?.purpose ?? null, requirements: row?.requirements ?? null,
    publishedDigest: published ? row.packageDigest : null, versions,
  });
}

const PUBLIC_METHODOLOGY_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "public, max-age=30",
};

function publicMethodologies(workspace: Workspace, req: Request, path: string[], certification?: Certification) {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: PUBLIC_METHODOLOGY_HEADERS });
  if (req.method !== "GET") return notFound();
  const versionId = path[2] ? new URL(req.url).searchParams.get("version") ?? undefined : undefined;
  const items = workspace.publishedListings(path[2], versionId).flatMap(row => {
    const review = certification?.listingReview(row.projectId, row.packageDigest);
    if (review?.hidden) return [];
    const { assessmentId, assessmentVersion } = review?.masterFields ?? workspace.listingAssessmentVersion(row.projectId, row.revision);
    return [{
      id: row.id, name: row.name, template: row.template, summary: row.summary, priceMicros: row.priceMicros, currency: "USDC",
      issuer: { address: row.issuerAddress, name: row.issuerName },
      rules: TEMPLATE_RULES[row.template].map(id => ({ id, title: RULE_TITLES[id] })),
      scenarios: TEMPLATE_SCENARIOS[row.template],
      status: review?.accreditationUid ? "accredited" : "in_review",
      accreditationUid: review?.accreditationUid ?? null, masterCertificateUid: review?.masterCertificateUid ?? null,
      versionId: row.versionId, revision: row.revision, assessmentId, assessmentVersion,
      criteria: review?.masterFields?.criteria ?? [],
      purpose: row.purpose, requirements: row.requirements,
      accreditationState: review?.accreditationState ?? null, acceptsApplications: review?.acceptsApplications ?? false,
      publishedAt: row.publishedAt, updatedAt: row.updatedAt,
    }];
  });
  if (path.length === 2) return Response.json({ items }, { headers: PUBLIC_METHODOLOGY_HEADERS });
  if (items.length) return Response.json(items[0], { headers: PUBLIC_METHODOLOGY_HEADERS });
  return Response.json({ error: { code: "not_found", message: "Published methodology not found" } }, {
    status: 404, headers: PUBLIC_METHODOLOGY_HEADERS,
  });
}

async function studioRoute(workspace: Workspace, req: Request, url: URL, path: string[], principal: IssuerPrincipal, siteUrl: string, certification?: Certification) {
  const [studio, projects, projectId, ...action] = path;
  if (studio !== "studio" || projects !== "projects") return notFound();
  if (projectId === "dashboard" && !action.length && req.method === "GET") {
    requireHuman(principal);
    return json(dashboard(workspace, principal.address, certification));
  }
  if (projectId === "intake" && action.length >= 1) {
    requireHuman(principal);
    const cert = requireCertification(certification);
    const applicant = principal.address;
    if (action.length === 1 && req.method === "GET") {
      const { uid, revision, template, assessmentVersion } = await applicationTarget(workspace, cert, action[0]);
      return json({ uid, revision, template, assessmentVersion, card: intakeCard(workspace, applicant) });
    }
    if (req.method !== "POST") return notFound();
    if (action.length === 1) return json(await submitAgent(workspace, cert, action[0], applicant, await body(req)));
    if (action.length === 2) {
      await applicationTarget(workspace, cert, action[0]);
      const data = await body(req);
      if (action[1] === "prepare-card") {
        fields(data, "card");
        return json(await cardClient(cert).prepareAgentCard(applicant, data.card));
      }
      if (action[1] === "issue-card") return json(await issueIntakeCard(workspace, cert, applicant, data));
      if (action[1] === "check-card") {
        fields(data, "agentId");
        return json(await ownedAgent(cert, applicant, data.agentId));
      }
    }
    return notFound();
  }
  if (!projectId) {
    requireHuman(principal);
    if (req.method === "GET") return json(workspace.listProjects(principal.address));
    if (req.method === "POST") {
      const data = await body(req);
      fields(data, "name", "area", "template");
      choice(data.area ?? "x402", ["x402"], "area");
      const template = choice(data.template ?? "x402", TEMPLATES, "template");
      return json(workspace.createProject(principal.address, string(data.name, "name", 200), template), 201);
    }
    return notFound();
  }
  if (action[0] === "listing") requireHuman(principal);
  else if (req.method === "GET") requireScope(principal, projectId, "project:read");
  else if (req.method === "POST" && action.length === 1 && action[0] === "check_step") requireScope(principal, projectId, "project:check");
  else if (req.method === "POST" && action.length === 1 && action[0] === "proposals") requireScope(principal, projectId, "project:propose");
  else requireHuman(principal);
  if (principal.kind === "mcp") workspace.requireApproved(principal.address);
  const project = workspace.requireProject(principal.address, projectId);
  if (action[0] === "children" && action.length === 2 && req.method === "GET") {
    requireHuman(principal);
    const review = requireCertification(certification).projectReviews(projectId).find(r => r.masterUid === action[1]);
    if (!review?.masterUid) return notFound();
    return json(await children(principal.address, review.masterUid, url.searchParams.get("after")));
  }
  if (!action.length && req.method === "GET") return json({ ...project, step: workspace.getStep(projectId) });
  if (action[0] === "listing") return listingRoute(workspace, req, projectId, action, siteUrl, certification);
  return projectAction(workspace, projectId, action, req, url, principal, certification);
}

/** `certification` enables package accreditation and Master Certificate issuance; without it those routes return 503. */
export function createApp(workspace: Workspace, options: AuthOptions = {}, certification?: Certification, siteUrl = "") {
  siteUrl = siteUrl.trim().replace(/\/+$/, "");
  const workflowControls = new WorkflowControls(workspace);
  return async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const path = url.pathname.split("/").slice(1);
    try {
      if (url.pathname === "/health" && req.method === "GET") return json({ status: "ok" });
      if (path[0] === "public" && path[1] === "methodologies" && (path.length === 2 || (path.length === 3 && path[2]))) {
        return publicMethodologies(workspace, req, path, certification);
      }
      if (path[0] === "admin") {
        const adminId = await requireAdmin(req, options);
        return await adminRoute(workspace, req, url, path, adminId, certification);
      }
      if (path[0] !== "issuer" && path[0] !== "studio") return notFound();
      if (url.pathname === "/studio/projects/workflows" && req.method === "GET") return json(await builtinWorkflows());
      if (url.pathname === `/studio/projects/intake/${ax1Intake.uid}/status` && req.method === "GET") {
        const acceptsApplications = await certification?.acceptsAx1Applications() ?? false;
        return Response.json({ acceptsApplications }, { headers: { "Cache-Control": "no-store" } });
      }
      const principal = await requireIssuer(req, options);
      if (path.length === 5 && path[0] === "studio" && path[1] === "projects" && path[2] === "workflows" && path[4] === "control-run") {
        requireHuman(principal);
        const template = choice(path[3], TEMPLATES, "template");
        if (req.method === "GET") {
          const report = workflowControls.latest(principal.address, template);
          if (url.searchParams.has("status")) return json({ report, canRun: workflowControls.canRun(principal.address) });
          if (!url.searchParams.has("download")) return json(report);
          if (!report) return notFound();
          return Response.json(report, { headers: {
            "Cache-Control": "no-store",
            "Content-Disposition": `attachment; filename="${template}-control-report-${report.id}.json"`,
          } });
        }
        if (req.method === "POST") return json(await workflowControls.run(principal.address, template));
        return notFound();
      }
      if (path[0] === "issuer") {
        requireHuman(principal);
        return await issuerRoute(workspace, req, principal.address, path);
      }
      return await studioRoute(workspace, req, url, path, principal, siteUrl, certification);
    } catch (error) {
      if (error instanceof WorkspaceError) return json({ error: { code: error.code, message: error.message } }, error.status);
      console.error("Workspace request failed", error instanceof Error ? error.name : "unknown");
      return json({ error: { code: "internal_error", message: "Workspace request failed" } }, 500);
    }
  };
}
