# Licensr logobook

`index.html` is the logobook (EN/RU). `files/` is the logo pack, `licensr-logo-pack-v1.0-2026-12-05.zip` (the name is kept because the brand book links to it) is the same pack as one archive without the four ProRes masters (`*-master.mov`). The masters are in two separate archives, each under the GitHub 100 MB limit: `licensr-mark-intro-masters-v1.0-2026-12-05.zip` and `licensr-logo-intro-masters-v1.0-2026-12-05.zip`. `files/MANIFEST.md` lists every file and names the archive of each master.

## Rebuild

One command from this folder:

```sh
cd build && npm install && npm run setup && npm run build
```

`npm run setup` (once) creates `build/.venv` (uharfbuzz, fonttools, Pillow) and downloads Mona Sans 2.0.27 (SIL OFL 1.1) from the official GitHub release into `build/fonts/`. The font is only for the build and is not part of the pack.

`npm run build` runs four steps:

1. `color.py`: CMYK (ICC, Apple Generic CMYK), nearest Pantone Coated candidate (CIEDE2000), contrast table. Needs Pillow.
2. `certified.py`: outlines “Certified on”, “Accredited by” and “by” in Mona Sans (weight 500, width 104, optical size 24) with HarfBuzz shaping.
3. `node build.mjs`: writes `files/` (copies the intro videos from `../video/out/v2/` and writes the logobook PDFs in `files/guide/`), `assets/`, `index.html`, `files/MANIFEST.md` and the ZIP.
4. `node check.mjs`: pack, thresholds, contrast, links, console and Russian-text checks. Results in `build/checks/`.

Screenshots: `npm run screens` (writes `build/screens/`).

Requirements: Node 20+, `ffmpeg` (frames for chapter 11), the approved videos in `../video/out/v2/`, Python 3 with Pillow, `zip`/`unzip`, Chromium from Playwright (`~/Library/Caches/ms-playwright`; otherwise `npx playwright install chromium` or set `CHROMIUM_PATH`).

## Sources

- `build/src/*.svg`: the authored geometry, copied unchanged from `logo-contours/variant-4/cycle/geometry/`. Edit geometry there, copy here, rebuild.
- `build/src/rejected/`: rejected variants shown in chapter 01.
- `build/data/pantone-table.json`: pantone-table 1.0.0-rc1 (MIT, Kiril Vatev), sRGB simulations of Pantone colours.

`archive/logo-brand-guide-v0.html` is the previous one-page guide. Its relative links point to the parent folder and may not resolve from `archive/`.

`fonts/`: Inter for the page itself (SIL OFL 1.1, licence file next to it; Mona Sans is used only as outlines in the logo and badges and is not loaded by the page), so the logobook folder works on its own. `build/src/evallens/`: the EvalLens logo files, copied without changes from the EvalLens site.

## Internal: status, open questions and history

This section is for the team only. The public logobook (`index.html` and the PDFs) carries no open questions, change log or decision dates; they live here.

### Statuses

- Approved: the primary colour mark and horizontal logo, one-colour versions, the SVG favicon, the role badges “Certified on Licensr” and “Accredited by Licensr”, the EvalLens endorsement block, the certificate layout, the intro animation of the mark and the intro videos from `video/out/v2`.
- Approved with remarks: the hand-drawn 16, 24 and 32 px marks (see “Known remarks”).
- Proposals, not approved yet: the vertical logo, the wordmark without the mark, the app icons, the PNG and ICO favicons on a dark tile and the apple-touch-icon, the star from the seal as a separate graphic element and its rules (the star shape itself is the seal star of the approved mark, unchanged).
- Calculated, before a press proof: CMYK values, Pantone candidates, print minimum sizes.

The public page shows these statuses only in the “Status” column of the file table (chapter 12), with no plaques on the cards.

### Open questions

- CMYK values are an ICC calculation with a generic profile (Apple “Generic CMYK Profile”, relative colorimetric, `build/color.py`). They need the printer's profile and a press proof. The orange accent stays a calculation until a press proof.
- Pantone values are candidates by calculation. Confirm with a physical Pantone guide.
- Print minimum sizes are a calculation from screen thresholds. No press proof, embroidery or engraving sample yet.
- One-colour print in a colour other than black or white is not defined.
- Blind recognisability of the mark has not been tested.
- Check the macOS icon against the current Apple template before release.
- Badge files are in English only: Mona Sans has no Cyrillic.

### Known remarks, for the next revision

- Render check of the hand-drawn small marks at 1× against the same drawing at 30×. 24 px: the thin 1 px frame breaks up under the 50 % threshold. 32 px: the right tip of the large star touches the arrow. 16 px: the only counter closes and the frame turns grey at 1×; it needs pixel alignment and a check in both polarities. Exact part counts are in `build/checks/thresholds.txt`. Until fixed, use the drawings as they are.
- The pack has no EPS, WebP or JPG, no fixed 192/960/1920 px PNG row and no Uncoated values. Print is accepted by a press proof.
- The full contrast table per part is in `build/checks/contrast.txt`.

### Resolved

- EvalLens logo on dark backgrounds (05.12.2026): our files in `build/src/evallens/` are byte-identical to the EvalLens brand book (https://pitch.evallens.io/dev/brandbook), which allows the colour logo on dark backgrounds as Reversed. Chapter 09 says the EvalLens logo follows its owner's rules and the chapter 07 contrast rule applies to the Licensr logo.
- Intro animation and video (05.12.2026): the Remotion intro from `video/out/v2` is approved. `build.mjs` copies the videos from there and checks they exist; the old in-house frame render is switched off (`RENDER_VIDEO = false`). The CSS animation follows the video timing.
- Role badges, the EvalLens endorsement block and the certificate layout approved (05.12.2026).
- Public version of the logobook (05.12.2026): the “Open” section, the change log, decision dates and internal file references moved here.

### Change log

- v1.0, 05.12.2026. First full version: colour mark approved, approval note removed, “by EvalLens” and the descriptor removed from the logo, vertical logo, wordmark and app icon added as proposals. Same day, after review: two role badges instead of “Certified by Licensr”, the EvalLens endorsement block, the certificate layout, one minimum size rule, files with clear space, intro video, logobook PDF in the pack.
- v1.0, public edition dated 06.12.2026: open questions and history moved to this README, the approved Remotion intro videos in the pack, the CSS animation on the video timing, headings in Inter, the compact badge.
- How the mark got here (from chapter 01): earlier concepts treated Licensr as an issuer and drew it as a seal that Licensr stamps. One of them made a rosette the whole mark, and it read as “Licensr is a medal”. On 04.12.2026 the roles changed: the expert became the issuer who signs, and Licensr became the accreditor. A seal of our own no longer told the truth, so the mark became a route that ends in the issuer's seal. The chosen variant is “Start in the corner”.

Previous version: `archive/logo-brand-guide-v0.html`.
