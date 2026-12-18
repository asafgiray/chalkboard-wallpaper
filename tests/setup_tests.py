#!/usr/bin/env python3
"""Tek tıkla kurulum (setup/setup.ps1) testleri.

Gerçek Lively ve Windows yerine sahte bir ortam kullanılır (CHALKBOARD_SETUP_TEST=1):
Lively'ye giden komutlar bir günlük dosyasına yazılır, sorulara verilen yanıtlar ortam
değişkeninden gelir. Denetlenenler: Lively'yi bulma, ayar dosyasını bozmadan düzenleme,
kütüphaneye kopyalama / yerinde güncelleme, komut sırası, Store sürümü, hata mesajları.
Çalıştırma: PWSH=/yol/pwsh python3 tests/setup_tests.py
"""
import json, os, pathlib, shutil, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SETUP = ROOT / "setup" / "setup.ps1"
PWSH = os.environ.get("PWSH") or shutil.which("pwsh")
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-setup-")).resolve()   # Windows: kısa (8.3) adları aç
results = []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info and not cond else ""))

def run(name, env=None, answers="", script=SETUP, lang="tr"):
    home = TMP / name; lad = home / "LocalAppData"; lad.mkdir(parents=True, exist_ok=True)
    e = dict(os.environ, LOCALAPPDATA=str(lad), CHALKBOARD_SETUP_TEST="1", CHALKBOARD_SETUP_SKIP_HELPER="1",
             CHALKBOARD_SETUP_ANSWERS=answers, CHALKBOARD_SETUP_LANG=lang, **(env or {}))
    p = subprocess.run([PWSH, "-NoProfile", "-File", str(script)], env=e, capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=120)
    log = (lad / "fake-lively.log").read_text(encoding="utf-8-sig").splitlines() if (lad / "fake-lively.log").exists() else []
    return p, lad, log

def fake_exe(lad):
    exe = lad / "Programs" / "Lively Wallpaper" / "Lively.exe"; exe.parent.mkdir(parents=True, exist_ok=True); exe.write_text("fake")
    return str(exe)

if not PWSH:
    print("pwsh yok: kurulum testleri atlandı"); sys.exit(0)

# ---------- S1. İlk kurulum: Lively yeni kurulmuş, hiç açılmamış; iki ekran ----------
lad = TMP / "s1" / "LocalAppData"; lad.mkdir(parents=True)
exe = fake_exe(lad)
p, lad, log = run("s1", {"CHALKBOARD_SETUP_LIVELY": exe, "CHALKBOARD_SETUP_FAKE_FIRSTRUN": "1", "CHALKBOARD_SETUP_SCREENS": "2",
                          "CHALKBOARD_SETUP_FAKE_PAIR": "1"}, answers="y,y,n")
st = json.loads((lad / "Lively Wallpaper" / "Settings.json").read_text(encoding="utf-8"))
target = lad / "Lively Wallpaper" / "Library" / "wallpapers" / "chalkboard-wallpaper"
ok("S1.1 kurulum hatasız bitiyor", p.returncode == 0 and "Kurulum bitti" in p.stdout, p.stdout[-600:] + p.stderr[-600:])
ok("S1.2 Lively ayarları: klavye girişi (2), disk önbelleği açık, ekranlara yay (1); eski ayarlar yedeklendi",
   st.get("InputForward") == 2 and st.get("CefDiskCache") is True and st.get("WallpaperArrangement") == 1 and st.get("IsFirstRun") is True
   and (lad / "Lively Wallpaper" / "Settings.json.chalkboard-backup").exists(), st)
ok("S1.3 duvar kâğıdı kütüphaneye kopyalandı (tüm dosyalar)", (target / "LivelyInfo.json").exists() and (target / "js" / "storage.js").exists()
   and len(list(target.rglob("*"))) >= len(list((ROOT / "wallpaper").rglob("*"))), target)
want = ["START", "closewp --monitor -1", "app --shutdown true", "START", f'setwp --file "{target}"', "app --showIcons false"]
ok("S1.4 Lively komut sırası: ilk açılış, eski duvar kâğıdını kapat, kapat, aç, uygula, simgeleri gizle", log == want, log)
ok("S1.5 bağlantı doğrulandı mesajı", "yardımcı programa bağlandı" in p.stdout)
ok("S1.6 kilit ekranı istenmeyince ayar sayfası açılmıyor", "Kilit ekranı ayarları açılıyor" not in p.stdout)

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
p, lad, log = run("s2", {"CHALKBOARD_SETUP_LIVELY": exe, "CHALKBOARD_SETUP_SCREENS": "1", "CHALKBOARD_SETUP_FAKE_PAIR": "1"}, answers="n,y")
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
ok("S2.3 özel kütüphane yolu (boşluklu, Türkçe) tırnakla iletiliyor; tek ekranda yayma sorulmuyor; simge gizleme istenmedi",
   log == ["closewp --monitor -1", "app --shutdown true", "START", f'setwp --file "{old}"'] and "ekranınız var" not in p.stdout, log)
ok("S2.4 kilit ekranı istenince Windows ayarı yönlendirmesi var", "Kilit ekranı ayarları açılıyor" in p.stdout)

# ---------- S3. Microsoft Store sürümü ----------
p, lad, log = run("s3", {"CHALKBOARD_SETUP_LIVELY": "store", "CHALKBOARD_SETUP_SCREENS": "2"}, answers="y,n,n")
sdir = lad / "Packages" / "12030rocksdanister.LivelyWallpaper_97hta09mmv6hy" / "LocalCache" / "Local" / "Lively Wallpaper"
ok("S3.1 Store sürümü: komut gönderilmiyor, kütüphaneye kopyalanıyor, son adım için açık talimat veriliyor",
   p.returncode == 0 and not log and (sdir / "Library" / "wallpapers" / "chalkboard-wallpaper" / "LivelyInfo.json").exists()
   and "Kütüphane'de \"Chalkboard\"a tıklayın" in p.stdout and "Ekranlara yay" in p.stdout, (log, p.stdout[-500:]))

# ---------- S4. Lively yok, kullanıcı kurmak istemiyor ----------
p, lad, log = run("s4", {}, answers="n")
ok("S4.1 Lively yoksa soruyor; 'Hayır' denince anlaşılır mesajla duruyor, hiçbir şey kopyalamıyor",
   p.returncode == 1 and "Lively olmadan duvar kâğıdı çalışmaz" in p.stdout and not (lad / "Lively Wallpaper").exists(), p.stdout[-400:])

# ---------- S5. ZIP tam çıkarılmamış ----------
lone = TMP / "s5" / "setup"; lone.mkdir(parents=True); shutil.copy(SETUP, lone / "setup.ps1")
p, lad, log = run("s5", {}, script=lone / "setup.ps1")
ok("S5.1 dosyalar eksikse 'ZIP'i çıkarın' diyor", p.returncode == 1 and "Tümünü ayıkla" in p.stdout, p.stdout[-300:])

# ---------- S6. İngilizce Windows ----------
lad = TMP / "s6" / "LocalAppData"; lad.mkdir(parents=True)
p, lad, log = run("s6", {"CHALKBOARD_SETUP_LIVELY": fake_exe(lad), "CHALKBOARD_SETUP_FAKE_FIRSTRUN": "1", "CHALKBOARD_SETUP_FAKE_PAIR": "1"}, answers="n,n", lang="en")
ok("S6.1 Windows dili İngilizceyse tüm mesajlar İngilizce", p.returncode == 0 and "All done!" in p.stdout and "Kurulum bitti" not in p.stdout
   and "Lively bulundu" not in p.stdout, p.stdout[-400:])

# ---------- S7. Dosya denetimleri ----------
cmd = (ROOT / "Kurulum - Setup.cmd").read_bytes(); unin = (ROOT / "Kaldir - Uninstall.cmd").read_bytes()
ok("S7.1 .cmd dosyaları Windows satır sonlu (CRLF) ve ASCII", b"\r\n" in cmd and b"\n" not in cmd.replace(b"\r\n", b"") and cmd.isascii() and unin.isascii())
src = "".join(pp.read_text(encoding="utf-8-sig") for pp in [SETUP, ROOT / "helper" / "install.ps1", ROOT / "Kurulum - Setup.cmd"])
bad = [w for w in ["Bypass", "wscript.exe", "cscript", "DownloadFile", "Invoke-WebRequest", "iwr ", "FromBase64String", "GetAsyncKeyState", "DllImport", "Set-MpPreference", "Add-MpPreference"] if w.lower() in src.lower()]
ok("S7.2 kurulumda virüs korumalarını kuşkulandıran kalıplar yok (Bypass, indirme, base64, DllImport, Defender ayarı)", not bad, bad)
ok("S7.3 setup.ps1 UTF-8 BOM'lu (Windows PowerShell 5.1 Türkçe karakterleri doğru okusun)", SETUP.read_bytes()[:3] == b"\xef\xbb\xbf")

passed = sum(1 for _, r in results if r)
print(f"\nSONUÇ: {passed}/{len(results)} geçti")
shutil.rmtree(TMP, ignore_errors=True)
sys.exit(0 if passed == len(results) else 1)
