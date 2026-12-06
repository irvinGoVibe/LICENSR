import type { Database } from "bun:sqlite";
import { getAddress, isAddress, verifyMessage } from "viem";
import type { IssuerPrincipal } from "./auth";
import { addColumn } from "./db";
import { invalid, sha256, WorkspaceError } from "./domain";

export const BASE_CHAIN_ID = 8453;
export const NONCE_TTL_MS = 5 * 60_000;
export const SESSION_TTL_MS = 8 * 60 * 60_000;

export interface WalletAuthOptions {
  /** Public origin of the service, e.g. https://licensr.example. Used as SIWE domain and URI. */
  publicUrl: string;
  /** Licensr admin EOAs. Compared case-insensitively. */
  adminAddresses?: readonly string[];
  now?: () => number;
}

export type WebSession = { address: string; expiresAt: string; admin: boolean; method: "wallet" | "password" };

const loginName = (value: unknown) => typeof value === "string" ? value.trim().toLowerCase() : "";
const validName = /^[a-z0-9][a-z0-9._-]{2,63}$/;
const hashPassword = (password: string) => Bun.password.hash(password, { algorithm: "argon2id", memoryCost: 19456, timeCost: 3 });
let dummyHash: Promise<string> | undefined;
const denied = () => loginFailed("invalid_credentials", "Incorrect username or password");

const iso = (ms: number) => new Date(ms).toISOString();

export function randomToken(bytes = 32) {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("base64url");
}

function loginFailed(code: string, message: string): never {
  throw new WorkspaceError(401, code, message);
}

export function readCookie(req: Request, name: string) {
  const header = req.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim() || null;
  }
  return null;
}

export function normalizeAddress(value: unknown, field = "address") {
  if (typeof value !== "string" || !isAddress(value, { strict: false })) invalid(`${field} must be a 20-byte hex address`);
  return value.toLowerCase();
}

/**
 * EIP-4361 style wallet login for EOAs on Base mainnet.
 * The server issues the exact message, stores it with a one-time nonce and accepts only that message back.
 */
export class WalletAuth {
  readonly origin: string;
  readonly domain: string;
  readonly secure: boolean;
  readonly cookieName: string;
  private readonly admins: Set<string>;
  private readonly now: () => number;

  constructor(readonly db: Database, options: WalletAuthOptions) {
    const url = new URL(options.publicUrl);
    this.origin = url.origin;
    this.domain = url.host;
    this.secure = url.protocol === "https:";
    this.cookieName = this.secure ? "__Host-licensr_session" : "licensr_session";
    this.admins = new Set((options.adminAddresses ?? []).map(address => normalizeAddress(address, "ADMIN_ADDRESSES")));
    this.now = options.now ?? Date.now;
    db.exec(`
      CREATE TABLE IF NOT EXISTS auth_nonce (
        nonce TEXT PRIMARY KEY,
        address TEXT NOT NULL,
        message TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        used_at INTEGER
      );
      CREATE INDEX IF NOT EXISTS auth_nonce_expires ON auth_nonce(expires_at);
      CREATE TABLE IF NOT EXISTS studio_login (
        address TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS web_session (
        token_hash TEXT PRIMARY KEY,
        address TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL,
        revoked_at INTEGER
      );
    `);
    addColumn(db, "web_session", "method", "TEXT NOT NULL DEFAULT 'wallet' CHECK(method IN ('wallet','password'))");
  }

  isAdmin(address: string) {
    return this.admins.has(address.toLowerCase());
  }

  /** Issues a one-time sign-in message for the address. */
  challenge(input: unknown) {
    const address = getAddress(normalizeAddress(input));
    const now = this.now();
    const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString("hex");
    const expiresAt = now + NONCE_TTL_MS;
    const message = [
      `${this.domain} wants you to sign in with your Ethereum account:`,
      address,
      "",
      "Sign in to the Licensr issuer workspace. This signature does not authorize certificate issuance or any transaction.",
      "",
      `URI: ${this.origin}`,
      "Version: 1",
      `Chain ID: ${BASE_CHAIN_ID}`,
      `Nonce: ${nonce}`,
      `Issued At: ${iso(now)}`,
      `Expiration Time: ${iso(expiresAt)}`,
    ].join("\n");
    this.db.query("DELETE FROM auth_nonce WHERE expires_at < ?").run(now - NONCE_TTL_MS);
    this.db.query("INSERT INTO auth_nonce (nonce, address, message, expires_at) VALUES (?, ?, ?, ?)")
      .run(nonce, address.toLowerCase(), message, expiresAt);
    return { nonce, message, expiresAt: iso(expiresAt), chainId: BASE_CHAIN_ID };
  }

  /** Verifies the signed message, consumes its nonce and creates a web session. */
  async verify(message: unknown, signature: unknown) {
    if (typeof message !== "string" || message.length > 2000) invalid("message must be the issued sign-in message");
    if (typeof signature !== "string" || !/^0x[0-9a-f]{130}$/i.test(signature)) invalid("signature must be a 65-byte hex EOA signature");
    const nonce = /\nNonce: ([0-9a-f]{32})\n/.exec(message)?.[1];
    const row = nonce ? this.db.query<{ address: string; message: string; expires_at: number; used_at: number | null }, [string]>(
      "SELECT address, message, expires_at, used_at FROM auth_nonce WHERE nonce = ?").get(nonce) : null;
    if (!nonce || !row || row.message !== message) loginFailed("login_message_unknown", "The sign-in message was not issued by this server");
    if (row.used_at !== null) loginFailed("login_nonce_used", "The sign-in nonce has already been used");
    const now = this.now();
    if (row.expires_at <= now) loginFailed("login_nonce_expired", "The sign-in message has expired");
    let valid = false;
    try {
      valid = await verifyMessage({ address: getAddress(row.address), message, signature: signature as `0x${string}` });
    } catch {
      valid = false;
    }
    if (!valid) loginFailed("login_signature_invalid", "The signature does not match the address");
    // Signature verification is asynchronous: take the time again so the nonce cannot outlive its expiry.
    const consumedAt = this.now();
    const consumed = this.db.query("UPDATE auth_nonce SET used_at = ? WHERE nonce = ? AND used_at IS NULL AND expires_at > ?")
      .run(consumedAt, nonce, consumedAt);
    if (consumed.changes !== 1) loginFailed("login_nonce_expired", "The sign-in nonce has expired or was already used");
    return this.openSession(row.address, "wallet");
  }

  private openSession(address: string, method: WebSession["method"]) {
    const token = randomToken();
    const now = this.now();
    const expiresAt = now + SESSION_TTL_MS;
    this.db.query("INSERT INTO web_session (token_hash, address, created_at, expires_at, method) VALUES (?, ?, ?, ?, ?)")
      .run(sha256(token), address, now, expiresAt, method);
    return { token, session: { address, expiresAt: iso(expiresAt), method, admin: method === "wallet" && this.isAdmin(address) } };
  }

  session(req: Request): WebSession | null {
    const token = readCookie(req, this.cookieName);
    if (!token || token.length > 100) return null;
    const row = this.db.query<{ address: string; expires_at: number; method: WebSession["method"] }, [string, number]>(
      "SELECT address, expires_at, method FROM web_session WHERE token_hash = ? AND revoked_at IS NULL AND expires_at > ?")
      .get(sha256(token), this.now());
    return row ? { address: row.address, expiresAt: iso(row.expires_at), method: row.method, admin: row.method === "wallet" && this.isAdmin(row.address) } : null;
  }

  async setPassword(req: Request, name: unknown, password: unknown) {
    const owner = this.session(req);
    if (owner?.method !== "wallet") throw new WorkspaceError(403, "wallet_required", "Sign in with your issuer wallet to set a password");
    const username = loginName(name);
    if (!validName.test(username)) invalid("Use 3–64 letters, numbers, dots, underscores or hyphens for your username");
    if (typeof password !== "string" || password.length < 15 || password.length > 256)
      invalid("Use a password between 15 and 256 characters");
    const hash = await hashPassword(password);
    return this.db.transaction(() => {
      if (!this.session(req)) throw new WorkspaceError(401, "session_expired", "Sign in again");
      const taken = this.db.query("SELECT 1 FROM studio_login WHERE username = ? AND address <> ?").get(username, owner.address);
      if (taken) throw new WorkspaceError(409, "username_taken", "This username is unavailable");
      this.db.query(`INSERT INTO studio_login (address, username, password_hash) VALUES (?, ?, ?)
        ON CONFLICT(address) DO UPDATE SET username = excluded.username, password_hash = excluded.password_hash`)
        .run(owner.address, username, hash);
      this.db.query("UPDATE web_session SET revoked_at = ? WHERE address = ? AND method = 'password' AND revoked_at IS NULL")
        .run(this.now(), owner.address);
      return { username };
    }).immediate();
  }

  async passwordSignIn(name: unknown, password: unknown) {
    const username = loginName(name);
    if (!validName.test(username) || typeof password !== "string" || !password.length || password.length > 256) return denied();
    dummyHash ??= hashPassword(randomToken());
    const fallback = await dummyHash;
    const row = this.db.query<{ address: string; password_hash: string }, [string]>(
      "SELECT address, password_hash FROM studio_login WHERE username = ?").get(username);
    const verified = await Bun.password.verify(password, row?.password_hash ?? fallback);
    if (!verified || !row) return denied();
    return this.db.transaction(() => {
      // Rotation can run while Argon2 verifies. A replaced credential cannot open a fresh session.
      if (!this.db.query("SELECT 1 FROM studio_login WHERE address = ? AND username = ? AND password_hash = ?")
        .get(row.address, username, row.password_hash)) return denied();
      return this.openSession(row.address, "password");
    }).immediate();
  }

  logout(req: Request) {
    const token = readCookie(req, this.cookieName);
    if (token) this.db.query("UPDATE web_session SET revoked_at = ? WHERE token_hash = ? AND revoked_at IS NULL").run(this.now(), sha256(token));
  }

  sessionCookie(token: string) {
    return `${this.cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${this.secure ? "; Secure" : ""}`;
  }

  clearCookie() {
    return `${this.cookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${this.secure ? "; Secure" : ""}`;
  }

  resolveIssuer = (req: Request): IssuerPrincipal | null => {
    const session = this.session(req);
    return session ? { kind: "human", address: session.address } : null;
  };

  resolveAdmin = (req: Request): string | null => {
    const session = this.session(req);
    return session?.admin ? `admin:${session.address}` : null;
  };
}
