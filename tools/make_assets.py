#!/usr/bin/env python3
"""Simge ve kurulum görsellerini üretir (app/chalkboard.ico, installer/*.bmp). Bir kez çalıştırılır, çıktılar depoda durur."""
import math, pathlib, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = pathlib.Path(__file__).resolve().parent.parent
BOARD = (38, 58, 50); BOARD2 = (30, 46, 40); WOOD = (150, 98, 52); WOOD2 = (112, 70, 34); CHALK = (240, 238, 228)

def board_icon(n):
    S = n * 4; im = Image.new("RGBA", (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    r = S * 0.16
    d.rounded_rectangle((S*.04, S*.08, S*.96, S*.86), r, fill=WOOD2)
    d.rounded_rectangle((S*.06, S*.10, S*.94, S*.84), r*.9, fill=WOOD)
    d.rounded_rectangle((S*.13, S*.17, S*.87, S*.77), r*.5, fill=BOARD)
    w = max(4, int(S * .045))
    pts = [(S*(.22 + .56*t), S*(.52 - .16*math.sin(t*math.pi*1.6) - .05*t)) for t in [i/40 for i in range(41)]]
    d.line(pts, fill=CHALK, width=w, joint="curve")
    d.ellipse((S*.62, S*.27, S*.62 + w*2.2, S*.27 + w*2.2), fill=(244, 200, 80))
    d.rounded_rectangle((S*.30, S*.86, S*.70, S*.93), S*.02, fill=WOOD2)          # tebeşir rafı
    d.rounded_rectangle((S*.38, S*.835, S*.56, S*.875), S*.015, fill=CHALK)
    return im.resize((n, n), Image.LANCZOS)

def save_ico():
    sizes = [16, 24, 32, 48, 64, 128, 256]
    big = board_icon(256)
    big.save(ROOT / "app" / "chalkboard.ico", sizes=[(s, s) for s in sizes], append_images=[board_icon(s) for s in sizes[:-1]])
    big.save(ROOT / "installer" / "chalkboard.png")

def font(sz, bold=True):
    for f in ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        try: return ImageFont.truetype(f, sz)
        except Exception: pass
    return ImageFont.load_default()

def chalk_texture(w, h, seed=3):
    rnd = random.Random(seed)
    im = Image.new("RGB", (w, h), BOARD); px = im.load()
    for y in range(h):
        for x in range(w):
            k = rnd.randint(-6, 6) + int(8 * math.sin((x + y * .3) / 37.0))
            px[x, y] = tuple(max(0, min(255, c + k)) for c in BOARD)
    smudge = Image.new("L", (w, h), 0); sd = ImageDraw.Draw(smudge)
    for _ in range(14):
        x, y = rnd.randint(-40, w), rnd.randint(-40, h)
        sd.ellipse((x, y, x + rnd.randint(60, 160), y + rnd.randint(30, 90)), fill=rnd.randint(8, 22))
    smudge = smudge.filter(ImageFilter.GaussianBlur(18))
    return Image.composite(Image.new("RGB", (w, h), (90, 110, 100)), im, smudge)

def chalk_line(d, pts, width, color=CHALK, rnd=None):
    rnd = rnd or random.Random(1)
    for i in range(len(pts) - 1):
        (x1, y1), (x2, y2) = pts[i], pts[i + 1]
        d.line((x1, y1, x2, y2), fill=color, width=width)
        for _ in range(3):
            t = rnd.random(); x = x1 + (x2 - x1) * t; y = y1 + (y2 - y1) * t
            d.point((x + rnd.uniform(-width, width), y + rnd.uniform(-width, width)), fill=color)

def welcome():
    W, H = 164, 314; S = 2
    im = chalk_texture(W * S, H * S).convert("RGBA"); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W*S - 1, H*S - 1), outline=WOOD, width=10)
    d.rectangle((5, 5, W*S - 6, H*S - 6), outline=WOOD2, width=3)
    ic = board_icon(150); im.alpha_composite(ic, ((W*S - 150)//2, 70))
    rnd = random.Random(7)
    # "Chalkboard" yazısı
    f = font(34); t = "Chalkboard"; tw = d.textlength(t, font=f)
    d.text(((W*S - tw)/2, 250), t, font=f, fill=CHALK)
    f2 = font(22, False); t2 = "Wallpaper"; tw2 = d.textlength(t2, font=f2)
    d.text(((W*S - tw2)/2, 292), t2, font=f2, fill=(200, 210, 200))
    # karalamalar
    chalk_line(d, [(40, 380), (90, 360), (140, 392), (200, 352), (260, 380), (290, 368)], 5, rnd=rnd)
    for i, (x, y, c) in enumerate([(56, 430, (255, 242, 122)), (120, 470, (122, 200, 255)), (200, 440, (255, 150, 160))]):
        d.rounded_rectangle((x, y, x + 64, y + 56), 6, fill=c); d.line((x + 10, y + 18, x + 50, y + 18), fill=(80, 80, 80), width=3); d.line((x + 10, y + 32, x + 40, y + 32), fill=(80, 80, 80), width=3)
    chalk_line(d, [(70, 560), (110, 575), (150, 555), (190, 580), (240, 560)], 4, color=(244, 200, 80), rnd=rnd)
    d.rectangle((0, H*S - 34, W*S, H*S), fill=WOOD); d.rounded_rectangle((90, H*S - 48, 170, H*S - 34), 5, fill=CHALK)
    im = im.resize((W, H), Image.LANCZOS).convert("RGB")
    im.save(ROOT / "installer" / "welcome.bmp")

def header():
    W, H = 150, 57; S = 2
    im = Image.new("RGBA", (W*S, H*S), (255, 255, 255, 255))
    ic = board_icon(92); im.alpha_composite(ic, (W*S - 104, 10))
    im.resize((W, H), Image.LANCZOS).convert("RGB").save(ROOT / "installer" / "header.bmp")

if __name__ == "__main__":
    save_ico(); welcome(); header(); print("ok")
