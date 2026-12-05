---
status: draft
authored_by: agent
---

# W17 site navigation

The header now groups the page links under Product, For and Company. Group triggers use uppercase monospace labels and a chevron. The outlined Verify a certificate link and the filled theme button stay available on phones, including while the menu is open. Below 520 px these controls share a second row so the 168 px Licensr mark and the full CTA label fit at 320 px. The desktop lockup retains its EvalLens endorsement.

The footer uses the same three link groups. Docs remains under Product, the source repository is under Company, and a fourth Contact column preserves the existing contact and EvalLens links. Internal destinations indicate the current page. The header and footer share the navigation data from `content/site.ts`.

Methodology, Proof and How it works have a section index below the hero. The shared navigation component mounts it beside the hero band using the page's existing section IDs. This lets the index stick for the full route and keeps the three page files outside the change. The enhanced Proof page shows one index. Keep the hero and section IDs when integrating parallel page changes.

## Checks

- `npm run typecheck` passed. `npm run build` generated 20 of 20 static pages. Next reported its existing localhost fallback for `metadataBase` in this local build.
- `rg -l 'internal/(wiki|notes)|pitch-v|agent-check/upload' .next/static` found zero matching files. `git diff --check` passed.
- Chrome CDP tested the local production build on `127.0.0.1:39719`. The document, header and footer widths fit on all 16 routes at 320, 390, 768, 1024 and 1440 CSS pixels. All 80 measurements are in [overflow.json](screenshots/w17/overflow.json).
- The footer had unique destinations and omitted the two noindex routes. HTTP GET returned 200 for the verification service, the source repository, Calendly and the four EvalLens destinations. The email anchor uses the configured mailto address.
- All 23 section links resolved to elements on their own pages. Following a chip changed the hash and left the target clear of the header and index. At 1440 px, scrolling down put the index at the viewport top. Scrolling up brought the 88 px header back with the index immediately below. At 390 px the chips scrolled horizontally. Reduced motion set the header transition duration to zero.
- Opening a long page from the mobile menu, leaving for About, and navigating Back restored the appropriate index. Resizing across 900 px cleared the open menu in both directions. The 320 px open menu fitted the viewport. The interaction run reported zero uncaught browser exceptions.

The repository-wide `python3 scripts/docs_check.py check` reported one error. Its timestamp validator rejected `deployed_at` in `internal/wiki/releases/rel-0002-issuer-verification.md`. The value matches the base commit and the release file has no diff.

## Keyboard and pointer walkthrough

At 1440 px, Enter on Product opened the dropdown and changed its expanded state. Tab moved onto How it works, the current page, which had an orange underline. Escape closed the dropdown and returned focus to Product. Moving the pointer onto and off Product opened and closed its preview. Clicking the trigger opened it and clicking again closed it.

At 390 px, Enter on the menu button opened the full-screen navigation. The page and footer became inert. Tab from Brand wrapped to the home link, Shift+Tab returned to Brand, and Escape closed the menu and restored focus to its button. Switching the colour theme updated the stored preference and survived full-page navigation.

## Screenshots

| Viewport | Light, closed | Light, open | Dark, closed | Dark, open |
| --- | --- | --- | --- | --- |
| 1440 × 900 | [Closed](screenshots/w17/header-closed-1440-light.png) | [Open](screenshots/w17/header-open-1440-light.png) | [Closed](screenshots/w17/header-closed-1440-dark.png) | [Open](screenshots/w17/header-open-1440-dark.png) |
| 390 × 844 | [Closed](screenshots/w17/header-closed-390-light.png) | [Open](screenshots/w17/header-open-390-light.png) | [Closed](screenshots/w17/header-closed-390-dark.png) | [Open](screenshots/w17/header-open-390-dark.png) |

The evidence is local to the worktree. The project ignores `qa/screenshots/` in Git. Browser checks used Chrome viewport emulation. Safari, physical phones and deployment were outside this run.
