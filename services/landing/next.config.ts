import path from "node:path";
import type { NextConfig } from "next";

const repositoryRoot = path.resolve(__dirname, "../..");
const certificationPaths = [
  "stand",
  "verify",
  "accreditations",
  "agent-cards",
  "agent-certificates",
  "certificates",
  "holders",
  "manifest-profile",
  "manifests",
  "master-certificates",
  "revocations",
  "revoke",
  "issuer",
  "names",
  "preview",
  "read",
  "read-challenge",
  "reassessment",
  "reassessments",
  "start",
  "agents",
  "receipts",
  "modules/spend",
  "internal/manifest-publication/retry",
  "internal/receipts/epoch",
  "internal/receipts/stats",
];

const studioOrigin = new URL(
  process.env.STUDIO_ORIGIN ?? "https://licensr-149-28-149-116.sslip.io",
).origin;
const studioPaths = [
  "/studio/:path*",
  "/auth/:path*",
  "/issuer",
  "/issuer/submit",
  "/admin",
  "/admin/:path*",
  "/master",
  "/login",
  "/oauth/:path*",
  "/mcp",
  "/.well-known/oauth-authorization-server",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/mcp",
  "/public/methodologies",
  "/public/methodologies/:path*",
];

const config: NextConfig = {
  outputFileTracingRoot: repositoryRoot,
  turbopack: { root: repositoryRoot },
  async rewrites() {
    return {
      afterFiles: [
        ...studioPaths.map((source) => ({ source, destination: `${studioOrigin}${source}` })),
        ...certificationPaths.map((route) => ({
          source: `/${route}/:path*`,
          destination: `/api/certification/${route}/:path*`,
        })),
      ],
    };
  },
};

export default config;
