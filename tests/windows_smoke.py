#!/usr/bin/env python3
"""Gerçek Windows'ta duman testi (GitHub Actions windows-latest, Windows PowerShell 5.1).

Linux'ta denenemeyenleri denetler:
  * yardımcı program Windows PowerShell 5.1 ile açılıyor
  * tahtalar gerçek DPAPI ile şifreleniyor (dosyada düz metin yok, geri okunabiliyor)
  * oturum anahtarı zorunlu
  * install.ps1 / uninstall.ps1 (Başlangıç kısayolu) çalışıyor
  * betiklerde PowerShell 5.1 sözdizimi hatası yok
Çalıştırma (Windows): python tests/windows_smoke.py
"""
import json, os, pathlib, subprocess, sys, tempfile, time, urllib.request, urllib.error

if os.name != "nt":
    print("Yalnız Windows'ta çalışır; atlandı."); sys.exit(0)

ROOT = pathlib.Path(__file__).resolve().parent.parent
PS = os.path.join(os.environ["WINDIR"], "System32", "WindowsPowerShell", "v1.0", "powershell.exe")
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

# 1) Sözdizimi (PowerShell 5.1 ayrıştırıcısı)
scripts = [ROOT / "helper" / "ChalkboardHelper.ps1", ROOT / "helper" / "install.ps1", ROOT / "helper" / "uninstall.ps1", ROOT / "setup" / "setup.ps1"]
errs = {}
for s in scripts:
    cmd = ("$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('%s',[ref]$null,[ref]$e); "
           "if ($e) { $e | ForEach-Object { $_.Message }; exit 1 }") % str(s).replace("'", "''")
    p = subprocess.run([PS, "-NoProfile", "-Command", cmd], capture_output=True, text=True)
    if p.returncode: errs[s.name] = p.stdout.strip()[:300]
ok("W1 tüm betikler Windows PowerShell 5.1 ile hatasız ayrıştırılıyor", not errs, errs)

# 2) Yardımcı + gerçek DPAPI
quit_helper()
tmp = pathlib.Path(tempfile.mkdtemp(prefix="cbsmoke-"))
env = dict(os.environ, LOCALAPPDATA=str(tmp), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(tmp / "docs"))
proc = subprocess.Popen([PS, "-NoProfile", "-ExecutionPolicy", "RemoteSigned", "-File", str(ROOT / "helper" / "ChalkboardHelper.ps1")], env=env)
ok("W2 yardımcı Windows PowerShell 5.1 ile açılıyor", wait(alive, 30))
ping = json.loads(req("/ping")[1])
ok("W3 şifreleme: gerçek DPAPI kullanılabilir", ping.get("enc") == "dpapi", ping)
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
quit_helper(); proc.wait(10)

# 3) Başka bir Windows kullanıcısı/bilgisayar gibi: şifreli dosya DPAPI anahtarı olmadan çözülemez
p = subprocess.run([PS, "-NoProfile", "-Command",
    "Add-Type -AssemblyName System.Security; $b=[IO.File]::ReadAllBytes('%s'); $c=$b[6..($b.Length-1)]; "
    "try { [void][Security.Cryptography.ProtectedData]::Unprotect([byte[]]$c, $null, 'CurrentUser'); 'decrypted' } catch { 'refused' }" % str(f)],
    capture_output=True, text=True)
ok("W6 ek anahtar (entropy) olmadan şifre çözülemiyor", "refused" in p.stdout, p.stdout.strip())

# 4) install.ps1 / uninstall.ps1 (gerçek Başlangıç kısayolu)
startup = pathlib.Path(os.environ["APPDATA"]) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "Chalkboard Wallpaper Helper.lnk"
p = subprocess.run([PS, "-NoProfile", "-ExecutionPolicy", "RemoteSigned", "-File", str(ROOT / "helper" / "install.ps1")], capture_output=True, text=True, timeout=120)
ok("W7 install.ps1: yardımcı çalışıyor ve Windows açılışına eklendi", p.returncode == 0 and wait(alive, 20) and startup.exists(), (p.returncode, p.stdout[-300:], p.stderr[-300:]))
p = subprocess.run([PS, "-NoProfile", "-ExecutionPolicy", "RemoteSigned", "-File", str(ROOT / "helper" / "uninstall.ps1")], capture_output=True, text=True, timeout=60)
ok("W8 uninstall.ps1: yardımcı durdu, açılıştan kaldırıldı", wait(lambda: not alive(), 15) and not startup.exists(), p.stdout[-300:])

print(f"\nSONUÇ: {sum(results)}/{len(results)} geçti")
sys.exit(0 if all(results) else 1)
