import { timingSafeEqual } from "node:crypto";
import { sha256, WorkspaceError } from "./domain";

export type ProjectScope = "project:read" | "project:propose" | "project:check";
export type IssuerPrincipal =
  | { kind: "human"; address: string }
  | { kind: "mcp"; address: string; projectId: string; scopes: readonly ProjectScope[]; grantId?: string };

export interface AuthOptions {
  /** Test-only static admin credential. The service resolves admins from wallet sessions instead. */
  adminToken?: string;
  adminId?: string;
  resolveIssuer?: (req: Request) => IssuerPrincipal | null | Promise<IssuerPrincipal | null>;
  /** Returns an admin identity such as `admin:<address>` for a verified admin session. */
  resolveAdmin?: (req: Request) => string | null | Promise<string | null>;
}

export async function requireIssuer(req: Request, options: AuthOptions = {}): Promise<IssuerPrincipal> {
  let principal: IssuerPrincipal | null = null;
  if (options.resolveIssuer) {
    try {
      principal = await options.resolveIssuer(req);
    } catch {
      throw new WorkspaceError(401, "issuer_auth_required", "The issuer session could not be verified");
    }
  } else if (Bun.env.DEV_AUTH === "1") {
    const address = req.headers.get("x-issuer-address");
    if (address) principal = { kind: "human", address };
  }
  if (!principal || !/^0x[0-9a-f]{40}$/i.test(principal.address)) {
    throw new WorkspaceError(401, "issuer_auth_required", "An issuer session is required");
  }
  return { ...principal, address: principal.address.toLowerCase() };
}

export function requireHuman(principal: IssuerPrincipal) {
  if (principal.kind !== "human") {
    throw new WorkspaceError(403, "human_confirmation_required", "A human issuer session is required");
  }
}

export function requireScope(principal: IssuerPrincipal, projectId: string, scope: ProjectScope) {
  if (principal.kind === "mcp" && (principal.projectId !== projectId || !principal.scopes.includes(scope))) {
    throw new WorkspaceError(403, "project_scope_required", `This project requires ${scope}`);
  }
}

export async function requireAdmin(req: Request, options: AuthOptions): Promise<string> {
  if (options.resolveAdmin) {
    let adminId: string | null = null;
    try {
      adminId = await options.resolveAdmin(req);
    } catch {
      adminId = null;
    }
    if (adminId) return adminId;
  }
  const expected = options.adminToken;
  const supplied = req.headers.get("authorization");
  if (expected && supplied && timingSafeEqual(Buffer.from(sha256(supplied)), Buffer.from(sha256(`Bearer ${expected}`)))) {
    return options.adminId ?? "admin-token";
  }
  throw new WorkspaceError(401, "admin_auth_required", "An admin session is required");
}
