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

def welcome(out_w, out_h, name):
    z = 2.5; W, H = 820, 1570; Z = lambda *v: tuple(int(round(x * z)) for x in v)
    im = chalk_texture(328, 628).resize((W, H), Image.BICUBIC).convert("RGBA"); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, W - 1, H - 1), outline=WOOD, width=25)
    d.rectangle((12, 12, W - 13, H - 13), outline=WOOD2, width=7)
    ic = board_icon(375); im.alpha_composite(ic, ((W - 375) // 2, 175))
    rnd = random.Random(7)
    for t, f, y, c in (("Chalkboard", font(85), 625, CHALK), ("Wallpaper", font(55, False), 732, (200, 210, 200))):
        d.text(((W - d.textlength(t, font=f)) / 2, y), t, font=f, fill=c)
    # karalamalar
    chalk_line(d, [Z(*q) for q in [(40, 380), (90, 360), (140, 392), (200, 352), (260, 380), (290, 368)]], 12, rnd=rnd)
    for x, y, c in [(56, 430, (255, 242, 122)), (120, 470, (122, 200, 255)), (200, 440, (255, 150, 160))]:
        d.rounded_rectangle(Z(x, y, x + 64, y + 56), 15, fill=c)
        for yy, x2 in ((18, 50), (32, 40)): d.line(Z(x + 10, y + yy, x + x2, y + yy), fill=(80, 80, 80), width=7)
    chalk_line(d, [Z(*q) for q in [(70, 560), (110, 575), (150, 555), (190, 580), (240, 560)]], 10, color=(244, 200, 80), rnd=rnd)
    d.rectangle((0, H - 85, W, H), fill=WOOD); d.rounded_rectangle((225, H - 120, 425, H - 85), 12, fill=CHALK)
    # Kurulum penceresinin resim alanıyla birebir aynı boyut: Windows büyütürken pürüzlendirmesin. 256 renk: küçük dosya
    im.convert("RGB").resize((out_w, out_h), Image.LANCZOS).quantize(255, dither=Image.Dither.FLOYDSTEINBERG).save(ROOT / "installer" / name)

def header():
    W, H = 150, 57; S = 2
    im = Image.new("RGBA", (W*S, H*S), (255, 255, 255, 255))
    ic = board_icon(92); im.alpha_composite(ic, (W*S - 104, 10))
    im.resize((W, H), Image.LANCZOS).convert("RGB").save(ROOT / "installer" / "header.bmp")

if __name__ == "__main__":
    save_ico(); [welcome(round(191 * k / 100), round(362 * k / 100), f"welcome{k}.bmp") for k in (100, 125, 150, 200)]; header(); print("ok")
