# Licensr landing

Install both packages from the repository root with `npm --prefix services/landing ci` and `npm --prefix services/certification ci`. Run `npm run dev`, `npm run build`, or `npm run typecheck` from `services/landing`. The Vercel project root is `services/landing` with sources outside that directory enabled. The design source is `DESIGN.md`. Data in `content/sample.ts` is illustrative and must be replaced with sourced data from `content/proof.ts` before publication.

Set `NEXT_PUBLIC_SITE_URL` to the confirmed public origin at build time to populate the sitemap. Until then, it is empty.

The on-chain activity counter on the home page reads `content/onchain-activity.json` at build time; the browser makes no RPC calls. To update it, rerun `scripts/onchain_activity.py`, replace the JSON and rebuild.


### Certification routes

The Next.js project forwards certification paths such as `/verify`, `/stand`,
and `/certificates/:uid/verify` to the existing Hono app. The app is compiled
from `services/certification` before the Next.js build.

Configure the [certification runtime variables](../certification/.env.example)
in the landing project's server environment. Set `PUBLIC_URL` to the public
site origin, and set `CERTIFICATION_BLOB_READ_WRITE_TOKEN` to the certification
public store token. The private store uses `PRIVATE_MANIFEST_READ_WRITE_TOKEN`.
The project-level `CRON_SECRET` authenticates the certification cron routes.

Verify the staged deployment with the existing certification identity and
Blob stores before promoting. Keep a single active schedule for each
certification cron job. Check any existing clients of the previous
certification URL before retiring its Vercel project.

### Issuer Studio

The main site proxies the Studio, Workspace API, and MCP discovery routes to
`STUDIO_ORIGIN`. This defaults to the deployed Workspace host. The public
methodology catalog uses the same origin as the site.

Before promoting these routes, configure the Workspace service with
`PUBLIC_URL=https://licensr.evallens.io` and add that origin to the existing
Privy app. At cutover, verify the wallet challenge domain, cookie session,
an existing issuer project, and the MCP resource metadata at the new origin.
Existing browser sessions and MCP clients must connect on the new origin.
