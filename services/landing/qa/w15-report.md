# W15 report

## Video field on the light theme (fix on top of 44a3c2a)

- Problem, measured on 1440 light screenshots after the intro finished (luma, page field 241.7): the HeroMark box on / was lighter than the page; the LockupIntro box on /methodology was darker (239.6). Both edges were visible under a 16x contrast stretch.
- Fix in styles/global.css, light theme only and only on plain bands: `filter:brightness(1.012); mix-blend-mode:darken` on `.hero-mark` and `.lockup-intro`. Darken removes a field lighter than the page; the 1.2% lift makes the darker lockup field lighter than the page so darken removes it too. The blend sits on the box, not the `<video>`: the box mask isolates its children, so a blend on the video would only mix with the box's own poster background (and the poster logo would show through during the intro). Dark theme, ink bands and the orange band are unchanged (computed `mix-blend-mode: normal` in dark).
- Result: box field equals the page field on both pages (241.65 vs 241.66 on /methodology, 241.64 on /), no edge under the 16x stretch. Logo colours: dark strokes unchanged (5,5,5 and 14,14,17), orange shifts by 2 to 3 levels (183,56,8 to 185,57,8; 217,72,6 to 220,73,6).
- Screenshots: qa/screenshots/w15/video-blend-{methodology,home}-1440-light-{before,after}.png and the matching `-contrast16x-{before,after}.png` crops. Captured with motion on, after the video ended.
- `npm run typecheck` and `npm run build` passed; leak grep 0.
