# DESIGN.md: Licensr website (Licensr Industrial)

Status: draft, authored_by: agent, owner decisions of 05.12.2026 applied (fonts may be combined with fixed roles; shape rule approved, inverse allowed; "by + EvalLens logo" endorsement; both themes required; animator = Claude).

This brief overrides the taste skill's defaults wherever they conflict. Do not pick a palette, fonts or a hero layout from the skill's library.

### 1. Direction

"Licensr Industrial": Swiss industrial print structure, concrete material, signal orange. Light theme = Swiss industrial print (editorial, off-white field, black bands). Dark theme = calm control room (near-black, not CRT green). Tone: serious, restrained, premium; trust comes from real data and named people, not from attitude. Brutalism is the structure (visible grid, plates, real numbering), never the voice. Dials: `DESIGN_VARIANCE 6`, `MOTION_INTENSITY 2` (motion is added later by the animator), `VISUAL_DENSITY 5` on marketing pages, `7` on `/proof`.

### 2. Hybrid rules

1. Structure is square, objects are rounded 12px (owner approved). Bands, grid cells, section frames, dividers: radius 0, 1px rules. Buttons, inputs, certificate plate, cards, image masks, stamps: 12px. The inverse is also allowed (owner): a rounded 12px container holding square inner cells, e.g. the certificate plate interior or a dashboard-like proof block. Use the inverse deliberately, at most one or two blocks per page, never mixed inside one component.
2. Orange covers 5-10% of any viewport: display-heading period, step numbers, primary CTA, focus ring, the "valid" moment. Max one solid orange band per page. Never a gradient, never body text color, never an error color.
3. Display headlines end with an orange period. Display only, not every H3.
4. Numbers in outlined orange circles only for real sequences: Methodology → Assessment → Certificate, issuer path, the four roles. Never number sections.
5. Tables without borders: one rule under the header, columns by alignment, no row rules, no zebra.
6. Bands alternate field and ink to create poster rhythm.
7. Logo frame with gaps (from the mark) is the plate outline and the roles-diagram connector; the gap may hold a small label.

### 3. Tokens

Light ("Swiss industrial print"), built on `brandbook/tokens.css`:

| Token | Hex | Contrast and use |
|---|---|---|
| `--bg` | `#F3F3F2` | Page field |
| `--surface` | `#FFFFFF` | Plates, cards |
| `--surface-sunk` | `#E8E7E4` | Table header, nested cells |
| `--ink` | `#15171B` | Text, black bands. 16.16:1 on bg |
| `--ink-2` | `#56585F` | Muted text. 6.40:1 on bg, 5.74:1 on sunk |
| `--line` | `#D7D8DD` | Decorative hairlines only (1.28:1) |
| `--line-strong` | `#80838A` | Input, toggle, tab borders. 3.42:1 on bg (brand `#8D8F96` fails at 2.91) |
| `--accent` | `#D83E00` | Fills, period, numbers ≥24px, focus. 4.10:1 on bg = large text/UI only; 4.56:1 on white |
| `--accent-text` | `#A83200` | Orange text <24px, links. 6.06:1 on bg |
| `--accent-hover` | `#B83500` | Button hover. White text 5.92:1 |
| `--on-accent` | `#FFFFFF` | Text on `--accent`. 4.56:1 |
| `--accent-tint` | `#FFF3EB` | Soft highlight cell |
| `--on-ink` | `#F3F3F2` | Text on black bands. 16.16:1 |
| `--accent-on-ink` | `#FF650F` | Orange text inside black bands. 6.08:1 (`#D83E00` is 3.94, large only) |
| `--danger` | `#C62A2F` | Revoked. 5.01:1 on bg |
| `--focus` | `#D83E00` | 2px outline, 2px offset |

Dark ("control room"):

| Token | Hex | Contrast and use |
|---|---|---|
| `--bg` | `#111318` | Page field, not pure black |
| `--surface` | `#20232B` | Plates, cards |
| `--ink` | `#F1F3F6` | Text. 16.72:1 on bg, 14.13:1 on surface |
| `--ink-2` | `#C0C4CC` | Muted text. 10.63:1 on bg, 8.98:1 on surface |
| `--line` | `#414650` | Decorative hairlines only (1.96:1) |
| `--line-strong` | `#6B7079` | Control borders. 3.73:1 |
| `--accent` | `#FF650F` | Fills, period, numbers, focus. 6.30:1 on bg, 5.33:1 on surface |
| `--accent-text` | `#FF8547` | Small orange text, links. 7.70:1 on bg |
| `--accent-hover` | `#FF7A2E` | 7.15:1 on bg |
| `--on-accent` | `#111318` | Text on orange. 6.30:1. Never white (2.95:1) |
| `--accent-tint` | `#35261E` | Soft cell; `#FF8547` on it 6.01:1 |
| `--danger` | `#F0595E` | Revoked. 5.57:1 on bg |
| `--focus` | `#FF650F` | 2px outline, 2px offset |

Theme switch: `data-theme` on `<html>` set by an inline head script (localStorage, else `prefers-color-scheme`, else light). Both themes must pass every pair above.

### 4. Typography (owner 05.12: several faces may be combined, each with a fixed weight and role)

| Face | Role | Weights | Rules |
|---|---|---|---|
| Mona Sans (variable, `brandbook/fonts/mona-sans.ttf`, axes wght 200-900, opsz 0-100) | Display only: H1, H2, giant poster words, big numbers in proof stats | 800-900, opsz 72-100 | Sentence case, tight tracking -0.04em, line-height 0.9-0.95. Never for body, UI, labels or data. A wide cut (wdth axis) is allowed only via the official OFL Mona Sans VF from github.com/github/mona-sans; the local file has no wdth axis |
| Inter (`brandbook/fonts/inter.woff2`) | Everything else: H3, body, UI, buttons, nav, meta labels | 400 body, 500 labels, 600 H3 and buttons | Body 16-18px, line-height 1.55, max 64ch; weight >=400 below 18px |
| Inter tabular (`font-variant-numeric: tabular-nums`) | Data: IDs, hashes, dates, chain, addresses | 500 | 13px minimum; truncate hashes in the middle `0x9d41…8d92`, full value in copy button and title. A mono face may be added later by owner decision |

| Role | Spec |
|---|---|
| H1 | Mona Sans 900, `clamp(3rem, 7.5vw, 8.5rem)`, line-height 0.92, tracking -0.04em, 2-4 short lines, orange period |
| H2 | Mona Sans 800, `clamp(2rem, 4.2vw, 3.75rem)`, line-height 0.98, tracking -0.03em |
| H3 | Inter 600, 20-24px |
| Body | Inter 400, 16-18px |
| Meta label | Inter 500, 12-13px, uppercase only for 1-3 word labels, tracking 0.06em. Max ceil(sections/3) uppercase labels per page |

Check every layout at 320px with the longest EN string; shorten copy, never the type size. This combination will be recorded in BRAND-DECISIONS.md later as a new entry (owner allowed).

### 5. Grid

12 columns. Gutters 24px desktop, 16px mobile. Outer margin 16px mobile, 40-64px desktop. Visible 1px lines only where they bound real content (table columns, plate cells, step columns, band edges). Pattern: `display:grid; gap:1px` with the line color on the parent. No decorative crosshairs; at most one frame-with-gaps motif per view. Padding of 24-32px inside any lined cell.

### 6. Components

- Certificate spec plate. Rounded-12 object, 1px `--line-strong` outline, labelled cells: Certificant (agent ID), Issuer, Methodology + version, Outcome (`passed` / `failed` / `insufficient_evidence`, never "score"), Issued, EAS UID (truncated, copy button), Chain `Base 8453`, status stamp cell `VALID` / `REVOKED` / `EXPIRED`. One orange cell; hatched when pending. Link "Verify on EAS Explorer". Bound to data; the real certificate `0x9d41…8d92` carries the note "Demo issuer key, synthetic manifest".
- Registry table. Borderless, one header rule, data cells in tabular figures, 5-8 rows on marketing pages, square filter tabs with `--line-strong` borders. Status as word plus color; revoked = `--danger` + strike-through.
- Assessment log. Semantic `<ol>`, one line per step: time, step, result. Rendered from a real record (e2e run or sandbox). Not a fake terminal window, no typing loop, no window chrome dots.
- Page indexes and tabs use ink cells with hairline dividers and an orange underline for the active item. Page indexes keep their anchor links and mark the current section as the visitor scrolls. The index is sticky from 900 px and stacks in two columns on phones. Panel tabs keep focus on the selected button and support arrow-key navigation.
- Agent unit card. Name, unit ID, issuer, certificate count, last assessed. Monochrome glyph from the mark's geometry; no robot faces. Badge "Certified on Licensr" links to the verify page.
- Step chain. Orange numbers in outlined circles, orange arrows that do not touch the circles, one orange element per card. Steps: Methodology → Assessment → Certificate → Access decision.
- Buttons. Primary: `--accent` fill, `--on-accent` text, 12px radius, hover `--accent-hover` and arrow moves 2-4px, press translates 1px. Secondary: 1px ink outline, hover fills ink and flips text. No glow, no soft shadow, no thick black border with hard offset shadow.
- Links: underline offset 3px, thickness 1px to 2px on hover.
- Header: horizontal Licensr logo ≥168px plus the "by EvalLens" lockup (owner: "Powered by EvalLens" is shown as this logo lockup, never as plain text) (`logobook/files/endorsement/licensr-by-evallens-color-{light|dark}-rgb.svg`). Never the asterisk alone in header or favicon.
- Footer: "by" + EvalLens logo linking to `https://www.evallens.io/` with `rel="nofollow"`, `aria-label="EvalLens"`. Never as plain text.

### 7. Imagery

B/W high-contrast photography: brutalist concrete architecture, machined metal, archives, stamps, inspection rooms. Orange only as flat planes or objects overlapping photos. One 3D hero object: a concrete plate engraved with certificate fields. Concrete never behind text under 24px; text on concrete sits on a solid plate. Global grain: one fixed `::after`, SVG feTurbulence (`baseFrequency 0.8-0.9`, `numOctaves 2`), monochrome, opacity 0.03-0.06 light, 0.05-0.08 dark, `pointer-events:none`. Budget: hero image ≤180 KB AVIF/WebP at 2x, ≤300 KB textures per page. Diagrams and icons in SVG, never generated raster. Banned: shields, padlocks, checkmarks, glowing brains, robots, blockchain cubes, node constellations, hexagons, yellow.

### 8. Motion (owned by the animator; build static first)

Tokens: `--dur-press 120ms`, `--dur-ui 160ms`, `--dur-start 0-240ms`, `--dur-line 600ms`, `--dur-stamp 840-1100ms`; ease-out `cubic-bezier(0.23,1,0.32,1)`, linear for line draw and progress. No springs, no bounce, no flashes.

Allowed: press feedback 100-160ms; hover gated by `@media (hover:hover) and (pointer:fine)`; line draw along the step route once per section (600ms); certificate stamp once per page (scale 1.04 → 1 + opacity, 840-1100ms); assessment log revealed line by line with `steps()`, click skips to final state, finishes in under 5s; route transitions via React `<ViewTransition>`, crossfade or hard clip ≤400ms with a pinned header; logo intro as CSS SVG ≤1.7s that never hides hero text.

Rules: animate only `transform`, `opacity`, `clip-path`. No JS animation library in the shared bundle; any GSAP loaded per route. `prefers-reduced-motion: reduce` = static: stamp shown stamped, log complete, lines drawn, view transitions zeroed. Nothing loops longer than 5s without a pause control.

Banned: fade-up on every section, infinite marquees, rolling decorative counters, parallax, smooth scroll (Lenis, ScrollSmoother), cursor followers, glitch, split text on every heading.

### 9. Explicit exceptions to the taste skill's default bans

- Fonts are fixed by this brief (Mona Sans display, Inter text and data). Do not replace them with skill defaults.
- Numbered circles are a brand device, allowed only for the real step chain, issuer path and four roles.
- Certificate plate, registry table and assessment log are real component previews bound to data, not fake product UI.
- 1px grid lines are allowed where they bound real columns, cells or bands.
- Uppercase meta labels and tabular data are allowed for real data (IDs, hashes, dates, chain names), within the ceil(sections/3) limit for labels.
- The mixed radius system (square structure, 12px objects) is the documented shape rule.
- Orange periods in headlines are a brand device.

Bans that stay: section-number eyebrows, decorative crosshairs, fake terminals and dashboards, version footers, decorative status dots, three equal feature cards, hairline under every table row, invented numbers, em and en dashes in visible copy.

### 10. Anti-patterns

Full-page neo-brutalist pop (thick black borders, hard offset shadows, pastel or neon multicolor, stickers, random rotation). Rotated vertical labels, hazard stripes as decoration, condensed all-caps shouting. Pure `#000` or `#FFF` as page field. Soft drop shadows on cards. Orange as error. Mixing light and dark substrates inside one component. Stat strips with numbers that are not in the data file.

### 11. Data rules

- Every number, address, hash, name and status on the site comes from one file, `content/proof.ts`, where each item has `status: confirmed | demo | planned` and a source link.
- Confirmed (may be shown as live): Base mainnet 8453; EAS `0x4200…0021`; schema UIDs Issuer Accreditation `0x4f4a…8388`, Master Certificate `0xe0ee…69a5`, Agent Certificate `0x2771…1b83`; Licensr address `0x05C1…6Cc0`; Agent Certificate `0x9d41…8d92` (`valid`, manifest hash match, demo issuer key, synthetic manifest); manifest `0x950f…a59d`; `licensr.eth` on Ethereum mainnet; e2e 8/8 on mainnet; record cost under one cent, about 6 s.
- Sandbox results only with the caption "Local sandbox run, 10 sessions per cell".
- Planned (label "Planned", never present tense): acceptor check before 402, signed presentation (RFC 9421), ENS names for agents and issuers, ERC-8004 cards on mainnet, catalog and MCP, monitoring, AI methodology builder, SDK, SpendGuard on mainnet.
- Any illustrative value is labelled "Sample" in the component itself.
- Never: invented agents, customers, logos, counts, prices presented as current, names covered by NDA, "score", "agent owner", "verifier", "licence".
- Terms from glossary v8: Accreditor (Licensr), Issuer, Certificant, Acceptor; Methodology → Assessment (AI assessor) → Agent Certificate.
- The Acceptor pays nothing. In mass tiers the methodology author signs; Licensr is not the issuer.


### 12. Moodboard and references

Moodboard images: `/Users/yaroslavvolovoj/work/Projects portfolio/EvelLens local/hackathons/licensr-new/research_notes/Сайт Licensr стиль и скиллы/refs/` (11.png = 12.png duplicate; closest to the target: 15, 19, 20; take single devices only from 13, 14, 16). Brand sources: `licensr-new/brandbook/` (tokens.css, tokens.json, img/, fonts/), `licensr-new/logobook/files/` (MANIFEST.md, endorsement/), `licensr-new/BRAND-DECISIONS.md`, `licensr-new/licensr-brandbook.html`. Approved graphic devices: logo frame with gaps, mark arrows (90° with rounded turns, solid head 14:12), orange step numbers in dark-outlined circles, orange punctuation in headlines, tables without borders.

### 13. Cross-links

Footer and About link to EvalLens: `https://www.evallens.io/` (logo, rel="nofollow"), `/company`, `/insights`, `/trust`. Organization schema: `parentOrganization` EvalLens, `sameAs`. Never link `pitch.evallens.io/dev/brandbook`.
