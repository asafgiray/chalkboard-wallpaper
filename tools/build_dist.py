#!/usr/bin/env python3
"""Dağıtım dosyalarını üretir (yerelde ve GitHub Actions'ta aynı betik).

  dist/ChalkboardWallpaper-Setup.zip  -> kullanıcıların indirdiği tek dosya: çift tıkla kurulum
  dist/ChalkboardWallpaper.zip        -> yalnız duvar kâğıdı (Lively'ye elle eklemek isteyenler için)

Dosya sırası ve zamanları sabittir: aynı kaynak her zaman bayt bayt aynı zip'i verir
(tekrarlanabilir derleme), böylece herkes indirdiği dosyanın depoyla aynı olduğunu doğrulayabilir.
Çalıştırma: python3 tools/build_dist.py
"""
import hashlib, pathlib, sys, zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
STAMP = (2026, 1, 1, 0, 0, 0)
SKIP = {".DS_Store", "Thumbs.db", "desktop.ini"}
CRLF = {".ps1", ".cmd", ".txt"}

def files(base):
    return sorted((p for p in base.rglob("*") if p.is_file() and p.name not in SKIP and "__pycache__" not in p.parts),
                  key=lambda p: p.relative_to(ROOT).as_posix())

def add(z, path, arc):
    info = zipfile.ZipInfo(arc, STAMP)
    info.compress_type = zipfile.ZIP_DEFLATED
    info.external_attr = 0o644 << 16
    data = path.read_bytes()
    if path.suffix.lower() in CRLF:        # Windows betikleri: depo nasıl alınmış olursa olsun CRLF (aynı zip)
        data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
    z.writestr(info, data, compresslevel=9)

def build_wallpaper(out):
    base = ROOT / "wallpaper"
    with zipfile.ZipFile(out, "w") as z:
        for p in files(base): add(z, p, p.relative_to(base).as_posix())

def build_setup(out):
    top = "ChalkboardWallpaper"
    items = [ROOT / "Kurulum - Setup.cmd", ROOT / "Kaldir - Uninstall.cmd", ROOT / "LICENSE"]
    with zipfile.ZipFile(out, "w") as z:
        for p in items: add(z, p, f"{top}/{p.name}")
        add(z, ROOT / "tools" / "BENIOKU - README.txt", f"{top}/BENIOKU - README.txt")
        for d in ("setup", "helper", "wallpaper"):
            for p in files(ROOT / d): add(z, p, f"{top}/{p.relative_to(ROOT).as_posix()}")

def check():
    """Depodaki zip'ler kaynakla aynı içeriği taşıyor mu? (bayt değil içerik: zlib sürümü farkı önemsiz)"""
    import tempfile
    tmp = pathlib.Path(tempfile.mkdtemp())
    build_wallpaper(tmp / "ChalkboardWallpaper.zip"); build_setup(tmp / "ChalkboardWallpaper-Setup.zip")
    bad = []
    for n in ("ChalkboardWallpaper.zip", "ChalkboardWallpaper-Setup.zip"):
        if not (DIST / n).exists(): bad.append(f"{n}: missing"); continue
        a, b = zipfile.ZipFile(DIST / n), zipfile.ZipFile(tmp / n)
        if a.namelist() != b.namelist(): bad.append(f"{n}: file list differs"); continue
        bad += [f"{n}: {x}" for x in a.namelist() if a.read(x) != b.read(x)]
    for x in bad: print("STALE", x)
    return not bad

if __name__ == "__main__":
    if "--check" in sys.argv:
        good = check()
        print("dist/ is up to date" if good else "dist/ is stale: run python tools/build_dist.py and commit")
        sys.exit(0 if good else 1)
    DIST.mkdir(exist_ok=True)
    build_wallpaper(DIST / "ChalkboardWallpaper.zip")
    build_setup(DIST / "ChalkboardWallpaper-Setup.zip")
    lines = []
    for n in ("ChalkboardWallpaper-Setup.zip", "ChalkboardWallpaper.zip"):
        h = hashlib.sha256((DIST / n).read_bytes()).hexdigest()
        lines.append(f"{h}  {n}")
        print(f"{n}: {(DIST / n).stat().st_size / 1024:.0f} KB  sha256 {h}")
    (DIST / "SHA256SUMS.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    sys.exit(0)
