#!/usr/bin/env python3
"""Kurulum penceresinin görünüm testi (gerçek Windows; GitHub Actions windows-latest).

Kurulumu /UITEST ile açar (hiçbir şey kurulmaz, en kalabalık sayfa düzeni gösterilir), sayfaları tek tek gezer:
  * her yazı kendi kutusuna sığıyor mu (Windows'un kendi ölçüsüyle), denetimler üst üste biniyor mu
  * müzik düğmesi her sayfada duruyor ve açılıp kapanıyor mu
İki dilde ve beş bitiş sonucunun hepsinde. Ekran görüntüleri: %TEMP%/chalkboard-ui
Çalıştırma: python tests/installer_ui.py [Setup.exe]
"""
import ctypes as C, os, pathlib, struct, subprocess, sys, tempfile, time, zlib
if os.name != "nt": print("Yalnız Windows'ta çalışır; atlandı."); sys.exit(0)
from ctypes import wintypes as W

ROOT = pathlib.Path(__file__).resolve().parent.parent
SETUP = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist" / "ChalkboardWallpaper-Setup.exe"
OUT = pathlib.Path(tempfile.gettempdir()) / "chalkboard-ui"; OUT.mkdir(exist_ok=True)
u, g = C.WinDLL("user32", use_last_error=True), C.WinDLL("gdi32")
try: C.WinDLL("shcore").SetProcessDpiAwareness(1)
except Exception: pass
H = C.c_void_p
PROC = C.WINFUNCTYPE(W.BOOL, H, W.LPARAM)
for f, res, args in [("SendMessageW", C.c_ssize_t, [H, C.c_uint, C.c_size_t, C.c_ssize_t]), ("PostMessageW", W.BOOL, [H, C.c_uint, C.c_size_t, C.c_ssize_t]),
                     ("GetDlgItem", H, [H, C.c_int]), ("GetDC", H, [H]), ("ReleaseDC", C.c_int, [H, H]), ("GetParent", H, [H]), ("EnumChildWindows", W.BOOL, [H, PROC, W.LPARAM]),
                     ("EnumWindows", W.BOOL, [PROC, W.LPARAM]), ("IsWindowVisible", W.BOOL, [H]), ("GetWindowTextW", C.c_int, [H, W.LPWSTR, C.c_int]), ("GetClassNameW", C.c_int, [H, W.LPWSTR, C.c_int]),
                     ("GetWindowRect", W.BOOL, [H, C.POINTER(W.RECT)]), ("DrawTextW", C.c_int, [H, W.LPCWSTR, C.c_int, C.POINTER(W.RECT), C.c_uint]), ("PrintWindow", W.BOOL, [H, H, C.c_uint]),
                     ("GetWindowThreadProcessId", W.DWORD, [H, C.POINTER(W.DWORD)]), ("GetWindowLongW", C.c_long, [H, C.c_int]), ("IsWindowEnabled", W.BOOL, [H]), ("GetDlgCtrlID", C.c_int, [H])]:
    fn = getattr(u, f); fn.restype = res; fn.argtypes = args
for f, res, args in [("CreateCompatibleDC", H, [H]), ("CreateCompatibleBitmap", H, [H, C.c_int, C.c_int]), ("SelectObject", H, [H, H]), ("DeleteObject", W.BOOL, [H]), ("DeleteDC", W.BOOL, [H]),
                     ("GetDIBits", C.c_int, [H, H, C.c_uint, C.c_uint, H, H, C.c_uint])]:
    fn = getattr(g, f); fn.restype = res; fn.argtypes = args
# Kurulumun yazı tipi (Segoe UI). Tanıtıcısı başka sürece ait olduğundan doğrudan kullanılamaz; aynısı burada açılır
g.CreateFontW.restype = H; g.CreateFontW.argtypes = [C.c_int] * 5 + [W.DWORD] * 8 + [W.LPCWSTR]
g.GetDeviceCaps.argtypes = [H, C.c_int]
DPI = g.GetDeviceCaps(u.GetDC(None), 88); _fonts = {}
def FONT(pt, bold):
    if (pt, bold) not in _fonts: _fonts[pt, bold] = g.CreateFontW(-round(pt * DPI / 72), 0, 0, 0, 700 if bold else 400, 0, 0, 0, 1, 0, 0, 0, 0, "Segoe UI")
    return _fonts[pt, bold]
results = []
def ok(name, cond, info=""):
    results.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info and not cond else ""), flush=True)
def text(h): b = C.create_unicode_buffer(4096); u.GetWindowTextW(h, b, 4096); return b.value
def ctext(h):
    n = u.SendMessageW(h, 0x0E, 0, 0); b = C.create_unicode_buffer(n + 1); u.SendMessageW(h, 0x0D, n + 1, C.addressof(b)); return b.value
def cls(h): b = C.create_unicode_buffer(64); u.GetClassNameW(h, b, 64); return b.value
def rect(h): r = W.RECT(); u.GetWindowRect(h, C.byref(r)); return r.left, r.top, r.right, r.bottom
def children(h):
    out = []; cb = PROC(lambda c, _: out.append(c) or True); u.EnumChildWindows(h, cb, 0); return out
def shot(h, name):
    x0, y0, x1, y1 = rect(h); w, hh = x1 - x0, y1 - y0
    dc = u.GetDC(None); m = g.CreateCompatibleDC(dc); bmp = g.CreateCompatibleBitmap(dc, w, hh); old = g.SelectObject(m, bmp)
    u.PrintWindow(h, m, 2)
    g.SelectObject(m, old)
    hdr = C.create_string_buffer(struct.pack("<IiiHHIIiiII", 40, w, -hh, 1, 32, 0, 0, 0, 0, 0, 0)); buf = C.create_string_buffer(w * hh * 4)
    g.GetDIBits(m, bmp, 0, hh, buf, hdr, 0); raw = buf.raw
    rgb = bytearray(w * hh * 3); rgb[0::3] = raw[2::4]; rgb[1::3] = raw[1::4]; rgb[2::3] = raw[0::4]
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    lines = b"".join(b"\0" + bytes(rgb[y * w * 3:(y + 1) * w * 3]) for y in range(hh))
    (OUT / (name + ".png")).write_bytes(b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, hh, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(lines, 9)) + ch(b"IEND", b""))
    g.DeleteObject(bmp); g.DeleteDC(m); u.ReleaseDC(None, dc)

def problems(win):
    """Görünen her yazı kutusuna sığıyor mu, denetimler çakışıyor mu"""
    bad, boxes, pictured = [], [], False
    for c in children(win):
        if not u.IsWindowVisible(c): continue
        k, t, r = cls(c), ctext(c), rect(c); w, h = r[2] - r[0], r[3] - r[1]
        style = u.GetWindowLongW(c, -16)
        if k == "Static" and (style & 0x1F) == 0xE and u.GetParent(c) != win: boxes.append(("[resim]", r)); pictured = True; continue    # yazı resmin altında kalmasın
        if k == "Static" and (style & 0x1F) not in (0, 1, 2): continue         # resim, çizgi
        if k not in ("Static", "Button") or not t.strip(): continue
        btn = k == "Button"; kind = style & 0xF; push = btn and (kind in (0, 1) or style & 0x1000)
        pad = 0 if not btn else 10 if push else 20
        dc = u.GetDC(c)
        big = k == "Static" and u.GetParent(c) != win and not any(n != "[resim]" for n, _ in boxes if n.startswith("*"))   # karşılama/bitiş başlığı: 12 punto kalın
        big = big and pictured
        font = FONT(12 if big else 9, big or u.GetDlgCtrlID(c) == 1037); old = g.SelectObject(dc, font)
        m = W.RECT(0, 0, max(1, w - pad), 0); u.DrawTextW(dc, t, -1, C.byref(m), 0x400 | (0x20 if btn else 0x10))
        g.SelectObject(dc, old)
        u.ReleaseDC(c, dc)
        if m.bottom > h + 1 or m.right > w - pad + 1: bad.append(f"sığmıyor: '{t[:50]}' gereken {m.right}x{m.bottom}, kutu {w - pad}x{h}")
        cid = u.GetDlgCtrlID(c)
        if cid not in (1256, 1028): boxes.append((("*" if big else "") + t[:30], (r[0], r[1], r[0] + min(w, m.right + pad), r[1] + min(h, m.bottom))))
    for i, (a, p) in enumerate(boxes):
        for b, q in boxes[i + 1:]:
            if min(p[2], q[2]) - max(p[0], q[0]) > 1 and min(p[3], q[3]) - max(p[1], q[1]) > 1: bad.append(f"üst üste: '{a}' / '{b}'")
    return bad

def find(pid, sec=25):
    end = time.time() + sec
    while time.time() < end:
        hit = []
        def cb(h, _):
            p = W.DWORD(); u.GetWindowThreadProcessId(h, C.byref(p))
            if p.value == pid and u.IsWindowVisible(h) and cls(h) == "#32770" and u.GetDlgItem(h, 1): hit.append(h)
            return True
        u.EnumWindows(PROC(cb), 0)
        if hit: return hit[0]
        time.sleep(0.2)
def inner(win):
    for c in children(win):
        if cls(c) == "#32770" and u.IsWindowVisible(c) and u.GetParent(c) == win: return c
def nextpage(win):
    old = inner(win); u.PostMessageW(win, 0x111, 1, u.GetDlgItem(win, 1) or 0)
    for _ in range(100):
        time.sleep(0.1)
        n = inner(win)
        if n and n != old: time.sleep(0.5); return True
    return False

dc0 = u.GetDC(None); g.SelectObject(dc0, FONT(9, False)); m0 = W.RECT(0, 0, 273, 0)
u.DrawTextW(dc0, "Kilit ekranında da göster (Windows ayarında Resim seçin)", -1, C.byref(m0), 0x420)
ok("U0 ölçüm eski kesik yazıyı yakalıyor (deneme12'deki kutu)", m0.right > 253, m0.right)

for lang, code in (("tr", 1055), ("en", 1033)):
    for res in (0, 10, 11, 12, 1):
        p = subprocess.Popen([str(SETUP), f"/LANG={code}", f"/UITEST={res}"])
        try:
            win = find(p.pid); tag = f"{lang}-{res}"
            if not win: ok(f"U {tag} pencere açıldı", False); continue
            time.sleep(0.8); music = u.GetDlgItem(win, 1900); seen = []
            def look(name, always=False):
                b = problems(win); vis = bool(music and u.IsWindowVisible(music))
                if res == 0 or always: shot(win, f"{lang}-{name}")
                seen.append((name, b, vis))
            if res == 0:
                look("1-hosgeldin")
                t0 = text(music) if music else ""
                u.SendMessageW(music, 0xF5, 0, 0); time.sleep(0.6); t1 = text(music)
                nextpage(win); look("2-secenekler"); t2 = text(music)
                u.SendMessageW(music, 0xF5, 0, 0); time.sleep(0.6); t3 = text(music)
                off = "kapalı" if lang == "tr" else "off"
                ok(f"U1 {lang} müzik düğmesi kapatıp açıyor, seçim sayfa değişince korunuyor", off not in t0 and off in t1 and t2 == t1 and t3 == t0 and "♪" in t0, (t0, t1, t2, t3))
            else: nextpage(win)
            nextpage(win)                                       # kurulum sayfası; bitince bitiş sayfasına kendi geçer
            inst = inner(win)
            if res == 0: look("3-kurulum")
            for _ in range(150):
                if inner(win) and inner(win) != inst: break
                time.sleep(0.1)
            time.sleep(0.6); look(f"4-bitis-{res}", True)
            shown = [ctext(c) for c in children(inner(win)) if u.IsWindowVisible(c) and ctext(c).strip()]
            ok(f"U4 {tag} bitiş sayfasında başlık, metin, kilit ekranı kutusu ve kılavuz bağlantısı var", len(shown) == 4, shown)
            bad = [f"{n}: {x}" for n, b, _ in seen for x in b]
            ok(f"U2 {tag} yazıların hepsi kutusuna sığıyor, üst üste binen yok ({', '.join(n for n, _, _ in seen)})", not bad, bad)
            ok(f"U3 {tag} müzik düğmesi bu sayfalarda görünüyor", all(v for _, _, v in seen))
        finally:
            p.kill(); p.wait(10); time.sleep(0.3)
if os.environ.get("PRINT_SHOTS"):                                # görüntüleri günlüğe yaz (indirme gerekmeden bakılabilsin)
    import base64
    for f in sorted(OUT.glob("*.png")):
        b = base64.b64encode(f.read_bytes()).decode()
        for i in range(0, len(b), 3000): print(f"SHOT {f.stem} {b[i:i + 3000]}", flush=True)
print(f"\nSONUÇ: {sum(results)}/{len(results)} geçti   (görüntüler: {OUT})")
sys.exit(0 if all(results) else 1)
