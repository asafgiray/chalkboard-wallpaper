#!/usr/bin/env python3
"""Gerçek Windows'ta uçtan uca test (GitHub Actions windows-latest).

Linux'ta denenemeyenleri denetler:
  * yardımcı program .NET Framework'ün kendi derleyicisiyle (csc.exe) derleniyor ve açılıyor
  * tahtalar gerçek DPAPI ile şifreleniyor; oturum anahtarı zorunlu; gerçek simgeler üretiliyor
  * kurulum programı (NSIS) derleniyor; sessiz kurulum: dosyalar, Başlangıç kaydı, kaldırma kaydı,
    yardımcı çalışıyor, Lively ayarlandı ve duvar kâğıdı kütüphanede
  * sessiz kaldırma: yardımcı durdu, kayıtlar silindi, tahtalar korundu
Çalıştırma (Windows): python tests/windows_smoke.py
"""
import json, os, pathlib, shutil, struct, subprocess, sys, tempfile, time, urllib.request, urllib.error

if os.name != "nt":
    print("Yalnız Windows'ta çalışır; atlandı."); sys.exit(0)
import winreg

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXE = ROOT / "build" / "ChalkboardHelper.exe"
URL = "http://127.0.0.1:51777"
ORIGIN = "http://localhost:8080"
results = []
def ok(name, cond, info=""):
    results.append(bool(cond)); print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info and not cond else ""), flush=True)

def req(path, data=None, origin=None, token=None):
    r = urllib.request.Request(URL + path, data=data, method="POST" if data is not None else "GET")
    if origin: r.add_header("Origin", origin)
    if token: r.add_header("X-Chalkboard-Token", token)
    try:
        with urllib.request.urlopen(r, timeout=15) as f: return f.status, f.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
def alive():
    try: return req("/ping")[0] == 200
    except Exception: return False
def wait(cond, sec):
    end = time.time() + sec
    while time.time() < end:
        if cond(): return True
        time.sleep(0.25)
    return cond()
def quit_helper():
    try: req("/quit", b"{}")
    except Exception: pass
    wait(lambda: not alive(), 10)
def reg(root, key, name):
    try:
        with winreg.OpenKey(root, key) as k: return winreg.QueryValueEx(k, name)[0]
    except OSError: return None

# 1) Derleme (Windows'un kendi .NET Framework derleyicisi)
p = subprocess.run([sys.executable, str(ROOT / "tools" / "build_app.py")], capture_output=True, text=True)
ok("W1 yardımcı program csc.exe ile hatasız derleniyor", p.returncode == 0 and EXE.exists(), p.stdout[-500:] + p.stderr[-500:])

# 2) Yardımcı + gerçek DPAPI
quit_helper()
tmp = pathlib.Path(tempfile.mkdtemp(prefix="cbsmoke-"))
desk = tmp / "Masaustu"; (desk / "Projeler").mkdir(parents=True); (desk / "rapor.txt").write_text("x")
shutil.copy(os.path.join(os.environ["WINDIR"], "System32", "notepad.exe"), desk / "Not Defteri.exe")
env = dict(os.environ, LOCALAPPDATA=str(tmp), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(tmp / "docs"), CHALKBOARD_TEST_DESKTOP=str(desk))
proc = subprocess.Popen([str(EXE)], env=env)
ok("W2 yardımcı .exe olarak açılıyor", wait(alive, 30))
ping = json.loads(req("/ping")[1])
ok("W3 şifreleme: gerçek DPAPI; kilit ekranı (WinRT) kullanılabilir", ping.get("enc") == "dpapi" and ping.get("lockscreen") is True and ping.get("impl") == "exe", ping)
st, body = req("/pair", b"", origin=ORIGIN)
tok = json.loads(body).get("token", "") if st == 200 else ""
ok("W4 eşleşen sayfa oturum anahtarını alıyor; anahtarsız istek 401", len(tok) == 64 and req("/index", origin=ORIGIN)[0] == 401, (st, body[:80]))
bid = "0123456789abcdef"
board = {"v": 4, "id": bid, "name": "Gizli", "updated": 1, "zTop": 1, "world": {"w": 1600, "h": 900, "R": 1}, "theme": "slate",
         "items": [{"id": "n1", "type": "note", "x": 1, "y": 1, "title": "Banka şifrem değil 4821", "text": "", "color": "#fff27a"}], "arrows": []}
st = req(f"/board/{bid}", json.dumps(board).encode("utf-8"), origin=ORIGIN, token=tok)[0]
f = tmp / "ChalkboardWallpaper" / "data" / "boards" / f"{bid}.json"
raw = f.read_bytes() if f.exists() else b""
back = req(f"/board/{bid}", origin=ORIGIN, token=tok)
ok("W5 tahta diske DPAPI ile şifreli yazılıyor ve geri okunuyor", st == 200 and raw[:6] == b"CBENC1" and b"4821" not in raw and b"4821" in back[1], (st, raw[:12]))
st, body = req("/desktop", origin=ORIGIN, token=tok)
items = json.loads(body).get("items", []) if st == 200 else []
ok("W5b masaüstü listeleniyor", sorted(i["name"] for i in items) == ["Not Defteri.exe", "Projeler", "rapor.txt"], items)
sizes = {}
for it in items:
    st, png = req("/desktop/icon/" + it["id"], origin=ORIGIN, token=tok)
    sizes[it["name"]] = struct.unpack(">II", png[16:24]) if st == 200 and png[:4] == b"\x89PNG" else (st, png[:20])
ok("W5c gerçek simgeler PNG olarak üretiliyor (" + ping.get("icons", "?") + ")", ping.get("icons") in ("winrt", "drawing")
   and all(isinstance(v[0], int) and 16 <= v[0] <= 512 for k, v in sizes.items() if k != "Projeler" or ping.get("icons") == "winrt"), sizes)
jpg = bytes.fromhex("ffd8ffe000104a46494600010100000100010000") + b"0" * 64
st = req("/image/00112233aabbccdd", jpg, origin=ORIGIN, token=tok)[0]
imf = tmp / "ChalkboardWallpaper" / "data" / "images" / "00112233aabbccdd.jpg"
ok("W5d tahtadaki resim DPAPI ile şifreli saklanıyor", st == 200 and imf.exists() and imf.read_bytes()[:6] == b"CBENC1" and req("/image/00112233aabbccdd", origin=ORIGIN, token=tok)[1] == jpg)
quit_helper(); proc.wait(10)
ok("W6 /quit ile kapanıyor", proc.poll() is not None)

# 3) Kurulum programı: derle, sessiz kur, denetle, sessiz kaldır
makensis = shutil.which("makensis") or next((str(p) for p in [pathlib.Path(os.environ.get("ProgramFiles(x86)", "")) / "NSIS" / "makensis.exe",
                                                                pathlib.Path(os.environ.get("ProgramFiles", "")) / "NSIS" / "makensis.exe"] if p.exists()), None)
if not makensis:
    ok("W7 makensis bulundu (NSIS)", False, "NSIS yok"); print(f"\nSONUÇ: {sum(results)}/{len(results)} geçti"); sys.exit(1)
# Kullanıcıların indirdiği dosya (depodaki dist/, Linux'ta derlenmiş) kurulur: Windows'ta yeniden derlenen değil.
# (4.2 denemesinde Linux'ta derlenen yardımcı Windows'ta her isteği "Metot bulunamadı" ile düşürmüştü.)
shipped = pathlib.Path(tempfile.mkdtemp()) / "ChalkboardWallpaper-Setup.exe"
shutil.copy(ROOT / "dist" / "ChalkboardWallpaper-Setup.exe", shipped)
p = subprocess.run([makensis, "/V2", str(ROOT / "installer" / "ChalkboardSetup.nsi")], capture_output=True, text=True)
ok("W7 kurulum programı Windows'ta da derleniyor", p.returncode == 0 and (ROOT / "dist" / "ChalkboardWallpaper-Setup.exe").exists(), p.stdout[-800:] + p.stderr[-800:])
setup = shipped

lad = pathlib.Path(os.environ["LOCALAPPDATA"])
lively = lad / "Programs" / "Lively Wallpaper" / "Lively.exe"           # sahte Lively: komutları alıp hemen çıkan bir program
lively.parent.mkdir(parents=True, exist_ok=True)
shutil.copy(os.path.join(os.environ["WINDIR"], "System32", "whoami.exe"), lively)
sdir = lad / "Lively Wallpaper"; sdir.mkdir(parents=True, exist_ok=True)
(sdir / "Settings.json").write_text(json.dumps({"InputForward": 1, "CefDiskCache": False, "AppTheme": 1}, indent=2), encoding="utf-8")
app = lad / "ChalkboardWallpaper" / "app"
t0 = time.time()
p = subprocess.run([str(setup), "/S"], timeout=300)
st = json.loads((sdir / "Settings.json").read_text(encoding="utf-8-sig"))
lib = sdir / "Library" / "wallpapers" / "chalkboard-wallpaper"
RUN = r"Software\Microsoft\Windows\CurrentVersion\Run"; UN = r"Software\Microsoft\Windows\CurrentVersion\Uninstall\ChalkboardWallpaper"
ok("W8 sessiz kurulum: dosyalar yerinde, yardımcı çalışıyor", p.returncode == 0 and (app / "ChalkboardHelper.exe").exists() and (app / "Uninstall.exe").exists()
   and (app / "wallpaper" / "index.html").exists() and wait(alive, 20), (p.returncode, round(time.time() - t0)))
ok("W9 Windows açılışına (HKCU Run) ve Uygulamalar listesine eklendi; yönetici izni gerekmedi",
   (reg(winreg.HKEY_CURRENT_USER, RUN, "Chalkboard Wallpaper Helper") or "").endswith('ChalkboardHelper.exe"') and reg(winreg.HKEY_CURRENT_USER, UN, "DisplayName") == "Chalkboard Wallpaper")
ok("W10 Lively ayarlandı (klavye girişi, disk önbelleği) ve duvar kâğıdı kütüphanesine kondu", st.get("InputForward") == 2 and st.get("CefDiskCache") is True
   and (lib / "LivelyInfo.json").exists() and (sdir / "Settings.json.chalkboard-backup").exists(), st)
ok("W11 dağıtılan yardımcı yanıt veriyor, şifreleme DPAPI", json.loads(req("/ping")[1]).get("enc") == "dpapi")
log = (lad / "ChalkboardWallpaper" / "helper.log").read_text(encoding="utf-8", errors="replace")
st, body = req("/pair", b"", origin="https://x.localhost")
st2 = req("/index", origin="https://x.localhost", token=json.loads(body).get("token", "") if st == 200 else "")[0] if st == 200 else 0
ok("W11b dağıtılan yardımcıda istek hatası yok (eşleşme ve okuma çalışıyor)", "İstek hatası" not in log and "bulunamad" not in log and st == 200 and st2 in (200, 404), (st, st2, log[-400:]))

data = lad / "ChalkboardWallpaper" / "data"
p = subprocess.run([str(app / "Uninstall.exe"), "/S", f"_?={app}"], timeout=120)
ok("W12 sessiz kaldırma: yardımcı durdu, kayıtlar ve program dosyaları silindi, duvar kâğıdı Lively'den çıktı, tahtalar korundu",
   wait(lambda: not alive(), 15) and reg(winreg.HKEY_CURRENT_USER, RUN, "Chalkboard Wallpaper Helper") is None and reg(winreg.HKEY_CURRENT_USER, UN, "DisplayName") is None
   and not (app / "ChalkboardHelper.exe").exists() and not lib.exists() and data.exists(), p.returncode)

print(f"\nSONUÇ: {sum(results)}/{len(results)} geçti")
sys.exit(0 if all(results) else 1)
