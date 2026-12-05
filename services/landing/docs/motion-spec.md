# Licensr website: motion spec for the animator

For: the animator agent (Claude), after the static build is done. Contract: `site-contract/DESIGN.md` section 8 overrides any skill default, including skills that say reduced motion means "fewer and gentler". Here reduced motion means static.

Build order: every page must be complete and correct with all motion removed. Motion only adds the moments below to an already final static state.

## 1. Motion thesis

Licensr motion is a record being made: a line that connects the roles, a journal that fills line by line, a stamp that lands once. Each motion explains a step of certification and then stops. Nothing loops, nothing floats, nothing decorates. The focal moment of the whole site is the certificate stamp on the plate: once per page, after the plate is in view.

Budget per page: one line draw per section that has a step route, one stamp, one log reveal, press and hover feedback, the route transition. Nothing else.

## 2. Tokens

```css
--dur-press: 120ms;
--dur-ui: 160ms;
--dur-start: 0ms to 240ms;   /* entry delay window, not a duration */
--dur-line: 600ms;
--dur-stamp: 840ms to 1100ms;
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
/* linear for line draw and progress; steps() for the log reveal */
```

No springs, no bounce, no flashes. Animate only `transform`, `opacity` and `clip-path`. No JS animation library in the shared bundle; if GSAP is needed, load it per route with a dynamic import.

## 3. Allowed motions (DESIGN.md section 8)

| Code | Motion | Spec | Trigger |
|---|---|---|---|
| M1 | Press feedback | `translateY(1px)`, 100 to 160ms, ease-out | `:active` on buttons and links styled as buttons |
| M2 | Hover | Primary: fill to `--accent-hover`, arrow moves 2 to 4px. Secondary: ink fill, text flips. Links: underline 1px to 2px. 160ms | Only under `@media (hover:hover) and (pointer:fine)` |
| M3 | Line draw | Connector or arrow path revealed with `clip-path` along its direction, 600ms linear (`stroke-dashoffset` is not an allowed property) | Once per section, first time 40% of the section is in view |
| M4 | Certificate stamp | Status cell: `scale(1.04)` to `scale(1)` plus opacity 0 to 1, 840 to 1100ms, ease-out | Once per page, plate fully in view |
| M5 | Assessment log reveal | Lines appear one by one with `steps()`; whole log done in under 5s; click or key press anywhere on the log jumps to the final state | Once, log 40% in view |
| M6 | Route transition | React `<ViewTransition>`, crossfade or hard clip, 400ms max, header pinned (`view-transition-name` on header with `animation: none`) | Internal navigation |
| M7 | Logo intro | CSS SVG, 1.7s max, never hides or delays hero text | First load of `/` only, once per session |

Banned: fade-up on every section, infinite marquees, rolling decorative counters, parallax, smooth scroll (Lenis, ScrollSmoother), cursor followers, glitch, split text on every heading, typing loops, window chrome, anything longer than 5s without a pause control.

## 4. Per-page map

Section ids match `content/pages/*.md`.

### Home `/`

| Section | Allowed | Final static state |
|---|---|---|
| `hero` | M7 (logo, first visit), M4 on the plate stamp, M1, M2 | H1, promise, body and CTAs visible at first paint. Plate shows the stamp from `certificateStatusAt()` (VALID or EXPIRED) at full opacity and scale 1 |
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
| `hero` | none | Text and legend |
| `certificate` | M4 (the page's one stamp) | Plate with stamp at full state |
| `chain` | none | Table |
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

## 6. Implementation notes

- Use `IntersectionObserver` once per section; disconnect after the motion runs. Store "played" in memory, not in storage, so a reload replays only on a fresh visit.
- The stamp status is data: compute it with `certificateStatusAt(certificate)` before rendering; the animation never changes which word is shown.
- The log reveal reads `steps` from the log object; never generate fake lines or timing text.
- Keep layout fixed during motion: reserve the final size of every animated element (no layout shift, CLS 0 from motion).
- Respect `--focus`: focus outlines never animate.
- No motion on text under 24px except the log lines.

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
