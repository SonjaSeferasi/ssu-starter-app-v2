# -*- coding: utf-8 -*-
"""Draw Chat's own backgrounds: one per screen theme, in that theme's colours, as vectors.

Run from the repository root:  python -I <this file>

Raster would not do. The screen themes are 546 x 301 illustrations meant for a banner, and a conversation
is tall -- its height is whatever the messages make it -- so the file arrives upscaled past anything it was
drawn for, and blurred however it is fitted. A vector has nothing to upscale.

Each one keeps its theme's motif, because a student picked Leaves and should get leaves, and keeps it faint:
a background that competes with the messages is a worse background.
"""
import colorsys, io, os

def shift(hex_colour, dl=0.0, dh=0.0, ds=0.0):
    h = hex_colour.lstrip('#')
    r, g, b = (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
    hu, li, sa = colorsys.rgb_to_hls(r, g, b)
    r, g, b = colorsys.hls_to_rgb((hu + dh) % 1.0,
                                  min(0.97, max(0.04, li + dl)),
                                  min(1.0, max(0.0, sa + ds)))
    return '#%02x%02x%02x' % (round(r * 255), round(g * 255), round(b * 255))

W, H = 600, 1000

def leaf(cx, cy, rx, ry, rot, fill, op):
    return (f'<g transform="rotate({rot} {cx} {cy})" opacity="{op}">'
            f'<path d="M {cx} {cy - ry} C {cx + rx} {cy - ry * 0.4} {cx + rx} {cy + ry * 0.4} {cx} {cy + ry} '
            f'C {cx - rx} {cy + ry * 0.4} {cx - rx} {cy - ry * 0.4} {cx} {cy - ry} Z" fill="{fill}"/>'
            f'<path d="M {cx} {cy - ry} L {cx} {cy + ry}" stroke="{fill}" stroke-opacity="0.5" '
            f'stroke-width="2" fill="none"/></g>')

def motif(theme, base, dark):
    tint = shift(base, dl=0.16 if dark else -0.16, ds=0.05)
    soft = shift(base, dl=0.10 if dark else -0.08, dh=0.03)
    out = []
    if theme == 'leaves':
        for cx, cy, rx, ry, rot, op in [(90, 150, 46, 92, -24, .20), (470, 330, 38, 76, 32, .16),
                                        (150, 560, 52, 104, 14, .18), (520, 760, 34, 70, -38, .15),
                                        (300, 900, 44, 88, 8, .13), (40, 820, 30, 60, 46, .12)]:
            out.append(leaf(cx, cy, rx, ry, rot, tint, op))
    elif theme == 'sky_clouds':
        for cx, cy, s, op in [(140, 180, 1.25, .40), (470, 420, 1.0, .32), (220, 650, 1.45, .28),
                              (510, 880, .9, .24)]:
            out.append(f'<g opacity="{op}" transform="translate({cx} {cy}) scale({s})" fill="#ffffff">'
                       f'<ellipse cx="0" cy="0" rx="92" ry="40"/><ellipse cx="-52" cy="12" rx="54" ry="30"/>'
                       f'<ellipse cx="46" cy="14" rx="60" ry="28"/><ellipse cx="6" cy="-26" rx="52" ry="32"/></g>')
    elif theme == 'abstract_bubbles':
        for cx, cy, r, op in [(110, 200, 86, .22), (430, 150, 52, .16), (520, 470, 104, .18),
                              (170, 560, 64, .20), (330, 790, 92, .15), (60, 900, 48, .18),
                              (470, 950, 70, .13)]:
            out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{tint}" opacity="{op}"/>')
    elif theme == 'minimal_wave':
        for y, op, sw in [(220, .34, 5), (400, .28, 5), (580, .32, 5), (760, .24, 5), (930, .22, 5)]:
            out.append(f'<path d="M -20 {y} C 150 {y - 56} 300 {y + 56} 620 {y - 20}" fill="none" '
                       f'stroke="{tint}" stroke-opacity="{op}" stroke-width="{sw}"/>')
    elif theme == 'night_mode':
        stars = [(70, 120, 2.4), (180, 240, 1.6), (330, 90, 2.0), (470, 210, 2.8), (540, 60, 1.5),
                 (120, 420, 2.2), (280, 520, 1.7), (430, 610, 2.5), (560, 470, 1.8), (90, 700, 2.0),
                 (240, 820, 2.6), (400, 930, 1.9), (520, 780, 2.2), (160, 960, 1.6)]
        for cx, cy, r in stars:
            out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffffff" opacity="0.55"/>')
        out.append('<path d="M 470 330 a 78 78 0 1 0 62 62 a 62 62 0 1 1 -62 -62 Z" fill="#ffffff" '
                   'opacity="0.16"/>')
    elif theme == 'sunset_gradient':
        out.append(f'<circle cx="420" cy="300" r="120" fill="#ffffff" opacity="0.20"/>')
        for y, op in [(430, .16), (500, .13), (575, .11), (660, .09)]:
            out.append(f'<rect x="-20" y="{y}" width="640" height="26" rx="13" fill="{tint}" opacity="{op}"/>')
    elif theme == 'campus_illustration':
        out.append(f'<g opacity="0.26" fill="{tint}">'
                   f'<rect x="20" y="700" width="110" height="300" rx="6"/>'
                   f'<rect x="150" y="620" width="90" height="380" rx="6"/>'
                   f'<rect x="260" y="760" width="130" height="240" rx="6"/>'
                   f'<rect x="410" y="660" width="80" height="340" rx="6"/>'
                   f'<rect x="505" y="730" width="95" height="270" rx="6"/>'
                   f'<polygon points="195,620 150,660 240,660"/>'
                   f'<polygon points="450,660 410,700 490,700"/></g>')
        for cx, cy, r in [(110, 240, 3), (330, 170, 2.4), (520, 300, 2.8)]:
            out.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{tint}" opacity="0.25"/>')
    elif theme == 'watercolor':
        for cx, cy, rx, ry, op, col in [(140, 220, 180, 150, .26, tint), (460, 400, 200, 170, .20, soft),
                                        (200, 700, 220, 180, .22, soft), (500, 900, 180, 160, .18, tint)]:
            out.append(f'<ellipse cx="{cx}" cy="{cy}" rx="{rx}" ry="{ry}" fill="{col}" opacity="{op}" '
                       f'filter="url(#blur)"/>')
    elif theme == 'emerald_gradient':
        for x1, y1, x2, y2, op in [(-40, 300, 640, 60, .10), (-40, 620, 640, 380, .08),
                                   (-40, 940, 640, 700, .07)]:
            out.append(f'<path d="M {x1} {y1} L {x2} {y2} L {x2} {y2 + 120} L {x1} {y1 + 120} Z" '
                       f'fill="#ffffff" opacity="{op}"/>')
    return ''.join(out)

THEMES = [
    ('emerald_gradient', '#0b4a30', True),
    ('campus_illustration', '#d7f0e6', False),
    ('minimal_wave', '#eef6ef', False),
    ('sky_clouds', '#9fd0f0', False),
    ('leaves', '#eaf6ec', False),
    ('sunset_gradient', '#f3c6d9', False),
    ('abstract_bubbles', '#e2f6f1', False),
    ('night_mode', '#141b3d', True),
    ('watercolor', '#dcefe0', False),
]

for theme, base, dark in THEMES:
    top = shift(base, dl=0.10 if dark else 0.03, dh=-0.02)
    bottom = shift(base, dl=-0.07 if dark else -0.08, dh=0.02, ds=0.04)
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" '
        f'preserveAspectRatio="xMidYMid slice" role="presentation">'
        f'<defs><linearGradient id="g" x1="0" y1="0" x2="0.3" y2="1">'
        f'<stop offset="0" stop-color="{top}"/><stop offset="0.6" stop-color="{base}"/>'
        f'<stop offset="1" stop-color="{bottom}"/></linearGradient>'
        f'<filter id="blur" x="-30%" y="-30%" width="160%" height="160%">'
        f'<feGaussianBlur stdDeviation="46"/></filter></defs>'
        f'<rect width="{W}" height="{H}" fill="url(#g)"/>'
        f'{motif(theme, base, dark)}'
        f'</svg>\n')
    path = f'public/theme-assets/chat/{theme}.svg'
    io.open(path, 'w', encoding='utf-8', newline='\n').write(svg)
    print('%-22s %5d bytes' % (theme, os.path.getsize(path)))
