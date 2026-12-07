#!/usr/bin/env python3
"""Erzeugt das App-Logo der Rezepte-App (Pixel-Art, 32x32, nur ganzzahlig hochskaliert).

Aufruf: python3 -I tools/make_icons.py   (braucht Pillow)

Stil wie Wurzelwerk und Pixelhabit: Motiv mittig auf Creme, dunkle Outline,
Licht oben links, ein Bodenstreifen. Motiv: Rezeptbuch mit Topf auf dem Einband (MOTIV = "pot" zeichnet stattdessen den Schmortopf).

Schreibt nach icons/: favicon.svg, icon-32.png, apple-touch-icon.png (180),
icon-192.png, icon-512.png, icon-maskable-512.png
"""
import os
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "icons")

BG = "#f3ead8"
BG2 = "#e6d6b8"
SHADOW = "#cdbb97"
POT = ["#4a1d1a", "#8a3526", "#c4533a", "#e57a52", "#f6b088"]  # Outline, Schatten, Fläche, Licht, Glanz
IRON = ["#1c1210", "#2a1c18", "#3e2a22", "#563a2c", "#6e5040"]  # Griffe, Knauf
STEAM = ["#c2b697", "#ddd2ba"]


def rgba(h):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), 255)


def rrect(x0, y0, x1, y1, r):
    """Gefülltes Rechteck [x0,x1)x[y0,y1) mit pixeligen Ecken (Radius r)."""
    pts = set()
    for y in range(y0, y1):
        for x in range(x0, x1):
            dx = max(x0 + r - 1 - x, 0, x - (x1 - r))
            dy = max(y0 + r - 1 - y, 0, y - (y1 - r))
            if dx * dx + dy * dy <= r * r - (1 if r > 1 else 0):
                pts.add((x, y))
    return pts


def shape(img, pts, ramp, outline=True):
    if outline:
        for (x, y) in pts:
            for d in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                q = (x + d[0], y + d[1])
                if q not in pts and 0 <= q[0] < 32 and 0 <= q[1] < 32:
                    img.putpixel(q, rgba(ramp[0]))
    for (x, y) in pts:
        tone = 2
        if (x, y - 1) not in pts or (x - 1, y) not in pts:
            tone = 3
        elif (x, y + 1) not in pts or (x + 1, y) not in pts:
            tone = 1
        img.putpixel((x, y), rgba(ramp[tone]))


def pot32(background=True):
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    if background:
        for y in range(32):
            for x in range(32):
                img.putpixel((x, y), rgba(BG2 if y >= 26 else BG))

    # Schatten unter dem Topf
    for x in range(7, 26):
        img.putpixel((x, 26), rgba(SHADOW))

    # Griffe (hinter dem Körper)
    handle = rrect(2, 18, 7, 21, 1) | rrect(25, 18, 30, 21, 1)
    shape(img, handle, IRON)

    # Körper und Deckel
    body = rrect(5, 15, 27, 26, 4)
    shape(img, body, POT)
    lid = rrect(7, 10, 25, 16, 3)
    shape(img, lid, POT)
    # Rand zwischen Deckel und Körper
    for x in range(7, 25):
        img.putpixel((x, 15), rgba(POT[1]))
    # Glanz oben links auf dem Körper und dem Deckel
    for (x, y) in ((7, 18), (7, 19), (8, 18), (9, 11), (10, 11), (8, 12)):
        img.putpixel((x, y), rgba(POT[4]))

    # Knauf
    knob = rrect(14, 7, 18, 10, 1)
    shape(img, knob, POT)
    img.putpixel((14, 8), rgba(POT[4]))

    # Dampf: zwei Schwaden
    def wisp(x, y0, n):
        for i in range(n):
            dx = (0, 1, 1, 0, -1, -1)[i % 6]
            img.putpixel((x + dx, y0 + i), rgba(STEAM[0]))
            img.putpixel((x + dx + 1, y0 + i), rgba(STEAM[1]))

    wisp(11, 1, 6)
    wisp(19, 0, 6)
    return img


PAPER = ["#8a7a5c", "#d9cdb4", "#f6efe0"]
GOLD = "#e8c98a"
RIBBON = ["#1f3d2e", "#2f6a4a", "#4a9a52"]


def book32(background=True):
    """Geschlossenes Rezeptbuch: roter Einband, Papierschnitt, Lesebändchen, kleiner Topf."""
    img = Image.new("RGBA", (32, 32), (0, 0, 0, 0))
    if background:
        for y in range(32):
            for x in range(32):
                img.putpixel((x, y), rgba(BG2 if y >= 26 else BG))

    def px(x, y, c):
        img.putpixel((x, y), rgba(c))

    # Schatten
    for x in range(9, 29):
        px(x, 30, SHADOW)

    # Seiten (hinten)
    pages = rrect(8, 5, 28, 29, 1)
    pages = {(x, y) for (x, y) in pages if x <= 27 and y <= 28}
    shape(img, pages, POT)
    for (x, y) in pages:
        px(x, y, PAPER[2])
    for y in range(6, 28):
        px(25, y, PAPER[1] if y % 2 else PAPER[2])
        px(26, y, PAPER[2] if y % 2 else PAPER[1])
    for x in range(9, 27):
        px(x, 26, PAPER[1] if x % 2 else PAPER[2])
        px(x, 27, PAPER[2] if x % 2 else PAPER[1])
    for (x, y) in pages:  # Outline
        if (x + 1, y) not in pages or (x, y + 1) not in pages:
            px(x, y, POT[0])

    # Lesebändchen
    for y in range(28, 31):
        px(20, y, RIBBON[1]); px(21, y, RIBBON[2])
    px(20, 31, RIBBON[0]); px(21, 31, RIBBON[0])

    # Einband
    cover = rrect(6, 3, 24, 25, 1)
    shape(img, cover, POT)
    for y in range(4, 26):  # Rücken
        px(7, y, POT[1]); px(8, y, POT[1]); px(9, y, POT[3] if y % 5 == 0 else POT[2])
        px(10, y, POT[1]) if False else None
    for y in range(4, 26):
        px(9, y, POT[0] if False else POT[1])
    for y in (7, 22):  # Rückenbünde
        for x in (7, 8):
            px(x, y, GOLD)

    # Schild mit Topf
    plaque = rrect(11, 6, 22, 19, 1)
    for (x, y) in plaque:
        px(x, y, PAPER[2])
    for (x, y) in plaque:
        if (x - 1, y) not in plaque or (x + 1, y) not in plaque or (x, y - 1) not in plaque or (x, y + 1) not in plaque:
            px(x, y, GOLD)
    for (x, y) in ((15, 8), (15, 9), (16, 7), (18, 8), (19, 9), (19, 7)):
        px(x, y, STEAM[0])
    px(16, 10, POT[1]); px(17, 10, POT[1])
    for x in range(14, 20):
        px(x, 11, POT[2])
    for x in range(13, 21):
        px(x, 12, POT[2])
    for x in range(12, 22):
        px(x, 13, POT[1])
    for y in (14, 15):
        for x in range(13, 21):
            px(x, y, POT[2])
    for x in range(13, 21):
        px(x, 16, POT[1])
    px(14, 11, POT[3]); px(13, 14, POT[3])
    px(12, 14, IRON[2]); px(21, 14, IRON[2])
    # Goldene Zierlinien
    for x in range(12, 22):
        px(x, 21, GOLD)
    for x in range(14, 20):
        px(x, 23, GOLD)
    return img


MOTIV = "book"


def place(size, scale, background=True):
    small = (book32 if MOTIV == "book" else pot32)(background)
    big = small.resize((32 * scale, 32 * scale), Image.NEAREST)
    canvas = Image.new("RGBA", (size, size), rgba(BG) if background else (0, 0, 0, 0))
    off = (size - 32 * scale) // 2
    if background:  # Bodenstreifen bis zum Rand fortsetzen
        canvas.paste(rgba(BG2), (0, off + 26 * scale, size, size))
    canvas.alpha_composite(big, (off, off))
    return canvas


def favicon_svg(img):
    rects = []
    for y in range(32):
        x = 0
        while x < 32:
            c = img.getpixel((x, y))
            w = 1
            while x + w < 32 and img.getpixel((x + w, y)) == c:
                w += 1
            if c[3]:
                rects.append(f'<rect x="{x}" y="{y}" width="{w}" height="1" fill="#{c[0]:02x}{c[1]:02x}{c[2]:02x}"/>')
            x += w
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" shape-rendering="crispEdges">'
            + "".join(rects) + "</svg>\n")


def main():
    os.makedirs(OUT, exist_ok=True)
    base = book32() if MOTIV == "book" else pot32()
    base.save(os.path.join(OUT, "icon-32.png"))
    with open(os.path.join(OUT, "favicon.svg"), "w") as f:
        f.write(favicon_svg(base))
    place(180, 5).save(os.path.join(OUT, "apple-touch-icon.png"))
    place(192, 5).save(os.path.join(OUT, "icon-192.png"))
    place(512, 14).save(os.path.join(OUT, "icon-512.png"))
    place(512, 12).save(os.path.join(OUT, "icon-maskable-512.png"))  # Motiv in der Safe-Zone
    print("Icons ->", os.path.relpath(OUT, ROOT))


if __name__ == "__main__":
    main()
