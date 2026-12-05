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

## W15b: home hero fits the first screen, text-only section, orbit rotation (task_1d38108f263d)

Hero (`app/page.tsx`, `styles/sections.css` §11)
- The mark-only `HeroMark` at the top left is replaced by `LockupIntro` (logo with wordmark, 3:1, same play-once-on-view, poster first, poster only with reduced motion). Box height `clamp(40px,7.1svh,64px)`, width 3x: 192x64 at 1440x900, 170x57 at 1280x800, 164x55 at 1024x768. The box shifts left by 5% of its width so the drawn logo lines up with the H1. Phones: `min(240px,52vw)` (203 px at 390). `components/HeroMark.tsx` is no longer used on any page; the file is kept.
- From 900 px wide the hero section fills the screen under the sticky header exactly (`min-height: 100svh - header - padding - 1px band border`, content centred), so the next band starts at the viewport bottom. H1 `min(vw-based size, 11.5svh)`, padding `clamp(24px,4.5svh,56px)`, tighter gaps and smaller sub/lead at `max-height:820px`, compact passport cells there, and at `max-height:799px` the passport note and the "Checked" line are hidden (status, all fields, UID and links stay).
- Passport never clipped: 900 to 1279 px uses two columns `minmax(0,1fr) clamp(380px,46%,500px)` (card at least 360 px, head wraps), 1280+ keeps the 12-column 7/5 split, below 900 the passport stacks under the text.

Measured (`node qa/w15b-check.cjs 3416`, production build, reduced motion; `qa/screenshots/w15b/check.json`), light and dark identical:

| Viewport | Hero band bottom | Next band top | scrollWidth | Passport right / bottom |
|---|---|---|---|---|
| 1440x900 | 900 | 900 | 1440 | 1366 / 767 |
| 1280x800 | 800 | 800 | 1280 | 1206 / 696 |
| 1078x880 | 879.98 | 880 | 1078 | 1004 / 757 |
| 1024x768 | 767.97 | 768 | 1024 | 950 / 673 |
| 390x844 | 1316 (scrolls, order unchanged) | 1316 | 390 | 360 / 1257 |

- Extra sizes (`check-extra.json`): 1063x880 (1078 with a scrollbar), 960x720, 900x800, 1200x760, 1366x768, 1536x864 all end at the viewport bottom with no horizontal overflow; 768x1024 stacks and scrolls (allowed).
- Before the fix (`check-before.json`): 1280x800 and 1024x768 overflowed (band bottom 841 and 872), at 1078x880 and 1440x900 the hero ended at 841 and the black band showed below it.
- With motion on, the lockup video plays once (ended at 4.9 s) and holds the last frame (`home-fold-1440x900-light-motion-after-intro.png`).

Text-only section (owner, "Before you pay")
- `SITE-RULES.md` §8: new row "Вводный абзац → текст (текстовая секция) 24" and a third section type `.section--text`; the split section is now only for structured content (list, cards, table, terminal, diagram).
- Home `#why` is now `.section--text`: label, H2, the question as the intro (lead size), the paragraph 24 px under it, max 64ch. Other home split sections hold a numbered list (`#access`, `#audiences`), a terminal (`#log`) or a question list (`#questions`), so they stay split.
- Screenshots: `why-1440-{light,dark}-{before,after}.png`.

Orbit rotation (`components/showcase/OrbitDiagram.tsx`)
- Inner ring (Issuers, Agents, Services) clockwise, one turn in 70 s; outer ring (EAS, Base, ENS, x402) counter-clockwise, one turn in 105 s; linear. One rAF loop writes `transform: translate3d()` per node from the start angles (the static layout); ring and stage sizes come from a ResizeObserver, nothing is measured per frame. Labels stay upright.
- Paused while the pointer is over the diagram, while a node has focus, while the section is off screen (IntersectionObserver), on phones (list view) and with reduced motion (static layout as before). The active orange node works as before.
- No overlap by construction: nodes on one ring stay at least 230 diagram units apart, the rings at least 112 units apart; the loop runs only while a node is at most 104 units wide, otherwise the orbit stays still (this happens below about 960 px wide).
- `node qa/w15b-orbit.cjs 3416` (`orbit-check.json`): nodes moved between the two shots 4 s apart; over 10 s at 1440: 600 frames, 0 long tasks, smallest gap between two nodes 28 px, node to centre mark 56 px; paused on hover and off screen: true; reduced motion: no transforms. Screenshots: `orbit-1440-motion-{a,b}.png`, `orbit-1440-reduced.png`.

Checks
- `npx tsc --noEmit`: passed. `npm run build`: passed. Leak grep on `.next/static`: 0.
- `ROUTES=/ node qa/w15-check.cjs 3416`: no overflow; only the known 320 px CTA H2 on 3 lines.
- Screenshots: `qa/screenshots/w15b/home-fold-{1440x900,1280x800,1078x880,1024x768,390x844}-{light,dark}.png` (and `-before` versions).
- Not done: no second-agent review (worker rule: no helper agents). Nothing committed.
