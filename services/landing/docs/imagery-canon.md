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
