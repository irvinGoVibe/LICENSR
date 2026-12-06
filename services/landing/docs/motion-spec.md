# Licensr website: motion spec

Status: final, implemented by the animator (Claude) on 05.12.2026. Code: `styles/motion.css`, `components/motion/`. QA page: `/motion` (noindex). Evidence: `qa/motion/`. Contract: `site-contract/DESIGN.md` section 8 overrides any skill default, including skills that say reduced motion means "fewer and gentler". Here reduced motion means static.

Build order: every page must be complete and correct with all motion removed. Motion only adds the moments below to an already final static state.

## 1. Motion thesis

Licensr motion is a record being made: a line that connects the roles, a journal that fills line by line, a stamp that lands once. Each motion explains a step of certification and then stops. Nothing loops, nothing floats, nothing decorates. The focal moment of the whole site is the certificate stamp on the plate: once per page, after the plate is in view.

Budget per page: one line draw per section that has a step route, one stamp, one log reveal, press and hover feedback, the route transition. Nothing else.

## 2. Tokens (final, in `styles/motion.css`)

```css
--dur-press: 120ms;      /* M1 */
--dur-ui: 160ms;         /* M2 arrow, ink fill */
--dur-start: 240ms;      /* delay before the stamp */
--dur-line: 600ms;       /* M3, whole route */
--dur-stamp: 960ms;      /* M4, inside 840 to 1100ms */
--dur-route-out: 160ms;  /* M6 old content */
--dur-route-in: 240ms;   /* M6 new content, after 60ms: 300ms total */
--dur-logo: 1500ms;      /* M7, cap 1700ms */
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-line: linear;     /* M3; M5 uses steps(1, start) per line */
```

No springs, no bounce, no flashes. Only `transform`, `opacity` and `clip-path` animate. Colour changes (hover fills, theme switch) are instant swaps, so a theme switch never animates colours. No animation library anywhere.

## 3. Allowed motions (DESIGN.md section 8)

| Code | Motion | Spec | Trigger |
|---|---|---|---|
| M1 | Press feedback | `translateY(1px)`, 100 to 160ms, ease-out | `:active` on buttons and links styled as buttons |
| M2 | Hover | Primary: fill to `--accent-hover`, arrow moves 2 to 4px. Secondary: ink fill, text flips. Links: underline 1px to 2px. 160ms | Only under `@media (hover:hover) and (pointer:fine)` |
| M3 | Line draw | Connector or arrow revealed with `clip-path: inset()` along its direction, 600ms linear for the whole route, split across its segments in DOM order | Once per group, first time 40% of the group (or 40% of the viewport for tall groups) is in view |
| M4 | Certificate stamp | Status word: `scale(1.04)` to `scale(1)` plus opacity 0 to 1, 960ms ease-out after 240ms | Once per page, stamp word 90% in view |
| M5 | Assessment log reveal | Lines appear whole, one by one (`steps(1, start)`), 320ms per line, capped so the log ends by 4.5s; click on the log or any key press jumps to the final state | Once per page, log 40% in view |
| M6 | Route transition | React `<ViewTransition>`, crossfade or hard clip, 400ms max, header pinned (`view-transition-name` on header with `animation: none`) | Internal navigation |
| M7 | Logo intro | Inline SVG overlay of the mark over the real lockup img: frame wipes, asterisk opens, seal stamps, corner marks appear. 1.5s. Wordmark and "by EvalLens" visible from the first frame; hero text untouched | Full page load of `/` only, once per session (sessionStorage, try/catch) |

Banned: fade-up on every section, infinite marquees, rolling decorative counters, parallax, smooth scroll (Lenis, ScrollSmoother), cursor followers, glitch, split text on every heading, typing loops, window chrome, anything longer than 5s without a pause control.

## 4. Per-page map

Section ids match `content/pages/*.md`.

### Home `/`

| Section | Allowed | Final static state |
|---|---|---|
| `hero` | M7 (logo, first visit), M4 on the plate stamp, M1, M2 | H1, promise, body and CTAs visible at first paint. Plate shows the stamp from `certificateStampAt()` (VALID or EXPIRED) at full opacity and scale 1 |
| `roles` | M3 on the frame connector between the four role nodes | All four nodes, numbers, edge labels and the connector fully drawn |
| `chain` | M3 on the step arrows | Four steps, all arrows drawn |
| `why` | none | Text |
| `sandbox` | none (no counter roll on the big stat) | Table and caption visible |
| `live` | none | All cells visible |
| `log` | M5 | All 8 log lines and the outcome line visible |
| `audiences` | M2 on rows | Rows visible |
| `questions` | native `<details>` open and close, no custom animation | Open on desktop |
| `cta` | M1, M2 | Band and buttons visible |

The stamp in `hero` is this page's one M4. Do not stamp again elsewhere on Home.

### How it works `/how-it-works`

| Section | Allowed | Final static state |
|---|---|---|
| `hero` | M1, M2 | Text and CTA |
| `roles` | M3 on the diagram connector | Diagram drawn |
| `journey` | M3 on the six-step route | All steps and status tags visible, route drawn |
| `records` | M3 on the links between the three record plates | Three plates linked |
| `agent-version` | none | Text and manifest card |
| `check` | none | List and status legend |
| `access` | M3 on the planned route, drawn as a dashed or hatched path | Route drawn, hatched style, "Planned" tag visible |
| `demo` | M1, M2 | Text and buttons |
| `glossary` | none | All terms |

No stamp on this page (no plate). One M3 per section at most.

### Proof `/proof`

| Section | Allowed | Final static state |
|---|---|---|
| `hero` | One 240 ms reveal on the decorative concrete band | Heading and actions visible, artwork at full size |
| `certificate` | Button feedback | Certificate matrix and most recent check result visible |
| `chain` | Guide pins on desktop while the three evidence records scroll | All records and manifest visible in reading order |
| `contracts` | copy-button feedback only: icon swaps to a check glyph text "Copied" for 1.5s, opacity only | Table |
| `e2e` | none | List |
| `sandbox` | none | Both tables with captions |
| `log` | M5 on the active tab; switching tabs shows the other log complete, no replay | Active log complete |
| `planned` | none | List |
| `source` | M1, M2 | Band and buttons |

Density 7: keep motion lowest here. Judges scan; nothing should delay reading.

### Methodology `/methodology`

| Section | Allowed | Final static state |
|---|---|---|
| `hero` | none | Text and meta row |
| `scope` | none | Text |
| `requirements` | none | Seven rows |
| `stand` | M5 on the 3-line log preview (under 2s) | Three lines visible |
| `situations` | none | Table |
| `today` | none | Two rows |
| `limits` | none | List |
| `cta` | M1, M2 | Band and buttons |

### About `/about`

No section motion. M1 and M2 on links and buttons only. Photos appear at full opacity, no reveal.

### Stub routes

M1, M2 and M6 only.

## 5. Reduced motion

Under `@media (prefers-reduced-motion: reduce)`:

- M3: lines drawn at first paint.
- M4: stamp shown stamped, scale 1, opacity 1.
- M5: log complete at first paint.
- M6: view transitions zeroed (`::view-transition-group(*), ::view-transition-old(*), ::view-transition-new(*) { animation-duration: 0s; }`).
- M7: logo intro skipped, final logo frame shown.
- M1 and M2 color and underline changes stay (they are state feedback, not movement); the arrow shift and the 1px press translate are removed.

The reduced state equals the final static state in section 4. Test both themes.

## 6. How motion attaches (for page builders)

Pages stay static markup. Motion attaches by data attributes and classes; one client component (`MotionObserver`, mounted by `MotionRoot`) binds every `[data-motion]` element as it appears, plays it once and leaves `data-motion-state="done"`, which equals the static final state.

| Motion | Attach | Notes |
|---|---|---|
| M1 press | `.button` (existing) or `.m-press` | `translateY(1px)` on `:active`, 120ms |
| M2 arrow | `<span aria-hidden="true">` as direct child of `.button`/`.m-press`, or `.m-arrow` anywhere inside | 3px shift, fine pointer only. Made `inline-block` so the transform applies |
| M2 ink fill | `.button.secondary` (existing) or `.m-ink` | `::before` fill rises with `scaleY`; text flips at 40ms. Inside `.ink-band` the flipped text is `#15171B` (`--m-flip-text`) |
| M3 line | `data-motion="line"` on each arrow, connector or SVG; optional `data-motion-dir="left|down|up|center"` (default left to right) | Segments in the same `[data-motion-group]` (else the nearest `<section>`) draw as one 600ms route. `data-motion-group-dur="ms"` on the group can only shorten it (capped at 600ms) |
| M4 stamp | `data-motion="stamp"` on an inner `<span>` holding the status word, not on the cell | Animating the cell would show the plate's grid line colour through it. First stamp per pathname plays, later ones render done. `<Stamp>` in `components/motion/primitives.tsx` renders the span |
| M5 log | `data-motion="assessment-log"` on the `<ol>` (the existing `AssessmentLog` already has it) | First log per pathname plays; logs that mount later render complete. When the lines of a bound log change (Proof tabs reuse the same `<ol>`), the log is shown complete at once, no replay. Each line gets its real index, so any length ends by 4.5s. `data-motion-step="ms"` can lower 320ms |
| M6 route | Already wired in `app/layout.tsx`: `<RouteTransition>{children}</RouteTransition>` | Header pinned via `view-transition-name: site-header` on `.header` (or any `[data-motion-pin]`). No `next.config` flag needed on Next 16.5 / React 19.3 |
| M7 logo | Header lockup link gets `data-motion="logo-intro"` and `<LogoIntroMark/>` after the two `<img>`s; the `data-m-intro` flag is removed when the intro ends, so a theme switch (other img shown) cannot restart the clip | `variant="horizontal"` plus `data-logo-variant="horizontal"` on the link when the plain Licensr logo is used |
| Demo only | `data-motion-repeat` | Lets a second stamp or log on one page play (used on `/motion`) |

Rules kept from the draft: the stamp word is data (`certificateStampAt()` before render; a statically prerendered page freezes the word at build time, so pages showing the plate should revalidate or render per request); the log reads `steps` from the log object; reserved sizes, so motion adds no layout shift; focus outlines never animate; "played" lives in memory, so a reload replays.

Without JS the hidden "before" states never apply: they require `html.m-js`, set by an inline script that also removes it after 3s if the bundle never hydrates.

## 7. QA checklist

- [ ] Every page reads complete with JS disabled and with `prefers-reduced-motion: reduce`.
- [ ] Only `transform`, `opacity`, `clip-path` animate (check DevTools Animations panel).
- [ ] One stamp per page at most; Home stamp in `hero`, Proof stamp in `certificate`.
- [ ] One line draw per section at most, runs once.
- [ ] Log reveal finishes in under 5s; click skips to the final state; screen readers get the full `<ol>` at once (`aria-busy` not left true).
- [ ] Hover effects absent on touch devices.
- [ ] Route transition 400ms or less; header does not move; browser back works without animation errors.
- [ ] Logo intro 1.7s or less and never covers or delays hero text; skipped on repeat visits in the session.
- [ ] No infinite animation anywhere; nothing runs longer than 5s.
- [ ] No GSAP or other animation library in the shared bundle (check build output).
- [ ] CLS from motion is 0; INP not worse than the static build by more than 20ms on a mid-range phone profile.
- [ ] Both themes: stamp colors pass contrast at the final frame (VALID in `--accent`, EXPIRED and REVOKED per tokens).
- [ ] Stamp shows EXPIRED after `certificate.expiresAt`; motion still plays the same way.
