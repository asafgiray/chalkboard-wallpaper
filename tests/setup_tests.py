#!/usr/bin/env python3
"""Kurulum testleri: kurulum programının (installer/ChalkboardSetup.nsi) çağırdığı adımlar
(ChalkboardHelper.exe --configure / --find-lively / --quit / --remove-wallpaper) ve kurulum dosyaları.

Gerçek Lively ve Windows yerine sahte bir ortam kullanılır (CHALKBOARD_SETUP_TEST=1):
Lively'ye giden komutlar bir günlük dosyasına yazılır. Denetlenenler: Lively'yi bulma, ayar dosyasını
bozmadan düzenleme, kütüphaneye kopyalama / yerinde güncelleme, komut sırası, Store sürümü, hata mesajları,
kaldırma, kurulum metinlerinin iki dilde eksiksiz olması, virüs korumalarını kuşkulandıran kalıpların olmaması.
Çalıştırma: python3 tests/setup_tests.py    (Linux'ta mono gerekir; önce python3 tools/build_app.py)
"""
import json, os, pathlib, re, shutil, subprocess, sys, tempfile, time, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
EXE = pathlib.Path(os.environ.get("HELPER_EXE") or ROOT / "build" / "ChalkboardHelper.exe")
MONO = [] if os.name == "nt" else [os.environ.get("MONO") or shutil.which("mono") or "mono"]
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-setup-")).resolve()
results = []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info and not cond else ""), flush=True)

def run(name, args, env=None, lang="tr", wallpaper=ROOT / "wallpaper"):
    home = TMP / name; lad = home / "LocalAppData"; lad.mkdir(parents=True, exist_ok=True)
    e = dict(os.environ, LOCALAPPDATA=str(lad), CHALKBOARD_SETUP_TEST="1", CHALKBOARD_SETUP_LANG=lang, **(env or {}))
    cmd = MONO + [str(EXE)] + args
    if "--configure" in args and wallpaper: cmd += ["--wallpaper", str(wallpaper)]
    p = subprocess.run(cmd, env=e, capture_output=True, timeout=120)
    out = p.stdout.decode("utf-16-le" if "--utf16" in args else "utf-8", errors="replace")
    log = (lad / "fake-lively.log").read_text(encoding="utf-8-sig").splitlines() if (lad / "fake-lively.log").exists() else []
    return p.returncode, out, lad, log, p.stdout

def fake_exe(lad):
    exe = lad / "Programs" / "Lively Wallpaper" / "Lively.exe"; exe.parent.mkdir(parents=True, exist_ok=True); exe.write_text("fake")
    return str(exe)

if not EXE.exists() or (MONO and not shutil.which(MONO[0])):
    print("ChalkboardHelper.exe ya da mono yok: kurulum testleri atlandı (python3 tools/build_app.py)"); sys.exit(0)

# ---------- S1. İlk kurulum: Lively yeni kurulmuş, hiç açılmamış; ekranlara yay + simgeleri gizle ----------
lad = TMP / "s1" / "LocalAppData"; lad.mkdir(parents=True)
exe = fake_exe(lad)
rc, out, lad, log, _ = run("s1", ["--configure", "--span", "--hide-icons"], {"CHALKBOARD_SETUP_LIVELY": exe, "CHALKBOARD_SETUP_FAKE_FIRSTRUN": "1", "CHALKBOARD_SETUP_FAKE_PAIR": "1"})
st = json.loads((lad / "Lively Wallpaper" / "Settings.json").read_text(encoding="utf-8"))
target = lad / "Lively Wallpaper" / "Library" / "wallpapers" / "chalkboard-wallpaper"
ok("S1.1 ayarlama hatasız bitiyor ve bağlantıyı doğruluyor", rc == 0 and "yardımcı programa bağlandı" in out, out[-600:])
ok("S1.2 Lively ayarları: klavye girişi (2), disk önbelleği açık, ekranlara yay (1); eski ayarlar yedeklendi",
   st.get("InputForward") == 2 and st.get("CefDiskCache") is True and st.get("WallpaperArrangement") == 1 and st.get("IsFirstRun") is True
   and (lad / "Lively Wallpaper" / "Settings.json.chalkboard-backup").exists(), st)
ok("S1.3 duvar kâğıdı kütüphaneye kopyalandı (tüm dosyalar)", (target / "LivelyInfo.json").exists() and (target / "js" / "storage.js").exists()
   and len(list(target.rglob("*"))) >= len(list((ROOT / "wallpaper").rglob("*"))), target)
want = ["START", "closewp --monitor -1", "app --shutdown true", "START", f'setwp --file "{target}"', "app --showIcons false"]
ok("S1.4 Lively komut sırası: ilk açılış, eski duvar kâğıdını kapat, kapat, aç, uygula, simgeleri gizle", log == want, log)

# ---------- S2. Güncelleme: Lively açık, özel kütüphane klasörü, eski Chalkboard kopyası ----------
lad = TMP / "s2" / "LocalAppData"; lad.mkdir(parents=True)
exe = fake_exe(lad)
lib = TMP / "s2" / "Benim Kütüphanem"
old = lib / "wallpapers" / "x7f3k2q9.abc"; (old / "js").mkdir(parents=True)
(old / "LivelyInfo.json").write_text('{"AppVersion":"4.0.0.0","Title":"Chalkboard","Type":1}', encoding="utf-8")
(old / "js" / "storage.js").write_text("// eski", encoding="utf-8")
(old / "media").mkdir(); (old / "media" / "benim.gif").write_bytes(b"GIF89a")
other = lib / "wallpapers" / "baska"; other.mkdir(); (other / "LivelyInfo.json").write_text('{"Title":"Rain"}')
orig = {"AppVersion": "2.1.0.0", "InputForward": 1, "CefDiskCache": False, "WallpaperArrangement": 0, "WallpaperDir": str(lib),
        "Language": "tr-TR", "ScreensaverArragement": 0, "SavedURL": "https://example.com/?a=\"InputForward\": 1", "AppTheme": 1,
        "WallpaperWaitTime": 20000, "Nested": {"InputForward": 5}}
sdir = lad / "Lively Wallpaper"; sdir.mkdir(parents=True)
raw = json.dumps(orig, indent=2, ensure_ascii=False)
(sdir / "Settings.json").write_bytes(b"\xef\xbb\xbf" + raw.encode("utf-8"))
(lad / "fake-lively-running").write_text("1")
rc, out, lad, log, _ = run("s2", ["--configure"], {"CHALKBOARD_SETUP_LIVELY": exe, "CHALKBOARD_SETUP_FAKE_PAIR": "1"})
b = (sdir / "Settings.json").read_bytes()
st = json.loads(b[3:].decode("utf-8"))
changed = {k for k in orig if st.get(k) != orig[k]}
ok("S2.1 ayar dosyası bozulmadı: yalnız InputForward ve CefDiskCache değişti, BOM korundu, iç içe aynı adlı alana dokunulmadı",
   b[:3] == b"\xef\xbb\xbf" and changed == {"InputForward", "CefDiskCache"} and st["InputForward"] == 2 and st["CefDiskCache"] is True
   and st["Nested"] == {"InputForward": 5} and st["WallpaperArrangement"] == 0, (changed, st))
dirs = sorted(d.name for d in (lib / "wallpapers").iterdir())
ok("S2.2 eski Chalkboard kopyası yerinde güncellendi (çift kopya yok), kullanıcının GIF'i duruyor, başka duvar kâğıdına dokunulmadı",
   dirs == ["baska", "x7f3k2q9.abc"] and "AppVersion" in (old / "LivelyInfo.json").read_text() and "4.0.0.0" not in (old / "LivelyInfo.json").read_text()
   and (old / "media" / "benim.gif").exists() and (other / "LivelyInfo.json").read_text() == '{"Title":"Rain"}', dirs)
ok("S2.3 özel kütüphane yolu (boşluklu, Türkçe) tırnakla iletiliyor; yayma ve simge gizleme istenmeyince yapılmıyor",
   log == ["closewp --monitor -1", "app --shutdown true", "START", f'setwp --file "{old}"'] and rc == 0, log)

# ---------- S3. Microsoft Store sürümü ----------
rc, out, lad, log, _ = run("s3", ["--configure", "--span"], {"CHALKBOARD_SETUP_LIVELY": "store"})
sdir = lad / "Packages" / "12030rocksdanister.LivelyWallpaper_97hta09mmv6hy" / "LocalCache" / "Local" / "Lively Wallpaper"
ok("S3.1 Store sürümü: komut gönderilmiyor, kütüphaneye kopyalanıyor, son adım için kod 10 ve açık talimat",
   rc == 10 and not log and (sdir / "Library" / "wallpapers" / "chalkboard-wallpaper" / "LivelyInfo.json").exists()
   and "Kütüphane'de \"Chalkboard\"a tıklayın" in out, (rc, log, out[-500:]))

# ---------- S4. Lively yok ----------
rc, out, lad, log, _ = run("s4", ["--configure"])
rc2, _, _, _, _ = run("s4", ["--find-lively"])
ok("S4.1 Lively yoksa: --find-lively 1 döndürüyor; ayarlama kod 3 ile anlaşılır mesajla duruyor, hiçbir şey kopyalamıyor",
   rc2 == 1 and rc == 3 and "Lively Wallpaper bulunamadı" in out and not (lad / "Lively Wallpaper").exists(), (rc2, rc, out[-300:]))
lad = TMP / "s4b" / "LocalAppData"; lad.mkdir(parents=True)
rc, out, _, _, _ = run("s4b", ["--find-lively"], {"CHALKBOARD_SETUP_LIVELY": fake_exe(lad)})
ok("S4.2 Lively varsa --find-lively 0 ve yolunu veriyor", rc == 0 and out.startswith("classic|") and "Lively.exe" in out, (rc, out))

# ---------- S5. Duvar kâğıdı dosyaları eksik ----------
rc, out, lad, log, _ = run("s5", ["--configure"], {"CHALKBOARD_SETUP_LIVELY": "store"}, wallpaper=TMP / "yok")
ok("S5.1 kurulum dosyaları eksikse kod 1 ve anlaşılır mesaj", rc == 1 and "Kurulum dosyaları eksik" in out, (rc, out[-300:]))

# ---------- S6. İngilizce Windows + kurulum penceresinin okuduğu UTF-16 çıktı ----------
lad = TMP / "s6" / "LocalAppData"; lad.mkdir(parents=True)
rc, out, lad, log, raw = run("s6", ["--configure", "--utf16"], {"CHALKBOARD_SETUP_LIVELY": fake_exe(lad), "CHALKBOARD_SETUP_FAKE_FIRSTRUN": "1", "CHALKBOARD_SETUP_FAKE_PAIR": "1"}, lang="en")
ok("S6.1 Windows dili İngilizceyse tüm mesajlar İngilizce", rc == 0 and "connected to the helper app" in out and "Lively bulundu" not in out and "ı" not in out, out[-400:])
rc, out, lad, log, raw = run("s6b", ["--configure", "--utf16"], {"CHALKBOARD_SETUP_LIVELY": "store"})
ok("S6.2 kurulum penceresi için çıktı BOM'suz UTF-16LE (Türkçe harfler bozulmadan)", raw[:2] != b"\xff\xfe" and raw.decode("utf-16-le").startswith("✓ Lively") and "Kütüphane" in out and "✓" in out, raw[:40])

# ---------- S7. Kaldırma: duvar kâğıdı Lively'den çıkıyor, başkasına dokunulmuyor ----------
lad = TMP / "s7" / "LocalAppData"; lad.mkdir(parents=True)
exe = fake_exe(lad)
run("s7", ["--configure"], {"CHALKBOARD_SETUP_LIVELY": exe, "CHALKBOARD_SETUP_FAKE_FIRSTRUN": "1"})
walls = lad / "Lively Wallpaper" / "Library" / "wallpapers"; (walls / "baska").mkdir(); (walls / "baska" / "LivelyInfo.json").write_text('{"Title":"Rain"}')
rc, out, lad, log, _ = run("s7", ["--remove-wallpaper"], {"CHALKBOARD_SETUP_LIVELY": exe})
ok("S7.1 kaldırınca Chalkboard Lively kütüphanesinden çıkarılıyor (önce kapatılarak), başka duvar kâğıdı duruyor",
   rc == 0 and not (walls / "chalkboard-wallpaper").exists() and (walls / "baska").exists() and log[-1] == "closewp --monitor -1", (rc, log[-2:], out))

# ---------- S8. --quit çalışan yardımcıyı kapatıyor (kurulum güncellemeden önce) ----------
lad = TMP / "s8" / "LocalAppData"; lad.mkdir(parents=True)
h = subprocess.Popen(MONO + [str(EXE)], env=dict(os.environ, LOCALAPPDATA=str(lad), CHALKBOARD_TEST_FAKE_DPAPI="1"), stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
def alive():
    try: return json.loads(urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=1).read())
    except Exception: return None
for _ in range(60):
    if alive(): break
    time.sleep(0.25)
ping = alive()
import socket
idle = [socket.create_connection(("127.0.0.1", 51777)) for _ in range(8)]   # tarayıcının boşta açık tuttuğu bağlantılar
t0 = time.time(); pings = sum(1 for _ in range(5) if alive())
dt = (time.time() - t0) * 1000
for sk in idle: sk.close()
ok("S8.3 boşta bekleyen bağlantılar yardımcıyı kilitlemiyor (5 istek < 1 sn)", pings == 5 and dt < 1000, (pings, round(dt)))
rc0, out0, _, _, _ = run("s8", ["--check-helper"])
rc, out, _, _, _ = run("s8", ["--quit"])
try: h.wait(8)
except Exception: h.kill()
ok("S8.1 yardımcı .exe olarak açılıyor (impl=exe), --quit ile kapanıyor", ping and ping.get("impl") == "exe" and ping.get("version") == 6 and rc == 0 and h.poll() is not None and not alive(), (ping, rc))

rc1, out1, _, _, _ = run("s8", ["--check-helper"])
ok("S8.2 kurulum sonunda yardımcının çalıştığı denetleniyor; çalışmıyorsa nereye bakılacağı söyleniyor",
   rc0 == 0 and "Yardımcı program çalışıyor" in out0 and rc1 == 1 and "helper.log" in out1, (rc0, rc1, out1))

# ---------- S9. Dosya denetimleri ----------
nsi = (ROOT / "installer" / "ChalkboardSetup.nsi").read_text(encoding="utf-8")
strs = (ROOT / "installer" / "strings.nsh").read_text(encoding="utf-8")
cs = "".join(p.read_text(encoding="utf-8") for p in sorted((ROOT / "app").glob("*.cs")))
src = nsi + strs + cs
bad = [w for w in ["powershell", "Bypass", "wscript", "cscript", "DownloadFile", "Invoke-WebRequest", "WebClient", "HttpClient", "FromBase64String", "GetAsyncKeyState",
                   "DllImport", "Set-MpPreference", "Add-MpPreference", "schtasks", "reg.exe", "cmd.exe", "Invoke-Expression", "VirtualAlloc", "SetWindowsHookEx"] if w.lower() in src.lower()]
ok("S9.1 kurulumda ve yardımcıda PowerShell, betik, indirme, gizli kod çalıştırma ya da Defender ayarı yok", not bad, bad)
ok("S9.2 kurulum yönetici izni istemiyor, yalnız bu kullanıcıya kuruyor (HKCU), kaldırma kaydı var",
   "RequestExecutionLevel user" in nsi and "HKLM" not in nsi and "WriteUninstaller" in nsi and "UninstallString" in nsi)
names = re.findall(r"LangString (\w+) \$\{LANG_(\w+)\}", strs)
tr = {n for n, l in names if l == "TURKISH"}; en = {n for n, l in names if l == "ENGLISH"}
used = set(re.findall(r"\$\((\w+)\)", nsi))
ok("S9.3 kurulum metinlerinin hepsi hem Türkçe hem İngilizce; kullanılan her metin tanımlı", tr == en and used <= tr and len(tr) >= 30, (tr ^ en, used - tr))
trtext = " ".join(re.findall(r'LangString \w+ \$\{LANG_TURKISH\} "(.*)"', strs))
ok("S9.4 Türkçe metinlerde Türkçe harfler var (ASCII'ye indirgenmemiş)", all(c in trtext for c in "ğüşıöçİ"), "")
ok("S9.5 eski .cmd/.ps1 kurulum dosyaları dağıtımda yok", not (ROOT / "Kurulum - Setup.cmd").exists() and not (ROOT / "setup" / "setup.ps1").exists()
   and not (ROOT / "helper" / "ChalkboardHelper.ps1").exists())

passed = sum(1 for _, r in results if r)
print(f"\nSONUÇ: {passed}/{len(results)} geçti")
shutil.rmtree(TMP, ignore_errors=True)
sys.exit(0 if passed == len(results) else 1)
