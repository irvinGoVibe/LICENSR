"""Measure orange pixels in the saved 1440px reduced-motion full-page captures."""
from pathlib import Path
from PIL import Image
import numpy as np

for theme in ("light", "dark"):
    path = Path(f"qa/screenshots/w11b/home-1440-{theme}-full.png")
    rgb = np.asarray(Image.open(path).convert("RGB"), dtype=np.float32) / 255
    high = rgb.max(axis=2)
    low = rgb.min(axis=2)
    delta = high - low
    hue = np.zeros_like(high)
    for channel, offset in ((0, 0), (1, 2), (2, 4)):
        selected = (high == rgb[:, :, channel]) & (delta > 0)
        hue[selected] = ((rgb[:, :, (channel + 1) % 3][selected] - rgb[:, :, (channel + 2) % 3][selected]) / delta[selected] + offset) % 6
    hue *= 60
    saturation = np.divide(delta, high, out=np.zeros_like(delta), where=high > 0)
    orange = (hue >= 5) & (hue <= 35) & (saturation >= .55) & (high >= .45)
    rows = orange.sum(axis=1, dtype=np.int64)
    windows = np.convolve(rows, np.ones(900, dtype=np.int64), mode="valid")
    print(f"{theme}: {100 * orange.mean():.3f}% of page; minimum in any 900px window: {windows.min()} pixels at y={windows.argmin()}")
