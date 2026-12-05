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

## W15c: owner round on the home page (base 94b8a34, not committed)

Home hero
- Big `LockupIntro` top left. It is a `<button type="button" aria-label="Replay the Licensr logo animation">`, the video is muted with no controls, plays once when 50% of it enters the viewport, replays on click, Enter and Space. Without JS or under reduced motion it is a plain block with the static frame.
- Size by ratio: frame width = 8.68 × H1 size, so the wordmark cap height (0.378 of the frame height) is 1.5 × the H1 cap height (Mona 0.729 em) at every breakpoint. Measured at 1440×900: H1 92.57 px, cap 67.5 px; lockup 804×268, wordmark cap 101.3 px; ratio 1.50.
- Fit (`SIZES=… node qa/w15b-check.cjs 3417 -w15c-final`, output `qa/screenshots/w15c/hero-check.json`): hero band bottom equals the viewport and scrollWidth equals the viewport at 1440×900 (H1 92.6), 1280×800 (80), 1078×880 (69), 1024×768 (65.5), light and dark. 390: H1 42.9, lockup 372×124. Only flags outside the viewport: the passport frame corner svg (decorative, no scroll).
- H1 "AI" colour unchanged.

Marquee: pause button removed. Pauses on hover, on focus inside and off screen (IntersectionObserver sets `data-offscreen`); static under reduced motion.

Sandbox results (now "Use case 1/2"): no per-card caption or chips; equal-height cards via subgrid, rows on the same y in both cards; "*" footnote on the guarded value; count-up from threshold 0.35, 900 ms ease-out cubic, 90 ms stagger, once per page view, setTimeout fallback to final values. Screen readers get final values (`sr-only`), the animated digits are `aria-hidden`; reduced motion and no JS show final values.

Colours: light `--ink-2 #5A5A58`, `--line #D9D9D6`; dark `--ink #F3F3F2`. No other blue-greys found. `--ink-2` contrast: 6.23:1 on #F3F3F2, 6.91:1 on #fff, 5.59:1 on #E8E7E4.

FAQ: plus/minus icon 30 px (28 on phones), 2 px `--accent-text`, centred vertically, right aligned, 180 ms rotate, whole summary row clickable.

Orbit: inner nodes with line glyphs (Agents triangle, Issuers rosette, Services gate); outer nodes with official logos (EAS, Base, ENS, x402) as an ink mask, orange on the active node, original colours on hover and focus. The orbit pauses only on node hover or focus. Base ships as the blocky official wordmark; x402 has no colour file, so it stays ink.

Centre mark animation (code, `AnimatedMark`), 7 s loop: route draws 4–30%, holds to 82%, clears 82–95%; arrowhead lands 29–33% (−2 px, overshoot 0.6 px, settle), fades 90–95%; star scales to 1.08 at 40–46%, back by 56%; rosette turns once per 40 s. Pauses with the orbit and off screen; static under reduced motion. Size about 1.3× (clamp 94–156 px).

Letter spacing (HarfBuzz gap check `python3 qa/w15c-tracking.py`, minimum gap between glyphs): home H1 +0.005em 0.75 px at 92.6 and 1.0 px at 42.9; inner H1 0 0.75 px; H2 +0.01em 0.75 px (56) and 1.0 px (32); BigWord +0.005em 3.5 px; marquee +0.005em 1.25 px; proof figures −0.01em 1.5 px. SITE-RULES §2 updated.

/methodology: edge masks removed from `.hero-mark` and `.lockup-intro`; frames at 0.5, 1.5, 3 s in `qa/screenshots/w15c/`. The video field matches the page in both themes. Remaining softness at about 3 s is motion blur baked into the video (wordmark sliding in) and needs a re-render, not CSS. Version/Draft/Author line and Draft labels removed.

## W15d: owner site-wide round

1. Sticky split heading from 1280 px: the heading block sticks at header + 24 px (measured top 112 px while the section top is at −151 px) and leaves with the section; `StickySplitGuard` sets `.no-sticky` when the block is taller than the viewport minus header and 48 px. Shots: `qa/screenshots/w15d/methodology-sticky-1440-{light,dark}.png`.
2. "Not real" markers removed. Visible-text scan of every built page (styleguide and motion excluded) for draft, demo, synthetic, sample, sandbox, mock, placeholder, "not production", planned: 0 hits (`python3 markers.py | wc -l` → 0); meta descriptions: 0 hits. Data fields kept (`sample`, `planned` in proof.ts untouched); sample rows filtered out of the public registry table; planned items dropped, never relabelled. Removed or rewritten strings:
   - Status chips: "Demo", "Demo, on the stand", "Demo · x402 sandbox", "Planned", "Planned for live use", "Draft v0.3 design", "Version 0.3 · Draft · Author and issuer: …".
   - Journey statuses "Demo for criteria with thresholds…", "Demo for enrolment in the sandbox…", "Demo for the journal and the outcome computed by code." → "On the stand: …".
   - "Records shown on this site live on Base mainnet. Demo records use a demo issuer key and a synthetic manifest…" → first sentence only.
   - "This record comes from a release check with a demo issuer key and a synthetic manifest." and "Demo issuer key, synthetic manifest" → removed; "the current demo uses a demo issuer key and says so on every record" → removed.
   - "Rows marked Sample illustrate statuses…" → removed.
   - "Runs in the demo service or the local sandbox. Shown with its caption.", "Local sandbox run, 10 sessions per cell", "One mini-0.2 session from the local sandbox" → removed or "One mini-0.2 session".
   - "Sandbox", "Sandbox results →", "See the sandbox results", `/proof#sandbox` → "Test runs", "See the results →", `/proof#test-runs`.
   - "The demo stand runs…", "Open the demo stand", "so we run it as a guided demo", "work today on the demo stand; the AI methodology builder is planned" → "The stand runs…", "Open the stand", "so we walk you through it", "work today on the stand".
   - "The sandbox checked signatures offline. No funds moved on chain…", "in this sandbox only", "the sandbox charged nothing", "the service, the sandbox and the records" → "in these test runs only", "the test service charged nothing", "the test services".
   - "The draft specifies…", "Each situation in the draft tests one requirement.", "The local x402 sandbox runs two simplified versions…" → "Version 0.3 specifies…", "Each situation tests one requirement.", "Two simplified versions of this methodology run today on x402."
   - Planned clauses: "Signed presentation with each request is planned.", "Signing each request (RFC 9421) is planned.", "signed presentation and monitoring after issuance are planned", "Issuer review of disputes is planned", "…disputed results and feedback about missing evidence are planned", "a drop-in SDK and a check before the x402 invoice are planned", "with each request and the check before the x402 invoice are planned", "Planned. This is how a paid x402 service will admit agents" → removed; the /proof Planned section and the AI assessor glossary entry are not rendered. The how-it-works #access section keeps its future tense.
3. Dark card `.card--ink` (cards.css section 10): no fill, 1 px #2B2B2B, corners 2 px #F3F3F2 top left and #FF650F bottom right, arms min(112 px, 40%) × min(80 px, 40%), radius 12. Applies on ink bands and in the dark theme; `.card--ink` on the light field fills #0D0D0D. Shots: `ink-cards-1440-{light,dark}.png`. SITE-RULES §8 and `site-contract/card-kit/README.md` updated.
4. `.kw` key terms: `--accent-text`, 500, mono 0.95em for file names, first mention, at most 3 per paragraph, never in headings, buttons or links (`Kw`, `kwText()`). Contrast: #A83200 on #F3F3F2 6.06:1, on #fff 6.73:1; #FF8547 on #050505 8.44:1, on #0D0D0D 8.05:1.
5. /methodology stand section: "How the stand checks", present tense, "Version 0.3 specifies 20 sessions…", `llms.txt` in mono.
6. /proof: legend, demo note and Planned section removed; section renamed "Test runs" (`#test-runs`); Demo/Planned chips dropped site-wide (ProofStat shows a chip only for confirmed).
7. Rhythm. Band order after (L light, I ink, conc concrete, wall engraved, ACC accent; section index nav omitted):
   - home: L,I,L,I(marquee),L,wall,I,conc,L,I,L,conc,I,L,I,logo-conc,L(bigword),ACC
   - how-it-works: L,I,L,wall,I,L,conc,I,L,I,conc,I
   - methodology: L,I,L,I,conc,L,I,conc,L,ACC
   - proof: L,I,L,I,wall,L,I,conc,L,ACC
   - about: L,I,L,conc,I,L,wall,I
   No two light bands in a row; concrete images 01–04 rotate, square crops under 560 px. Persona and pricing pages are one hero plus the engraved wall (items 9 and 10). Thumbnails: `qa/screenshots/w15d/rhythm-*-{before,after}.png`. Components moved onto ink use the dark palette (tables, chips, cards, the certificate plate keeps its featured frame).
8. Persona document objects (`components/DocObject.tsx`, passport classes): /issuers "Issuer Application" (flag, steps 01–04, current step orange), /agents "Agent Version" (star, "Bound to one version" chip), /acceptors "Access Decision" (route split, status and Admit/Refuse computed on the client by the passport helper). Values only from proof.ts and page copy. Deviation: the Access Decision policy row reads "Issuers you trust", not RFC 9421, because request signing is not live. Shots: `{issuers,agents,acceptors}-hero-{1440,390}-{light,dark}.png`.
9. /agents: stub photo `stage-assessment.webp` and wall `band-seals-wall` (band-agents-wall is already on home). The three persona pages share one structure.
10. /pricing: "Who pays" object (Free as an ink chip with the orange star, no numbers), photo `stage-certificate.webp`, wall `band-seals-wall` (band-route-wall is on /about, its neighbour in the footer). Copy: "The model:", the "Payment terms are not decided yet…" sentence removed. Shots: `pricing-hero-1440-{light,dark}.png`, `pricing-hero-390-light.png`.
11. /about founders: photos 360×360 shown at 160 px, radius 12, alt = name, name Mona 700, role caps label, card outline works in both themes; copy unchanged. Shots: `about-founders-1440-{light,dark}.png`, `about-founders-390-light.png`.

Checks (this round, port 3417)
- `npx tsc --noEmit`: passed. `npm run build`: passed. Leak grep on `.next/static`: 0. Visible em/en dashes in built pages: 0.
- `node qa/w15-check.cjs 3417` (16 routes × 320/390/768/1024/1440 × themes, `qa/screenshots/w15d/check.json`): no overflow; problems only the known 320 px H2 on 3 lines on / and /about.
- Persona heroes: gap H1 to document 48 px, scrollWidth equals the viewport at 1440 and 390.
- Known limits: video motion blur (needs re-render); Base logo is the blocky wordmark; styleguide and motion pages not cleaned of markers; no second-agent review (worker rule). Nothing committed.
