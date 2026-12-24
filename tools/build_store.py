#!/usr/bin/env python3
"""Microsoft Store paketini üretir -> build/store/ (klasör) ve build/ChalkboardWallpaper-Store.msix

Yardımcı, app/*.cs + store/StoreProgram.cs'den derlenir; app/ değişmez. Paket imzasızdır: Store'a yüklenince
Microsoft imzalar (denemek için kendinden imzalı sertifika: tests/store_smoke.py).
Paketleme Windows SDK'daki makeappx.exe'yi ister (GitHub Actions'ta hazır). Diğer sistemlerde yalnız klasör üretilir.
Çalıştırma: python tools/build_store.py
"""
import json, os, pathlib, shutil, subprocess, sys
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

def layout(identity):
    shutil.rmtree(LAYOUT, ignore_errors=True)
    LAYOUT.mkdir(parents=True)
    compile_exe(LAYOUT / "ChalkboardHelper.exe")
    build_wallpaper(LAYOUT / "ChalkboardWallpaper.zip")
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
