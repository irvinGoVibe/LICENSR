import { Certification, certificationOptionsFromEnv } from "./certification";
import { openDatabase } from "./db";
import { DOCUMENT_JSON_LIMIT } from "./server";
import { createService } from "./service";
import { Workspace } from "./workspace";

const LOOPBACK = ["127.0.0.1", "::1", "[::1]", "localhost"];
const hostname = Bun.env.HOST ?? "127.0.0.1";
const port = Number(Bun.env.PORT ?? 3001);
const publicUrl = new URL(Bun.env.PUBLIC_URL ?? `http://${hostname === "::1" ? "[::1]" : hostname}:${port}`);
if (publicUrl.pathname !== "/" || publicUrl.search || publicUrl.hash) throw new Error("PUBLIC_URL must be an origin without a path");
if (publicUrl.protocol !== "https:" && !(publicUrl.protocol === "http:" && LOOPBACK.includes(publicUrl.hostname))) {
  throw new Error("PUBLIC_URL must use HTTPS unless it is a loopback address");
}
const devAuth = Bun.env.DEV_AUTH === "1";
if (devAuth && (!LOOPBACK.includes(hostname) || !LOOPBACK.includes(publicUrl.hostname))) {
  throw new Error("DEV_AUTH requires a loopback HOST and PUBLIC_URL");
}
const adminAddresses = (Bun.env.ADMIN_ADDRESSES ?? "").split(",").map(address => address.trim()).filter(Boolean);
if (!adminAddresses.length) console.warn("ADMIN_ADDRESSES is empty: nobody can review issuer applications");

const workspace = new Workspace(openDatabase(), undefined, { allowStubPackages: devAuth });
const certification = new Certification(workspace, certificationOptionsFromEnv());
if (!certification.client) console.warn("CERTIFICATION_API_URL is empty: accreditation and Master Certificate issuance are disabled");
else if (!certification.client.canAccredit) console.warn("ADMIN_TOKEN is empty: package approval cannot write accreditations");
const service = createService(workspace, {
  publicUrl: publicUrl.origin, siteUrl: Bun.env.SITE_URL, adminAddresses, devAuth, trustProxy: Bun.env.TRUST_PROXY === "1", certification,
});
const server = Bun.serve({ hostname, port, maxRequestBodySize: DOCUMENT_JSON_LIMIT, fetch: service.fetch });
console.log(`Issuer workspace listening on ${server.url} (public ${publicUrl.origin}, MCP ${service.oauth.resource})`);
