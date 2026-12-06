---
status: draft
authored_by: agent
---
# Licensr logo in concrete QA

[Contact sheet with the owner’s mockup](logo-concrete-contact-sheet.png) · [400% comparison of the flag, route, arrowhead and rosette star](logo-concrete-geometry-400.png)

The built-in image generator made two blank, grayscale concrete substrates. The wide prompt called for a continuous wall, fine pores, faint hairline flaws, a nearly even central tone and soft light from the upper left. The 4:3 prompt called for a frontal close photograph of pale cast concrete with fine aggregate and occasional cracks at the edges. Both images fill their frames. The horizontal logobook SVG supplied every path in the mark and wordmark. Every orange region from the master SVG carries orange pigment. These regions are the entry flag, upper route, downward arrowhead and four-point star inside the rosette. The other areas of the mark and wordmark use dark pigment. A height map supplied the walls of the cut, followed by soft edge lighting and inner shadow. The first composite received a stronger lower-right lip and a wider feather to black before export.

## Files and checks

| File | Dimensions | Bytes | Median orange RGB | Median hue | Yellow pixels |
|---|---|---:|---|---:|---:|
| `logo-concrete-band-light.webp` | 2400 × 1029 | 145,376 | (207, 61, 2) | 17.14° | 0 |
| `logo-concrete-band-dark.webp` | 2400 × 1029 | 115,338 | (244, 98, 16) | 21.75° | 0 |
| `logo-concrete-light.webp` | 1600 × 1200 | 103,042 | (201, 61, 7) | 16.98° | 0 |
| `logo-concrete-dark.webp` | 1600 × 1200 | 93,716 | (238, 97, 17) | 22.02° | 0 |
| `logo-concrete-route.svg` | viewBox 0 0 2400 1029 | 400 | | | |

Pillow decoded all four WebPs and verified the dimensions and byte limits. The full-resolution palette check counted yellow at HSV 40–75° with saturation ≥0.4 and value ≥0.25. The dark band decodes to `#000` along its entire perimeter. Beyond 32 pixels from the orange SVG footprint, its decoded RGB channels differ by at most one level. Pigment in each PNG master falls within the four orange regions of the logobook SVG. The entire lockup footprint matched the previous render pixel for pixel. Sampling all four orange regions from each decoded WebP confirmed the pigment in every region.

## Overlay registration

The band lockup spans x=480–2160 at the logo’s nominal boundary, for a center of x=1320 or 55% of the width. The overlay uses viewBox `0 0 2400 1029`. It maps the logobook coordinates to source pixels via `x′ = 5.039294498770 × x + 459.842822004919` and `y′ = 5.039294498770 × y + 260.015627812106`. The SVG animation layer contains the two exact fills `#route` and `#arrowhead`. Its bytes are identical to the earlier export. The entry flag is a static cue in the photograph. The standalone asset defaults to `#FF650F`. When inlined, set `--logo-concrete-accent` to `#D83E00` for light mode or `#FF650F` for dark mode.

Chromium rendered the same SVG contour as the source path mask at 3× scale. Comparing coverage at the 50% threshold yielded zero differing pixels. The 400% comparison shows the WebP, the source raster footprint and the same contour traced over the WebP. A local Chrome fixture also loaded the shipped WebP and SVG at 390 px and 1170 px and reported identical image and SVG bounds at each width. To preserve alignment, give both layers the same positioned image box, sizing and crop. Draw the accent by revealing the route with a mask, then revealing the arrowhead.

Source photographs and four PNG masters are local to the worktree under `qa/imagery/masters/`. The two QA PNGs are ignored. The page integration is outside this asset delivery.
