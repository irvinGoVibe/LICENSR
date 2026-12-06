"""W15c: do display glyphs touch? Shapes each string with HarfBuzz (kerning on, the woff2 the site serves), applies CSS
letter-spacing after every glyph, rasterises each glyph outline at the real pixel size x4 and reports the smallest gap
between neighbouring glyphs in CSS px. Gap <= 0 means the outlines overlap; under ~0.75 px they read as touching.
Run: python3 qa/w15c-tracking.py  (from services/landing)."""
import io, sys
import numpy as np
import uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.pens.basePen import BasePen
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt

FONT = 'public/fonts/mona-latin.woff2'
SS = 4  # supersampling

tt = TTFont(FONT)
buf = io.BytesIO(); tt.flavor = None; tt.save(buf); data = buf.getvalue()
upem = tt['head'].unitsPerEm
cmap_rev = {gid: name for gid, name in enumerate(tt.getGlyphOrder())}


class Flat(BasePen):
    def __init__(self, gs):
        super().__init__(gs); self.polys = []; self.cur = []
    def _moveTo(self, p): self.cur = [p]
    def _lineTo(self, p): self.cur.append(p)
    def _curveToOne(self, p1, p2, p3):
        p0 = self.cur[-1]
        for i in range(1, 9):
            t = i / 8; mt = 1 - t
            self.cur.append((mt**3*p0[0]+3*mt*mt*t*p1[0]+3*mt*t*t*p2[0]+t**3*p3[0], mt**3*p0[1]+3*mt*mt*t*p1[1]+3*mt*t*t*p2[1]+t**3*p3[1]))
    def _qCurveToOne(self, p1, p2):
        p0 = self.cur[-1]
        for i in range(1, 7):
            t = i / 6; mt = 1 - t
            self.cur.append((mt*mt*p0[0]+2*mt*t*p1[0]+t*t*p2[0], mt*mt*p0[1]+2*mt*t*p1[1]+t*t*p2[1]))
    def _closePath(self):
        if len(self.cur) > 2: self.polys.append(self.cur)
        self.cur = []
    _endPath = _closePath


def check(text, size, wght, opsz, track_em):
    face = hb.Face(data); font = hb.Font(face); font.set_variations({'wght': wght, 'opsz': opsz})
    b = hb.Buffer(); b.add_str(text); b.guess_segment_properties(); hb.shape(font, b, {'kern': True, 'liga': True})
    gs = tt.getGlyphSet(location={'wght': wght, 'opsz': opsz})
    scale = size / upem * SS
    x = 0.0; placed = []
    for info, pos in zip(b.glyph_infos, b.glyph_positions):
        placed.append((cmap_rev[info.codepoint], x + pos.x_offset * scale))
        x += pos.x_advance * scale + track_em * size * SS
    W = int(x + size * SS); H = int(size * SS * 1.6); base = int(size * SS * 1.2)
    masks = []
    for name, ox in placed:
        pen = Flat(gs); gs[name].draw(pen)
        im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
        for poly in pen.polys:
            d.polygon([(ox + px * scale, base - py * scale) for px, py in poly], fill=255)
        masks.append(np.array(im) > 127)
    out = []
    for i in range(len(masks) - 1):
        a, c = masks[i], masks[i + 1]
        if not a.any() or not c.any(): continue
        if (a & c).any(): gap = -1.0
        else:
            dist = distance_transform_edt(~a)
            gap = (dist[c].min() - 1) / SS
        out.append((placed[i][0] + '+' + placed[i + 1][0], round(gap, 2)))
    return out


CASES = [
    # label, text, size px, wght, opsz (font-optical-sizing:auto, so opsz = size in px, max 100), new tracking
    ('BigWord 1312 cqi', 'Certified.', 315, 800, 100, 0.005),
    ('Home H1 1440', 'AI agent certification.', 92.6, 800, 92.6, 0.005),
    ('Home H1 390', 'AI agent certification.', 42.9, 800, 42.9, 0.005),
    ('Inner H1 76', 'Proof Methodology Certification certificate agents Pricing Trust', 76, 800, 76, 0.0),
    ('H2 56', 'Who takes part. Payment tests. Every outcome points to a journal line. Before you pay. Who gets access. Whose criteria count. Join the pilot. The certified version. The agent lifecycle. Who signs what. Check a certificate yourself', 56, 800, 56, 0.01),
    ('H2 32', 'Who takes part. Every outcome points to a journal line. Whose criteria count. Check a certificate yourself', 32, 800, 32, 0.01),
    ('Marquee 144', 'Methodology Assessment Certificate Checked on Base', 144, 800, 100, 0.005),
    ('Marquee 64', 'Methodology Assessment Certificate Checked on Base', 64, 800, 64, 0.005),
    ('Proof figure 72', '0.01 USDC 10/10 8453 ~2 s 1.0', 72, 700, 72, -0.01),
]
if __name__ == '__main__':
    tracks = [float(t) for t in sys.argv[1:] if t[0] in '-+0.'] or None
    only = [a for a in sys.argv[1:] if a[0] not in '-+0.']
    for label, text, size, wght, opsz, cur in CASES:
        if only and not any(o in label for o in only): continue
        for t in (tracks or [cur]):
            res = check(text, size, wght, opsz, t)
            bad = [(p, g) for p, g in res if g < 0.75]
            mn = min(res, key=lambda r: r[1])
            print(f'{label:18} track {t:+.3f}em  min gap {mn[1]:6.2f}px at "{mn[0]}"  touching(<0.75px): {bad}')
