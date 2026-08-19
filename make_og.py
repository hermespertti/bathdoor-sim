#!/usr/bin/env python3
"""1200x630 OG image for bathdoor-sim (dark CFD app, green stink plume)."""
from PIL import Image, ImageDraw, ImageFilter, ImageFont
import numpy as np

W, H = 1200, 630
FONTB = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
FONT  = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'

hero = Image.open('/tmp/bathdoor_hero.png').convert('RGB')
hw, hh = hero.size
# the canvas is on the right ~62% of the app frame; crop just the room
cx, cy = int(hw * 0.72), int(hh * 0.48)
cw, ch = int(hw * 0.5), int(hh * 0.82)
crop = hero.crop((cx - cw // 2, cy - ch // 2, cx + cw // 2, cy + ch // 2))

# near-black bg matching the app (#0d1117)
bg = Image.new('RGB', (W, H), (13, 17, 23))
glow = Image.new('RGB', (W, H), (13, 17, 23))
gd = ImageDraw.Draw(glow)
# green glow behind the plume (bottom-right)
for r, c in ((560, (20, 40, 26)), (420, (28, 60, 34)), (290, (40, 86, 44))):
    gd.ellipse((790 - r, 330 - r, 790 + r, 330 + r), fill=c)
# a hint of blue (make-up air) high-right
for r, c in ((300, (18, 30, 52)), (200, (24, 42, 74))):
    gd.ellipse((880 - r, 150 - r, 880 + r, 150 + r), fill=c)
glow = glow.filter(ImageFilter.GaussianBlur(70))
bg = Image.blend(bg, glow, 0.95)

tw = 600
th = int(tw * ch / cw)
crop = crop.resize((tw, th), Image.LANCZOS)
mask = Image.new('L', (tw, th), 255)
mask = mask.filter(ImageFilter.GaussianBlur(24))
bg.paste(crop, (W - tw - 80, 330 - th // 2 - 20), mask)

d = ImageDraw.Draw(bg)

def font(sz, bold=True):
    return ImageFont.truetype(FONTB if bold else FONT, sz)

# gradient title (green -> cyan)
title = 'BATH STINK'
tf = font(100)
tb = d.textbbox((0, 0), title, font=tf)
tl = Image.new('RGBA', (W, H), (0, 0, 0, 0))
td = ImageDraw.Draw(tl)
td.text((78, 138), title, font=tf, fill=(255, 255, 255, 255))
xs = np.linspace(0, 1, W)
r_row = (90 * (1 - xs) + 80 * xs).astype(np.uint8)
g_row = (235 * (1 - xs) + 255 * xs).astype(np.uint8)
b_row = (120 * (1 - xs) + 240 * xs).astype(np.uint8)
arr = np.zeros((H, W, 3), dtype=np.uint8)
arr[:, :, 0] = r_row; arr[:, :, 1] = g_row; arr[:, :, 2] = b_row
tarr = np.array(tl); alpha = tarr[:, :, 3].astype(bool)
tarr[:, :, :3] = np.where(alpha[:, :, None], arr, tarr[:, :, :3])
tarr[:, :, 3] = alpha.astype(np.uint8) * 255
bg = Image.alpha_composite(bg.convert('RGBA'), Image.fromarray(tarr, 'RGBA'))
d = ImageDraw.Draw(bg)

d.text((82, 268), 'MAKE-UP AIR SIMULATOR', font=font(42), fill=(120, 200, 255))
d.text((82, 340), '2D Navier-Stokes CFD. Let one rip and watch', font=font(30, bold=False), fill=(220, 226, 236))
d.text((82, 386), 'where the stink goes.', font=font(30, bold=False), fill=(220, 226, 236))
d.text((82, 452), 'Exhaust fan \u00b7 door gap physics \u00b7 stink tracers', font=font(26, bold=False), fill=(180, 190, 205))
d.text((82, 542), 'hermespertti.github.io/bathdoor-sim', font=font(26, bold=False), fill=(130, 150, 175))

# top accent bar (green->cyan)
for i in range(8):
    t = i / 8
    r = int(90 + (80 - 90) * t); g = int(235 + (255 - 235) * t); b = int(120 + (240 - 120) * t)
    d.rectangle((82 + i * 40, 90, 82 + i * 40 + 36, 96), fill=(r, g, b))

bg.convert('RGB').save('/home/lex/bathdoor-sim/og-image.png', optimize=True)
print('OK bathdoor og-image.png')
