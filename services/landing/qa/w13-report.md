# W13 home review

## Changes

- The home H1 uses the accent for AI and its existing final period.
- The home and proof hero share an agent passport with public certificate fields, an open line-art star, a gap frame, a two-column field grid, copyable UID, EAS and live-check links, and the demo-key note. Its neutral server-rendered status is replaced on hydration by the client-safe `certificateStampAt` result. Valid, expired, and revoked have distinct treatments; the timer updates the status when it expires.
- The passport is the featured frame on home and proof. The home roles now use four equally weighted kit cards, one route with labelled connections and no verification return line; the old organisation sentence was removed on home.
- Home sandbox results use comparison figures and bars for both Test 1 and Test 2; both datasets exist in `content/proof.ts` and their demo labels and notes remain. The previously reported stray dot/line was not reproduced in the new results block; the orange sentence-ending period is intentional.
- Home Base facts use equal card-kit cards with stronger tabular numbers, an orange 8 of 8, aligned footers, and neutral public evidence links. Audience links are structured cards. The divider was removed from the arrow cell on all buttons.
- Public certificate fields are passed through the existing server wrapper; the server-only proof module is not imported into a client component.

## Verification

- `npm run typecheck`: passed.
- `npm run build`: passed, 20 static pages generated; Next warns that metadataBase falls back to localhost when no deployment origin is configured.
- `grep -rEl 'internal/(wiki|notes)|pitch-v|agent-check/upload' .next/static`: zero matches.
- Fresh `next start` on port 39880; CDP checked /, /about, /acceptors, /agents, /brand, /docs, /faq, /how-it-works, /insights, /issuers, /methodology, /motion, /pricing, /proof, /styleguide and /trust at 320, 390, 768, 1024 and 1440. All 80 document scroll widths equalled the viewport width. See `qa/screenshots/w13/overflow.json`.
- `qa/screenshots/w13/{hero,roles,sandbox,live,audience}-{390,1440}-{light,dark}.png` contain the first viewport or the complete named section. `passport-states-{390,1440}-{light,dark}.png` show the visual test states; at 390 only the first part of the stacked samples fits in one viewport. CDP read all three labels in both themes and widths: Valid when checked, Expired, Revoked.
- With browser clock set to 2026-12-06T02:39:00Z, the home passport reads Expired; screenshot `passport-expired-clock.png`. Revoked uses a mock in the noindex styleguide; it does not change real certificate data.
- `git diff --check`: passed. Screenshots are gitignored.

## Remaining visual limitation

A rough RGB pixel count on the saved 1440 captures puts orange below the requested 3–6% in individual sections: light/dark hero 2.19/2.28%, roles 0.14/0.15%, sandbox 1.06/1.18%, live 0.33/0.37%, audience 0.04/0.01%. These are per-capture estimates rather than a full-page area measurement; the requested orange share has not been established and needs art direction before claiming it is met. The animation is captured after settling in section images, while the hero video frame depends on capture time.

## W13b coordinator review

- Desktop: moved the passport into the left hero column, under the buttons, and centered the mark against that stack. The passport is 520px wide at a 1440px viewport; at 1024px the measured card width is 409px and its frame remains inside the grid. On smaller screens the original text, mark, passport order remains.
- The poster is the theme-specific CSS background available before hydration, with the video kept transparent until its intro has progressed; reduced motion and unavailable playback leave the poster visible. Removed multiply blending and feathered the outer 6% of the media to avoid a visible lighter square on the light field. The 390px dark capture shows the mark rather than an empty box.
- Results and large comparison figures explicitly use Mona 700 and tabular numerals. CDP computed style on a result was `Mona, sans-serif`, weight `700`, `tabular-nums`; Mona's tabular alternate itself has a slashed zero and can look monospaced.
- Roles use 12px tracked caps above the connector with an 8px gap; the desktop gap is 112px and the vertical phone arrangement retains labels beside the arrows. All terms has 24px top separation.
- Base cards use content-sized rows, aligned label areas and footers, and a more compact certificate status. Cost and time read `< $0.01` and `~6 s`, each with a single `In that run` caption.
- `npm run typecheck` and `npm run build` passed. The client-bundle internal-path grep returned zero matches. On freshly started port 39906, CDP found no horizontal document overflow across the 16 routes listed above at 320, 390, 768, 1024, and 1440 (80 checks), and screenshots of hero, roles, sandbox, and live are in `qa/screenshots/w13b/{hero,roles,sandbox,live}-{390,1440}-{light,dark}.png`.
- At 1440 the hero section is approximately 1101px high with the complete passport below the buttons; the rearrangement fills the former empty area but does not reduce the section below the previously reported ~880px. Further compacting would require a tradeoff in passport spacing or content and remains a visual limitation.
