# W18 showcase components

Three self-contained components from the owner's references of 06.12 (`site-contract/REFS-2026-12-06.md`: Midlife 04 and 05, Babylon 02). Palette, Mona, Inter and the system monospace stack are ours. Nothing is committed.

## Files

- `components/showcase/marks.tsx`: inline copies of logobook masters. `StarOutline` is the star element path (`licensr-star-*.svg`) drawn as an outline. `LicensrMark` is `licensr-mark-color-*.svg` with fills from `--accent` and `--ink`, so one SVG serves both themes.
- `components/showcase/Marquee.tsx` (client): marquee divider.
- `components/showcase/BigWord.tsx` (client): "Certified." reveal.
- `components/showcase/EcosystemOrbit.tsx` (server section with Band, Section, Heading) and `OrbitDiagram.tsx` (client diagram). The split keeps `@/components`, which imports server-only proof types, out of the client bundle.
- `components/showcase/index.ts`: exports.
- `styles/showcase.css`: all styles, every class starts with `.sc-`, colours from theme tokens only.
- `app/layout.tsx`: one import added after `cards.css`.
- `app/page.tsx`: one import and three tags: `<Marquee/>` after the roles band, `<EcosystemOrbit/>` after "Who Licensr is for", `<BigWord/>` between `LogoConcreteBand` and the CTA band. No other edits.
- `qa/w18-check.cjs`: the CDP script that produced the numbers and screenshots below.

## Components

1. Marquee. One line of Mona 800, `clamp(64px, 10vw, 152px)`: 64 px at 320 to 390, 144 px at 1440. Phrases "Methodology", "Assessment", "Certificate", "Checked on Base", each followed by the open four-point star from the logobook in an orange outline (3 px, 2 px on phones, non-scaling stroke). Two identical groups move by `translate3d(0 → -50%)`, 52 s per cycle. Hover over the line pauses it. The Pause/Play button (`aria-pressed`, accessible name "Pause moving text" / "Play moving text") sits bottom right. The visual line is `aria-hidden`; a `sr-only` paragraph reads the phrase list once. The loop starts only after hydration, so without JS the line is static; under reduced motion the animation is off and the button is hidden.
2. Big word. "Certified." with an orange period. A container-query fallback (`24cqi`, about 95% of the width) is replaced after `document.fonts.ready` by a measured size that fills 99.5% of the content width; a ResizeObserver refits on resize. If the block is below the viewport at load, the word waits translated down inside a clipped line and rises once at 35% visibility: 820 ms, `cubic-bezier(.23,1,.32,1)`. Reduced motion, no JS, or a block already in view at load: static and visible.
3. Ecosystem orbit. Section "Who takes part." with the intro line from `content/site.ts` (the /how-it-works description, its second clause). Two tilted ellipses, 1 px `--line-strong`, non-scaling stroke; the colour Licensr mark in the centre. Inner ring: Issuers, Agents, Services. Outer ring: EAS, Base, ENS, x402. Nodes are outlined circles with monospace labels, real `<button>`s in two labelled lists ("Roles", "Built on"). Hover, focus or tap makes a node active (orange outline and label, one at a time, Issuers by default) and shows its one-line caption under the diagram. Each node's caption also sits in its list item and is linked by `aria-describedby`, so a screen reader gets both lists with captions. No rotation. Below 768 px the diagram becomes a vertical list: circle on the left, caption on the right, group names visible.

Captions reuse existing copy: home audiences (issuers, agent teams, services), `SITE.essence` (Base), proof copy for EAS, ENS and x402.

## Checks

- `npm run typecheck`: passed, no output.
- `npm run build`: passed, 20 pages generated.
- `grep -rEl 'internal/(wiki|notes)|pitch-v|agent-check/upload' .next/static | wc -l`: 0.
- CDP overflow on `/` after scrolling to the bottom (`qa/screenshots/w18/w18-checks.json`): `scrollWidth` equals the viewport at 320, 390, 768, 1024 and 1440. No orbit node leaves the viewport at any width.
- Big word fit, available width vs word width: 280 / 278.3 at 320, 350 / 348.4 at 390, 704 / 700.0 at 768, 896 / 891.5 at 1024, 1312 / 1305.8 at 1440 (328 px font). Without JS: 1312 / 1253 at 1440, 350 / 336 at 390, so it never overflows.
- Motion states at 1440: with motion, `sc-marquee` runs at 52 s and the big word ends at `matrix(1,0,0,1,0,0)` after the reveal. With reduced motion, animation `none`, toggle `display:none`, big word `static` with transform `none`. Without JS, marquee animation `none`, no toggle, word visible.
- Pause button: `<button type="button">`, name "Pause moving text", click sets `animation-play-state: paused` and `aria-pressed="true"`, the transform stays identical over 700 ms, the second click resumes. Size 85 × 32 px (target size ≥ 24 px). Text `#0A0A0A` on `#F3F3F2`, border `#808080` (3.6:1 on the light field). Tab from the "All terms" link lands on the button with a 2 px orange outline, offset 2 px.
- Orbit focus order with Tab: Issuers, Agents, Services, EAS, Base, ENS, x402, then the first FAQ item. Each focused node became the single active node (`data-active` count 1), showed its outline and updated the caption; `aria-describedby` resolves to the right caption for all seven.
- Screenshots in `qa/screenshots/w18/`: `{marquee,orbit,bigword}-{1440,390}-{light,dark}.png`, the same with `-reduced`, and `orbit-1440-light-focus-x402.png` (active state after keyboard focus).

## Fixed during the run

- The first build overflowed the big word by about 10%: the fit measured the box with its padding. It now measures the text line.
- The global `p{max-width:64ch}` capped the big word's line at 722 px on desktop. The line now sets `max-width:none`.
- On phones "SERVICES" touched the circle edge: phone circles are now 76 px. "x402" keeps its lowercase in the node.

## Notes

- Not checked with axe itself; the button and focus checks above were done by CDP script. Screen reader output was not listened to.
- Dark screenshots taller than the viewport show a seam in the page background noise near the bottom. It comes from capturing beyond the viewport, not from the components.
- SITE-RULES section 7 allows no new animation types; the marquee and the word rise were requested by the owner in this task, so the rule is overridden here.
- The star stroke is 3 px on desktop rather than the 2 px rule for large brand graphics, so it holds up next to 144 px Mona 800. One value to change in `showcase.css` if the owner prefers 2 px.
