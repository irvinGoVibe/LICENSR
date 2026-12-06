# Licensr landing

Install both packages from the repository root with `npm --prefix services/landing ci` and `npm --prefix services/certification ci`. Run `npm run dev`, `npm run build`, or `npm run typecheck` from `services/landing`. The Vercel project root is `services/landing` with sources outside that directory enabled. The design source is `DESIGN.md`. Data in `content/sample.ts` is illustrative and must be replaced with sourced data from `content/proof.ts` before publication.

Set `NEXT_PUBLIC_SITE_URL` to the confirmed public origin at build time to populate the sitemap. Until then, it is empty.

The on-chain activity block on the home page reads `content/onchain-activity.json` at build time. To update that snapshot, rerun `scripts/onchain_activity.py`, replace the JSON and rebuild. The **Presentations** counter loads separately from the [public certification API](../../internal/wiki/architecture/contracts/certification-api.md#get-receiptspresentations--публичный). The browser makes no RPC calls.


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

### Read-only preview

Vercel Preview runs certification in read-only mode. Local development can
enable the same mode with `CERTIFICATION_READ_ONLY=true`. Set the public
`LICENSR_ATTESTER`, `SCHEMA_UID_ACCREDITATION`, `SCHEMA_UID_MASTER`, and
`SCHEMA_UID_AGENT` values. `ETH_RPC_URL` enables ENS resolution and
`CERTIFICATION_PUBLIC_BLOB_URL` is the HTTPS origin of the public manifest
store. `RPC_URL` defaults to the Base RPC.

Preview serves existing certificates and public manifests. Issuance, stand
sign-in, receipt submission, and scheduled jobs are disabled.

### Issuer Studio

The main site proxies the Studio, Workspace API, and MCP discovery routes to
`STUDIO_ORIGIN`. This defaults to the deployed Workspace host. The public
methodology catalog uses the same origin as the site.
The catalogue at `GET /public/methodologies` includes Studio publications and
the AX1 Public Q-Verdict x402 entry from the public Verify issuer profile.
The AX1 entry is available only while Verify confirms the designated Master
Certificate and its assessment version. Its detail endpoint is
`/public/methodologies/ax1-q-verdict-public-x402`; the optional `version` query
accepts that exact Master Certificate UID. The entry links to the Studio
application when Workspace confirms intake is open for the designated Master.
`priceMicros` and `publishedAt` stay `null`. The programme's x402 payments are
quoted by the AX1 resource.

Before promoting these routes, configure the Workspace service with
`PUBLIC_URL=https://licensr.evallens.io` and add that origin to the existing
Privy app. At cutover, verify the wallet challenge domain, cookie session,
an existing issuer project, and the MCP resource metadata at the new origin.
Existing browser sessions and MCP clients must connect on the new origin.
