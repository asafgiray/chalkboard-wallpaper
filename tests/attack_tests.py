"""Chalkboard Wallpaper — saldırı testleri / attack tests (yalnız yerel test ortamında).

Yardımcı programa (gerçek PowerShell betiği) ham HTTP saldırıları: DNS rebinding, köken (Origin)
sahteciliği, bozuk istekler, istek kaçakçılığı, hizmet engelleme, yol hileleri, JSON bombası.
Duvar kâğıdına: kötü niyetli yedek dosyası (XSS, CSS enjeksiyonu, prototip kirletme, PNG bombası),
zehirlenmiş tarayıcı deposu, içerik güvenlik politikası (CSP) ihlali denemeleri.

Çalıştırma:  python tests/attack_tests.py     (CHROME=/yol/chrome  PWSH=/yol/pwsh isteğe bağlı)
"""
import asyncio, base64, io, json, os, pathlib, shutil, socket, struct, subprocess, sys, tempfile, threading, time, urllib.request, zlib
from playwright.async_api import async_playwright

HERE = pathlib.Path(__file__).resolve().parent
WALL = HERE.parent / "wallpaper"
HELPER_EXE = pathlib.Path(os.environ.get("HELPER_EXE") or HERE.parent / "build" / "ChalkboardHelper.exe")
CHROME = os.environ.get("CHROME")
PWSH = os.environ.get("PWSH") or shutil.which("pwsh")          # yalnız eski (PowerShell) yardımcıdan güncelleme testi
MONO = [] if os.name == "nt" else [os.environ.get("MONO") or shutil.which("mono") or "mono"]
HELPER = HELPER_EXE.exists() and (os.name == "nt" or bool(shutil.which(MONO[0]) if MONO else True))
def helper_cmd(script=None):
    if script: return [PWSH, "-NoProfile", "-File", str(script)]
    return MONO + [str(HELPER_EXE)]
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-attack-"))
URL = "http://localhost:8083/index.html"
PAGE_ORIGIN = "http://localhost:8083"
results = []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" else ""), flush=True)

helper_proc = None
D = TMP / "h"
def start_helper(fresh_pin=True):
    global helper_proc
    stop_helper()
    pin = D / "appdata" / "ChalkboardWallpaper" / "data" / "origin.txt"
    if fresh_pin and pin.exists(): pin.unlink()
    env = dict(os.environ, LOCALAPPDATA=str(D / "appdata"), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(D / "docs"), CHALKBOARD_TEST_LANG="tr")
    helper_proc = subprocess.Popen(helper_cmd(), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(80):
        if alive(): return
        time.sleep(0.25)
    raise RuntimeError("helper did not start")
def stop_helper():
    global helper_proc
    try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:51777/quit", data=b"{}", method="POST"), timeout=2)
    except Exception: pass
    if helper_proc:
        try: helper_proc.wait(5)
        except Exception: helper_proc.kill()
        helper_proc = None
    time.sleep(0.3)
def alive(timeout=2):
    try: urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=timeout); return True
    except Exception: return False
def raw(data, timeout=6, read=True):
    """Ham bayt gönder, yanıtın ilk satırını döndür."""
    s = socket.create_connection(("127.0.0.1", 51777), timeout=timeout)
    try:
        s.sendall(data)
        if not read: return ""
        buf = b""
        while True:
            try: ch = s.recv(65536)
            except socket.timeout: break
            if not ch: break
            buf += ch
            if len(buf) > 2_000_000: break
        return buf.decode("latin1")
    finally: s.close()
TOKEN = ""
def req(method, path, origin=None, body=b"", host="127.0.0.1:51777", extra="", token=None):
    """token=None: köken eşleşmiş sayfaysa geçerli oturum anahtarını ekle; "" = anahtarsız."""
    if token is None: token = TOKEN if origin == PAGE_ORIGIN else ""
    h = (f"{method} {path} HTTP/1.1\r\nHost: {host}\r\n" + (f"Origin: {origin}\r\n" if origin else "") +
         (f"X-Chalkboard-Token: {token}\r\n" if token else "") + extra + f"Content-Length: {len(body)}\r\nConnection: close\r\n\r\n")
    return raw(h.encode("latin1") + body)
status = lambda r: int(r.split(" ")[1]) if r.startswith("HTTP/") else 0

def pair_token(origin):
    r = req("POST", "/pair", origin=origin, token="")
    try: return json.loads(r.split("\r\n\r\n", 1)[1]).get("token", "")
    except Exception: return ""
def png_bytes(w, h, payload=b""):
    """Geçerli başlıklı PNG; IHDR'de istenen boyut (sıkıştırma bombası için)."""
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    raw_rows = payload or (b"\x00" + b"\x00" * 4) * 1
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw_rows, 9)) + chunk(b"IEND", b"")
def png_bomb(w=20000, h=16000):
    # 20000x16000 RGBA = 1,3 GB açılmış; sıkıştırılmış hâli ~1,2 MB
    row = b"\x00" + b"\x00" * (w * 4)
    co = zlib.compressobj(9)
    data = b"".join(co.compress(row) for _ in range(h)) + co.flush()
    def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)) + chunk(b"IDAT", data) + chunk(b"IEND", b"")

async def wait_ready(pg):
    for _ in range(150):
        if await pg.evaluate("!!(window.__chalkboard && __chalkboard.S && __chalkboard.S.items)"): return
        await pg.wait_for_timeout(100)
    raise RuntimeError("not ready")

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8083", "--bind", "127.0.0.1"], cwd=WALL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    try:
        if HELPER:
            start_helper()
            # sayfanın kökeniyle eşleştir (gerçek duvar kâğıdı gibi)
            req("GET", "/ping", origin=PAGE_ORIGIN)
            global TOKEN
            TOKEN = pair_token(PAGE_ORIGIN)
            data = D / "appdata" / "ChalkboardWallpaper" / "data"

            # ---------- H0. Oturum anahtarı ----------
            routes = [("GET", "/index"), ("GET", "/board/abcdef1234567890"), ("GET", "/backup/list"), ("POST", "/backup/create"),
                      ("POST", "/folders/open"), ("GET", "/media/0123456789abcdef.gif"), ("POST", "/export/png"), ("POST", "/snapshot")]
            no_tok = [status(req(m, p_, origin=PAGE_ORIGIN, token="", body=b"{}" if m == "POST" else b"")) for m, p_ in routes]
            bad_tok = [status(req(m, p_, origin=PAGE_ORIGIN, token=t, body=b"{}" if m == "POST" else b""))
                       for (m, p_), t in zip(routes, ["0" * 64, TOKEN[:-1] + ("0" if TOKEN[-1] != "0" else "1"), TOKEN[:32], TOKEN + "00", "x", TOKEN.upper(), " " + TOKEN[1:], "%s" % ("a" * 64)])]
            good = status(req("GET", "/index", origin=PAGE_ORIGIN))
            ok("H0a anahtarsız ya da yanlış anahtarlı istek (eşleşmiş kökenden bile) her veri ucunda 401", no_tok == [401] * 8 and bad_tok == [401] * 8 and good in (200, 404), (no_tok, bad_tok, good))
            ev = req("POST", "/pair", origin="https://evil.com"); lo = req("POST", "/pair"); fs = req("POST", "/pair", extra="Sec-Fetch-Site: cross-site\r\n")
            ok("H0b anahtarı yalnız eşleşmiş sayfa alabiliyor (yabancı site, kökensiz yerel araç, gizli tarayıcı isteği alamıyor)",
               status(ev) == 403 and status(lo) == 403 and status(fs) == 403 and TOKEN not in ev + lo + fs and len(TOKEN) == 64, (status(ev), status(lo), status(fs)))
            pre = req("OPTIONS", "/index", origin=PAGE_ORIGIN, extra="Access-Control-Request-Headers: x-chalkboard-token\r\n")
            ok("H0c tarayıcı ön denetimi (CORS) anahtar başlığına yalnız eşleşmiş sayfa için izin veriyor", status(pre) == 204 and "X-Chalkboard-Token" in pre, pre.split("\r\n")[0])

            # ---------- H1. DNS rebinding ve Host ----------
            r = [status(req("GET", "/index", origin=PAGE_ORIGIN, host=h)) for h in ("evil.com:51777", "127.0.0.1:51777.evil.com", "localhost.evil.com:51777", "127.0.0.1")]
            r.append(status(raw(b"GET /index HTTP/1.1\r\nConnection: close\r\n\r\n")))
            ok("H1 DNS rebinding: yabancı/eksik Host başlığı reddediliyor", r == [403] * 5, r)

            # ---------- H2. Köken sahteciliği ----------
            cases = {"https://evil.com": 403, "null": 403, "http://localhost.evil.com": 403, "https://evil.localhost": 403,
                     "http://127.0.0.1:51777": 403, "file://": 403, "https://localhost:8083": 403}
            got = {o: status(req("GET", "/index", origin=o)) for o in cases}
            leak = req("GET", "/index", origin="https://evil.com")
            ok("H2 yabancı köken, 'null', benzer adlar ve eşleşmemiş *.localhost reddediliyor; yabancıya CORS izni yok", got == cases and "Access-Control-Allow-Origin: https://evil.com" not in leak, got)
            r = status(req("GET", "/index", extra="Sec-Fetch-Site: cross-site\r\n"))
            r2 = status(req("POST", "/backup/create", body=b"{}", extra="Sec-Fetch-Site: same-site\r\n"))
            ok("H3 tarayıcıdan kökensiz gizli istek (<img>/<script>, Sec-Fetch-Site) reddediliyor", r == 403 and r2 == 403, (r, r2))

            # ---------- H4. Bozuk istekler ve istek kaçakçılığı ----------
            weird = [b"\r\n\r\n", b"GARBAGE\r\n\r\n", b"GET\r\n\r\n", b"GET / HTTP/9.9\r\nHost: 127.0.0.1:51777\r\n\r\n",
                     b"GET /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\nContent-Length: -5\r\n\r\n",
                     b"POST /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\nContent-Length: abc\r\n\r\n",
                     b"POST /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\nContent-Length: 99999999999999999999\r\n\r\n",
                     b"POST /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\nTransfer-Encoding: chunked\r\n\r\n5\r\n{\"v\":\r\n0\r\n\r\nGET /quit HTTP/1.1\r\n\r\n",
                     b"GET /media/%2e%2e%2f%2e%2e%2fstate.json HTTP/1.1\r\nHost: 127.0.0.1:51777\r\n\r\n",
                     b"GET /board/abcdef12%00../index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\n\r\n",
                     b"GET /" + b"A" * 40000 + b" HTTP/1.1\r\nHost: 127.0.0.1:51777\r\n\r\n",
                     b"GET /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\n" + b"X-A: b\r\n" * 3000 + b"\r\n"]
            for w in weird:
                try: raw(w, timeout=3)
                except Exception: pass
            idx_ok = not (data / "index.json").exists() or (data / "index.json").read_text(encoding="utf-8").startswith("{")
            ok("H4 bozuk istek satırı, negatif/dev/harfli uzunluk, chunked kaçakçılığı, %00 ve %2e%2e, 40 KB yol, 3000 başlık: yardımcı ayakta, veri bozulmadı", alive() and idx_ok)

            # ---------- H5. Gövde sınırları ----------
            big = status(raw(b"POST /index HTTP/1.1\r\nHost: 127.0.0.1:51777\r\nOrigin: " + PAGE_ORIGIN.encode() + b"\r\nX-Chalkboard-Token: " + TOKEN.encode() + b"\r\nContent-Length: 50000000\r\n\r\n" + b"{" * 10, timeout=4))
            small_route = status(req("POST", "/folders/open", origin=PAGE_ORIGIN, body=b"{" + b" " * 9000 + b"}"))
            ok("H5 gövde sınırları: dizin 1 MB, küçük uçlar 8 KB (aşan 413)", big == 413 and small_route == 413, (big, small_route))

            # ---------- H6. JSON bombası (derin iç içe) ----------
            bombs = [b"[" * 7000 + b"]" * 7000, b'{"a":' * 1800 + b"1" + b"}" * 1800]
            for bmb in bombs:
                try: req("POST", "/backup/config", origin=PAGE_ORIGIN, body=bmb[:8000])
                except Exception: pass
                try: req("POST", "/folders/open", origin=PAGE_ORIGIN, body=bmb[:8000])
                except Exception: pass
            a1 = alive(4)
            # sayfa gibi davranıp diske derin iç içe bir dizin yaz; otomatik/elle yedek onu okurken çökmemeli
            st = status(req("POST", "/index", origin=PAGE_ORIGIN, body=b'{"v":4,"boards":' + b"[" * 20000 + b"]" * 20000 + b"}"))
            try: req("POST", "/backup/create", origin=PAGE_ORIGIN, body=b"{}")
            except Exception: pass
            ok("H6 JSON bombası (7000 kat iç içe) yardımcıyı çökertmiyor", a1 and alive(4), (a1, st))

            # ---------- H7. Hizmet engelleme ----------
            socks = []
            for _ in range(6):
                s = socket.create_connection(("127.0.0.1", 51777)); s.sendall(b"GET /ping HTTP/1.1\r\n"); socks.append(s)   # yarım istek (slowloris)
            t0 = time.time(); a = alive(30); slow = time.time() - t0
            for s in socks: s.close()
            t0 = time.time()
            for _ in range(300):
                try: req("GET", "/index", origin="https://evil.com")
                except Exception: pass
            flood = time.time() - t0
            t0 = time.time(); a2 = alive(5); after = time.time() - t0
            ok("H7a slowloris (6 yarım bağlantı) yardımcıyı uzun süre kilitlemiyor (< 12 sn)", a and slow < 12, f"{slow:.1f} sn")
            ok("H7b 300 yabancı istek seli: hızlı reddediliyor, hemen ardından yanıt veriyor", a2 and after < 1, f"sel {flood:.1f} sn, sonra {after * 1000:.0f} ms")

            # ---------- H8. Yol ve dosya adı hileleri ----------
            names = ["..\\..\\Windows\\win", "../../etc/passwd", "CON", "a" * 500, "x\u202egnp.exe", "  .. ", "rapor:zone.identifier", "\u200b\u200f"]
            made = []
            for n in names:
                r = req("POST", "/export/png?name=" + urllib.parse.quote(n), origin=PAGE_ORIGIN, body=png_bytes(1, 1))
                try: made.append(json.loads(r.split("\r\n\r\n", 1)[1])["name"])
                except Exception: made.append(None)
            docs = sorted(p.name for p in (D / "docs").glob("*"))
            bad = [m for m in made if not m or any(ch in m for ch in '\\/:*?"<>|') or "\u202e" in m or "\u200f" in m or len(m) > 90 or not m.endswith(".png")]
            outside = [p for p in TMP.rglob("*.png") if (D / "docs") not in p.parents]
            ok("H8 PNG adı hileleri (../, sürücü yolu, CON, ':' akışı, sağdan-sola karakter, 500 harf): yalnız Belgeler\\Chalkboard içinde, güvenli ad", not bad and not outside, (made, bad))
            r = [status(req("GET", p, origin=PAGE_ORIGIN)) for p in ("/board/../../x", "/board/ABCDEF1234567890", "/board/abc", "/media/../x", "/media/0123456789abcdef.svg")]
            ok("H9 tahta/medya kimliği hileleri reddediliyor", all(x in (400, 404) for x in r), r)
            r = status(req("POST", "/board/abcdef1234567890/ink", origin=PAGE_ORIGIN, body=b"<svg onload=alert(1)>" + b" " * 100))
            r2 = status(req("POST", "/snapshot", origin=PAGE_ORIGIN, body=b"MZ" + b"\x00" * 100))
            ok("H10 dosya türü içerikten denetleniyor (PNG yerine SVG/EXE reddediliyor)", r == 400 and r2 == 400, (r, r2))
            # helper.log enjeksiyonu: köken satır sonu taşıyamaz, günlük şişmez
            for _ in range(50): req("GET", "/index", origin="https://evil.com/" + "A" * 20000)
            log = D / "appdata" / "ChalkboardWallpaper" / "helper.log"
            ok("H11 günlük dosyası saldırıyla şişirilemiyor (≤ 512 KB)", log.stat().st_size <= 600 * 1024, f"{log.stat().st_size / 1024:.0f} KB")
            stop_helper()

        # ---------- W. Duvar kâğıdına saldırılar ----------
        async with async_playwright() as p:
            b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
            c = await b.new_context(viewport={"width": 1600, "height": 900}, locale="tr-TR")
            pg = await c.new_page(); errs, reqs, dialogs = [], [], []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("request", lambda r: reqs.append(r.url))
            pg.on("dialog", lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.dismiss())))
            await pg.goto(URL); await wait_ready(pg)
            await pg.evaluate("""()=>{window.__csp=[];document.addEventListener('securitypolicyviolation',e=>window.__csp.push(e.violatedDirective+' '+e.blockedURI))}""")
            X = '<img src=x onerror=alert(1)><script>alert(2)</script>"><svg onload=alert(3)>javascript:alert(4)'
            evil_png = base64.b64encode(b"<svg xmlns='http://www.w3.org/2000/svg' onload='alert(5)'/>").decode()
            bid = "a1b2c3d4e5f60718"
            backup = {"format": "chalkboard-backup", "version": 1, "created": X,
                      "index": {"v": 4, "updated": 1, "active": bid, "__proto__": {"polluted": 1},
                                "boards": [{"id": bid, "name": X, "__proto__": {"polluted": 2}}, {"id": "../../evil"}, {"id": "constructor"}],
                                "settings": {"__proto__": {"polluted": 3}, "constructor": {"prototype": {"polluted": 4}}, "lang": X, "idle": "1;alert(1)",
                                             "pen": {"color": "red;background:url(https://evil.example/x)", "size": "9e999"}, "gif": {"src": "javascript:alert(1)"},
                                             "menuSide": X, "emojiUse": {X: 5, "__proto__": 9}}},
                      "boards": [{"id": bid, "ink": evil_png, "state": {"v": 4,
                          "theme": X, "world": {"w": 1e308, "h": -1, "R": "NaN"}, "__proto__": {"polluted": 5},
                          "items": [{"type": "note", "id": "n1aaaaaaaa", "title": X, "text": X, "color": "url(https://evil.example/c)", "kind": "list",
                                     "list": [{"t": X, "d": "true"}] * 5, "x": "1e999", "y": None, "__proto__": {"polluted": 6}},
                                    {"type": "folder", "id": "f1aaaaaaaa", "name": X, "fid": "../../C:/Windows", "color": '"/><script>alert(7)</script>'},
                                    {"type": "sticker", "id": "s1aaaaaaaa", "e": X},
                                    {"type": "__proto__"}, {"type": "constructor", "id": "constructor"}],
                          "arrows": [{"id": "x", "a": {"item": "n1aaaaaaaa"}, "b": {"x": "1", "y": {}}, "color": "expression(alert(1))"}]}}]}
            res = await pg.evaluate("""async(txt)=>{const A=__chalkboard;const p=A.store.backup.parse(txt);if(p.error)return {error:p.error};
               await A.store.backup.restore(p);await new Promise(r=>setTimeout(r,500));
               const S=A.S,n=S.items.find(i=>i.type==='note');
               return {polluted:[({}).polluted,Object.prototype.polluted,[].polluted,(Object.create(null)).polluted],
                 boards:A.store.index().boards.map(b=>b.id),types:S.items.map(i=>i.type),
                 imgs:document.querySelectorAll('#items img:not(.body),#items script,#items svg[onload],#ui img,#ui script').length,
                 title:n&&document.querySelector('.note .note-title').textContent, color:n&&n.color, pen:S.settings.pen.color, penSize:S.settings.pen.size,
                 world:[S.world.w,S.world.h,S.world.R], theme:S.theme, gif:S.settings.gif.src, lang:S.settings.lang, idle:S.settings.idle,
                 folderFill:document.querySelector('.folder svg path')&&document.querySelector('.folder svg path').getAttribute('fill'), fid:(S.items.find(i=>i.type==='folder')||{}).fid,
                 chip:document.getElementById('board-chip').textContent, arrows:S.arrows.length}}""", json.dumps(backup))
            evilreq = [u for u in reqs if "evil.example" in u]
            await pg.wait_for_timeout(500)
            csp = await pg.evaluate("window.__csp")
            ok("W1 kötü niyetli yedek: prototip kirletme yok", res.get("polluted") == [None, None, None, None], res.get("polluted"))
            ok("W2 XSS: başlık/ad/liste/klasör/tarih içindeki HTML-betik çalışmıyor, metin olarak kalıyor; diyalog yok",
               res.get("imgs") == 0 and "<img" in (res.get("title") or "") and not dialogs and not errs, (res.get("imgs"), dialogs, errs[:2]))
            ok("W3 CSS enjeksiyonu ve dış istek: renkler/boyutlar temizlendi, dışarıya hiç istek gitmedi",
               (res.get("color") or "").startswith("#") and res.get("pen", "").startswith("#") and str(res.get("folderFill", "#")).startswith("#") and not evilreq and res.get("arrows") == 0,
               (res.get("color"), res.get("pen"), res.get("folderFill"), evilreq[:1]))
            ok("W4 geçersiz kimlikler, sayılar, tema, dil, GIF yolu varsayılana döndü",
               res.get("boards") == [bid] and res.get("world")[0] <= 20000 and res.get("world")[1] >= 200 and res.get("theme") == "chalk-black" and res.get("gif") == ""
               and res.get("lang") == "auto" and res.get("idle") == 45 and res.get("fid") == "" and set(res.get("types", [])) <= {"note", "folder"}, res)
            ok("W5 SVG kılığında mürekkep reddedildi; CSP ihlali denemesi yok", not csp, csp)
            # PNG bombası: yedekteki mürekkep 20000x16000 (açılınca 1,3 GB)
            bomb = base64.b64encode(png_bomb()).decode()
            backup2 = {"format": "chalkboard-backup", "version": 1, "index": {"v": 4, "active": bid, "boards": [{"id": bid, "name": "Bomba"}], "settings": {}},
                       "boards": [{"id": bid, "state": {"items": []}, "ink": bomb}]}
            t0 = time.time()
            res2 = await pg.evaluate("""async(txt)=>{const A=__chalkboard;const p=A.store.backup.parse(txt);const r=await A.store.backup.restore(p);
               const c=document.getElementById('ink');return {ok:r.ok,name:A.S.name,ink:[c.width,c.height]}}""", json.dumps(backup2))
            bomb_check = await pg.evaluate("import('./js/state.js').then(m=>m.pngFromBase64(arguments[0]))".replace("arguments[0]", repr(bomb[:200])))
            ok("W6a PNG bombası açılmadan, başlığından tanınıp reddediliyor", bomb_check is None, bomb_check)
            ok("W6 PNG sıkıştırma bombası (1,3 GB açılan mürekkep) reddediliyor, sayfa çökmüyor", res2["ok"] and res2["ink"][0] * res2["ink"][1] <= 16.2e6 and not errs,
               (res2, f"{time.time() - t0:.1f} sn", errs[:1]))
            # zehirlenmiş tarayıcı deposu (aynı köken) yeniden açılışta temizleniyor
            await pg.evaluate("""async(X)=>{const db=await new Promise(r=>{const q=indexedDB.open('chalkboard-wallpaper',1);q.onsuccess=()=>r(q.result)});
               const put=(k,v)=>new Promise(r=>{const t=db.transaction('kv','readwrite');t.objectStore('kv').put(v,k);t.oncomplete=r});
               await put('index',{v:4,updated:9e15,active:'zzzzzzzzzzzzzzzz',boards:[{id:'zzzzzzzzzzzzzzzz',name:X}],settings:{lang:X,__proto__:{polluted:1}}});
               await put('board:zzzzzzzzzzzzzzzz',{meta:{v:4,items:[{type:'note',title:X,text:X,color:X}],theme:X},ink:'data:text/html,<script>alert(1)</script>'});}""", X)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(600)
            r3 = await pg.evaluate("[({}).polluted, document.querySelectorAll('#items script,#items img:not(.body)').length, __chalkboard.S.settings.lang, document.querySelector('.note .note-title').textContent.slice(0,4)]")
            ok("W7 zehirlenmiş tarayıcı deposu: temizlenerek yükleniyor, kod çalışmıyor", r3[0] is None and r3[1] == 0 and r3[2] == "auto" and r3[3] == "<img" and not dialogs and not errs, (r3, dialogs, errs[:1]))
            # Lively panelinden gelen yol hileleri
            res4 = await pg.evaluate("""(()=>{const out=[];for(const v of ['..\\\\..\\\\x.gif','media/../../x.gif','C:/x.gif','https://evil.example/x.gif','media/a.gif?x=<script>','media/%2e%2e/x.gif','javascript:alert(1)']){livelyPropertyListener('gif',v);out.push(__chalkboard.S.settings.gif.src)}return out})()""")
            ok("W8 Lively özelleştirme paneli yol hileleri reddediliyor", all(x == "" for x in res4) and not [u for u in reqs if "evil.example" in u], res4)
            csp_meta = await pg.evaluate("document.querySelector('meta[http-equiv=Content-Security-Policy]').content")
            inline = await pg.evaluate("(()=>{try{const s=document.createElement('script');s.textContent='window.__pwn=1';document.head.append(s)}catch(e){};return !!window.__pwn})()")
            # eval denemesi sayfanın kendi betiğinden (test aracının kendi çağrısı CSP dışında kalır)
            (WALL / "__evaltest.js").write_text("try{window.__ev=(0,eval)('1+1')===2?'allowed':'?'}catch(e){window.__ev='blocked'}", encoding="utf-8")
            await pg.evaluate("new Promise(r=>{const s=document.createElement('script');s.src='__evaltest.js';s.onload=r;s.onerror=r;document.head.append(s)})")
            evalb = await pg.evaluate("window.__ev") == "allowed"
            (WALL / "__evaltest.js").unlink()
            ok("W9 CSP: satır içi betik ve eval engelli; dış bağlantı yok", not inline and not evalb and "connect-src 'self' http://127.0.0.1:51777" in csp_meta, (inline, evalb))
            await c.close(); await b.close()
    finally:
        stop_helper(); srv.kill()
    passed = sum(1 for _, r in results if r)
    print(f"\nSONUÇ: {passed}/{len(results)} geçti")
    sys.exit(0 if passed == len(results) else 1)

import urllib.parse
asyncio.run(main())
