# W9 visual QA and implementation report

Scope: local `services/landing`, based on 779defb. No commit or deployment. Screenshots are ignored by Git and remain local under `qa/screenshots/w9/`.

## QA-1 findings

- P0-1 fixed: six-step grid uses three, two, or one columns and has no exposed grey parent cells.
- P0-2 fixed: planned chips use intrinsic width and align to the start.
- P0-3 fixed: the founder stat has separate spacing and an accent value.
- P0-4 fixed: equal text-only founder cards share one mark frame; no photos.
- P1-1 fixed: compact home hero shows headline, CTA, and certificate status in the first viewport, without an overlapping duplicate certificate. Hero artwork uses a 12px radius.
- P1-2 fixed: headings use Mona 800 and looser tracking.
- P1-3 fixed: hero caption no longer sits on a white strip.
- P1-4 fixed: step arrows are outside cards, turn on row breaks, and run down on phones, with the logobook arrowhead.
- P1-5 partially addressed: arrows are outside cards. Orange numbers, brand icons, and orange engraving coexist because the owner explicitly requested all three; a strict one-orange-element reading would contradict those instructions.
- P1-6 partially addressed: the frame follows the two-color mark with constant strokes and gaps, and graphic arrowheads replace text arrows. Role arrows remain compact beside labels rather than spanning the full inter-card distance; review their geometry visually before release.
- P1-7 fixed: additional ink bands strengthen the home rhythm; the agent wall adds a full-width material break.
- P1-8 fixed: FAQ heading has separation and native markers are replaced with plus/minus.
- P1-9 fixed: accent CTAs use larger headings and a two-column composition on wide screens.
- P1-10 fixed with owner override: four footer groups, Licensr logo, deduplicated contacts and a nonwrapping Powered by EvalLens lockup. Powered by is retained as instructed.
- P1-11 fixed for the four editorial pages and three role stubs: first screens now include material imagery or a role sign; other stubs use the 5:7 layout.
- P1-12 fixed: poster figures distinguish 1/10 and accent 10/10.
- P1-13 fixed: repeated list-row hairlines removed; table/card separators remain where needed for structure.
- P1-14 fixed: motion demo grid has fewer columns and words do not need to break mid-word; motion-owned files were not changed.
- P1-15 partially addressed: phone facts use two columns and the journal has spacing. Individual confirmed chips remain for local provenance instead of replacing them with a section-wide legend.
- P1-16 fixed: H1 is 56px at 390, about 69px at 768, and reduces at 320.
- P2: balanced headings and neutral Copy links applied. The existing accessible text theme toggle and per-item status chips remain; the optional icon-only toggle and section-wide confirmed legend were not adopted. Dark-band tokens remain distinct from the page field.

## QA-2 findings

- P0 home hero fixed: compact status and one image slot; first viewport geometry measured below.
- P1 type fixed; P1 internal-page imagery fixed; P1 step grid and planned chips fixed; P1 motion word breaks fixed; P1 mobile tables fixed using stacked, labelled cells; P2 stubs 5:7 and about stat spacing fixed.
- Proof first-screen finding partially addressed: a live status, UID and verification link precede the legend, with the engraved seal alongside on desktop. The full certificate plate remains at `#certificate` below; this is not the requested full desktop plate in the first viewport.
- Connector finding partially addressed as in QA-1 P1-6. Step route turns and downward phone arrows are implemented; role connectors remain short.
- Mobile motion token wrapping addressed by the responsive table rules. Asset-size optimization was not repeated for the superseded hero-plate images; the selected engraved assets should receive a separate image-budget audit.

## Brand and imagery

The four role signs, step and journey signs, x402 sequence, proof section signs, methodology signs, and 72px role-stub signs use the supplied light/dark SVG set with optical offsets. The frame uses fixed-width two-color corner segments. A small orange mark star occupies the footer page-number position without inventing numbering. The flag is omitted because the logobook assigns it to unnumbered diagrams, while these diagrams have numbered steps.

The engraved hero slab is stronger than the previous generic plate in both themes: the agent sign reads immediately and the orange route has a clearer relationship to the text. The prior and selected versions are preserved as `hero-plate-1440-{light,dark}.png` and `hero-agent-slab-1440-{light,dark}.png`. The four engraved stage tiles clarify the step signs; the more atmospheric earlier assessment and certificate photography remains on the methodology and how-it-works first screens. Four engraved role tiles, the agent wall, and the proof seal are theme-aware CSS backgrounds with accessible image labels. The resource check showed only the applicable theme variant of each rendered image.

## Verification

- `npm run typecheck` and `npm run build`: passed; Next.js generated 20/20 static pages. Build warns that metadataBase is unset in the local environment and falls back to localhost; set the public site URL for deployment.
- Fresh `next start` on port 3197. CDP measured no horizontal document overflow on all 16 routes at 320, 390, 768, and 1440 (`/tmp/licensr-w9-release.log`: `OVERFLOW []`).
- Twenty first-screen screenshots cover home, how-it-works, proof, methodology and about at 390x844 and 1440x900, both themes: `qa/screenshots/w9/{home,how-it-works,proof,methodology,about}-{390,1440}-{light,dark}.png`. Full home captures: `home-1440-{light,dark}-full.png`.
- At 390, home heading bottom 220px, primary CTA bottom 462px, certificate status bottom 690px of 844px. At 1440, respective bottoms are 348px, 565px, and 562px of 900px. Both theme screenshots were captured.
- Fresh profile with forced dark OS preference still initialized light. Header lockup measured 168px at 320/390/768 and 252px at 900/1440. Menu Escape, focus return, navigation close, and theme persistence were checked.
- At simulated 2026-12-06 02:39 UTC the proof registry showed Expired; with reduced motion the proof stamp and lines were in their final state. This test did not independently confirm the home summary under the simulated clock.
- `rg '—|–|\.source\b|\.sourceRelease\b|\.verdictSource\b' app components`: no matches. `git diff --check`: passed.
