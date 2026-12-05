# W4 implementation and QA

## Evidence

- `npm run typecheck`: `tsc --noEmit`, exit 0.
- `npm run build`: compiled successfully; TypeScript passed; 20/20 pages generated, routes static. Next warns that `metadataBase` falls back to localhost when neither public origin environment variable is set.
- Fresh `npm run start -- --port 3194` after the last build. Headless Chrome CDP measured `document.documentElement.scrollWidth === innerWidth` at 320, 390, 768 and 1440 on all 15 routes including the styleguide: `OVERFLOW []`.
- Headless Chrome at 390: mobile menu opened (`aria-expanded=true`), Escape closed it and returned focus (`false, true`), theme button set and saved dark (`dark, dark`), navigation to Proof closed the menu (`/proof, false`).
- Headless Chrome with the clock set to 2026-12-06 02:39 UTC: certificate stamp `EXPIRED` after hydration.
- `grep -rn '—\|–' app components`: no matches; `rg 'content/sample|hellomrv|t\.me/hellomrv' app components`: no matches.
- 22 full-page Chrome captures in ignored `qa/screenshots/w4/`: five pages at 390 and 1440 in both themes; home and proof additionally at 320 light. Lazy images were decoded before capture.

## Visual comparison with refs 15, 19 and 20

1. Ref 15's asymmetric hero structure is reflected in the text and concrete plate split.
2. The hero uses the supplied concrete certificate image and an orange physical plane.
3. The architecture band and stage photographs repeat the black-and-white material language of ref 15.
4. Mona Sans headlines and orange periods echo the poster scale of ref 19.
5. Light and dark bands separate the sections, including in the dark theme.
6. Outlined steps and the plate cells use the brand's structured lines.
7. The certificate uses a rounded shell with square cells, close to ref 20's plate grammar.
8. The design is more restrained and text-heavy than ref 19, especially on mobile.
9. The hero remains a split photograph and interface plate rather than ref 15's full-width three-dimensional composition.
10. The large results section and data tables trade the sparse visual impact of ref 20 for factual detail.

## Remaining risks and deviations

- The full methodology stand is explicitly labelled Planned, even though the source copy describes its intended operation in present tense. The content worker's public evidence links are still being prepared; the site does not render internal `source` fields.
- Set `NEXT_PUBLIC_SITE_URL` or `VERCEL_URL` during deployment. Without a confirmed origin the sitemap is empty, robots lacks its sitemap line, canonical URL and Organization URL/logo are omitted, and Next uses localhost for social metadata. The landing project URL has not been supplied.
- Certificate status is built into static HTML and corrected after hydration, including the exact expiry time. If JavaScript is disabled, a build produced before expiry remains stale after expiry until rebuilt; a dynamic server or a rebuild is needed for that case.
- Registry data and the certificate use their public EAS URLs. Other fact source links wait for the content worker's `publicUrl` values.
- The founder placeholder and contact section use owner-confirmed EvalLens contact details, replacing Telegram copy. Source Markdown was not changed.
- The review's nonessential asset cleanup was deferred: original full fonts and duplicate logo files were left in place for compatibility; runtime uses the new Latin WOFF2 subsets. Existing `next-env.d.ts` remains tracked.
- Font subsets do not set an explicit CSS `unicode-range`. The styleguide demonstrates `AgentUnitCard` with sample and href props; it has no separate status prop. Footer and page copy still need independent content and accessibility review, especially the planned-versus-live wording in the source brief.
- No commit, push or deployment. No live EAS transaction or production verification was run.

## Screenshot paths

- `qa/screenshots/w4/about-1440-dark.png`
- `qa/screenshots/w4/about-1440-light.png`
- `qa/screenshots/w4/about-390-dark.png`
- `qa/screenshots/w4/about-390-light.png`
- `qa/screenshots/w4/home-1440-dark.png`
- `qa/screenshots/w4/home-1440-light.png`
- `qa/screenshots/w4/home-320-light.png`
- `qa/screenshots/w4/home-390-dark.png`
- `qa/screenshots/w4/home-390-light.png`
- `qa/screenshots/w4/how-it-works-1440-dark.png`
- `qa/screenshots/w4/how-it-works-1440-light.png`
- `qa/screenshots/w4/how-it-works-390-dark.png`
- `qa/screenshots/w4/how-it-works-390-light.png`
- `qa/screenshots/w4/methodology-1440-dark.png`
- `qa/screenshots/w4/methodology-1440-light.png`
- `qa/screenshots/w4/methodology-390-dark.png`
- `qa/screenshots/w4/methodology-390-light.png`
- `qa/screenshots/w4/proof-1440-dark.png`
- `qa/screenshots/w4/proof-1440-light.png`
- `qa/screenshots/w4/proof-320-light.png`
- `qa/screenshots/w4/proof-390-dark.png`
- `qa/screenshots/w4/proof-390-light.png`
