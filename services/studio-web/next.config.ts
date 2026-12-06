import type { NextConfig } from "next";

// The Studio lives at /studio on the same origin as the issuer workspace API (cookie session, Origin check).
// STATIC_EXPORT=1 builds a static folder for Caddy; otherwise `next start` proxies every non-Studio path to the API.
const API = process.env.API_ORIGIN ?? "http://127.0.0.1:3300";
const exportMode = process.env.STATIC_EXPORT === "1";

const config: NextConfig = {
  turbopack: { root: __dirname },
  basePath: "/studio",
  ...(exportMode
    ? { output: "export" as const, distDir: "out", trailingSlash: true, images: { unoptimized: true } }
    : { async rewrites() { return { beforeFiles: [], afterFiles: [
      { source: "/names/ax1.licensr.eth/issuer", destination: "https://licensr.evallens.io/names/ax1.licensr.eth/issuer", basePath: false as const },
    ], fallback: [{ source: "/:path*", destination: `${API}/:path*`, basePath: false as const }] }; } }),
};
export default config;
