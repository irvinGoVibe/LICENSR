# W6 content, motion and review handoff

## Verification

- `npm run typecheck`: `tsc --noEmit`, exit 0.
- `npm run build`: compiled successfully and generated 20/20 pages; 19 static routes plus the motion demo, which is dynamic. Without an origin environment variable Next warns that it uses localhost for social metadata.
- Fresh `npm run start -- --port 3196` after the final build. Headless Chrome CDP checked document scroll width against viewport width on all 16 routes at 320, 390, 768, 900 and 1440 px; see `/tmp/licensr-w6-final2.log`.
- At simulated `2026-12-06T02:39:00Z`, plate reads `Expired`; all three real registry rows read `Expired`. Server HTML before hydration says `Valid when checked`, with the actual check date and expiry, never bare `VALID`.
- Reduced motion: stamp opacity 1, transform none; home arrow and role connector clip-path none; log line opacity 1.
- Header width: at 320, 390, 768 the horizontal Licensr image is 168 px; at 900 and 1440 the full lockup is 252 px. Menu opens, Escape closes and returns focus, navigation closes it, and theme selection persists.
- First-load network entries for the light theme contained only `hero-plate-light-web.webp`; dark is selected by CSS and is loaded on theme change. Recompressed hero files are 172552 and 168850 bytes.
- Grep for `.source`, `.sourceRelease`, `.verdictSource` rendering, em/en dashes, and `hellomrv` in app/components: no matches. Public HTML for `/` contains no `internal/wiki/` or `internal/notes/` paths.
- HTML has one preload for each font. All in-page CTA anchors found in `content/site.ts` resolved in server HTML. `git diff --check` passed.
- Eight screenshots under `qa/screenshots/w6/`, home and proof at 390/1440 in light/dark; captured in reduced-motion mode so all content is in its final state.

## R3 findings

1. Valid, fixed accent-band focus colour with `--on-accent`.
2. Valid, resolved by owner decision: mobile horizontal Licensr logo, full desktop lockup, EvalLens line in mobile menu.
3. Valid, planned service actions and the draft stand are future tense; signed request presentation and dispute review are explicitly planned.
4. Valid, fact-review changes were propagated to the TSX pages and shared data; practical shared content uses `SITE`, `roles`, `founders`, `contactLinks` and `proof.ts`.
5. Valid, static HTML now shows a dated historical check; hydration computes the current expired/revoked status with the supplied helpers. A revocation occurring after the stored check requires the linked live check.
6. Valid, origin precedence is `NEXT_PUBLIC_SITE_URL`, then `VERCEL_PROJECT_PRODUCTION_URL`; pages under this task add canonical URLs when an origin exists. Configure an actual origin at deployment; without one the sitemap is empty and OG metadata defaults to localhost. The separately owned brand route was not edited and needs its owner to add its canonical.
7. Valid, a theme-specific CSS image and one matching high-priority preload replace two eager images, with smaller WebP derivatives.
8. Valid, dark footer now uses the distinct ink-band colour.
9. Valid, footer presentation capitalizes the EvalLens navigation labels.
10. Valid, tables use tabular numerals and real expiry dates display in UTC.
11. Valid, evidence links now use `publicUrl`; links to internal `source` are not rendered or sent as client component props.
12. Partially valid: neutral pre-hydration theme label, one font preload each and correct EvalLens logo aspect ratio are fixed. Legacy `/favicon.ico` was not added because the supplied `app/icon.svg` provides the actual brand favicon to browsers; original full fonts and duplicate SVGs remain for compatibility and are not used by the landing runtime.

No edits were made to `app/brand/**` or `public/brand-kit/**`; no commit, push or deploy. Browser validation used local headless Chrome, not a live deployment. Source Markdown and motion primitives were not modified.

## Screenshot paths

- `qa/screenshots/w6/home-1440-dark.png`
- `qa/screenshots/w6/home-1440-light.png`
- `qa/screenshots/w6/home-390-dark.png`
- `qa/screenshots/w6/home-390-light.png`
- `qa/screenshots/w6/proof-1440-dark.png`
- `qa/screenshots/w6/proof-1440-light.png`
- `qa/screenshots/w6/proof-390-dark.png`
- `qa/screenshots/w6/proof-390-light.png`
