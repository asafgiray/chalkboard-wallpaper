#!/usr/bin/env python3
"""Microsoft Store paketini üretir -> build/store/ (klasör) ve build/ChalkboardWallpaper-Store.msix

Yardımcı, app/*.cs + store/StoreProgram.cs'den derlenir; app/ değişmez. Paket imzasızdır: Store'a yüklenince
Microsoft imzalar (denemek için kendinden imzalı sertifika: tests/store_smoke.py).
Paketleme Windows SDK'daki makeappx.exe'yi ister (GitHub Actions'ta hazır). Diğer sistemlerde yalnız klasör üretilir.
Çalıştırma: python tools/build_store.py
"""
import json, os, pathlib, shutil, subprocess, sys, zipfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_app import ROOT, REFS
from build_dist import build_wallpaper

LAYOUT = ROOT / "build" / "store"
MSIX = ROOT / "build" / "ChalkboardWallpaper-Store.msix"

def sdk_tool(name):
    base = pathlib.Path(os.environ.get("ProgramFiles(x86)", "")) / "Windows Kits" / "10" / "bin"
    found = sorted(base.glob(f"10.*/x64/{name}"))
    return str(found[-1]) if found else None

def compile_exe(out):
    src = sorted(p for p in (ROOT / "app").glob("*.cs")) + sorted((ROOT / "store").glob("*.cs"))
    icon = ROOT / "app" / "chalkboard.ico"
    if os.name == "nt":
        csc = pathlib.Path(os.environ["WINDIR"]) / "Microsoft.NET" / "Framework64" / "v4.0.30319" / "csc.exe"
        cmd = [str(csc), "/nologo", "/target:winexe", "/platform:anycpu", "/optimize+", "/main:Chalkboard.StoreProgram", f"/out:{out}", f"/win32icon:{icon}",
               f"/win32manifest:{ROOT / 'store' / 'app.manifest'}"] + [f"/r:{r}" for r in REFS] + [str(s) for s in src]
    else:
        api = pathlib.Path("/usr/lib/mono/4.8-api")
        cmd = ["mcs", "-nologo", "-noconfig", "-nostdlib", "-target:winexe", "-optimize+", "-main:Chalkboard.StoreProgram", f"-out:{out}", f"-win32icon:{icon}",
               f"-r:{api / 'mscorlib.dll'}"] + [f"-r:{api / r}" for r in REFS] + [str(s) for s in src]
    p = subprocess.run(cmd, capture_output=True, text=True)
    if p.returncode: sys.exit(p.stdout + p.stderr)

# Duvar kâğıdındaki "Setup.exe'yi çalıştır" yazıları Store sürümünde geçersizdir. wallpaper/ değişmez; yalnız Store'a giren
# zip'te değiştirilir: (Türkçe anahtar, yenisi, İngilizce karşılık, yenisi). Biri bulunamazsa ya da kalırsa derleme durur.
TEXTS = [
    ("Klasörleri açmak için yardımcı program gerekli (ChalkboardWallpaper-Setup.exe).", "Klasörleri açmak için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "Opening folders needs the helper app (ChalkboardWallpaper-Setup.exe).", "To open folders, start the Chalkboard Wallpaper app from the Start menu."),
    ("Eşleşme hatası: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.", "Eşleşme hatası: Başlat menüsünden Chalkboard Wallpaper uygulamasını aç, duvar kâğıdı dosyasını göster düğmesine bas.",
     "Pairing error: run ChalkboardWallpaper-Setup.exe again.", "Pairing error: open the Chalkboard Wallpaper app from the Start menu and press Show the wallpaper file."),
    ("Eski sürüm ({v}): ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştırarak güncelle.", "Eski sürüm ({v}): Chalkboard Wallpaper uygulamasını Microsoft Store'dan güncelle.",
     "Old version ({v}): run ChalkboardWallpaper-Setup.exe again to update.", "Old version ({v}): update the Chalkboard Wallpaper app in the Microsoft Store."),
    (" (ChalkboardWallpaper-Setup.exe bunu kendisi açar.)", "", " (ChalkboardWallpaper-Setup.exe turns it on for you.)", ""),
    ("Bağlı değil. Kalıcı kayıt, klasörler, yedek ve kilit ekranı için ChalkboardWallpaper-Setup.exe", "Bağlı değil. Kalıcı kayıt, klasörler, yedek ve kilit ekranı için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "Not connected. For reliable saving, folders, backups and the lock screen: ChalkboardWallpaper-Setup.exe", "Not connected. For reliable saving, folders, backups and the lock screen, start the Chalkboard Wallpaper app from the Start menu."),
    ("Yardımcı program eşleşmesi bozuk: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.", "Eşleşme bozuk: Başlat menüsünden Chalkboard Wallpaper uygulamasını aç, duvar kâğıdı dosyasını göster düğmesine bas.",
     "Helper pairing is broken: run ChalkboardWallpaper-Setup.exe again.", "Pairing is broken: open the Chalkboard Wallpaper app from the Start menu and press Show the wallpaper file."),
    ("Bu özellik için yardımcı program gerekli: ChalkboardWallpaper-Setup.exe", "Bu özellik için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "This feature needs the helper app: ChalkboardWallpaper-Setup.exe", "For this feature, start the Chalkboard Wallpaper app from the Start menu."),
    ("Yardımcı programı güncelle: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.", "Chalkboard Wallpaper uygulamasını Microsoft Store'dan güncelle.",
     "Update the helper app: run ChalkboardWallpaper-Setup.exe again.", "Update the Chalkboard Wallpaper app in the Microsoft Store."),
    ("Bağlantıları açmak için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe", "Bağlantıları açmak için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "Opening links needs the latest helper app: run ChalkboardWallpaper-Setup.exe", "To open links, start the Chalkboard Wallpaper app from the Start menu."),
    ("Kısayolları açmak için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe", "Kısayolları açmak için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "Opening shortcuts needs the latest helper app: run ChalkboardWallpaper-Setup.exe", "To open shortcuts, start the Chalkboard Wallpaper app from the Start menu."),
    ("Masaüstündeki dosyaları burada görmek için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe", "Masaüstündeki dosyaları burada görmek için Başlat menüsünden Chalkboard Wallpaper uygulamasını aç.",
     "To see your desktop files here, you need the latest helper app: run ChalkboardWallpaper-Setup.exe", "To see your desktop files here, start the Chalkboard Wallpaper app from the Start menu."),
    ("Açılamadı. Yardımcı programı güncellemek için ChalkboardWallpaper-Setup.exe dosyasını çalıştır.", "Açılamadı. Başlat menüsünden Chalkboard Wallpaper uygulamasını açıp yeniden dene.",
     "Couldn't open it. Run ChalkboardWallpaper-Setup.exe to update the helper app.", "Couldn't open it. Start the Chalkboard Wallpaper app from the Start menu and try again."),
]

def store_wallpaper(out):
    """dist'teki ile aynı zip; yalnız TEXTS'teki yazılar Store'a göre."""
    plain = out.with_suffix(".tmp")
    build_wallpaper(plain)
    q = lambda t: t.replace("'", "\\'")                          # kaynakta tek tırnaklı dizgi
    used = set()
    with zipfile.ZipFile(plain) as a, zipfile.ZipFile(out, "w") as b:
        for i in a.infolist():
            data = a.read(i)
            if i.filename.endswith((".js", ".html", ".css", ".json", ".txt")):
                t = data.decode("utf-8")
                for n, (tr, tr2, en, en2) in enumerate(TEXTS):
                    for k, (old, new) in enumerate(((tr, tr2), (en, en2))):
                        if q(old) in t: t = t.replace(q(old), q(new)); used.add((n, k))
                if "Setup.exe" in t: sys.exit(f"{i.filename}: Store sürümünde Setup.exe yazısı kaldı (tools/build_store.py TEXTS)")
                data = t.encode("utf-8")
            info = zipfile.ZipInfo(i.filename, i.date_time); info.compress_type = i.compress_type; info.external_attr = i.external_attr
            b.writestr(info, data, compresslevel=9)
    plain.unlink()
    miss = [TEXTS[n][k * 2] for n in range(len(TEXTS)) for k in (0, 1) if (n, k) not in used]
    if miss: sys.exit(f"Duvar kâğıdında bulunamayan yazılar: {miss}")

def layout(identity):
    shutil.rmtree(LAYOUT, ignore_errors=True)
    LAYOUT.mkdir(parents=True)
    compile_exe(LAYOUT / "ChalkboardHelper.exe")
    store_wallpaper(LAYOUT / "ChalkboardWallpaper.zip")
    shutil.copy(ROOT / "LICENSE", LAYOUT / "LICENSE.txt")
    shutil.copytree(ROOT / "store" / "Assets", LAYOUT / "Assets")
    m = (ROOT / "store" / "AppxManifest.xml").read_text(encoding="utf-8")
    head, rest = m.split("-->", 1)                       # açıklama satırları pakete girmez
    m = head.split("<!--")[0] + rest.lstrip()
    for k, v in (("@NAME@", identity["name"]), ("@PUBLISHER@", identity["publisher"]), ("@PUBLISHERNAME@", identity["publisherName"]), ("@VERSION@", identity["version"])):
        m = m.replace(k, v)
    (LAYOUT / "AppxManifest.xml").write_text(m, encoding="utf-8")

def pack(out=MSIX):
    tool = sdk_tool("makeappx.exe")
    if not tool: print("makeappx.exe yok: yalnız build/store klasörü üretildi"); return None
    p = subprocess.run([tool, "pack", "/o", "/d", str(LAYOUT), "/p", str(out)], capture_output=True, text=True)
    if p.returncode: sys.exit(p.stdout[-3000:] + p.stderr)
    print(f"{out.relative_to(ROOT)}: {out.stat().st_size // 1024} KB")
    return out

def build(version=None, out=MSIX):
    ident = json.loads((ROOT / "store" / "identity.json").read_text(encoding="utf-8"))
    if version: ident["version"] = version
    layout(ident)
    return pack(out)

if __name__ == "__main__":
    build()
