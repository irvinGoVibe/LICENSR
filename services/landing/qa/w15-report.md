# W15 report

## Video field on the light theme (fix on top of 44a3c2a)

- Problem, measured on 1440 light screenshots after the intro finished (luma, page field 241.7): the HeroMark box on / was lighter than the page; the LockupIntro box on /methodology was darker (239.6). Both edges were visible under a 16x contrast stretch.
- Fix in styles/global.css, light theme only and only on plain bands: `filter:brightness(1.012); mix-blend-mode:darken` on `.hero-mark` and `.lockup-intro`. Darken removes a field lighter than the page; the 1.2% lift makes the darker lockup field lighter than the page so darken removes it too. The blend sits on the box, not the `<video>`: the box mask isolates its children, so a blend on the video would only mix with the box's own poster background (and the poster logo would show through during the intro). Dark theme, ink bands and the orange band are unchanged (computed `mix-blend-mode: normal` in dark).
- Result: box field equals the page field on both pages (241.65 vs 241.66 on /methodology, 241.64 on /), no edge under the 16x stretch. Logo colours: dark strokes unchanged (5,5,5 and 14,14,17), orange shifts by 2 to 3 levels (183,56,8 to 185,57,8; 217,72,6 to 220,73,6).
- Screenshots: qa/screenshots/w15/video-blend-{methodology,home}-1440-light-{before,after}.png and the matching `-contrast16x-{before,after}.png` crops. Captured with motion on, after the video ended.
- `npm run typecheck` and `npm run build` passed; leak grep 0.

## Home page: section standard, hero, brackets, copy deck (task_51a65b8dc9ed, home first)

What changed
- Section standard written to `site-contract/SITE-RULES.md` §8 (shared folder outside git) and §2/§6 rows updated. Implemented in the new `styles/sections.css`, loaded last in `app/layout.tsx`: one H2 size (32 to 56 px), one inner H1 size, home H1 44 to 104 px, section padding 96/72/48, label/H2/intro gaps 16/24, content gap 48 (32 on phones), `.section--split` 12-column layout from 1280 px (stacked below, so long H2s do not break into 4 lines at 1024).
- Shared components in `components/index.tsx`: `SectionHead` (mono caps label with orange dot, H2, intro), `NumberedList` (01, Inter 600 title, 1 px lines), `Terminal` (ink mono block with "+" corners, used by `AssessmentLog` and `MethodologyLog`), `Button tertiary`; secondary button is ink-filled. New `components/StepGlyph.tsx`: line illustrations for step cards.
- Card hover brand brackets in `styles/motion.css` (`.card--bracket`): orange left and ink right brackets 8 px outside, ink outline, orange title, 180 ms, same on focus-within, instant with reduced motion. Used on step cards and role cards.
- Home hero: small HeroMark top-left, H1, subline, lead, buttons on the left, compact passport on the right with its top level with the H1 (264 px at 1440x900, passport bottom 744 px); stacked on phones.
- Home copy from `copy-deck-v2.md` home section, only strings backed by `content/proof.ts`; both sandbox tests and "See the live certificate" kept. Skipped: the "Institutional Infrastructure" label, the stat pair, the old notes and the hackathon card (listed under the pitch vs site data discrepancies or not backed by proof.ts). The journal section keeps its old copy. Audiences became a numbered pilot list with links instead of a third card grid.
- Showcase: `styles/showcase.css` imported; `Marquee` after the roles band, `EcosystemOrbit` after the pilot section (its heading switched to `SectionHead`), `BigWord` before the CTA.
- Inner pages (`how-it-works`, `proof`, `about`, `methodology`) partly moved to `SectionHead`/`section--split`/`NumberedList`, copy unchanged. They compile; finishing them is left for a later dispatch.

Checks (production build)
- `npm run typecheck`: passed.
- `npm run build`: passed.
- `grep -rEl 'internal/(wiki|notes)|pitch-v|agent-check/upload' .next/static | wc -l`: 0.
- `ROUTES=/ node qa/w15-check.cjs 3416` (`qa/screenshots/w15/check-home.json`): `scrollWidth` equals the viewport at 320, 390, 768, 1024, 1440 in light and dark; no element outside the page; no heading wider than its box or broken mid-word. Known: at 320 px "Every outcome points to a journal line." and the CTA H2 take 3 lines at 32 px; at 1440 the journal H2 takes 3 lines in its 4-column split column.
- Earlier full run on all routes (`check.json`, before the home copy rewrite) also had no overflow.

Screenshots (`qa/screenshots/w15/`)
- `home-{1440,390}-{light,dark}.png`, `home-fold-1440x900-{light,dark}.png`, `home-fold-390x844-{light,dark}.png`.
- Hover: `hover-role-card-1440(.png|-dark.png)`, `hover-step-card-1440(.png|-dark.png)`, `hover-pilot-row-1440.png`.
- Inner pages before the home rewrite: `{how-it-works,proof,methodology}-{1440,390}-{light,dark}.png`.

Nothing committed.
