# W14 /methodology alignment report

Scope: services/landing/app/methodology/page.tsx, scoped `.methodology-*` rules appended to styles/global.css (no shared rule edited), new components/LockupIntro.tsx and components/MethodologyLog.tsx. Copy in content/** unchanged. Not committed.

## Before (HEAD 0478a45, 1440)

- Hero: H1 had max-width 10ch in a 4-column left column and broke one word per line (7 lines, about 720px). The photo floated at mid height.
- Text axes changed from section to section: "What we assess" used split (H2 axis 1, text axis 2); requirements, situations, today and limits put everything on axis 1 with prose at half width; the stand section put long prose under the H2 in the narrow left column and the journal on the right.
- Requirements: "Critical" chip sat right after titles of different length, so chips and baselines wobbled; requirement 7 had no visible marker.
- Inline chips (Draft v0.3 design, Demo, Planned) shifted the first line of paragraphs.
- Limits used hanging bullets outside the axis. CTA H2 at 86px broke "methodol/ogy".
- Screenshots: qa/screenshots/w14/before-{1440,390}-{light,dark}.png.

## After

- One section layout for the whole page (`Part` helper): optional caps label and H2 on axis 1 (columns 1 to 4), all intro text, lists, tables, journal and buttons on axis 2 (columns 5 to 12). Measured at 1440: only two left edges in main, 64px and 509px. At 768 the heading spans the row and the body starts at column 3 of 8 (SITE-RULES tablet axes); at 390 everything is on one axis (20px). Applies to the ink band and the orange CTA too.
- Vertical rhythm: every section, hero included, uses the shared dense padding: measured 72px at 1440 and 48px at 390 for all 8 sections. Body top aligns with the H2 top on desktop; on tablet the H2 to content gap is 32px (padding 64), on phones 24px (padding 48).
- H2 size in the left column is capped so the longest word fits (64px at 1440, scales down to about 43px at 1024, 44px at tablet, 32px on phones); no mid-word breaks, CDP shows no H2 wider than its box.
- Hero (with the owner addendum): H1 88px at 1440 on 3 lines, 48px on 3 lines at 390, no ch max-width; lead, meta line, button below. Right column: the logo-with-wordmark intro video (LockupIntro, same pattern as HeroMark: theme source, plays once per entry at threshold 0.5, muted, playsInline, no loop or controls, aria-hidden, poster until playing, reduced motion keeps the poster). Fixed 3:1 box, 640x213 at 1440, vertically centred against the text stack (measured offset 0). Under 900px it sits under the text, max 420px, left aligned.
- The stage-assessment photo was dropped from this page: it is a 900x900 square, so a full-width band would be heavily upscaled and cropped; the page keeps one concrete band between the stand and situations, within the 1-2 bands rule.
- Requirements: list rows on axis 2 with a 32px step circle (orange digit), Inter 600 20px title, body in ink-2, chip in a fixed 96px right column aligned to the title line, one --line between rows. Critical is the solid tag, requirement 7 shows the outline tag "Remark". On phones the chip moves under the title.
- Stand: "Draft v0.3 design" tag on its own line, prose on axis 2, then the journal in its own row under the prose on axis 2: label, title, caption, column header Time / Step / Result and rows on a 136px / 1.5fr / 1fr grid with tabular time. Tablet puts time on its own line, phones stack. The journal keeps `data-motion="assessment-log"`, so the existing log animation still applies.
- Status tags (Demo as note tag, Planned as outline tag) are on their own line above each paragraph.
- Situations table on axis 2: fixed layout, 48px tabular # column, 112px right-aligned Requirement column, 16px body text, wrapping cells. Phones: stacked rows with labels in a fixed 8.5rem column so values align.
- Limits: plain rows without markers, max 64ch, one --line between rows.
- Screenshots: qa/screenshots/w14/after-{1440,390}-{light,dark}.png (full page), after-768-light.png, after-1024-light.png. Captured with reduced motion so the hero shows the poster frame.

## Verification

- `npm run typecheck`: passed.
- `npm run build`: passed, 20 routes generated.
- `grep -rEl 'internal/(wiki|notes)|pitch-v|agent-check/upload' .next/static | wc -l`: 0.
- CDP on a fresh `next start` (port 3315), /methodology at 320, 390, 768, 1024, 1440 in light and dark: document scrollWidth equals viewport in all 10 cases, no element in main outside the viewport (qa/screenshots/w14/overflow.json).
- Note: `next dev` rewrote AGENTS.md and next-env.d.ts; both were restored to HEAD.

## Not done / limits

- Section labels: only the two existing ones (Requirements, Limits) are kept; no new label copy was added. W15 will replace the label style site-wide.
- The phone view of the ten situations is long (four labelled lines per row), as before; it is aligned but not compacted.
- The lockup poster field is RGB 241 against the page 242, so the box edge is practically invisible; a 4 to 8% edge mask is applied like on HeroMark.
