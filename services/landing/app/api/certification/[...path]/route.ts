import { createCertificationApp, createReadOnlyCertificationApp } from "../../../../../certification/dist/runtime.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

let app: ReturnType<typeof createCertificationApp> | undefined;

async function forward(
  request: Request,
  { params }: { params: Promise<{ path: string[] }> },
) {
  const { path } = await params;
  const url = new URL(request.url);
  url.pathname = "/" + path.map(encodeURIComponent).join("/");

  const readOnly = process.env.VERCEL_ENV === "preview" || process.env.CERTIFICATION_READ_ONLY === "true";
  if (!app) {
    const env = {
      ...process.env,
      PUBLIC_URL: readOnly
        ? (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : url.origin)
        : (process.env.PUBLIC_URL ?? "https://licensr.evallens.io"),
      BLOB_READ_WRITE_TOKEN: process.env.CERTIFICATION_BLOB_READ_WRITE_TOKEN,
    };
    app = readOnly ? createReadOnlyCertificationApp(env) : createCertificationApp(env);
  }
  return app.fetch(new Request(url, request));
}

export {
  forward as GET,
  forward as HEAD,
  forward as OPTIONS,
  forward as POST,
  forward as PUT,
};
