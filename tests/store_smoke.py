#!/usr/bin/env python3
"""Microsoft Store paketinin gerçek Windows'ta uçtan uca denemesi (GitHub Actions windows-latest).

Paketi üretir, geçici bir sertifikayla imzalar, kurar, Başlat menüsündeki gibi açar ve şunları denetler:
eski sürümün tahtalarının taşınması, şifreleme, kilit ekranı, masaüstü listesi, yedek, rehber penceresi, güncelleme, kaldırma.
Bilgisayara sertifika eklediği için yalnız geçici test makinesinde çalıştırılır (CI değişkeni ister).
"""
import base64, ctypes as C, json, os, pathlib, shutil, struct, subprocess, sys, tempfile, time, urllib.error, urllib.request, zlib
if os.name != "nt" or not os.environ.get("CI"): print("Yalnız CI'daki Windows'ta çalışır; atlandı."); sys.exit(0)
import winreg
from ctypes import wintypes as W
ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build_app, build_store
IDENT = json.loads((ROOT / "store" / "identity.json").read_text(encoding="utf-8"))
URL, ORIGIN = "http://127.0.0.1:51777", "https://eski.localhost"
UN = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\ChalkboardWallpaper"
LAD = pathlib.Path(os.environ["LOCALAPPDATA"])
results = []
def ok(name, cond, info=""):
    results.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" and not cond else ""), flush=True)
def note(*a): print("   ..", *a, flush=True)
def ps(cmd):
    p = subprocess.run(["pwsh", "-NoProfile", "-Command", "$ErrorActionPreference='Stop';" + cmd], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=300)
    return p.returncode, (p.stdout + p.stderr).strip()
def req(path, data=None, origin=None, token=None):
    r = urllib.request.Request(URL + path, data=data, method="POST" if data is not None else "GET")
    if origin: r.add_header("Origin", origin)
    if token: r.add_header("X-Chalkboard-Token", token)
    try:
        with urllib.request.urlopen(r, timeout=30) as f: return f.status, f.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def alive():
    try: return req("/ping")[0] == 200
    except Exception: return False
def wait(cond, sec=30):
    end = time.time() + sec
    while time.time() < end:
        v = cond()
        if v: return v
        time.sleep(0.3)
    return cond()
def quit_helper():
    try: req("/quit", b"{}")
    except Exception: pass
    return wait(lambda: not alive(), 10)
def pair(origin):
    st, b = req("/pair", b"", origin=origin); return json.loads(b).get("token", "") if st == 200 else ""

# ---- pencere yardımcıları ----
u, g = C.WinDLL("user32"), C.WinDLL("gdi32"); H = C.c_void_p; PROC = C.WINFUNCTYPE(W.BOOL, H, W.LPARAM)
for f, res, a in [("SendMessageW", C.c_ssize_t, [H, C.c_uint, C.c_size_t, C.c_ssize_t]), ("PostMessageW", W.BOOL, [H, C.c_uint, C.c_size_t, C.c_ssize_t]), ("EnumChildWindows", W.BOOL, [H, PROC, W.LPARAM]),
                  ("EnumWindows", W.BOOL, [PROC, W.LPARAM]), ("IsWindowVisible", W.BOOL, [H]), ("GetWindowTextW", C.c_int, [H, W.LPWSTR, C.c_int]), ("GetClassNameW", C.c_int, [H, W.LPWSTR, C.c_int]),
                  ("GetWindowRect", W.BOOL, [H, C.POINTER(W.RECT)]), ("PrintWindow", W.BOOL, [H, H, C.c_uint]), ("GetDC", H, [H]), ("ReleaseDC", C.c_int, [H, H])]:
    fn = getattr(u, f); fn.restype = res; fn.argtypes = a
for f, res, a in [("CreateCompatibleDC", H, [H]), ("CreateCompatibleBitmap", H, [H, C.c_int, C.c_int]), ("SelectObject", H, [H, H]), ("GetDIBits", C.c_int, [H, H, C.c_uint, C.c_uint, H, H, C.c_uint])]:
    fn = getattr(g, f); fn.restype = res; fn.argtypes = a
def wtext(h): b = C.create_unicode_buffer(2048); u.GetWindowTextW(h, b, 2048); return b.value
def ctext(h): b = C.create_unicode_buffer(2048); u.SendMessageW(h, 0x0D, 2048, C.addressof(b)); return b.value
def wcls(h): b = C.create_unicode_buffer(128); u.GetClassNameW(h, b, 128); return b.value
def rect(h): r = W.RECT(); u.GetWindowRect(h, C.byref(r)); return r.left, r.top, r.right, r.bottom
def guide():
    hit = []
    def cb(h, _):
        if u.IsWindowVisible(h) and wtext(h) == "Chalkboard Wallpaper" and wcls(h).startswith("WindowsForms"): hit.append(h)
        return True
    u.EnumWindows(PROC(cb), 0); return hit[0] if hit else None
def texts(win):
    out = []
    def cb(h, _):
        if u.IsWindowVisible(h) and ctext(h).strip(): out.append((ctext(h), h, rect(h)))
        return True
    u.EnumChildWindows(win, PROC(cb), 0); return out
def fits(win):
    x0, y0, x1, y1 = rect(win); t = texts(win); bad = [a[0][:30] for a in t if a[2][0] < x0 or a[2][2] > x1 or a[2][1] < y0 or a[2][3] > y1]
    for i, a in enumerate(t):
        for b in t[i + 1:]:
            p, q = a[2], b[2]
            if min(p[2], q[2]) - max(p[0], q[0]) > 1 and min(p[3], q[3]) - max(p[1], q[1]) > 1: bad.append(a[0][:20] + " / " + b[0][:20])
    return bad
def shot(win, name):
    x0, y0, x1, y1 = rect(win); w, h = x1 - x0, y1 - y0
    dc = u.GetDC(None); m = g.CreateCompatibleDC(dc); bmp = g.CreateCompatibleBitmap(dc, w, h); old = g.SelectObject(m, bmp); u.PrintWindow(win, m, 2); g.SelectObject(m, old)
    hdr = C.create_string_buffer(struct.pack("<IiiHHIIiiII", 40, w, -h, 1, 32, 0, 0, 0, 0, 0, 0)); buf = C.create_string_buffer(w * h * 4); g.GetDIBits(m, bmp, 0, h, buf, hdr, 0); raw = buf.raw
    gray = raw[1::4]
    ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    png = b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 0, 0, 0, 0)) + ch(b"IDAT", zlib.compress(b"".join(b"\0" + gray[y * w:(y + 1) * w] for y in range(h)), 9)) + ch(b"IEND", b"")
    if os.environ.get("CHALKBOARD_SHOT_LOG"):
        b = base64.b64encode(png).decode()
        for i in range(0, len(b), 2000): print(f"SHOT:{name}:{b[i:i + 2000]}")
def click(win, part):
    for t, h, _ in texts(win):
        if part in t: u.PostMessageW(h, 0xF5, 0, 0); return True
    return False
def close(win): u.PostMessageW(win, 0x10, 0, 0); return wait(lambda: not guide(), 10)

# ---- 1. Paket: üret, imzala, kur ----
tmp = pathlib.Path(tempfile.mkdtemp(prefix="cbstore-"))
rc, thumb = ps(f"$c=New-SelfSignedCertificate -Type Custom -Subject '{IDENT['publisher']}' -KeyUsage DigitalSignature -CertStoreLocation Cert:\\CurrentUser\\My -TextExtension @('2.5.29.37={{text}}1.3.6.1.5.5.7.3.3','2.5.29.19={{text}}');"
               f"Export-Certificate -Cert $c -FilePath '{tmp / 't.cer'}' | Out-Null; Import-Certificate -FilePath '{tmp / 't.cer'}' -CertStoreLocation Cert:\\LocalMachine\\TrustedPeople | Out-Null; $c.Thumbprint")
thumb = thumb.splitlines()[-1] if thumb else ""
def package(version):
    out = tmp / f"cb-{version}.msix"
    build_store.build(version, ROOT / "build" / out.name); shutil.move(ROOT / "build" / out.name, out)
    p = subprocess.run([build_store.sdk_tool("signtool.exe"), "sign", "/fd", "SHA256", "/sha1", thumb, str(out)], capture_output=True, text=True)
    if p.returncode: print(p.stdout, p.stderr)
    return out
v1, v2 = package("4.2.0.0"), package("4.2.1.0")
ok("M1 paket üretildi ve imzalandı", rc == 0 and v1.exists() and v2.exists(), thumb)
shutil.copy(v1, ROOT / "build" / "store-signed-test.msix")                # App Certification Kit adımı için (test sertifikalı)

# ---- 2. Önce GitHub sürümü kurulu ve çalışıyor (tahtası var) ----
build_app.build()
old = subprocess.Popen([str(ROOT / "build" / "ChalkboardHelper.exe")])
wait(alive); tok = pair(ORIGIN)
BID = "0123456789abcdef"
board = lambda t: json.dumps({"v": 4, "id": BID, "name": t, "updated": 1, "items": [], "arrows": []}).encode()
req(f"/board/{BID}", board("Eski tahta"), ORIGIN, tok)
winreg.SetValueEx(winreg.CreateKey(winreg.HKEY_CURRENT_USER, UN), "DisplayName", 0, winreg.REG_SZ, "Chalkboard Wallpaper")
rc, out = ps(f"Add-AppxPackage -Path '{v1}'; (Get-AppxPackage -Name '{IDENT['name']}').PackageFamilyName")
PFN = out.splitlines()[-1].strip() if out else ""
ok("M2 paket kuruldu", rc == 0 and PFN.startswith(IDENT["name"]), out[-1500:])
if not results[-1]: sys.exit(1)
def launch(): subprocess.run(["explorer.exe", f"shell:AppsFolder\\{PFN}!App"])
PKG = LAD / "Packages" / PFN; DATA = PKG / "LocalState" / "ChalkboardWallpaper" / "data"
def log():
    try: return (DATA.parent / "helper.log").read_text(encoding="utf-8", errors="replace")
    except OSError: return ""

launch(); win = wait(guide, 60)
seen = lambda *w: wait(lambda: win and any(x in t for t, _, _ in texts(win) for x in w), 15)
ok("M3 eski sürüm çalışırken pencere önce onu kaldırmayı söylüyor, adımlar gizli", win and seen("Remove the old version", "Önce eski sürümü") and not any("1. Lively" in t for t, _, _ in texts(win)), win and [t for t, _, _ in texts(win)])
if win: shot(win, "eski"); ok("M3b yazılar sığıyor", not fits(win), fits(win))
quit_helper(); old.wait(10); winreg.DeleteKey(winreg.HKEY_CURRENT_USER, UN)      # kaldırılmış gibi
ok("M4 eski sürüm kalkınca yardımcı kendiliğinden başlıyor ve adımlar görünüyor", wait(alive, 30) and seen("Ready in three", "Üç adımda"), (win and [t for t, _, _ in texts(win)], log()[-500:]))
if win: shot(win, "adimlar"); ok("M4b yazılar sığıyor", not fits(win), fits(win))
ping = json.loads(req("/ping")[1]); note(ping)
ok("M5 pakette DPAPI şifreleme, kilit ekranı ve simge desteği açık", ping.get("enc") == "dpapi" and ping.get("lockscreen") is True and ping.get("icons") in ("winrt", "drawing"), ping)

# ---- 3. Veriler ----
tok = pair("https://yeni.localhost"); O = "https://yeni.localhost"
st, b = req(f"/board/{BID}", None, O, tok)
ok("M6 eski tahta taşındı ve okunuyor; yeni eklenen duvar kâğıdı eşleşebiliyor", len(tok) == 64 and st == 200 and b"Eski tahta" in b, (st, b[:100]))
req(f"/board/{BID}", board("Yeni tahta"), O, tok); f = DATA / "boards" / f"{BID}.json"
oldf = LAD / "ChalkboardWallpaper" / "data" / "boards" / f"{BID}.json"
ok("M7 tahta paketin kendi klasöründe, şifreli; eski klasöre dokunulmadı", f.exists() and f.read_bytes()[:6] == b"CBENC1" and oldf.exists() and oldf.stat().st_mtime < f.stat().st_mtime, (f.exists(), oldf.exists()))
ok("M8 pencere bağlantıyı gösteriyor", seen("connected and ready", "her şey hazır"), win and [t for t, _, _ in texts(win)])
raw = b"".join(b"\0" + bytes([40, 70, 60]) * 640 for _ in range(360)); ch = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
png = b"\x89PNG\r\n\x1a\n" + ch(b"IHDR", struct.pack(">IIBBBBB", 640, 360, 8, 2, 0, 0, 0)) + ch(b"IDAT", zlib.compress(raw)) + ch(b"IEND", b"")
req("/snapshot", png, O, tok)
ok("M9 kilit ekranı resmi paketten ayarlanıyor", wait(lambda: "Kilit ekranı güncellendi" in log(), 15), log()[-600:])
desk = pathlib.Path(os.path.expanduser("~")) / "Desktop"; (desk / "store-deneme.txt").write_text("x")
st, b = req("/desktop", None, O, tok)
ok("M10 masaüstü dosyaları listeleniyor", st == 200 and b"store-deneme" in b, (st, b[:300]))
docs = pathlib.Path(os.path.expanduser("~")) / "Documents" / "Chalkboard"
req("/index", json.dumps({"v": 1, "current": BID, "boards": [{"id": BID, "name": "Yeni tahta", "updated": 1}]}).encode(), O, tok)
st, b = req("/backup/create", b"{}", O, tok); note("yedek", st, b[:200])
ok("M11 yedek Belgeler klasörüne yazılıyor (paket dışından görünüyor)", st == 200 and docs.exists() and any(p.stat().st_size > 50 for p in docs.rglob("*") if p.is_file()), (st, b[:300]))
ok("M12 düğme duvar kâğıdı dosyasını Belgeler'e koyuyor", click(win, "wallpaper file") or click(win, "kâğıdı dosyasını") and True, "düğme yok")
ok("M12b dosya geçerli bir Lively paketi", wait(lambda: (docs / "ChalkboardWallpaper.zip").exists(), 10) and "LivelyInfo.json" in __import__("zipfile").ZipFile(docs / "ChalkboardWallpaper.zip").namelist())

# ---- 4. Pencere kapanınca, yeniden açılınca ----
ok("M13 pencere kapanınca yardımcı çalışmaya devam ediyor", close(win) and not time.sleep(2) and alive())
# Tahta Lively'ye yeniden eklenince başka bir adresle gelir; düğmeye basıldıktan sonra (pencere kapalıyken bile) eşleşebilmeli
req("/ping", None, O)                                              # eski kopya hâlâ açık: kendini yeniden yazar
NEW = "https://yeniden.localhost"; tok = wait(lambda: pair(NEW), 15)
ok("M13b yeniden eklenen tahta eşleşiyor, eski kopya artık reddediliyor", len(tok or "") == 64 and req("/pair", b"", O)[0] == 403, tok)
O = NEW; st, b = req(f"/board/{BID}", None, O, tok or "")
ok("M13c yeniden eklenen kopya tahtaları görüyor", st == 200 and b"Yeni tahta" in b, (st, b[:100]))
time.sleep(1.5); ok("M13d düğmeye basılmadan başka adres eşleşemiyor", pair("https://yabanci.localhost") == "")
launch(); win = wait(guide, 30)
ok("M14 yeniden açınca pencere geliyor, ikinci yardımcı başlamıyor", win and seen("connected and ready", "her şey hazır") and log().count("Başladı") == 1, (win, log()[-500:]))
if win: close(win)
key = rf"Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\SystemAppData\{PFN}\ChalkboardHelper"
try:
    with winreg.OpenKey(winreg.HKEY_CURRENT_USER, key) as k: state = winreg.QueryValueEx(k, "State")[0]
except OSError as e: state = str(e)
ok("M15 Windows ile başlama açık (2 = etkin)", state == 2, state)

# ---- 5. Güncelleme ve kaldırma ----
rc, out = ps(f"Add-AppxPackage -Path '{v2}' -ForceApplicationShutdown; (Get-AppxPackage -Name '{IDENT['name']}').Version")
(DATA.parent / "wallpaper-given.txt").write_text("eski")               # bir önceki sürümde verilen duvar kâğıdı
launch(); win = wait(guide, 30); wait(alive, 20); tok = pair(O)
ok("M15b güncellemeden sonra pencere yeni duvar kâğıdını haber veriyor", seen("new version of the wallpaper", "yeni sürümü var"), win and [t for t, _, _ in texts(win)])
if win: shot(win, "guncelleme"); ok("M15c yazılar sığıyor", not fits(win), fits(win))
st, b = req(f"/board/{BID}", None, O, tok)
ok("M16 güncellemeden sonra tahtalar duruyor", rc == 0 and "4.2.1.0" in out and st == 200 and b"Yeni tahta" in b, (rc, out[-400:], st, b[:100]))
rc, out = ps(f"Get-AppxPackage -Name '{IDENT['name']}' | Remove-AppxPackage")
ok("M17 kaldırınca yardımcı duruyor, paket verisi gidiyor; Belgeler'deki yedek ve eski klasör kalıyor", rc == 0 and wait(lambda: not alive(), 15) and wait(lambda: not DATA.exists(), 15) and docs.exists() and oldf.exists(), out[-400:])
print(log()[-1500:])
print(f"\nSONUÇ: {sum(results)}/{len(results)} geçti"); sys.exit(0 if all(results) else 1)
