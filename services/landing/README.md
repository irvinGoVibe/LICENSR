# Licensr landing

Run `npm install` then `npm run dev`. Build with `npm run build`; check types with `npm run typecheck`. Set the deployment project root to `services/landing`. The design source is `DESIGN.md`. Data in `content/sample.ts` is illustrative and must be replaced with sourced data from `content/proof.ts` before publication.

Set `NEXT_PUBLIC_SITE_URL` to the confirmed public origin at build time to populate the sitemap. Until then, it is empty.

The on-chain activity counter on the home page reads `content/onchain-activity.json` at build time; the browser makes no RPC calls. To update it, rerun `scripts/onchain_activity.py`, replace the JSON and rebuild.
