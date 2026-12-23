"""Chalkboard Wallpaper 4.2 — yeni özelliklerin testleri (Windows gerekmez).

Biçimli notlar, bağlantılar, tahtalarda arama, kement, zemine uyan renkler, tebeşir çerçeveler,
canlı masaüstü alanı, kısayollar, resimler, saat ve takvim; yardımcı programın yeni uçları ve güvenliği.
Çalıştırma:  python tests/feature_tests.py   (CHROME=/yol/chrome, PWSH=/yol/pwsh isteğe bağlı)
"""
import asyncio, base64, io, json, os, pathlib, shutil, subprocess, sys, tempfile, time, urllib.request
from playwright.async_api import async_playwright
from PIL import Image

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
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-feat-"))
PORT = 8086
PAGE = f"http://localhost:{PORT}"
results, CSP, ERRORS = [], [], []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" else ""), flush=True)

# ---------------- Yardımcı program ----------------
DESK = TMP / "Masaustu"
helper_proc = None
def start_helper(fresh=True):
    global helper_proc
    stop_helper()
    app = TMP / "appdata"
    if fresh and app.exists(): shutil.rmtree(app)
    env = dict(os.environ, LOCALAPPDATA=str(app), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(TMP / "Belgeler"),
               CHALKBOARD_TEST_LANG="tr", CHALKBOARD_TEST_FAKE_DPAPI="1", CHALKBOARD_TEST_DESKTOP=str(DESK),
               CHALKBOARD_TEST_ICON=str(TMP / "icon.png"), CHALKBOARD_TEST_PICK_FILE=str(DESK / "rapor.txt"),
               CHALKBOARD_TEST_PICK_IMAGE=str(TMP / "foto.jpg"), CHALKBOARD_TEST_PICK_FOLDER=str(DESK / "Projeler"))
    helper_proc = subprocess.Popen(helper_cmd(), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(80):
        try: urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=1); return
        except Exception: time.sleep(0.25)
    raise RuntimeError("yardımcı başlamadı")
def stop_helper():
    global helper_proc
    try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:51777/quit", data=b"{}", method="POST"), timeout=2)
    except Exception: pass
    if helper_proc:
        try: helper_proc.wait(5)
        except Exception: helper_proc.kill()
        helper_proc = None
    time.sleep(0.3)
def log(): p = TMP / "appdata" / "ChalkboardWallpaper" / "helper.log"; return p.read_text(encoding="utf-8") if p.exists() else ""
def req(path, data=None, origin=PAGE, token=None, method=None):
    r = urllib.request.Request("http://127.0.0.1:51777" + path, data=data, method=method or ("POST" if data is not None else "GET"))
    if origin: r.add_header("Origin", origin)
    if token: r.add_header("X-Chalkboard-Token", token)
    try:
        with urllib.request.urlopen(r, timeout=20) as f: return f.status, f.headers.get("content-type", ""), f.read()
    except urllib.error.HTTPError as e: return e.code, "", e.read()
    except Exception: return 0, "", b""
def token():
    st, _, b = req("/pair", b"")
    return json.loads(b).get("token", "") if st == 200 else ""

# ---------------- Sayfa ----------------
async def ready(pg, helper=False):
    for _ in range(150):
        if await pg.evaluate("!!(window.__chalkboard && __chalkboard.S && __chalkboard.S.items)"): break
        await pg.wait_for_timeout(100)
    if helper:
        for _ in range(100):
            if await pg.evaluate("__chalkboard.helper.ok && __chalkboard.helper.synced"): break
            await pg.wait_for_timeout(100)
async def S(pg, expr): return await pg.evaluate(f"(()=>{{const A=__chalkboard,S=A.S;return {expr}}})()")
async def open_tool(pg, tool):
    if await pg.locator("#panel").is_hidden(): await pg.click("#fab")
    cls = await pg.locator(f'#tools [data-tool="{tool}"]').get_attribute("class") or ""
    if "on" not in cls.split(): await pg.click(f'#tools [data-tool="{tool}"]')
async def add(pg, cls):
    await open_tool(pg, "add"); await pg.click(".add-item." + cls); await pg.wait_for_timeout(450)
async def drag(pg, pts, steps=1):
    m = pg.mouse; await m.move(*pts[0]); await m.down()
    for p in pts[1:]: await m.move(*p, steps=steps)
    await m.up()
INK = """([x0,y0,x1,y1])=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;
 const d=c.getContext('2d').getImageData(x0*R,y0*R,Math.max(1,(x1-x0)*R),Math.max(1,(y1-y0)*R)).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i];return s}"""
RGB = """([x0,y0,x1,y1])=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;
 const d=c.getContext('2d').getImageData(x0*R,y0*R,(x1-x0)*R,(y1-y0)*R).data;let r=0,g=0,b=0,n=0;for(let i=0;i<d.length;i+=4)if(d[i+3]>200){r+=d[i];g+=d[i+1];b+=d[i+2];n++}return n?[r/n,g/n,b/n,n]:null}"""

async def new_page(b, w=1600, h=900):
    ctx = await b.new_context(viewport={"width": w, "height": h}, locale="tr-TR")
    pg = await ctx.new_page()
    pg.on("pageerror", lambda e: ERRORS.append(str(e)))
    pg.on("console", lambda m: CSP.append(m.text) if "Content Security Policy" in m.text else None)
    return ctx, pg

async def main():
    DESK.mkdir(parents=True); (DESK / "Projeler").mkdir(); (DESK / "rapor.txt").write_text("x")
    (DESK / "Chrome.lnk").write_bytes(b"L\0\0\0"); (DESK / "desktop.ini").write_text("[x]")
    Image.new("RGBA", (32, 32), (220, 40, 40, 255)).save(TMP / "icon.png")
    Image.new("RGB", (1200, 800), (30, 120, 200)).save(TMP / "foto.jpg", quality=90)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=WALL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    try:
        # ===================== 1. Yardımcı programın yeni uçları =====================
        start_helper()
        tok = token()
        st, _, b = req("/desktop", token=tok); j = json.loads(b) if st == 200 else {}
        names = [(i["name"], i["kind"]) for i in j.get("items", [])]
        ok("1.1 masaüstü listeleniyor: klasör önce, kısayol uzantısız, desktop.ini gizli", names == [("Projeler", "folder"), ("Chrome", "link"), ("rapor.txt", "file")], names)
        st2, _, b2 = req("/desktop?rev=" + j.get("rev", ""), token=tok)
        ok("1.2 değişiklik yoksa liste yeniden gönderilmiyor (rev)", json.loads(b2).get("same") is True, b2[:60])
        ok("1.3 anahtarsız ya da yabancı siteden masaüstü okunamıyor", req("/desktop")[0] == 401 and req("/desktop", origin="https://evil.example", token=tok)[0] == 403)
        ids = {i["name"]: i["id"] for i in j.get("items", [])}
        st, _, _ = req("/desktop/open", json.dumps({"id": ids.get("Chrome", "")}).encode(), token=tok)
        bad = [req("/desktop/open", json.dumps({"id": x}).encode(), token=tok)[0] for x in ["0" * 16, "../../x", "C:\\\\Windows\\\\notepad.exe", 5]]
        ok("1.4 yalnız masaüstündeki bir dosya açılır (Dosya Gezgini ile); bilinmeyen kimlik/yol reddedilir", st == 200 and "Chrome.lnk" in log() and bad == [404, 400, 400, 400], bad)
        st, ct, ic = req("/desktop/icon/" + ids.get("rapor.txt", ""), token=tok)
        ok("1.5 masaüstü simgesi PNG olarak geliyor; bilinmeyen simge 404", st == 200 and ct == "image/png" and ic[:4] == b"\x89PNG" and req("/desktop/icon/" + "a" * 16, token=tok)[0] == 404)
        st, _, b = req("/shortcut/pick", b"{}", token=tok); sc = json.loads(b)
        so = req("/shortcut/open", json.dumps({"id": sc.get("id")}).encode(), token=tok)[0]
        st_f, _, bf = req("/folders/pick", b"{}", token=tok); fid = json.loads(bf).get("id", "")
        ok("1.6 seçilen dosya kısayolu açılıyor; klasör kaydı kısayol diye açılamıyor", sc.get("kind") == "file" and sc.get("ext") == "txt" and so == 200
           and req("/shortcut/open", json.dumps({"id": fid}).encode(), token=tok)[0] == 404, (sc, so))
        good = req("/link/open", json.dumps({"url": "https://example.com/yol?a=1&b=2"}).encode(), token=tok)[0]
        bads = [req("/link/open", json.dumps({"url": u}).encode(), token=tok)[0] for u in
                ["javascript:alert(1)", "file:///C:/Windows/System32/calc.exe", "https://a:b@x.com/", 'https://x.com/" calc', "ms-settings:", "\\\\server\\share", "http://x.com/" + "a" * 8000]]
        ok("1.7 bağlantı yalnız http/https ise açılıyor (javascript:, file:, şifreli, tırnaklı, UNC reddedilir)", good == 200 and all(x == 400 for x in bads) and "TEST açılacaktı: https://example.com/yol" in log(), bads)
        jpg = (TMP / "foto.jpg").read_bytes()
        st, ct, pb = req("/image/pick", b"{}", token=tok)
        ok("1.8 resim seçici dosyanın baytlarını veriyor", st == 200 and ct == "image/jpeg" and pb == jpg, (st, ct))
        put = req("/image/0123456789abcdef", jpg, token=tok)[0]
        disk = next((TMP / "appdata").rglob("0123456789abcdef.jpg"), None)
        got = req("/image/0123456789abcdef", token=tok)[2]
        ok("1.9 resim diskte şifreli saklanıyor ve geri okunuyor", put == 200 and disk and disk.read_bytes()[:6] == b"CBENC1" and got == jpg)
        ok("1.10 resim yerine HTML/SVG yazılamıyor; yol oyunları reddedilir",
           req("/image/0123456789abcdef", b"<svg onload=alert(1)>aaaaaaaa", token=tok)[0] == 400
           and req("/image/..%2F..%2Fx", token=tok)[0] in (400, 404) and req("/image/0123456789ABCDEF", token=tok)[0] in (400, 404))
        big = req("/image/fedcba9876543210", b"\xff\xd8\xff" + b"0" * (13 * 1024 * 1024), token=tok)[0]
        ok("1.11 12 MB'tan büyük resim yükleme okunmadan reddediliyor; yardımcı çalışmaya devam ediyor", big in (413, 0) and req("/ping")[0] == 200
           and not list((TMP / "appdata").rglob("fedcba9876543210.*")), big)
        stop_helper()

        async with async_playwright() as p:
            b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
            # ===================== 2. Biçimli notlar ve bağlantılar =====================
            start_helper()
            ctx, pg = await new_page(b)
            await pg.goto(PAGE + "/index.html"); await ready(pg, True)
            await open_tool(pg, "note"); await pg.click("#fab")
            await pg.mouse.click(1250, 620); await pg.wait_for_timeout(250)
            await pg.keyboard.type("Plan", delay=30); await pg.keyboard.press("Enter")
            await pg.keyboard.type("Bugün önemli iş var", delay=30); await pg.keyboard.press("Enter")
            await pg.keyboard.type("- süt", delay=30); await pg.keyboard.press("Enter"); await pg.keyboard.type("ekmek", delay=30)
            await pg.keyboard.press("Enter"); await pg.wait_for_timeout(90); await pg.keyboard.press("Enter"); await pg.keyboard.type("# Hafta", delay=30)
            await pg.keyboard.press("Enter"); await pg.keyboard.type("bak: example.com ve https://chalk.example/x.", delay=30)
            # "önemli" kelimesini seç: kalın + vurgu (çubuktan), sonra Ctrl+I
            await pg.evaluate("""()=>{const f=[...document.querySelectorAll('.note .note-text')].pop(),t=f.querySelector('.blk').firstChild.firstChild,
                r=document.createRange();r.setStart(t,6);r.setEnd(t,12);getSelection().removeAllRanges();getSelection().addRange(r)}""")
            await pg.click("#fmtbar .fb-b"); await pg.click("#fmtbar .fb-m"); await pg.keyboard.press("Control+i")
            n = await S(pg, "S.items.filter(i=>i.type==='note').pop()")
            r = n.get("rich") or []
            ok("2.1 kalın + vurgu + italik (çubuk ve Ctrl+I) seçili kelimeye uygulanıyor", r and r[0]["r"][1] == {"x": "önemli", "f": 11}, r[:1])
            ok("2.2 '- ' madde, '# ' başlık oluyor; boş maddede Enter listeyi bitiriyor", [x["k"] for x in r] == ["p", "li", "li", "h", "p"], [x["k"] for x in r])
            ok("2.3 düz metin karşılığı (arama ve eski sürümler için) tutuluyor", n["text"].split("\n")[:3] == ["Bugün önemli iş var", "• süt", "• ekmek"], n["text"][:60])
            ok("2.4 tarayıcının kendi biçim etiketleri (b, i, font) nota girmiyor", await pg.evaluate("[...document.querySelectorAll('.note .note-text')].pop().querySelectorAll('b,i,strong,em,font,[style]').length") == 0)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
            links = await pg.evaluate("[...document.querySelectorAll('.note .lnk')].map(e=>[e.textContent,e.dataset.url])")
            ok("2.5 düzenleme bitince bağlantılar tıklanabilir (sondaki nokta hariç)", ["https://chalk.example/x", "https://chalk.example/x"] in links and len(links) == 1, links)
            await pg.locator(".note .lnk").last.click(); await pg.wait_for_timeout(200)
            ctxt = await pg.locator("#ctx").inner_text()
            await pg.click("#ctx button.primary"); await pg.wait_for_timeout(500)
            ok("2.6 bağlantı önce soruluyor, onaylanınca tarayıcıda açılıyor (yardımcı)", "https://chalk.example/x" in ctxt and "TEST açılacaktı: https://chalk.example/x" in log(), ctxt[:80])
            # yapıştırılan HTML düz metin olarak girer
            await pg.locator(".note .note-text").last.click(); await pg.wait_for_timeout(150)
            await pg.evaluate("""()=>{const f=document.activeElement,dt=new DataTransfer();dt.setData('text/html','<img src=x onerror=alert(1)><b>kalın</b>');dt.setData('text/plain','<img src=x onerror=alert(1)>');
                f.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}))}""")
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(900)   # düzenleme bitince not yeniden çizilir; bitmesini bekle
            html = await pg.evaluate("[...document.querySelectorAll('.note .note-text')].pop().innerHTML")
            ok("2.7 yapıştırılan HTML çalışmıyor, yalnız düz metin olarak giriyor", "<img" not in html and "&lt;img" in html)
            # kötü niyetli biçim verisi temizleniyor
            cleaned = await pg.evaluate("""import('./js/state.js').then(m=>m.sanitizeBoard({v:4,id:'abcdef0123456789',items:[{id:'n1aaaaaa',type:'note',text:'x',
                rich:[{k:'<script>',r:[{x:'a'.repeat(9000),f:999},{x:5},{x:'<img onerror=1>',f:-1}]},...Array(500).fill({k:'li',r:[{x:'y'}]})]}],arrows:[]},1600,900,1).items[0].rich)""")
            total = sum(len(x["x"]) for blk in cleaned for x in blk["r"])
            ok("2.8 kötü niyetli biçim verisi (dev metin, geçersiz bayrak, 500 satır) sınırlanıp temizleniyor",
               len(cleaned) <= 200 and total <= 4000 and all(blk["k"] in ("p", "h", "li") for blk in cleaned) and all(0 <= x.get("f", 0) <= 15 for blk in cleaned for x in blk["r"]), (len(cleaned), total))
            # yazı boyutu
            nb = pg.locator(".note").last.locator(".note-title")
            bx = await nb.bounding_box(); await pg.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2)   # not rastgele eğik: köşeye basınca kenar tutamacına denk gelebiliyordu
            await pg.mouse.down(); await pg.wait_for_selector("#ctx:not([hidden]) .seg", timeout=5000); await pg.mouse.up()
            fs0 = await pg.evaluate("parseFloat(getComputedStyle([...document.querySelectorAll('.note .note-text')].pop()).fontSize)")
            await pg.click("#ctx .seg >> nth=1 >> button >> nth=2"); await pg.wait_for_timeout(200)
            fs1 = await pg.evaluate("parseFloat(getComputedStyle([...document.querySelectorAll('.note .note-text')].pop()).fontSize)")
            ok("2.9 notun yazı boyutu büyütülebiliyor", fs1 > fs0 * 1.2 and await S(pg, "S.items.filter(i=>i.type==='note').pop().fs") == "l", (fs0, fs1))
            await pg.keyboard.press("Escape")
            await pg.evaluate("__chalkboard.store.flush()"); await pg.wait_for_timeout(500)
            await pg.reload(); await ready(pg, True); await pg.wait_for_timeout(300)
            r2 = await S(pg, "S.items.filter(i=>i.type==='note').pop().rich")
            ok("2.10 biçimler yeniden açılışta korunuyor", r2 == r or (r2 and r2[0]["r"][1] == {"x": "önemli", "f": 11}), (r2 or [])[:1])

            # ===================== 3. Zemine uyan renkler =====================
            await open_tool(pg, "chalk")
            await S(pg, "(S.settings.chalk.color='#f5f2ea', S.settings.chalk.size=14)")
            await drag(pg, [(300, 760), (700, 760)], steps=20); await pg.keyboard.press("Escape")
            c0 = await pg.evaluate(RGB, [300, 745, 700, 775])
            await open_tool(pg, "settings"); await pg.click(".theme.t-grid"); await pg.wait_for_timeout(700)
            c1 = await pg.evaluate(RGB, [300, 745, 700, 775])
            ok("3.1 açık zemine geçince beyaz tebeşir koyulaşıyor (okunur kalıyor)", c0 and c1 and sum(c0[:3]) / 3 > 200 and sum(c1[:3]) / 3 < 90, (c0, c1))
            await pg.click("#undo"); await pg.wait_for_timeout(700)
            c2 = await pg.evaluate(RGB, [300, 745, 700, 775])
            ok("3.2 tek 'Geri al' hem zemini hem renkleri eski hâline getiriyor", await S(pg, "S.theme") == "chalk-black" and c2 and sum(c2[:3]) / 3 > 200, c2)
            await pg.keyboard.press("Escape")

            # ===================== 4. Kement =====================
            await open_tool(pg, "pen")
            await drag(pg, [(900, 780), (1100, 790)], steps=15)
            await open_tool(pg, "select")
            await drag(pg, [(880, 750), (1130, 750), (1130, 820), (880, 820), (880, 752)], steps=6)
            await pg.wait_for_timeout(200)
            sel_on = await pg.locator("#selbar").is_visible()
            before_old = await pg.evaluate(INK, [880, 760, 1130, 810])
            await drag(pg, [(1000, 785), (1000, 600)], steps=10); await pg.wait_for_timeout(300)
            old, new = await pg.evaluate(INK, [880, 760, 1130, 810]), await pg.evaluate(INK, [880, 575, 1130, 625])
            ok("4.1 kementle seçilen çizim sürüklenip taşınıyor", sel_on and before_old > 0 and old < before_old * 0.05 and new > before_old * 0.8, (before_old, old, new))
            await pg.click("#undo"); await pg.wait_for_timeout(500)
            ok("4.2 taşıma tek adımda geri alınıyor", await pg.evaluate(INK, [880, 760, 1130, 810]) > before_old * 0.9)
            await open_tool(pg, "select")
            n_before = await S(pg, "S.items.length")
            await drag(pg, [(1180, 560), (1560, 560), (1560, 890), (1180, 890), (1180, 562)], steps=6); await pg.wait_for_timeout(200)
            await pg.click("#selbar button:has-text('Kopyala')"); await pg.wait_for_timeout(300)
            n_copy = await S(pg, "S.items.length")
            await pg.click("#selbar button.del"); await pg.wait_for_timeout(300)
            ok("4.3 kopyala öğeyi çoğaltıyor, sil seçileni kaldırıyor", n_copy == n_before + 1 and await S(pg, "S.items.length") == n_before, (n_before, n_copy))
            await pg.click("#undo"); await pg.wait_for_timeout(300)
            ok("4.4 seçimi silmek geri alınabiliyor", await S(pg, "S.items.length") == n_before + 1)
            await pg.keyboard.press("Escape")

            # ===================== 5. Çerçeve (grup) =====================
            await add(pg, "add-group"); await pg.keyboard.type("Yazılım", delay=30); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(200)
            await S(pg, "(()=>{const g=S.items.find(i=>i.type==='group');g.x=200;g.y=180;g.w=420;g.h=300;A.items.rerender(g);A.items.place(g);"
                        "const n=S.items.find(i=>i.type==='note');n.x=300;n.y=280;A.items.place(n);A.touch()})()")
            await pg.wait_for_timeout(300)
            st0 = await S(pg, "[S.items.find(i=>i.type==='note').x, S.items.find(i=>i.type==='group').title]")
            hb = await pg.locator(".item.group .g-head").bounding_box()
            await drag(pg, [(hb["x"] + 15, hb["y"] + 20), (hb["x"] + 215, hb["y"] + 20)], steps=10); await pg.wait_for_timeout(300)
            st1 = await S(pg, "S.items.find(i=>i.type==='note').x")
            ok("5.1 çerçeve başlığından taşınınca içindeki not da geliyor", st0[1] == "Yazılım" and abs(st1 - st0[0] - 200) < 3, (st0, st1))
            await pg.click(".item.group .g-fold"); await pg.wait_for_timeout(300)
            hidden = await pg.evaluate("[...document.querySelectorAll('.item.in-folded')].map(e=>e.className)")
            ok("5.2 katlanınca içindekiler gizleniyor", any("note" in c for c in hidden), hidden)
            await pg.click("#fab"); await pg.click("#search"); await pg.keyboard.type("Yazılım", delay=30); await pg.wait_for_timeout(500)
            sr = await pg.locator(".search-results").inner_text()
            ok("5.3 arama çerçeve başlığını buluyor", "Yazılım" in sr, sr[:60])
            await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
            await pg.click(".item.group .g-fold"); await pg.wait_for_timeout(200)

            # ===================== 6. Canlı masaüstü, kısayol, resim, saat, takvim =====================
            await add(pg, "add-desk"); await pg.wait_for_timeout(1500)
            dn = await pg.evaluate("[...document.querySelectorAll('.d-name')].map(e=>e.textContent)")
            ok("6.1 masaüstü alanı masaüstündeki dosyaları gösteriyor", dn == ["Projeler", "Chrome", "rapor.txt"], dn)
            (DESK / "yeni belge.docx").write_text("y")
            await pg.wait_for_timeout(5500)
            dn2 = await pg.evaluate("[...document.querySelectorAll('.d-name')].map(e=>e.textContent)")
            ok("6.2 masaüstüne yeni kaydedilen dosya birkaç saniyede beliriyor", "yeni belge.docx" in dn2, dn2)
            imgs = await pg.evaluate("[...document.querySelectorAll('.d-ico img')].filter(i=>i.complete&&i.naturalWidth).length")
            ok("6.3 masaüstü simgeleri yardımcıdan yükleniyor", imgs >= 3, imgs)
            await pg.locator(".d-ico", has_text="rapor.txt").click(); await pg.wait_for_timeout(400)
            ok("6.4 simgeye dokununca dosya açılıyor", "rapor.txt" in log().split("Masaüstünden açıldı")[-1] or "Masaüstünden açıldı: rapor.txt" in log())
            await add(pg, "add-shortcut"); await pg.wait_for_timeout(600)
            ok("6.5 dosya/uygulama kısayolu ekleniyor", await S(pg, "S.items.filter(i=>i.type==='shortcut').map(i=>i.name)") == ["rapor.txt"])
            await add(pg, "add-image"); await pg.wait_for_timeout(1500)
            im = await S(pg, "S.items.find(i=>i.type==='image')")
            loaded = await pg.evaluate("(()=>{const i=document.querySelector('.item.image .ph');return i&&i.complete?[i.naturalWidth,i.naturalHeight]:null})()")
            ok("6.6 resim ekleniyor, küçültülüyor (uzun kenar 1600) ve oranı korunuyor", im and loaded == [1200, 800] and abs(im["ar"] - 800 / 1200) < 0.01, (im, loaded))
            await add(pg, "add-clock"); await add(pg, "add-calendar")
            ct = await pg.evaluate("document.querySelector('.c-time').textContent")
            hm = time.strftime("%H:%M")
            day = await pg.evaluate("document.querySelector('.cal-day').textContent")
            ok("6.7 saat şimdiki saati, takvim bugünü gösteriyor", ct in (hm, time.strftime("%H:%M", time.localtime(time.time() - 60))) and day == str(time.localtime().tm_mday), (ct, day))
            # kilit ekranı: saat çizilmez (resim sabit, saat eskir)
            lk = await pg.evaluate("""(()=>{const A=__chalkboard;let n=0;const o=CanvasRenderingContext2D.prototype.fillText;
                CanvasRenderingContext2D.prototype.fillText=function(t,...a){if(String(t)===document.querySelector('.c-time').textContent)n++;return o.call(this,t,...a)};
                A.composite.renderCanvas();const lock=n;n=0;return A.composite.exportPNG().then(()=>{CanvasRenderingContext2D.prototype.fillText=o;return [lock,n]})})()""")
            ok("6.8 kilit ekranında saat yok (eskirdi), PNG dışa aktarmada var", lk == [0, 1], lk)
            # yedek resmi içeriyor ve geri yükleniyor
            await pg.evaluate("__chalkboard.store.flush()"); await pg.wait_for_timeout(3500)
            bk = await pg.evaluate("__chalkboard.store.backup.create()")
            bfile = TMP / "Belgeler" / bk.get("name", "x")
            bj = json.loads(bfile.read_text(encoding="utf-8")) if bfile.exists() else {}
            ok("6.9 yedek dosyası tahtadaki resmi içeriyor", im and im["src"] in bj.get("images", {}), list(bj.get("images", {}))[:2])
            # ===================== 7. Yeniden açılış ve başka tahtada arama =====================
            await pg.reload(); await ready(pg, True); await pg.wait_for_timeout(1200)
            kinds = await S(pg, "S.items.map(i=>i.type).sort().join(',')")
            ok("7.1 yeni öğelerin hepsi yeniden açılışta yerinde", all(k in kinds for k in ["group", "desk", "shortcut", "image", "clock", "calendar"]), kinds)
            ok("7.2 resim yeniden açılışta yardımcıdan/depodan yükleniyor", await pg.evaluate("(()=>{const i=document.querySelector('.item.image .ph');return !!(i&&i.complete&&i.naturalWidth)})()"))
            await pg.evaluate("__chalkboard.store.boards.create('İkinci')"); await pg.wait_for_timeout(500)
            await pg.evaluate("""(()=>{const A=__chalkboard;A.S.items.push({id:'aaaabbbbcccc',type:'note',x:400,y:300,z:2,rot:0,size:'m',color:'#fff27a',title:'Ankara gezisi',text:'bilet al'});A.items.sync();A.touch()})()""")
            await pg.evaluate("__chalkboard.store.boards.switchTo(__chalkboard.store.boards.list()[0].id)"); await pg.wait_for_timeout(700)
            await pg.click("#fab"); await pg.click("#search"); await pg.keyboard.type("ANKARA", delay=30); await pg.wait_for_timeout(700)
            sr = await pg.locator(".search-results").inner_text()
            await pg.click(".sres"); await pg.wait_for_timeout(900)
            ok("7.3 arama diğer tahtadakini buluyor (büyük/küçük harf, Türkçe), tıklayınca o tahtaya geçiyor", "İkinci" in sr and await S(pg, "S.name") == "İkinci", sr[:80])
            # ===================== 9. Kişiselleştirme =====================
            await pg.keyboard.press("Escape")
            await pg.evaluate("__chalkboard.store.boards.switchTo(__chalkboard.store.boards.list()[0].id)"); await pg.wait_for_timeout(1500)
            await S(pg, f"(()=>{{const c=S.items.find(i=>i.type==='clock');c.h12=true;c.ci=1;c.font='plain';A.items.rerender(c)}})()")
            cl = await pg.evaluate("(()=>{const e=document.querySelector('.item.clock'),t=e.querySelector('.c-time'),r=e.querySelector('.c-row');"
                                   "return [t.textContent, (e.querySelector('.c-ap')||{}).textContent, getComputedStyle(e.querySelector('.body')).color, e.classList.contains('plain'), r.offsetHeight < t.offsetHeight*1.5]})()")
            ok("9.1 saat: 12 saat (ÖÖ/ÖS küçük, tek satır), renk ve sade yazı seçilebiliyor", cl[1] in ("ÖÖ", "ÖS") and ":" in cl[0] and cl[2] == "rgb(255, 232, 115)" and cl[3] and cl[4], cl)
            await S(pg, "(()=>{const k=S.items.find(i=>i.type==='calendar');k.hc=1;A.items.rerender(k)})()")
            ok("9.2 takvim şeridinin rengi değiştirilebiliyor", await pg.evaluate("getComputedStyle(document.querySelector('.cal-top')).backgroundColor") == "rgb(47, 111, 208)")
            await S(pg, "(()=>{const d=S.items.find(i=>i.type==='desk');d.dfs='kraft';d.isz='l';d.sort='name';A.items.rerender(d)})()")
            dk = await pg.evaluate("[...document.querySelectorAll('.d-ico')].map(e=>[e.querySelector('.d-name').textContent, !!e.querySelector('.ic.own')])")
            big = await pg.evaluate("document.querySelector('.d-ico').offsetWidth")
            ok("9.3 masaüstü alanı: kendi klasör simgeleri, büyük simge ve ada göre sıralama", [n for n, _ in dk][:2] == ["Chrome", "Projeler"] and dict(dk)["Projeler"] and not dict(dk)["Chrome"] and big == 118, (dk, big))
            await S(pg, "(()=>{const d=S.items.find(i=>i.type==='desk');d.dfs='windows';A.items.rerender(d)})()")
            ok("9.4 istenirse Windows'un kendi klasör simgesi kullanılıyor", not await pg.evaluate("!!document.querySelector('.d-ico .ic.own')"))
            await S(pg, "(()=>{const im=S.items.find(i=>i.type==='image');im.fr='none';A.items.rerender(im)})()")
            ok("9.5 resim çerçevesi seçilebiliyor (çerçevesiz: bant yok)", await pg.evaluate("!!document.querySelector('.item.image.fr-none') && !document.querySelector('.item.image .tape')"))
            bad = await pg.evaluate("""import('./js/state.js').then(m=>m.sanitizeBoard({v:4,id:'abcdef0123456789',arrows:[],items:[
                {id:'c1aaaaaa',type:'clock',ci:99,font:'<x>',h12:'yes'},{id:'k1aaaaaa',type:'calendar',hc:-5},
                {id:'d1aaaaaa',type:'desk',w:400,dfs:'javascript:',sort:'x',isz:'xl'},{id:'f1aaaaaa',type:'folder',st:'evil',color:'red'},
                {id:'i1aaaaaa',type:'image',src:'0123456789abcdef',fr:'<img>'}]},1600,900,1).items)""")
            ok("9.6 geçersiz kişiselleştirme değerleri temizleniyor", bad[0].get("ci") == 5 and "font" not in bad[0] and "h12" not in bad[0] and "hc" not in bad[1]
               and not any(k in bad[2] for k in ("dfs", "sort", "isz")) and "st" not in bad[3] and "fr" not in bad[4], bad)
            # her menü iki dilde: İngilizcede Türkçe, Türkçede İngilizce kalmamış
            leaks = await pg.evaluate("""(async()=>{const A=__chalkboard,TR='çğıöşüÇĞİÖŞÜâ',EN=(await import('./js/i18n-en.js')).EN,envals=new Set(Object.entries(EN).filter(([k,v])=>k!==v).map(([k,v])=>v));
              const own=new Set(['Türkçe']);const mine=()=>{for(const d of document.querySelectorAll('.d-name,.note:not([data-id^="w"]) .note-title,.note .note-text,.note .li-text,.g-title,.label,#board-chip .nm,.bname .nm'))
                for(const l of d.innerText.split('\\n'))own.add(l.trim())};
              const grab=()=>[...document.querySelectorAll('#panel:not([hidden]),#ctx:not([hidden]),#items')].map(e=>e.innerText).join('\\n')+'\\n'+
                [...document.querySelectorAll('[title],[aria-label],[placeholder],[data-ph]')].map(e=>[e.title,e.getAttribute('aria-label'),e.placeholder,e.dataset.ph].join('\\n')).join('\\n');
              const out=[];
              for(const lang of ['en','tr']){A.S.settings.lang=lang;A.applySettings();A.items.renderAll();
                const check=()=>{mine();for(const l of grab().split('\\n').map(x=>x.trim()).filter(Boolean)){if(own.has(l))continue;
                  if(lang==='en'&&[...l].some(c=>TR.includes(c)))out.push(lang+': '+l);if(lang==='tr'&&envals.has(l)&&l.length>2)out.push(lang+': '+l)}};
                for(const t of ['pen','chalk','marker','eraser','shape','note','emoji','arrow','select','add','settings','boards','search','help']){A.S.tool=t;document.querySelector('#panel').hidden=false;A.ui.refresh();
                  const adv=document.querySelector('.adv-toggle');if(adv&&!document.querySelector('.adv.open'))adv.click();check()}
                A.S.tool=null;A.ui.refresh();
                for(const it of A.S.items){const el=A.items.el(it.id);if(!el)continue;A.items.openCtx(el,it);check();A.ui.closeCtx()}}
              A.S.settings.lang='tr';A.applySettings();A.items.renderAll();return [...new Set(out)]})()""")
            ok("9.7 tüm menüler ve öğe ayarları iki dilde de karışmıyor (İngilizcede Türkçe, Türkçede İngilizce yok)", not leaks, leaks[:8])

            # ===================== 11. Notu kenarlardan ve köşelerden boyutlandırma =====================
            await pg.keyboard.press("Escape"); await pg.evaluate("(()=>{const A=__chalkboard;A.ui.selectNone&&A.ui.selectNone(true);document.querySelector('#panel').hidden=true;A.ui.closeCtx()})()")
            await pg.evaluate("""(()=>{const A=__chalkboard;A.S.items.push({id:'rzrzrzrz0001',type:'note',x:700,y:420,z:++A.S.zTop,rot:0,size:'m',color:'#fff27a',title:'Boyut',text:'kenardan çek'});A.items.sync();A.touch()})()""")
            await pg.wait_for_timeout(300)
            async def hbox(d):
                return await pg.evaluate(f"(()=>{{const r=document.querySelector('[data-rz={d}]',null);const el=__chalkboard.items.el('rzrzrzrz0001').querySelector('[data-rz={d}]').getBoundingClientRect();return [el.x+el.width/2,el.y+el.height/2]}})()")
            async def nbox(): return await pg.evaluate("(()=>{const b=__chalkboard.items.el('rzrzrzrz0001').querySelector('.body');const n=__chalkboard.S.items.find(i=>i.id==='rzrzrzrz0001');return [b.offsetWidth,b.offsetHeight,n.x,n.y,n.nw||0,n.nh||0]})()")
            w0 = await nbox()
            x, y = await hbox("e"); await drag(pg, [(x, y), (x + 60, y), (x + 120, y)], steps=4); await pg.wait_for_timeout(150)
            e1 = await nbox()
            x, y = await hbox("w"); await drag(pg, [(x, y), (x - 40, y), (x - 80, y)], steps=4); await pg.wait_for_timeout(150)
            w1 = await nbox()
            x, y = await hbox("s"); await drag(pg, [(x, y), (x, y + 50), (x, y + 100)], steps=4); await pg.wait_for_timeout(150)
            s1 = await nbox()
            x, y = await hbox("n"); await drag(pg, [(x, y), (x, y - 30), (x, y - 60)], steps=4); await pg.wait_for_timeout(150)
            n1 = await nbox()
            sc = await pg.evaluate("__chalkboard.view.s")
            ok("11.1 not sağdan, soldan, alttan ve üstten büyüyor; sol/üst kenarda karşı kenar yerinde kalıyor",
               e1[0] > w0[0] + 80 and w1[0] > e1[0] + 50 and abs((w1[2] + w1[0]) - (e1[2] + e1[0])) <= 2 and s1[1] > w1[1] + 60
               and n1[1] > s1[1] + 35 and abs((n1[3] + n1[1]) - (s1[3] + s1[1])) <= 2, (w0, e1, w1, s1, n1, sc))
            x, y = await hbox("se"); await drag(pg, [(x, y), (x - 400, y - 400), (x - 900, y - 900)], steps=4); await pg.wait_for_timeout(150)
            m1 = await nbox()
            ok("11.2 köşeden küçültülüyor ama en küçük boyutun altına inmiyor (120 x 90)", m1[4] == 120 and m1[5] == 90 and m1[0] >= 120, m1)
            await pg.evaluate("__chalkboard.history.undo()"); await pg.wait_for_timeout(150)
            u1 = await nbox()
            ok("11.3 boyutlandırma tek adımda geri alınıyor", u1[:4] == n1[:4], (u1, n1))
            await pg.wait_for_timeout(1500)
            await pg.reload(); await ready(pg, True); await pg.wait_for_timeout(1200)
            r1 = await nbox()
            ok("11.4 elle verilen boyut kaydediliyor ve yeniden açılışta geri geliyor", r1[:4] == n1[:4], (r1, n1))
            await pg.evaluate("(()=>{const A=__chalkboard,n=A.S.items.find(i=>i.id==='rzrzrzrz0001');A.items.openCtx?0:0})()")
            await pg.mouse.click(*(await hbox("se"))[:1], (await hbox("se"))[1] - 60, button="right"); await pg.wait_for_timeout(250)
            segs = pg.locator("#ctx .seg button", has_text="Küçük")
            await segs.last.click(); await pg.wait_for_timeout(250)
            p1 = await nbox()
            ok("11.5 menüden hazır boyut seçilince elle verilen boyut sıfırlanıyor", p1[4] == 0 and p1[5] == 0 and p1[0] == 160, p1)
            await pg.keyboard.press("Escape")

            # ===================== 12. Gerçek bilgisayarda görülen sorunlar (Aralık 2026 geri bildirimi) =====================
            async def nohelper_page():                     # yardımcıya ulaşamayan sayfa (kullanıcının durumu)
                c2, p2 = await new_page(b); await c2.route("http://127.0.0.1:51777/**", lambda r: r.abort()); return c2, p2
            NOTE = """(()=>{const A=__chalkboard;A.S.items.push({id:'keepkeep0001',type:'note',x:400,y:300,z:++A.S.zTop,rot:0,size:'m',color:'#fff27a',title:'Kalsın',text:'önemli'});A.items.sync();A.touch()})()"""
            INKSUM = "(()=>{const c=document.getElementById('ink');const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i]>0;return s})()"
            BROKEN = {"noidb": "indexedDB.open=()=>{const r={};setTimeout(()=>{r.error=new Error('x');r.onerror&&r.onerror()},0);return r}",
                      "noblob": "(()=>{const p=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v,k){const has=x=>x instanceof Blob||(x&&typeof x==='object'&&Object.values(x).some(y=>y instanceof Blob));if(has(v))throw new DOMException('blob','DataError');return p.call(this,v,k)}})()"}
            res = {}
            for mode, js in BROKEN.items():
                c2, p2 = await nohelper_page(); await p2.add_init_script(js)
                await p2.goto(PAGE + "/index.html"); await ready(p2)
                await p2.evaluate(NOTE)
                await p2.evaluate("(()=>{const A=__chalkboard;A.S.tool='pen';A.ui.refresh()})()")
                await drag(p2, [(200, 600), (350, 630), (500, 650)], steps=5); await p2.wait_for_timeout(1500)
                ink0 = await p2.evaluate(INKSUM)
                await p2.evaluate("__chalkboard.store.boards.create()"); await p2.wait_for_timeout(400)
                first = await p2.evaluate("__chalkboard.store.boards.list()[0].id")
                await p2.evaluate(f"__chalkboard.store.boards.switchTo('{first}')"); await p2.wait_for_timeout(700)
                back = (await S(p2, "S.items.some(i=>i.title==='Kalsın')"), await p2.evaluate(INKSUM))
                toast = await p2.evaluate("document.querySelector('#toast').hidden?'':document.querySelector('#toast').innerText")
                await p2.reload(); await ready(p2); await p2.wait_for_timeout(800)
                res[mode] = (ink0, back, await S(p2, "[S.id==='" + first + "', S.items.some(i=>i.title==='Kalsın')]"), toast)
                await c2.close()
            ok("12.1 tarayıcı deposu hiç çalışmasa da tahtalar arasında gidip gelince not ve çizim kaybolmuyor; kullanıcı uyarılıyor",
               res["noidb"][1] == (True, res["noidb"][0]) and res["noidb"][0] > 100 and "kaydedilemiyor" in res["noidb"][3], res["noidb"])
            ok("12.2 depo Blob yazamıyorsa (Lively) tahta yine kaydediliyor: yeniden açılışta doğru tahta, içeriğiyle geliyor",
               res["noblob"][1] == (True, res["noblob"][0]) and res["noblob"][2] == [True, True] and not res["noblob"][3], res["noblob"])

            c2, p2 = await nohelper_page(); await p2.goto(PAGE + "/index.html"); await ready(p2)
            await p2.evaluate("(()=>{const A=__chalkboard;A.S.items.length=0;A.items.sync();A.S.tool='note';A.ui.refresh()})()")
            await p2.mouse.click(1200, 600); await p2.wait_for_timeout(300)
            kb = p2.keyboard
            await kb.type("Liste", delay=40); await kb.press("Enter"); await p2.wait_for_timeout(100)
            async def enter2():
                await kb.press("Enter"); await kb.press("Enter"); await p2.wait_for_timeout(120)   # Lively her tuşu iki kez gönderiyor
            await kb.type("- süt", delay=40); await enter2(); await kb.type("ekmek", delay=40); await enter2(); await enter2(); await kb.type("son", delay=40)
            BL = "(()=>{const n=__chalkboard.S.items.filter(i=>i.type==='note').pop();return n.rich?n.rich.map(b=>b.k+':'+b.r.map(r=>r.x).join('')):[n.text]})()"
            got = await p2.evaluate(BL)
            ok("12.3 Lively'nin çift gönderdiği Enter tek satır sayılıyor: Enter maddeyi sürdürüyor, boş maddede Enter listeyi bitiriyor, fazladan boşluk yok",
               got == ["li:süt", "li:ekmek", "p:son"], got)
            await kb.press("Enter"); await p2.wait_for_timeout(90); await kb.press("Enter"); await p2.wait_for_timeout(90); await kb.type("x", delay=40)
            await kb.press("Control+a"); await p2.click('#fmtbar [data-k="li"]'); await p2.wait_for_timeout(200)
            got = await p2.evaluate(BL)
            ok("12.4 boş satırlar seçimle birlikte madde yapılmıyor", got == ["li:süt", "li:ekmek", "li:son", "p:", "li:x"], got)
            await kb.press("Escape"); await p2.wait_for_timeout(200)

            # uzun basma menüsü ilk karesinden itibaren doğru yerde
            await p2.evaluate("(()=>{const A=__chalkboard;A.S.tool=null;A.ui.refresh();document.querySelector('#panel').hidden=true})()")
            nb = await p2.evaluate("(()=>{const r=__chalkboard.items.el(__chalkboard.S.items[0].id).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,r.right,r.top]})()")
            await p2.mouse.move(nb[0], nb[1]); await p2.mouse.down(); await p2.wait_for_timeout(700)
            first_frame = await p2.evaluate("(()=>{const r=document.querySelector('#ctx').getBoundingClientRect();return [Math.round(r.x),Math.round(r.y)]})()")
            await p2.wait_for_timeout(300); await p2.mouse.up()
            final = await p2.evaluate("(()=>{const r=document.querySelector('#ctx').getBoundingClientRect();return [Math.round(r.x),Math.round(r.y)]})()")
            ok("12.5 basılı tutunca menü açıldığı anda doğru yerde (köşede belirip zıplamıyor)", abs(first_frame[0] - final[0]) < 20 and abs(first_frame[1] - final[1]) < 20 and final[0] > 100, (first_frame, final, nb))
            await p2.evaluate("__chalkboard.ui.closeCtx()")

            # emoji listesi fareyle sürüklenerek kaydırılıyor, sürükleme emoji eklemiyor
            await p2.click("#fab"); await p2.click('#tools [data-tool="emoji"]'); await p2.wait_for_timeout(200)
            more = p2.locator("#sub .more, #sub button:has-text('Daha fazla')")
            if await more.count(): await more.first.click(); await p2.wait_for_timeout(200)
            sc = await p2.evaluate("""(()=>{let n=document.querySelector('#sub .emojis');while(n&&!(n.scrollHeight>n.clientHeight+2&&/auto|scroll/.test(getComputedStyle(n).overflowY)))n=n.parentElement;
                 if(!n)return null;n.id=n.id||'scrollme';const r=n.getBoundingClientRect();return [n.id,r.x+r.width/2,r.y+r.height-30,n.scrollTop]})()""")
            n0 = await S(p2, "S.items.length")
            if sc:
                await drag(p2, [(sc[1], sc[2]), (sc[1], sc[2] - 40), (sc[1], sc[2] - 160)], steps=6); await p2.wait_for_timeout(200)
                top1 = await p2.evaluate(f"document.getElementById('{sc[0]}').scrollTop")
            ok("12.6 emoji listesi fareyle tutup sürükleyerek kaydırılıyor; sürükleme emoji eklemiyor", sc and top1 > sc[3] + 80 and await S(p2, "S.items.length") == n0, (sc, sc and top1))
            await p2.keyboard.press("Escape"); await p2.evaluate("document.querySelector('#panel').hidden=true")

            # oklar: çerçevenin içindeki notlara, aynı nottan birden fazla, tam kenardan
            await p2.evaluate("""(()=>{const A=__chalkboard;A.S.items.length=0;A.S.arrows.length=0;
              A.S.items.push({id:'grp000000001',type:'group',x:300,y:150,w:900,h:560,title:'Proje',z:1});
              for(const [id,x,y] of [['arrA00000001',380,330],['arrB00000001',820,230],['arrC00000001',820,520]])A.S.items.push({id,type:'note',x,y,z:++A.S.zTop,rot:0,size:'s',color:'#fff27a',title:'',text:id.slice(3,4)});
              A.S.items.push({id:'stk000000001',type:'sticker',x:640,y:430,z:++A.S.zTop,rot:0,size:'m',e:'⭐'});
              A.items.sync();A.arrows.renderAll();A.S.tool='arrow';A.ui.refresh()})()""")
            await p2.wait_for_timeout(300)
            async def centre(i): return await p2.evaluate(f"(()=>{{const r=__chalkboard.items.el('{i}').querySelector('.body').getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")
            a, b_, c_ = await centre("arrA00000001"), await centre("arrB00000001"), await centre("arrC00000001")
            for tgt in (b_, c_):
                await drag(p2, [a, ((a[0] + tgt[0]) / 2, (a[1] + tgt[1]) / 2), tgt], steps=8); await p2.wait_for_timeout(200)
            arrows = await S(p2, "S.arrows.map(x=>[x.a.item,x.b.item])")
            ok("12.7 aynı nottan iki ayrı nota ok çekiliyor; çerçevenin içindeki not çerçeveye değil nota bağlanıyor",
               sorted(arrows) == [["arrA00000001", "arrB00000001"], ["arrA00000001", "arrC00000001"]], arrows)
            edge = await p2.evaluate("""(()=>{const A=__chalkboard;const o=[];for(const ar of A.S.arrows){const g=A.arrows.geometry(ar);const b=A.items.box(A.items.find(ar.a.item));
              const dx=Math.max(b.x-g.pA.x,0,g.pA.x-(b.x+b.w)),dy=Math.max(b.y-g.pA.y,0,g.pA.y-(b.y+b.h));o.push(Math.round(Math.hypot(dx,dy)))}return o})()""")
            ok("12.8 oklar notun kenarından çıkıyor (en çok 4 px boşluk)", edge and max(edge) <= 4, edge)

            # çerçeve: yalnız eşyalar; çıkartma ve çizim çerçeveyle taşınmaz
            await p2.evaluate("(()=>{const A=__chalkboard;A.S.tool='pen';A.ui.refresh()})()")
            await drag(p2, [(560, 600), (600, 620), (650, 610)], steps=5); await p2.wait_for_timeout(200)
            ink_before = await p2.evaluate("(()=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;const d=c.getContext('2d').getImageData(540*R,580*R,130*R,60*R).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i]>0;return s})()")
            mem = await p2.evaluate("__chalkboard.widgets.membersOf(__chalkboard.S.items.find(i=>i.id==='grp000000001')).map(i=>i.type).sort()")
            await p2.evaluate("(()=>{const A=__chalkboard;A.S.tool=null;A.ui.refresh()})()")
            hd = await p2.evaluate("(()=>{const r=__chalkboard.items.el('grp000000001').querySelector('.g-head').getBoundingClientRect();return [r.x+40,r.y+r.height/2]})()")
            await drag(p2, [hd, (hd[0] + 40, hd[1] + 30), (hd[0] + 100, hd[1] + 60)], steps=6); await p2.wait_for_timeout(300)
            ink_after = await p2.evaluate("(()=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;const d=c.getContext('2d').getImageData(540*R,580*R,130*R,60*R).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i]>0;return s})()")
            st = await S(p2, "[S.items.find(i=>i.id==='stk000000001').x, S.items.find(i=>i.id==='arrA00000001').x]")
            ok("12.9 çerçeveye yalnız not/klasör/kısayol gibi eşyalar dahil; çıkartma ve çizim yerinde kalıyor", mem == ["note", "note", "note"]
               and st == [640, 480] and ink_before > 50 and ink_after == ink_before, (mem, st, ink_before, ink_after))

            # kalemle not ve çıkartmanın üstünden kesintisiz çizilebiliyor
            await p2.evaluate("(()=>{const A=__chalkboard,k=A.S.items.find(i=>i.id==='stk000000001');k.x=1250;k.y=720;A.items.place(k);A.S.tool='pen';A.ui.refresh()})()")
            sk = await centre("stk000000001")
            ns = await S(p2, "S.items.length")
            v0 = await p2.evaluate("__chalkboard.ink.versionNow()")
            await drag(p2, [(sk[0] - 90, sk[1]), (sk[0], sk[1]), (sk[0] + 90, sk[1])], steps=10); await p2.wait_for_timeout(200)
            nx = await p2.evaluate(f"(()=>{{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w,s=__chalkboard.view.s;const q=__chalkboard.toWorld({sk[0]}+70,{sk[1]});const d=c.getContext('2d').getImageData(q.x*R-10,q.y*R-8,20,16).data;let n=0;for(let i=3;i<d.length;i+=4)n+=d[i]>0;return n}})()")
            ok("12.10 kalemle çıkartmanın üstünden geçen çizgi kesintisiz (çıkartma çizimi yakalamıyor, yerinden oynamıyor)",
               nx > 0 and await S(p2, "S.items.find(i=>i.id==='stk000000001').x") == 1250 and await p2.evaluate("__chalkboard.ink.versionNow()") == v0 + 1,
               (nx, v0, await p2.evaluate("__chalkboard.ink.versionNow()"), await S(p2, "S.items.find(i=>i.id==='stk000000001').x")))

            # odak modu: çizim ve çıkartmalar da gizli; çizime başlayınca odak modu kapanıyor
            await p2.evaluate("(()=>{const A=__chalkboard;A.S.tool=null;A.ui.refresh()})()")
            await p2.click("#eye"); await p2.wait_for_timeout(200)
            vis = await p2.evaluate("[getComputedStyle(document.getElementById('ink')).visibility, getComputedStyle(__chalkboard.items.el('stk000000001')).visibility, getComputedStyle(__chalkboard.items.el('arrA00000001')).visibility]")
            await p2.click("#fab"); await p2.click('#tools [data-tool="pen"]'); await p2.wait_for_timeout(150)
            ok("12.11 odak modunda çizim, çıkartma ve notlar gizli; kalem seçilince odak modu kapanıyor", vis == ["hidden"] * 3
               and await S(p2, "S.settings.focus") is False and await p2.evaluate("getComputedStyle(document.getElementById('ink')).visibility") == "visible", vis)
            await c2.close()

            # ===================== 13. İkinci geri bildirim: masaüstü alanı, kilit ekranı, küçük hatalar =====================
            for i in range(60): (DESK / f"belge {i:02d}.txt").write_text("x")
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500)
            await pg.keyboard.press("Escape")
            await add(pg, "add-desk"); await pg.wait_for_timeout(5500)
            await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
            DK = "S.items.find(i=>i.type==='desk')"
            ext = await pg.evaluate("(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');const r=document.querySelector('.item.desk .body').getBoundingClientRect(),b=document.querySelector('.item.desk .d-bar');return [r.bottom<=innerHeight+1, !!b&&!b.hidden]})()")
            ok("13.0 çok dosyalı masaüstü alanı ilk eklenince ekranın altından taşmıyor, kaydırma çubuğu görünüyor", ext == [True, True], ext)
            await pg.evaluate("(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');d.x=500;d.y=120;d.dh=620;A.items.rerender(d);A.items.place(d)})()"); await pg.wait_for_timeout(300)
            d0 = await S(pg, f"[{DK}.x,{DK}.y,{DK}.w]")
            def hcenter(sel): return f"(()=>{{const e=document.querySelector('{sel}').getBoundingClientRect();return [e.x+e.width/2,e.y+e.height/2]}})()"
            r = await pg.evaluate(hcenter(".item.desk .rz-n"))
            await drag(pg, [r, (r[0], r[1] + 80), (r[0], r[1] + 220)], steps=5); await pg.wait_for_timeout(300)
            g = await pg.evaluate("(()=>{const g=document.querySelector('.item.desk .d-grid');return [g.scrollHeight,g.clientHeight,getComputedStyle(g).overflowY]})()")
            dh = await S(pg, f"[{DK}.dh,{DK}.y]")
            ok("13.1 masaüstü alanı üst kenarından boyutlandırılıyor; dosyalar sığmazsa alan kendi içinde kayıyor",
               dh[0] and dh[1] > d0[1] + 150 and g[0] > g[1] + 40 and g[2] == "auto", [d0, dh, g])
            r = await pg.evaluate(hcenter(".item.desk .rz-w"))
            await drag(pg, [r, (r[0] - 50, r[1]), (r[0] - 120, r[1])], steps=5); await pg.wait_for_timeout(300)
            d1 = await S(pg, f"[{DK}.x,{DK}.w]")
            ok("13.2 masaüstü alanı sol kenarından da boyutlandırılıyor (sağ kenar yerinde kalıyor)",
               abs(d1[0] - (d0[0] - 120)) <= 2 and abs(d1[0] + d1[1] - (d0[0] + d0[2])) <= 2, [d0, d1])
            opened0 = log().count("Masaüstünden açıldı")
            gb = await pg.evaluate("(()=>{const g=document.querySelector('.item.desk .d-grid').getBoundingClientRect();return [g.x+g.width/2,Math.min(g.bottom,innerHeight)-30]})()")
            await drag(pg, [gb, (gb[0], gb[1] - 50), (gb[0], gb[1] - 110)], steps=4); await pg.wait_for_timeout(500)
            st = await pg.evaluate("document.querySelector('.item.desk .d-grid').scrollTop")
            ok("13.3 masaüstü alanı fareyle tutup kaydırılıyor; kaydırma dosya açmıyor", st > 60 and log().count("Masaüstünden açıldı") == opened0, [st])
            # kendi kaydırma çubuğu: tutup çekince alan kayıyor; boşluktan tutup çekmek de kaydırıyor
            await pg.evaluate("document.querySelector('.item.desk .d-grid').scrollTop=0"); await pg.wait_for_timeout(150)
            tb = await pg.evaluate("(()=>{const b=document.querySelector('.item.desk .d-bar');if(!b||b.hidden)return null;const t=b.firstChild.getBoundingClientRect();return [t.x+t.width/2,t.y+t.height/2]})()")
            if tb: await drag(pg, [tb, (tb[0], tb[1] + 30), (tb[0], tb[1] + 70)], steps=4); await pg.wait_for_timeout(300)
            st2 = await pg.evaluate("document.querySelector('.item.desk .d-grid').scrollTop")
            ok("13.3b masaüstü alanının kaydırma çubuğu fareyle tutulup çekiliyor", bool(tb) and st2 > 40, [tb, st2])
            await pg.evaluate("__chalkboard.widgets.refreshDesk()"); await pg.wait_for_timeout(300)
            st3 = await pg.evaluate("document.querySelector('.item.desk .d-grid').scrollTop")
            ok("13.3c alan yeniden çizilince kaydırma yerinde kalıyor", abs(st3 - st2) <= 2, [st2, st3])
            # taşırken notun üstünden geçerken Lively'nin ikinci "basış"ı sürüklemeyi bozmamalı
            await pg.evaluate("""(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');A.S.items.push({id:'overnote0001',type:'note',x:d.x+d.w+60,y:d.y,z:++A.S.zTop,rot:0,size:'m',color:'#fff27a',title:'Üstünden',text:'geç'});A.items.sync()})()""")
            await pg.wait_for_timeout(200)
            hd = await pg.evaluate(hcenter(".item.desk .g-title"))
            nb = await pg.evaluate(hcenter('[data-id="overnote0001"]'))
            dx0 = await S(pg, f"[{DK}.x,{DK}.y]")
            m = pg.mouse; await m.move(*hd); await m.down()
            await m.move(hd[0] + 40, hd[1] + 5, steps=4); await m.move(nb[0] - 20, nb[1], steps=8)
            await pg.evaluate(f"""(()=>{{const t=document.elementFromPoint({nb[0]},{nb[1]})||document.body;
              t.dispatchEvent(new PointerEvent('pointerdown',{{bubbles:true,cancelable:true,composed:true,pointerId:1,pointerType:'mouse',button:0,buttons:1,clientX:{nb[0]},clientY:{nb[1]},isPrimary:true}}))}})()""")
            await m.move(nb[0] + 30, nb[1] + 20, steps=6); await m.up(); await pg.wait_for_timeout(300)
            dx1 = await S(pg, f"[{DK}.x,{DK}.y]")
            want = (dx0[0] + (nb[0] + 30 - hd[0]), dx0[1] + (nb[1] + 20 - hd[1]))
            ok("13.4 masaüstü alanı notun üstünden geçerken gelen ikinci basış taşımayı iptal etmiyor (eski yerine dönmüyor)",
               abs(dx1[0] - want[0]) <= 3 and abs(dx1[1] - want[1]) <= 3, [dx0, dx1, want])
            # tahta değişince kilit ekranı resmi hemen gönderilir
            await pg.evaluate("window.__snaps=[];(()=>{const f=window.fetch;window.fetch=function(u,o){if(String(u).includes('/snapshot'))__snaps.push(performance.now());return f.apply(this,arguments)}})()")
            first = await pg.evaluate("__chalkboard.store.boards.list()[0].id")
            t0 = await pg.evaluate(f"(async()=>{{const t=performance.now();await __chalkboard.store.boards.switchTo('{first}');return t}})()")
            await pg.wait_for_timeout(1200)
            sn = await pg.evaluate("__snaps")
            ok("13.5 tahta değişince kilit ekranı resmi beklemeden gönderiliyor (Win+L'de yeni tahta görünür)", bool(sn) and sn[0] - t0 < 1500, [t0, sn])
            # emoji listesinde seçim yapınca kaydırma yerinde kalıyor
            await open_tool(pg, "emoji"); await pg.wait_for_timeout(150)
            if await pg.locator(".emoji-picker .more", has_text="▾").count(): await pg.click(".emoji-picker .more"); await pg.wait_for_timeout(150)
            await pg.evaluate("document.querySelector('.emoji-picker .scroll').scrollTop=150")
            vis_em = await pg.evaluate("(()=>{const s=document.querySelector('.emoji-picker .scroll'),r=s.getBoundingClientRect();const b=[...s.querySelectorAll('.em')].find(e=>{const q=e.getBoundingClientRect();return q.top>r.top+5&&q.bottom<r.bottom-5});const q=b.getBoundingClientRect();return [q.x+q.width/2,q.y+q.height/2]})()")
            await pg.mouse.click(*vis_em); await pg.wait_for_timeout(200)
            top = await pg.evaluate("document.querySelector('.emoji-picker .scroll').scrollTop")
            ok("13.6 emoji seçince liste başa dönmüyor", abs(top - 150) <= 2, top)
            await pg.keyboard.press("Escape")
            # yeni masaüstü alanı ve çerçeve çizimlerin üstüne oturmuyor
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500)
            await pg.evaluate("""(()=>{const A=__chalkboard,c=A.ink.ctx(),p=A.world.visibleCenter();c.fillStyle='#fff';c.fillRect(p.x-200,p.y-120,400,240);A.ink.markChanged()})()""")
            await add(pg, "add-desk"); await pg.wait_for_timeout(800); await pg.keyboard.press("Escape")
            await add(pg, "add-group"); await pg.wait_for_timeout(500); await pg.keyboard.press("Escape"); await pg.keyboard.press("Escape")
            over = await pg.evaluate("""(()=>{const A=__chalkboard,c=document.getElementById('ink'),R=c.width/A.S.world.w,x=c.getContext('2d');
              return A.S.items.filter(i=>i.type==='desk'||i.type==='group').map(i=>{const r=A.widgets.frameRect(i);const d=x.getImageData(r.x*R,r.y*R,r.w*R,r.h*R).data;let s=0;for(let k=3;k<d.length;k+=4)s+=d[k]>8;return s})})()""")
            ok("13.7 yeni masaüstü alanı ve çerçeve tahtadaki çizimlerin üstüne yerleşmiyor", len(over) == 2 and over == [0, 0], over)
            # rehber kartı hoş geldin notunun üstüne binmiyor
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500)
            await pg.evaluate("(()=>{const A=__chalkboard;A.items.welcome();A.help.startTour()})()"); await pg.wait_for_timeout(400)
            ov = []
            for step in (1, 8):
                if step == 8:
                    for _ in range(7): await pg.click("#coach .co-next"); await pg.wait_for_timeout(120)
                    await pg.wait_for_timeout(200)
                ov.append(await pg.evaluate("""(()=>{const a=document.querySelector('#coach').getBoundingClientRect(),n=document.querySelector('.item.note').getBoundingClientRect();
                  return Math.max(0,Math.min(a.right,n.right)-Math.max(a.left,n.left))*Math.max(0,Math.min(a.bottom,n.bottom)-Math.max(a.top,n.top))})()"""))
            ok("13.8 rehber kartı (ilk ve son adım) hoş geldin notunun üstünü kapatmıyor", ov == [0, 0], ov)
            await pg.click("#coach .co-next"); await pg.wait_for_timeout(200)
            await pg.evaluate(f"__chalkboard.store.boards.switchTo('{first}')"); await pg.wait_for_timeout(500)

            # ===================== 14. Lively'nin gerçek fare iletisi, tekerleksiz kaydırma, özellik ipuçları =====================
            # Lively hareketleri "sol tuş basılı" bilgisi olmadan (MK 0x20 -> buttons=8) yollar ve tekerleği hiç iletmez
            cdp = await pg.context.new_cdp_session(pg)
            async def lv(t, x, y): await cdp.send("Input.dispatchMouseEvent", {"type": t, "x": x, "y": y, "button": "none" if t == "mouseMoved" else "left", "buttons": 8 if t == "mouseMoved" else 1, "clickCount": 0 if t == "mouseMoved" else 1})
            async def lvdrag(a, b, n=12):
                await lv("mouseMoved", *a); await lv("mousePressed", *a)
                for i in range(1, n + 1): await lv("mouseMoved", a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)
                await lv("mouseReleased", *b); await pg.wait_for_timeout(250)
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500); await pg.keyboard.press("Escape")
            await add(pg, "add-desk"); await pg.wait_for_timeout(1500); await pg.keyboard.press("Escape")
            await pg.evaluate("(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');d.x=600;d.y=200;d.dh=460;A.items.rerender(d)})()"); await pg.wait_for_timeout(400)
            async def top(v=None): return await pg.evaluate("v=>{const g=document.querySelector('.item.desk .d-grid');if(v!==null)g.scrollTop=v;return g.scrollTop}", v)
            gr = await pg.evaluate("(()=>{const r=document.querySelector('.item.desk .d-grid').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()")
            opened0 = log().count("Masaüstünden açıldı"); moves = []
            for px in (gr[0] + 48, gr[0] + gr[2] - 3):
                await top(0); await lvdrag((px, gr[1] + 200), (px, gr[1] + 80)); moves.append(await top())
            ok("14.1 Lively'nin yolladığı olaylarla alan dosya üstünden de boşluktan da tutulup kaydırılıyor, dosya açılmıyor",
               all(m > 100 for m in moves) and log().count("Masaüstünden açıldı") == opened0, moves)
            nb = await pg.evaluate("[...document.querySelectorAll('.item.desk .d-nb')].map(b=>{const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2,b.closest('.d-nav').hidden]})")
            await top(0); await lv("mouseMoved", *nb[1][:2]); await pg.wait_for_timeout(1000); t1 = await top()
            await lv("mouseMoved", 300, 800); await pg.wait_for_timeout(80); t2 = await top(); await pg.wait_for_timeout(400); t3 = await top()
            await lv("mouseMoved", *nb[0][:2]); await pg.wait_for_timeout(900); t4 = await top(); await lv("mouseMoved", 300, 800)
            ok("14.2 ▼ üstünde bekleyince liste kendiliğinden kayıyor, ayrılınca duruyor, ▲ geri çıkarıyor (tekerlek gerekmez)", not nb[1][2] and t1 > 120 and abs(t3 - t2) <= 2 and t4 < t3 - 80, [t1, t2, t3, t4])
            hd = await pg.evaluate(hcenter(".item.desk .g-title")); x0 = await S(pg, f"[{DK}.x,{DK}.y]")
            await lvdrag(hd, (hd[0] - 150, hd[1] + 40)); x1 = await S(pg, f"[{DK}.x,{DK}.y]")
            ok("14.3 alan Lively olaylarıyla taşınıyor ve bırakılan yerde kalıyor", abs(x1[0] - x0[0] + 150) <= 3 and abs(x1[1] - x0[1] - 40) <= 3, [x0, x1])
            await pg.evaluate("(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');d.locked=true;A.items.rerender(d)})()")
            w0 = await S(pg, f"{DK}.w"); r = await pg.evaluate(hcenter(".item.desk .rz-e")); await lvdrag(r, (r[0] + 90, r[1])); w1 = await S(pg, f"{DK}.w")
            ok("14.4 sabitlenmiş alan kenarından boyutlandırılamıyor", w0 == w1, [w0, w1])

            # Çift gelen Enter yapılacaklar listesinde fazladan madde açmıyor; başlıktan içeriğe geçişte boş satır bırakmıyor
            ids = await pg.evaluate("""(()=>{const A=__chalkboard,m=(o)=>{const n={type:'note',y:560,z:++A.S.zTop,rot:0,size:'m',color:'#fff27a',title:'',text:'',...o};A.S.items.push(n);return n.id};
              const r=[m({id:'dupelist0001',x:80,kind:'list',list:[{t:'',d:false}]}),m({id:'dupetitle001',x:340})];A.items.sync();return r})()""")
            async def dkey(k): await pg.evaluate("k=>{for(let i=0;i<2;i++)document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}))}", k)
            await pg.click('[data-id="dupelist0001"] .li-text'); await pg.wait_for_timeout(100); await pg.keyboard.type("süt"); await dkey("Enter"); await pg.wait_for_timeout(120); await pg.keyboard.type("ekmek"); await pg.keyboard.press("Escape")
            await pg.click('[data-id="dupetitle001"] .note-title'); await pg.wait_for_timeout(300); await pg.keyboard.type("Plan"); await dkey("Enter"); await pg.wait_for_timeout(120); await pg.keyboard.type("metin"); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(150)
            got = await S(pg, "[S.items.find(i=>i.id==='dupelist0001').list.map(r=>r.t),S.items.find(i=>i.id==='dupetitle001').text]")
            ok("14.5 Lively'nin çift Enter'ı listede boş madde, notta boş satır bırakmıyor", got == [["süt", "ekmek"], "metin"], got)

            # Hata bildirimi yazılırken araç kendiliğinden kapanmıyor
            await pg.evaluate("__chalkboard.S.settings.idle=1")
            if await pg.locator("#panel").is_hidden(): await pg.click("#fab")
            await pg.click("#help"); await pg.click(".help-report"); await pg.click(".rep-text"); await pg.keyboard.type("yarım kalan açıklama"); await pg.wait_for_timeout(2300)
            keep = await pg.evaluate("(document.querySelector('.rep-text')||{}).value")
            await pg.evaluate("__chalkboard.S.settings.idle=45;document.activeElement.blur();__chalkboard.ui.selectNone(true)")
            ok("14.6 hata bildirimi yazarken panel kendiliğinden kapanıp yazıyı silmiyor", keep == "yarım kalan açıklama", keep)

            # Seçme penceresi açıkken yardımcı donmuyor
            stop_helper(); os.environ["CHALKBOARD_TEST_PICK_DELAY"] = "3000"; start_helper(fresh=False); os.environ.pop("CHALKBOARD_TEST_PICK_DELAY")
            import threading
            tk = token(); box = {}
            th = threading.Thread(target=lambda: box.update(r=req("/folders/pick", b"{}", token=tk))); th.start(); time.sleep(0.6)
            t0 = time.time(); a = req("/ping"); second = req("/shortcut/pick", b"{}", token=tk); dt = time.time() - t0; th.join()
            ok("14.7 klasör seçme penceresi açıkken yardımcı yanıt vermeyi sürdürüyor; ikinci pencere açılmıyor",
               a[0] == 200 and dt < 1.5 and b"busy" in second[2] and box["r"][0] == 200 and b'"id"' in box["r"][2], (round(dt, 2), second, box))
            # Yazma yarıda kalırsa (dosya yok, .bak var) sonraki açılışta geri gelir
            bd = TMP / "appdata" / "ChalkboardWallpaper" / "data" / "boards"
            pair = next((p for p in bd.glob("*.json") if (bd / (p.name + ".bak")).exists()), None)
            stop_helper(); back = (bd / (pair.name + ".bak")).read_bytes() if pair else b""
            if pair: pair.unlink()
            start_helper(fresh=False)
            ok("14.8 yarıda kalan kayıt açılışta son sağlam kopyadan geri geliyor", bool(pair) and pair.exists() and pair.read_bytes() == back, pair)

            # ---- Özellik ipuçları ----
            c3, p3 = await new_page(b); await p3.goto(PAGE + "/index.html"); await ready(p3)
            await p3.evaluate("(()=>{const A=__chalkboard;A.S.settings.tour=true;A.S.items.length=0;A.items.sync();A.tips.force(true)})()")
            tip = lambda: p3.evaluate("__chalkboard.tips.isOpen()")
            async def clash(): return await p3.evaluate("""(()=>{const c=document.querySelector('#tip');if(!c)return null;const a=c.getBoundingClientRect();if(a.left<0||a.top<0||a.right>innerWidth||a.bottom>innerHeight)return 'ekran dışı';
              const o=[...document.querySelectorAll('.tip-ring,#panel:not([hidden]),#ctx:not([hidden]),#selbar:not([hidden])')].filter(e=>!e.hidden).filter(e=>{const r=e.getBoundingClientRect();return r.width*r.height<innerWidth*innerHeight*.4&&Math.min(a.right,r.right)-Math.max(a.left,r.left)>1&&Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top)>1});return o.map(e=>e.id||e.className).join()})()""")
            seen, bad = {}, {}
            async def check(key):
                await p3.wait_for_timeout(450); seen[key] = await tip(); x = await clash()
                if x: bad[key] = x
            async def reset():
                await p3.evaluate("(()=>{const A=__chalkboard;A.tips.close();if(A.S.settings.focus)A.ui.setFocus(false,true);A.S.items.length=0;A.S.arrows.length=0;A.items.sync();A.arrows.renderAll();A.ui.selectNone(true)})()")
            await add(p3, "add-desk"); await check("desk"); await reset()
            await add(p3, "add-group"); await check("group"); await p3.keyboard.press("Escape"); await reset()
            await add(p3, "add-clock"); await check("clock"); await reset()
            await add(p3, "add-calendar"); await check("calendar"); await reset()
            for t in ("pen", "marker", "eraser", "shape"):
                await open_tool(p3, t); await drag(p3, [(900, 500), (1000, 560), (1100, 500)], steps=4); await check(t); await p3.evaluate("__chalkboard.tips.close()")
            await reset()
            await open_tool(p3, "note"); await p3.mouse.click(1100, 420); await check("note")
            foc = await p3.evaluate("document.activeElement.className"); await p3.click("#tip .tip-next"); await p3.keyboard.type("Süt")
            nt = await S(p3, "S.items.find(i=>i.type==='note').title"); two = await p3.locator("#tip .co-step").text_content()
            ok("14.9 ipucu yazmayı bölmüyor: kart açıkken ve İleri'ye basınca imleç notta kalıyor", "note-title" in foc and nt == "Süt" and "2 / 2" in two, (foc, nt, two))
            await p3.keyboard.press("Escape"); await reset()
            await p3.evaluate("__chalkboard.S.settings.noteKind='list'"); await open_tool(p3, "note"); await p3.mouse.click(1100, 420); await check("list"); await p3.keyboard.press("Escape"); await reset()
            await open_tool(p3, "emoji"); await p3.mouse.click(1100, 420); await check("sticker")
            await p3.evaluate("__chalkboard.tips.close()"); await p3.mouse.click(1350, 650); await p3.wait_for_timeout(200); again = await tip()
            await open_tool(p3, "arrow"); await drag(p3, [(1100, 420), (1200, 520), (1350, 650)], steps=5); await check("arrow"); await p3.evaluate("__chalkboard.tips.close()")
            await open_tool(p3, "select"); await drag(p3, [(1000, 320), (1200, 320), (1200, 520), (1000, 520), (1000, 330)], steps=5); await check("select"); await reset()
            await p3.click("#eye"); await check("focus"); await p3.click("#eye"); await reset()
            await p3.click("#fab"); await p3.click("#board-chip"); await p3.click("#sub .txt.wide >> nth=0"); await check("boards"); await p3.keyboard.press("Escape"); await reset()
            for k, js in {"folder": "A.items.addFolder('0123456789abcdef','Ev')", "shortcut": "A.items.addShortcut({id:'0123456789abcdef',name:'Hesap'})", "image": "A.items.addImage('0123456789abcdef',.7)"}.items():
                await p3.evaluate(f"(()=>{{const A=__chalkboard;{js}}})()"); await check(k); await reset()
            ok("14.10 her özellik tahtada ilk kez etkin olunca kendi ipucu açılıyor (%d özellik)" % len(seen), all(k == v for k, v in seen.items()) and set(seen) == set(await p3.evaluate("__chalkboard.tips.keys")), {k: v for k, v in seen.items() if k != v})
            ok("14.11 ipucu kartı hedefin, menünün ve ekran kenarının üstüne binmiyor", not bad, bad)
            ok("14.12 aynı özellik ikinci kez kullanılınca ipucu yeniden açılmıyor", again is None, again)
            await p3.evaluate("(()=>{const A=__chalkboard;A.tips.reset();A.items.addClock()})()"); await p3.wait_for_timeout(300); k1 = await tip()
            await p3.evaluate("(()=>{const A=__chalkboard;A.items.remove(A.S.items[0])})()"); await p3.wait_for_timeout(500); k2 = await tip()
            await p3.evaluate("__chalkboard.items.addCalendar()"); await p3.wait_for_timeout(300); await p3.click("#tip .tip-off"); await p3.wait_for_timeout(100)
            await p3.evaluate("__chalkboard.items.addGroup()"); await p3.wait_for_timeout(300); k3 = await tip(); await p3.keyboard.press("Escape")
            await p3.evaluate("__chalkboard.store.flush()"); await p3.reload(); await ready(p3); st5 = await S(p3, "S.settings.tips")
            ok("14.13 öğe silinince ipucu kapanıyor; 'İpuçlarını kapat' hepsini susturuyor ve ayar saklanıyor", k1 == "clock" and k2 is None and k3 is None and st5.get("off") is True and st5["seen"].get("clock") is True, (k1, k2, k3, st5))
            await p3.evaluate("(()=>{const A=__chalkboard;A.tips.force(true);A.S.settings.lang='en';A.applySettings();A.tips.setOn(true);A.tips.reset();A.items.sync()})()")
            texts = []
            for k in await p3.evaluate("__chalkboard.tips.keys"):
                await p3.evaluate("k=>{const A=__chalkboard;A.tips.reset();const i=A.S.items[0];A.tips.show(k,i&&i.id)}", k)
                while await p3.locator("#tip").count():
                    texts.append(await p3.evaluate("[...document.querySelectorAll('#tip .co-title,#tip .co-text,#tip button')].map(e=>e.textContent).join(' ')"))
                    await p3.click("#tip .tip-next")
            ok("14.14 ipuçları İngilizcede de tam (Türkçe kalan yok)", len(texts) >= 5 and not any(ch in "".join(texts) for ch in "ğşıİçöüĞŞ"), [t for t in texts if any(ch in t for ch in "ğşıİçöüĞŞ")])
            await c3.close()
            await pg.evaluate(f"__chalkboard.store.boards.switchTo('{first}')"); await pg.wait_for_timeout(500)

            # ===================== 15. Şekiller kalemin tuvalinde, takvim tasarımları =====================
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500); await pg.keyboard.press("Escape")
            await pg.evaluate("(()=>{const x=CanvasRenderingContext2D.prototype,g=x.getImageData;window.__reads=0;x.getImageData=function(){if(this.canvas.id==='ink')__reads++;return g.apply(this,arguments)};window.__raw=(a,b,c,d)=>{const k=document.createElement('canvas');k.width=c;k.height=d;const R=__chalkboard.ink.R(),y=k.getContext('2d');y.drawImage(document.querySelector('#ink'),a*R,b*R,c*R,d*R,0,0,c,d);const q=g.call(y,0,0,c,d).data;let n=0;for(let i=3;i<q.length;i+=4)n+=q[i]>20;return n}})()")
            raw = lambda *a: pg.evaluate("a=>__raw(...a)", list(a))
            sh = []
            for style in ("pen", "chalk"):
                for kind in ("rect", "ellipse", "line"):
                    await pg.evaluate("([k,s])=>{const A=__chalkboard,c=A.S.settings.shape;A.S.tool='shape';c.kind=k;c.style=s;c.size=8}", [kind, style])
                    m = pg.mouse; await m.move(500, 300); await m.down(); await m.move(1000, 700, steps=5)
                    late = await pg.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))"); live = await raw(480, 280, 560, 460)
                    await m.move(800, 500, steps=4); await m.up(); await pg.wait_for_timeout(80)
                    final = await raw(480, 280, 340, 240); trail = await raw(830, 280, 220, 460) + await raw(480, 530, 560, 200)
                    await pg.evaluate("__chalkboard.history.undo()"); gone = await raw(480, 280, 560, 460)
                    await pg.evaluate("__chalkboard.history.redo()"); again = await raw(480, 280, 340, 240); await pg.evaluate("__chalkboard.history.undo()")
                    sh.append((style, kind, live > 800, final > 500, trail == 0, gone == 0, again == final))
            ok("15.1 şekil sürüklerken bir karede tuvalde görünüyor, ara hâl iz bırakmıyor, geri al/yinele birebir (6 çeşit)", all(all(r[2:]) for r in sh), sh)
            m = pg.mouse; await m.move(500, 300); await m.down(); await m.move(900, 600, steps=4); await pg.wait_for_timeout(60); await pg.evaluate("import('./js/gesture.js').then(g=>{const e=new PointerEvent('pointercancel',{pointerId:1,bubbles:true});g.end();return 1})"); await m.up()
            await pg.evaluate("__chalkboard.history.undo()")
            ok("15.2 çizim ve geri al sırasında ana tuvalden piksel okunmuyor (ekran kartı beklemiyor)", await pg.evaluate("__reads") == 0 and await raw(480, 280, 560, 460) == 0, await pg.evaluate("__reads"))
            await pg.evaluate("__chalkboard.ui.selectNone(true)")
            cal = {}
            await pg.evaluate("(()=>{const A=__chalkboard;A.S.items.push({id:'caldesign001',type:'calendar',x:700,y:300,z:++A.S.zTop,rot:0,size:'l'});A.items.sync()})()")
            for i, cs in enumerate(["month", "chalk", "week"], 1):
                bx = await pg.locator('[data-id="caldesign001"] .body').bounding_box()
                await pg.mouse.move(bx["x"] + bx["width"] / 2, bx["y"] + bx["height"] / 2); await pg.mouse.down(); await pg.wait_for_selector("#ctx:not([hidden]) .seg", timeout=5000); await pg.mouse.up()
                await pg.click(f"#ctx .seg >> nth=0 >> button >> nth={i}"); await pg.wait_for_timeout(150)
                cal[cs] = await pg.evaluate("""()=>{const A=__chalkboard,it=A.S.items.find(i=>i.id==='caldesign001'),b=document.querySelector('[data-id="caldesign001"] .body'),n=new Date();
                  const d=[...b.querySelectorAll('.cg-d')],last=new Date(n.getFullYear(),n.getMonth()+1,0).getDate(),r=b.getBoundingClientRect();
                  return {cs:it.cs,today:b.querySelectorAll('.today').length===1&&+b.querySelector('.today').textContent===n.getDate()&&d.indexOf(b.querySelector('.today'))%7===(n.getDay()+6)%7,
                    n:d.length,inMonth:d.filter(e=>!e.classList.contains('out')).length,last,fits:[...b.querySelectorAll('span')].every(e=>{const q=e.getBoundingClientRect();return q.left>=r.left&&q.right<=r.right&&q.bottom<=r.bottom+1}),lock:!!A.composite.renderCanvas()}}""")
                await pg.keyboard.press("Escape"); await pg.mouse.click(300, 850); await pg.wait_for_timeout(100)
            ok("15.3 takvim menüden ay / tebeşir / hafta tasarımına geçiyor; bugün doğru sütunda işaretli, ay eksiksiz, taşma yok",
               all(v["cs"] == k and v["today"] and v["fits"] and v["lock"] and (v["n"] == 7 if k == "week" else v["n"] % 7 == 0 and v["inMonth"] == v["last"]) for k, v in cal.items()), cal)
            months = await pg.evaluate("""()=>import('./js/widgets.js').then(w=>{let bad=[];for(let i=0;i<120;i++){const n=new Date(2024,i,1+(i*7)%28),d=w.calendarDays('month',n),last=new Date(n.getFullYear(),n.getMonth()+1,0).getDate(),f=(new Date(n.getFullYear(),n.getMonth(),1).getDay()+6)%7;
                if(d.length%7||d.filter(x=>!x.out).length!==last||d.findIndex(x=>!x.out)!==f||d.filter(x=>x.today).length!==1||w.calendarDays('week',n).length!==7)bad.push(n.toDateString())}return bad})""")
            ok("15.4 on yılın her ayında günler doğru (artık yıl, yaz saati, 4-6 hafta)", not months, months)
            await pg.evaluate("__chalkboard.store.flush()"); await pg.reload(); await ready(pg)
            ok("15.5 seçilen takvim tasarımı saklanıyor", await S(pg, "S.items.find(i=>i.id==='caldesign001').cs") == "week")
            await pg.evaluate(f"__chalkboard.store.boards.switchTo('{first}')"); await pg.wait_for_timeout(500)

            # ===================== 16. Kilit ekranı resmi ekrandakiyle aynı =====================
            await pg.evaluate("__chalkboard.store.boards.create()"); await pg.wait_for_timeout(500); await pg.keyboard.press("Escape")
            await add(pg, "add-desk"); await pg.wait_for_timeout(1500); await pg.keyboard.press("Escape")
            await pg.evaluate("""(()=>{const A=__chalkboard,d=A.S.items.find(i=>i.type==='desk');d.x=60;d.y=120;d.w=520;d.dh=460;A.items.rerender(d);A.items.place(d);
              A.S.items.push({id:'locknote0001',type:'note',x:900,y:150,z:++A.S.zTop,rot:0,size:'m',color:'#fff27a',nw:150,nh:120,title:'Çok uzun başlıklı küçük bir not',text:''},
                {id:'lockgroup001',type:'group',x:900,y:450,w:300,h:180,z:++A.S.zTop,rot:0,title:'Çerçeveye sığmayacak kadar uzun bir başlık'});A.items.sync()})()""")
            await pg.wait_for_timeout(500)
            # Resme yazılan her metni konumuyla topla
            LOCK = """()=>{const P=CanvasRenderingContext2D.prototype,f=P.fillText,out=[];P.fillText=function(t,x,y){const m=this.getTransform(),w=this.measureText(t).width,x0=this.textAlign==='center'?x-w/2:x;const s=innerWidth/this.canvas.width;out.push([t,(m.a*x0+m.c*y+m.e)*s,(m.d*y+m.f)*s,w]);return f.apply(this,arguments)};
              try{__chalkboard.composite.renderCanvas()}finally{P.fillText=f}
              const r=document.querySelector('.item.desk .body').getBoundingClientRect(),g=document.querySelector('.item.desk .d-grid').getBoundingClientRect();
              const seen=[...document.querySelectorAll('.item.desk .d-ico')].filter(e=>{const q=e.getBoundingClientRect();return q.top>=g.top-60&&q.bottom<=g.bottom+60}).map(e=>e.querySelector('.d-name').textContent);
              return {out,r:[r.left,r.top,r.right,r.bottom],seen,all:[...document.querySelectorAll('.item.desk .d-name')].map(e=>e.textContent)}}"""
            lk = []
            for sc in (0, 260, 99999):
                await pg.evaluate("v=>{document.querySelector('.item.desk .d-grid').scrollTop=v}", sc); await pg.wait_for_timeout(120)
                d = await pg.evaluate(LOCK); names = [o for o in d["out"] if o[0] in d["all"]]
                lk.append((sc, len(names), len(d["all"]), all(d["r"][0] <= o[1] and o[1] + o[3] <= d["r"][2] + 1 and d["r"][1] + 40 < o[2] < d["r"][3] - 10 for o in names), all(o[0] in d["seen"] for o in names)))
            ok("16.1 kilit ekranında masaüstü alanı çerçeveden taşmıyor ve ekranda kaydırılmış olan dosyaları gösteriyor", all(4 <= n < tot and fit and same for _, n, tot, fit, same in lk), lk)
            tx = {o[0]: o for o in d["out"]}; nt = [o for o in d["out"] if o[0].startswith("Çok uzun")]; gt = [o for o in d["out"] if o[0].startswith("Çerçeveye")]
            ok("16.2 kilit ekranında uzun not ve çerçeve başlıkları tek satırda '…' ile kısalıyor", len(nt) == 1 and nt[0][0].endswith("…") and nt[0][1] + nt[0][3] <= 1050 and len(gt) == 1 and gt[0][0].endswith("…") and gt[0][1] + gt[0][3] <= 1200 and not any(o[0].startswith("küçük") for o in d["out"]), (nt, gt))
            await pg.wait_for_timeout(3600)
            await pg.evaluate("(()=>{window.__sn=0;const f=window.fetch;window.fetch=function(u){if(String(u).includes('/snapshot'))__sn++;return f.apply(this,arguments)}})()")
            await pg.evaluate("document.querySelector('.item.desk .d-grid').scrollTop=0"); await pg.wait_for_timeout(4200); s1 = await pg.evaluate("__sn")
            await pg.evaluate("(()=>{const A=__chalkboard;A.items.rerender(A.S.items.find(i=>i.type==='desk'))})()"); await pg.wait_for_timeout(4200); s2 = await pg.evaluate("__sn")
            ok("16.3 alan kaydırılınca kilit ekranı resmi bir kez yenileniyor; kaydırma yokken boşuna yenilenmiyor", s1 == 1 and s2 == 1, (s1, s2))
            await pg.evaluate(f"__chalkboard.store.boards.switchTo('{first}')"); await pg.wait_for_timeout(500)

            # ===================== 10. Rehber, yardım, hata bildirimi =====================
            for lang, first in (("tr", "Hoş geldin! 👋"), ("en", "Welcome! 👋")):
                await pg.evaluate(f"(()=>{{const A=__chalkboard;A.S.settings.lang='{lang}';A.S.settings.tour=false;A.applySettings();A.help.startTour()}})()"); await pg.wait_for_timeout(300)
                t0 = await pg.locator("#coach .co-title").inner_text()
                ok(f"10.1{'a' if lang == 'tr' else 'b'} ilk açılış rehberi arayüz dilinde ({lang})", t0 == first, t0)
            steps = 1
            while await pg.locator("#coach").count() and steps < 20:
                ring = await pg.evaluate("(()=>{const r=document.querySelector('.coach-ring');return r&&!r.hidden})()")
                await pg.click("#coach .co-next"); await pg.wait_for_timeout(250); steps += 1
            ok("10.2 rehber adım adım ilerliyor, sonunda kapanıyor ve bir daha kendiliğinden açılmıyor", steps == 9 and await S(pg, "S.settings.tour") is True, steps)
            await pg.evaluate("(()=>{const A=__chalkboard;A.S.settings.lang='tr';A.applySettings()})()")
            await pg.click("#fab"); await pg.click("#help"); await pg.wait_for_timeout(150)
            await pg.keyboard.type("yedek", delay=30); await pg.wait_for_timeout(150)
            rows = await pg.evaluate("[...document.querySelectorAll('.help-row b')].map(e=>e.textContent)")
            ok("10.3 yardımda özellik aranıyor (yazınca kutuya gidiyor)", rows == ["Yedek ve PNG"], rows)
            await pg.fill(".help .search-input", "kement"); await pg.dispatch_event(".help .search-input", "input"); await pg.wait_for_timeout(100)
            await pg.click(".help-row .hr-show"); await pg.wait_for_timeout(300)
            ring = await pg.evaluate("(()=>{const r=document.querySelector('.coach-ring.pulse'),t=document.querySelector('#tools [data-tool=select]').getBoundingClientRect(),b=r&&r.getBoundingClientRect();return b?[Math.round(b.left+6-t.left),Math.round(b.top+6-t.top)]:null})()")
            ok("10.4 'Göster' özelliğin düğmesini parlatıyor", ring == [0, 0], ring)
            await pg.click("#help"); await pg.click(".help-report"); await pg.wait_for_timeout(150)
            opts = await pg.evaluate("[...document.querySelectorAll('.rep-cat option')].map(o=>o.textContent)")
            await pg.select_option(".rep-cat", "Masaüstü alanı ve kısayollar"); await pg.fill(".rep-text", "Simgeler görünmüyor")
            await pg.click(".rep-send"); await pg.wait_for_timeout(600)
            lg = log().split("TEST açılacaktı: ")[-1].split("\n")[0]
            import urllib.parse as up
            q = up.parse_qs(up.urlparse(lg).query)
            ok("10.5 hata bildirimi: kategori listesi, GitHub'da hazır doldurulmuş sayfa tarayıcıda açılıyor", len(opts) == 9 and lg.startswith("https://github.com/asafgiray/chalkboard-wallpaper/issues/new")
               and q.get("labels") == ["bug"] and "[Masaüstü alanı ve kısayollar]" in q.get("title", [""])[0] and "Simgeler görünmüyor" in q.get("body", [""])[0] and "Chalkboard: 4.2.0" in q.get("body", [""])[0], lg[:120])
            body = q.get("body", [""])[0]
            ok("10.6 rapora not içeriği ve dosya adları girmiyor", "Bugün önemli" not in body and "rapor.txt" not in body and "Ankara" not in body)

            # ===================== 8. Boştayken iş yok =====================
            await pg.evaluate("""(()=>{window.__raf=0;const o=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>{window.__raf++;return o(f)};return 0})()""")
            await pg.mouse.move(5, 880); await pg.wait_for_timeout(3000)
            raf = await pg.evaluate("window.__raf")
            ok("8.1 saat, takvim ve masaüstü alanı varken boşta ekran karesi çizilmiyor", raf <= 2, raf)
            await ctx.close()
            ok("8.2 hiçbir aşamada sayfa hatası yok", not ERRORS, ERRORS[:3])
            ok("8.3 içerik güvenlik politikası (CSP) ihlali yok", not CSP, CSP[:3])
            await b.close()
    finally:
        stop_helper(); srv.kill()
    passed = sum(1 for _, r in results if r)
    print(f"\nSONUÇ: {passed}/{len(results)} geçti   ({TMP})")
    sys.exit(0 if passed == len(results) else 1)

asyncio.run(main())
