#!/usr/bin/env python3
"""Yardımcı programı (app/*.cs) derler -> build/ChalkboardHelper.exe

Windows'ta .NET Framework'ün kendi derleyicisi (csc.exe), diğer sistemlerde Mono (mcs) kullanılır.
Çıktı .NET Framework 4.x üzerinde çalışır (Windows 10/11'de hazır gelir; ek kurulum gerekmez).
Çalıştırma: python3 tools/build_app.py
"""
import os, pathlib, shutil, subprocess, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "build" / "ChalkboardHelper.exe"
SRC = sorted((ROOT / "app").glob("*.cs"))
REFS = ["System.dll", "System.Core.dll", "System.Security.dll", "System.Windows.Forms.dll", "System.Drawing.dll"]

def build():
    OUT.parent.mkdir(exist_ok=True)
    icon = ROOT / "app" / "chalkboard.ico"
    if os.name == "nt":
        csc = pathlib.Path(os.environ["WINDIR"]) / "Microsoft.NET" / "Framework64" / "v4.0.30319" / "csc.exe"
        cmd = [str(csc), "/nologo", "/target:winexe", "/optimize+", f"/out:{OUT}", f"/win32icon:{icon}"] + [f"/r:{r}" for r in REFS] + [str(s) for s in SRC]
    else:
        mcs = shutil.which("mcs") or sys.exit("mcs bulunamadı (sudo apt install mono-mcs)")
        # .NET Framework 4.8'in gerçek API listesine karşı derlenir (Mono'nun kendi kütüphanelerine değil):
        # yalnız Mono'da bulunan bir metot seçilirse derleme hata verir. (4.2 denemesinde String.Split(char, ...)
        # Mono'ya bağlanmış, Windows'ta yardımcının her isteği "Metot bulunamadı" ile düşmüştü.)
        api = pathlib.Path(os.environ.get("NETFX_API") or "/usr/lib/mono/4.8-api")
        if not (api / "mscorlib.dll").exists(): sys.exit(f"{api} yok: sudo apt install mono-devel")
        cmd = [mcs, "-nologo", "-noconfig", "-nostdlib", "-target:winexe", "-optimize+", f"-out:{OUT}", f"-win32icon:{icon}",
               f"-r:{api / 'mscorlib.dll'}"] + [f"-r:{api / r}" for r in REFS] + [str(s) for s in SRC]
    p = subprocess.run(cmd, capture_output=True, text=True)
    out = (p.stdout + p.stderr).strip()
    if p.returncode or "error" in out.lower():
        print(out); sys.exit(1)
    print(f"{OUT.relative_to(ROOT)}: {OUT.stat().st_size // 1024} KB")

if __name__ == "__main__":
    build()
