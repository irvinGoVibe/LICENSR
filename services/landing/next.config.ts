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

const config: NextConfig = {
  outputFileTracingRoot: repositoryRoot,
  turbopack: { root: repositoryRoot },
  async rewrites() {
    return certificationPaths.map((route) => ({
      source: `/${route}/:path*`,
      destination: `/api/certification/${route}/:path*`,
    }));
  },
};

export default config;
