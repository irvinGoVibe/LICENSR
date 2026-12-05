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
