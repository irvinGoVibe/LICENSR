#!/usr/bin/env python3
"""Report saturated colors in exported images; HSV hue in degrees, medians in RGB."""
from pathlib import Path
from PIL import Image
import colorsys
import statistics

images = Path(__file__).resolve().parents[2] / 'public' / 'images'
for p in sorted(images.glob('*.webp')):
    im = Image.open(p).convert('RGB')
    im.thumbnail((400,400))
    colored=[]; yellow=[]; other=[]
    for r,g,b in im.getdata():
        h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255); h*=360
        if s < .4 or v < .25: continue
        if 5 <= h < 40: colored.append((r,g,b,h))
        elif 40 <= h <= 75: yellow.append((r,g,b,h))
        else: other.append((r,g,b,h))
    median=tuple(round(statistics.median(x[i] for x in colored)) for i in range(3)) if colored else None
    hue=round(statistics.median(x[3] for x in colored),1) if colored else None
    print(f'{p.name}: orange={len(colored)} median_rgb={median} median_hue={hue} yellow={len(yellow)} other={len(other)}')
print('Brand hues: #D83E00 = 17.2°, #FF650F = 21.5°. Yellow = 40–75°; S>=0.4, V>=0.25; sampling at <=400px; inspect flags visually.')
