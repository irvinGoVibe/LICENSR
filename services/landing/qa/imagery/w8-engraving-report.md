---
status: draft
authored_by: agent
---
# W8 concrete engraving QA

The set contains 22 WebPs. Each of the 11 compositions has a light and dark variant. The two hero plates are 2000 × 1500, the eight role and stage tiles are 1200 × 1200, the wall is 2400 × 1029 and the proof seal is 1600 × 1200. The hero's decoded corner colors differ by one RGB channel level from the corresponding theme fields.

## Visual evidence

- [Contact sheet](w8-engraved-contact-sheet.png) pairs the light and dark exports and shows the earlier hero plates, stage photographs and four architectural concrete crops. The wall has a centered orange agent. The seal carries a single orange vertical notch.
- [Agent star at 400%](w8-hero-agent-slab-400.png), [issuer signature at 400%](w8-role-issuer-400.png) and [certificate ribbons at 400%](w8-stage-certificate-engraved-400.png) show the shipped WebP crop, the exact SVG coverage and the SVG contour over the same crop. The corresponding PNG masters have 50,108, 55,622 and 74,697 pigment pixels. All of those pixels fall within the raster footprint of the source sign.
- The contact sheet, crops and [PNG masters](masters/) are local ignored QA files. The master folder includes the five blank material photographs under `w8-substrate-*.png`.

## Source and variants

The built-in image generator made five separate blank substrates. The shared prompt specified photorealistic, porous cast concrete in neutral grayscale, a hard upper-left key light and no graphics or color. The individual prompts called for a frontal heavy certificate plate on a seamless field, a centered coarse square tile, a centered inspection-room specimen under diagonal side light, a continuous wall with diagonal shadow and a frontal proof plate on a low plinth.

Chromium rasterized the existing accent icon SVGs and the two open strokes of the logobook frame example. The same marks serve both site themes. The engravings use a negative height map derived from the SVG footprint, then add gray walls and a pigmented floor. The proof notches are abstract grooves.

The plain-background square tile was used for roles and the diagonal-light square for stages. The first hero composite had a rule touching the agent star and a noisier export. Its replacement lowers the rule. The first proof composite had a faint accent and frequent fine-grain artifacts at its size target. Its replacement uses wider notches and a better-preserved face. The first wall composite had a thinner orange groove. Its replacement enlarges all stars equally and fills more of the central recess with pigment. The initial WebP encoder settings produced yellow edge pixels. The final exports use chroma filtering and have zero yellow pixels at the documented thresholds.

## Placement

| Image | Suggested route and section |
|---|---|
| `hero-agent-slab` | `/#hero`, in the first-screen hero art position |
| `role-issuer` | `/#roles` and `/how-it-works#roles`, Issuer |
| `role-agent` | `/#roles` and `/how-it-works#roles`, Certificant |
| `role-acceptor` | `/#roles` and `/how-it-works#roles`, Acceptor |
| `role-licensr` | `/#roles` and `/how-it-works#roles`, Accreditor |
| `stage-methodology-engraved` | `/#chain`, Methodology |
| `stage-assessment-engraved` | `/#chain`, Assessment |
| `stage-certificate-engraved` | `/#chain`, Agent Certificate |
| `stage-access-engraved` | `/#chain`, Access |
| `band-agents-wall` | Home divider before `/#why`. Keep the orange star centered on smaller crops. |
| `proof-seal` | `/proof#certificate`, illustration beside the live record |

Replace the older photos with the four engraved tiles in the home chain so the marks carry the sequence at card scale. Use the existing still lifes where a detailed page has room to show the archives, inspection stand, stamp or gate.

## Palette and byte sizes

Pillow decoded every export at full size. The check used HSV saturation ≥0.4 and value ≥0.25, orange hue [5°, 40°) and yellow hue [40°, 75°]. The brand targets are approximately 17.2° for `#D83E00` and 21.5° for `#FF650F`. “Near target” counts orange pixels within 16 RGB levels in every channel. Grooves and compression shift some edge pixels. Full-resolution checks found zero yellow and 45 other saturated edge pixels across the set. All files decoded and met their requested dimensions and byte limits.

| Export | Bytes | Median orange RGB | Median hue | Near target | Yellow |
|---|---:|---|---:|---:|---:|
| `hero-agent-slab-light.webp` | 163,966 | (210, 65, 7) | 17.3° | 28,562 | 0 |
| `hero-agent-slab-dark.webp` | 178,304 | (249, 101, 18) | 21.7° | 28,619 | 0 |
| `role-issuer-light.webp` | 89,040 | (216, 62, 0) | 17.2° | 43,589 | 0 |
| `role-issuer-dark.webp` | 84,762 | (254, 101, 14) | 21.7° | 42,915 | 0 |
| `role-agent-light.webp` | 83,744 | (215, 63, 2) | 17.2° | 35,958 | 0 |
| `role-agent-dark.webp` | 79,346 | (254, 101, 16) | 21.7° | 35,275 | 0 |
| `role-acceptor-light.webp` | 86,352 | (215, 63, 2) | 17.2° | 38,972 | 0 |
| `role-acceptor-dark.webp` | 81,522 | (254, 101, 16) | 21.7° | 37,919 | 0 |
| `role-licensr-light.webp` | 86,474 | (216, 62, 2) | 17.2° | 38,778 | 0 |
| `role-licensr-dark.webp` | 81,586 | (254, 101, 14) | 21.7° | 37,982 | 0 |
| `stage-methodology-engraved-light.webp` | 85,400 | (216, 63, 1) | 17.2° | 38,852 | 0 |
| `stage-methodology-engraved-dark.webp` | 74,534 | (254, 101, 14) | 21.7° | 38,227 | 0 |
| `stage-assessment-engraved-light.webp` | 83,838 | (215, 63, 2) | 17.2° | 37,410 | 0 |
| `stage-assessment-engraved-dark.webp` | 80,618 | (254, 101, 16) | 21.7° | 38,165 | 0 |
| `stage-certificate-engraved-light.webp` | 82,616 | (215, 64, 2) | 17.2° | 52,771 | 0 |
| `stage-certificate-engraved-dark.webp` | 84,112 | (252, 102, 16) | 21.7° | 52,270 | 0 |
| `stage-access-engraved-light.webp` | 85,136 | (215, 63, 0) | 17.3° | 35,725 | 0 |
| `stage-access-engraved-dark.webp` | 78,462 | (254, 101, 16) | 21.7° | 35,015 | 0 |
| `band-agents-wall-light.webp` | 129,912 | (194, 71, 26) | 17.2° | 1,882 | 0 |
| `band-agents-wall-dark.webp` | 124,898 | (232, 102, 30) | 21.7° | 2,469 | 0 |
| `proof-seal-light.webp` | 103,328 | (200, 64, 13) | 16.5° | 225 | 0 |
| `proof-seal-dark.webp` | 95,754 | (235, 104, 24) | 22.1° | 215 | 0 |

## File listing

`ls -la public/images/engraved` from `services/landing` returned:

```text
total 4240
drwxr-xr-x@ 24 yaroslavvolovoj  staff     768 Dec  5 21:15 .
drwxr-xr-x@ 22 yaroslavvolovoj  staff     704 Dec  5 21:15 ..
-rw-r--r--@  1 yaroslavvolovoj  staff  124898 Dec  5 21:19 band-agents-wall-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff  129912 Dec  5 21:19 band-agents-wall-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff  178304 Dec  5 21:18 hero-agent-slab-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff  163966 Dec  5 21:19 hero-agent-slab-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   95754 Dec  5 21:19 proof-seal-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff  103328 Dec  5 21:19 proof-seal-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   81522 Dec  5 21:18 role-acceptor-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   86352 Dec  5 21:18 role-acceptor-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   79346 Dec  5 21:18 role-agent-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   83744 Dec  5 21:18 role-agent-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   84762 Dec  5 21:18 role-issuer-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   89040 Dec  5 21:18 role-issuer-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   81586 Dec  5 21:18 role-licensr-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   86474 Dec  5 21:18 role-licensr-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   78462 Dec  5 21:18 stage-access-engraved-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   85136 Dec  5 21:18 stage-access-engraved-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   80618 Dec  5 21:18 stage-assessment-engraved-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   83838 Dec  5 21:19 stage-assessment-engraved-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   84112 Dec  5 21:19 stage-certificate-engraved-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   82616 Dec  5 21:19 stage-certificate-engraved-light.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   74534 Dec  5 21:18 stage-methodology-engraved-dark.webp
-rw-r--r--@  1 yaroslavvolovoj  staff   85400 Dec  5 21:18 stage-methodology-engraved-light.webp
```

`python3 scripts/docs_check.py check` returned `ok: true` with 27 existing owner warnings. `git diff --check` passed. Browser verification of page integration remains with the site worker. The optional OG variant was omitted.
