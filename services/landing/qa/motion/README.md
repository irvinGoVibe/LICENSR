# Motion QA, 05.12.2026

Run: `npm run build`, fresh `npx next start -p 3217`, then `node qa/motion/cdp.mjs <scenario> qa/motion` (headless Chrome over CDP, Node 24 built-in WebSocket, no npm packages). Scenarios: demo, hover, click-skip, route, home, theme, reduced, reduced-flag, mobile. Mid frames are taken with the animation clock slowed (0.1x, hover 0.05x).

| Check | Result | Evidence |
|---|---|---|
| Line draw: one 600ms route split over 3 arrows, frame from centre | pass | demo-line-mid.png, demo-line-end.png |
| Stamp: 240ms delay, 960ms scale 1.04 to 1 + opacity, ends done | pass | demo-stamp-mid.png, demo-stamp-end.png |
| Log: lines appear one by one, 8 x 320ms = 2.56s, space reserved | pass | demo-log-mid.png, demo-log-end.png |
| Log click skip: 2 of 8 visible, click, 8 of 8 visible, state done | pass | report-click-skip.json |
| Logo intro: frame, asterisk, seal, corner marks; wordmark visible from frame 1; 1.5s | pass | demo-logo-light-*.png |
| Logo intro once per session: first load of / plays, reload does not | pass | report-home.json |
| Hover: secondary ink fill rises, arrow translateX(3px) | pass | hover-*.png, report-hover.json |
| Route transition: view transition active, /motion to /proof, header rect unchanged, fade out 160ms + fade in 240ms after 60ms | pass | route-mid-0.1x.png, route-end.png, report-route.json |
| Theme switch: zero CSS transitions fire | pass | report-theme.json |
| Reduced motion (CDP emulation and Chrome `--force-prefers-reduced-motion`): every primitive opacity 1, clip-path none, transform none at 300ms after load; no logo intro | pass | reduced-*-motion-full.png, report-reduced*.json |
| Mobile 390px: no horizontal overflow | pass | mobile-log-end.png, report-mobile.json |
| No animation library in the build chunks | pass | grep gsap/framer-motion/lenis in .next/static/chunks: 0 files |

## Re-check after the Codex review (r4), 05.12.2026

Built on a temporary checkout of `irvinGoVibe/site-base` (f755820) with the fixed motion files, fresh `next start`, `node qa/motion/review.mjs <fixes|nojs|reduced> qa/motion`. Results in `review-*.json`.

| Finding | Result |
|---|---|
| 1 stamp at 91.9% visible cell | plays, ends done, opacity 1 (cell observed, dense thresholds) |
| 2 flip text across theme panels | dark page + light panel: text #f3f3f2 on fill #15171b; light page + dark panel: text #111318 on fill #f1f3f6 |
| 3 Proof Passed to Failed mid reveal | 3/8 playing, switch, 6/6 done; back to Passed 8/8 done (`review-f3-proof-failed-tab.png`) |
| 4 theme switch after the intro | flag removed, img clip-path none |
| 5 replay twice 1s apart | 6/8 at 1.7s, 8/8 at 2.8s (full 2.56s run) |
| 6 20-line log | step 225ms, lines 15 to 20 delays 3.15s to 4.275s, all distinct, 20/20 done |
| 7 data-motion-group-dur=6000 | capped to 600ms |
| 8 logo variant per panel | panel theme decides the file, displayed in both cases |
| JS disabled (/motion, /proof, /) | no m-js class, every primitive opacity 1, clip-path none, transform none |
| Reduced motion (emulation and --force-prefers-reduced-motion) | final states, 0 running animations |
| Route /motion to /proof | view transition active, header rect unchanged |
