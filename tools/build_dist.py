#!/usr/bin/env python3
"""Dağıtım dosyalarını üretir (yerelde ve GitHub Actions'ta aynı betik).

  dist/ChalkboardWallpaper-Setup.exe  -> kullanıcıların indirdiği kurulum programı (Türkçe/İngilizce)
  dist/ChalkboardWallpaper.zip        -> yalnız duvar kâğıdı (Lively'ye elle eklemek isteyenler için)
  dist/SHA256SUMS.txt                 -> indirilen dosyanın doğrulanması için
  dist/installer-inputs.sha256        -> kurulumun hangi kaynaklardan derlendiği (--check bunu denetler)

Zip'te dosya sırası ve zamanları sabittir: aynı kaynak her zaman aynı zip'i verir.
Gerekenler: Mono (mcs) ya da Windows'ta .NET Framework; NSIS (makensis).
Çalıştırma: python3 tools/build_dist.py   |   denetim: python3 tools/build_dist.py --check
"""
import hashlib, os, pathlib, shutil, subprocess, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
STAMP = (2026, 1, 1, 0, 0, 0)
SKIP = {".DS_Store", "Thumbs.db", "desktop.ini"}

def files(base):
    return sorted((p for p in base.rglob("*") if p.is_file() and p.name not in SKIP and "__pycache__" not in p.parts),
                  key=lambda p: p.relative_to(ROOT).as_posix())

def build_wallpaper(out):
    base = ROOT / "wallpaper"
    with zipfile.ZipFile(out, "w") as z:
        for p in files(base):
            info = zipfile.ZipInfo(p.relative_to(base).as_posix(), STAMP)
            info.compress_type = zipfile.ZIP_DEFLATED; info.external_attr = 0o644 << 16
            z.writestr(info, p.read_bytes(), compresslevel=9)

def inputs_hash():
    """Kurulum programına giren her kaynağın özeti (satır sonları eşitlenir: Windows'ta da aynı sonuç)."""
    h = hashlib.sha256()
    srcs = files(ROOT / "app") + files(ROOT / "installer") + files(ROOT / "wallpaper") + [ROOT / "LICENSE"]
    for p in srcs:
        data = p.read_bytes()
        if p.suffix.lower() not in {".ico", ".bmp", ".png", ".gif", ".jpg", ".webp", ".woff2", ".wav"}:
            data = data.replace(b"\r\n", b"\n")
        h.update(p.relative_to(ROOT).as_posix().encode() + b"\0" + hashlib.sha256(data).digest())
    return h.hexdigest()

def makensis():
    m = shutil.which("makensis")
    if not m and os.name == "nt":
        for base in (os.environ.get("ProgramFiles(x86)"), os.environ.get("ProgramFiles")):
            if base and (pathlib.Path(base) / "NSIS" / "makensis.exe").exists(): m = str(pathlib.Path(base) / "NSIS" / "makensis.exe")
    return m or sys.exit("makensis bulunamadı (sudo apt install nsis / choco install nsis)")

def build_installer():
    subprocess.run([sys.executable, str(ROOT / "tools" / "build_app.py")], check=True)
    p = subprocess.run([makensis(), "-V2", str(ROOT / "installer" / "ChalkboardSetup.nsi")], capture_output=True, text=True)
    if p.returncode: print(p.stdout, p.stderr); sys.exit(1)

def check():
    import tempfile
    bad = []
    tmp = pathlib.Path(tempfile.mkdtemp())
    build_wallpaper(tmp / "w.zip")
    a, b = DIST / "ChalkboardWallpaper.zip", tmp / "w.zip"
    if not a.exists(): bad.append("ChalkboardWallpaper.zip: missing")
    else:
        za, zb = zipfile.ZipFile(a), zipfile.ZipFile(b)
        if za.namelist() != zb.namelist(): bad.append("ChalkboardWallpaper.zip: file list differs")
        else: bad += [f"ChalkboardWallpaper.zip: {x}" for x in za.namelist() if za.read(x) != zb.read(x)]
    if not (DIST / "ChalkboardWallpaper-Setup.exe").exists(): bad.append("ChalkboardWallpaper-Setup.exe: missing")
    rec = (DIST / "installer-inputs.sha256").read_text().strip() if (DIST / "installer-inputs.sha256").exists() else ""
    if rec != inputs_hash(): bad.append("ChalkboardWallpaper-Setup.exe: built from older sources")
    for x in bad: print("STALE", x)
    return not bad

if __name__ == "__main__":
    if "--check" in sys.argv:
        good = check()
        print("dist/ is up to date" if good else "dist/ is stale: run python tools/build_dist.py and commit")
        sys.exit(0 if good else 1)
    DIST.mkdir(exist_ok=True)
    for old in ("ChalkboardWallpaper-Setup.zip",):
        if (DIST / old).exists(): (DIST / old).unlink()
    build_wallpaper(DIST / "ChalkboardWallpaper.zip")
    build_installer()
    (DIST / "installer-inputs.sha256").write_text(inputs_hash() + "\n", encoding="utf-8")
    lines = []
    for n in ("ChalkboardWallpaper-Setup.exe", "ChalkboardWallpaper.zip"):
        h = hashlib.sha256((DIST / n).read_bytes()).hexdigest()
        lines.append(f"{h}  {n}")
        print(f"{n}: {(DIST / n).stat().st_size / 1024:.0f} KB  sha256 {h}")
    (DIST / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
