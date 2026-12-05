---
status: draft
authored_by: agent
---
# Licensr imagery canon

Black-and-white, high-contrast photographs of brutalist concrete, machined metal, archives, stamps and inspection spaces. Use directional studio light, hard shadows, strong geometry and tactile, credible materials. Keep objects legible and compositions restrained. The hero is a concrete certificate plate with abstract engraved rules and cells; never render readable fake certificate content.

Orange appears only as a flat plane or physical object. Reference orange is `#D83E00` for light backgrounds and `#FF650F` for dark backgrounds. Lighting and antialiasing can produce darker or lighter edge pixels. All other surfaces remain neutral. Avoid yellow.

## Prompt template

> High-contrast monochrome photographic still life of [subject], raw concrete and machined metal, hard directional studio light from upper left, precise geometry and tactile detail, restrained neo-brutalist composition, [one flat orange physical plane or object / no orange], [background and crop]. No readable text, lettering, numbers, branding or logos.

Negative list: yellow, shields, padlocks, checkmarks, robots, glowing brains, blockchain cubes, node constellations, hexagons, fake logos, readable text, watermarks, people, decorative colored light.

## Crops and placement

Keep the hero object intact at native resolution; allow room around the silhouette. Stage still lifes use square crops with the object centered and sufficient clearance. Architecture should tolerate both 21:9 bands and square crops without cutting its defining shape. OG is 1200 × 630 with space for page text, which is applied separately. Do not place text smaller than 24px directly over concrete; use a solid plate behind text.

## Palette and production checks

Inspect every image for unwanted colors, legible marks, stray logos and subject clarity. The palette script in `../qa/imagery/` reports saturated orange and yellow pixels by hue, and compares orange hue with the two brand colors. Darker pixels on the orange surface can arise from light and compression, so check both hue and a representative bright sample; inspect any yellow result visually. Textures must tile without obvious edge seams. Export WebP or AVIF, preserving a PNG master in the ignored `qa/imagery/masters/` folder. Keep non-hero files at or below 120 KB, textures at or below 60 KB. For the hero, prefer native 1536px at quality 60–75 and accept up to 240 KB when needed.

## Engraved brand signs

Generate blank monochrome concrete with a hard upper-left key light. Rasterize the approved accent SVG paths at high resolution and use their alpha as the footprint of a deboss. Use a depth map for the walls of the recess, then add directional highlights, inner shadow and a little concrete texture. Mix the pigment into the floor of the recess using `#D83E00` on light and `#FF650F` on dark. Keep each image to one pigmented element. Use the outline agent from the accent icon set for the hero and wall. Use the two open frame paths from the logobook frame example for the edge of the hero slab.

The [engraved WebPs](../public/images/engraved/) carry explicit `-light` and `-dark` suffixes. Use the named theme in the matching site theme. Keep the entire hero visible so its perimeter grooves and openings read on both page fields. Center-crop the agent wall around the orange star.

| Image | Source sign | Export per theme | Suggested placement |
|---|---|---|---|
| `hero-agent-slab` | Agent and logobook frame | 2000 × 1500, ≤180 KB | Home hero |
| `role-issuer`, `role-agent`, `role-acceptor`, `role-licensr` | Issuer, agent, acceptor, Licensr | 1200 × 1200, ≤90 KB | Home and How it works roles |
| `stage-methodology-engraved`, `stage-assessment-engraved`, `stage-certificate-engraved`, `stage-access-engraved` | Criteria, assessment, certificate, admission | 1200 × 1200, ≤90 KB | Home methodology-to-access chain in place of its current photos. Use the original still lifes on detailed pages. |
| `band-agents-wall` | Repeated agent outline | 2400 × 1029, ≤140 KB | Home divider before “Agents already hold wallets” |
| `proof-seal` | Certificate and abstract hash notches | 1600 × 1200, ≤110 KB | Proof certificate section, next to the live record |

Use the [engraving QA report](../qa/imagery/w8-engraving-report.md) for the palette, source comparisons at 400%, and side-by-side comparison with the earlier images.

### Horizontal Licensr logo in concrete

Use the full horizontal logobook lockup and follow the orange regions of the master SVG. Inlay the entry flag, upper route, downward arrowhead and four-point star inside the rosette in orange. Use dark pigment for the other paths. The concrete catches soft light along the lower-right edges of the cut.

The wide `logo-concrete-band-{light,dark}.webp` exports are 2400 × 1029 with the lockup centered at 55% of the width. The dark band fades to `#000` at all four edges. The `logo-concrete-{light,dark}.webp` exports are 1600 × 1200 with a centered lockup.

Position [`logo-concrete-route.svg`](../public/images/engraved/logo-concrete-route.svg) over the wide WebP in the same 2400:1029 image box. The SVG viewBox `0 0 2400 1029` puts one user unit at one source pixel. Both layers must use the same scale and crop. For a drawn reveal, animate a mask over `#route` and reveal `#arrowhead` at the end. The separate entry flag is a static cue in the photograph. For inline use, set `--logo-concrete-accent` to the theme orange. The standalone SVG defaults to `#FF650F`.

See the [logo engraving QA report](../qa/imagery/logo-concrete-report.md) for the asset sizes, overlay registration and 400% comparison.
