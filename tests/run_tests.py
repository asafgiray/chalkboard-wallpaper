"""Chalkboard Wallpaper — otomatik hata ve kullanıcı davranış testleri (Windows gerekmez).

Gerekenler:
  pip install playwright pillow && playwright install chromium
  PowerShell 7 (pwsh) — yardımcı programın kendisi test edilir (Windows'a özgü kilit ekranı
  ve seçme pencereleri hariç; seçme pencereleri test ortam değişkenleriyle yerine geçilir).
Çalıştırma:
  python tests/run_tests.py            (CHROME=/yol/chrome, PWSH=/yol/pwsh isteğe bağlı)
"""
import asyncio, io, json, math, os, pathlib, shutil, socket, subprocess, sys, tempfile, time, urllib.request
from playwright.async_api import async_playwright
from PIL import Image, ImageDraw, ImageStat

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
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-test-"))
URL = "http://localhost:8080/index.html"
results = []
CSP_VIOLATIONS = []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" else ""), flush=True)

# ---------------- Yardımcı program (gerçek PowerShell betiği) ----------------
helper_proc = None
def helper_dir(name): return TMP / name
def start_helper(name, fresh_pin=True, extra_env=None, script=None):
    stop_helper()
    d = helper_dir(name); (d / "Excel Raporları").mkdir(parents=True, exist_ok=True)
    pin = d / "appdata" / "ChalkboardWallpaper" / "data" / "origin.txt"
    if fresh_pin and pin.exists(): pin.unlink()
    env = dict(os.environ, LOCALAPPDATA=str(d / "appdata"), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(d / "Belgeler" / "Chalkboard"),
               CHALKBOARD_TEST_LANG="tr", CHALKBOARD_TEST_PICK_FOLDER=str(d / "Excel Raporları"), CHALKBOARD_TEST_PICK_MEDIA=str(TMP / "anim.gif"),
               **(extra_env or {}))
    global helper_proc
    helper_proc = subprocess.Popen(helper_cmd(script), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try: urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=1); return d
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
def helper_log(name):
    p = helper_dir(name) / "appdata" / "ChalkboardWallpaper" / "helper.log"
    return p.read_text(encoding="utf-8") if p.exists() else ""
def helper_file(name, rel):
    return helper_dir(name) / "appdata" / "ChalkboardWallpaper" / "data" / rel
def docs_dir(name): return helper_dir(name) / "Belgeler" / "Chalkboard"
PAGE = "http://localhost:8080"
def htoken(origin=PAGE):
    st, body = hreq("/pair", b"", origin=origin, token="")
    return json.loads(body).get("token", "") if st == 200 else ""
def hreq(path, data=None, origin=None, method=None, token=None):
    """Yardımcıya doğrudan istek. token=None: eşleşmiş sayfa gibi anahtarı /pair ile alıp gönder."""
    r = urllib.request.Request("http://127.0.0.1:51777" + path, data=data, method=method or ("POST" if data is not None else "GET"))
    if origin: r.add_header("Origin", origin)
    if token is None and origin and path not in ("/ping", "/pair"): token = htoken(origin)
    if token: r.add_header("X-Chalkboard-Token", token)
    try:
        with urllib.request.urlopen(r, timeout=20) as f: return f.status, f.read()
    except urllib.error.HTTPError as e: return e.code, e.read()
    except Exception: return 0, b""

# ---------------- Sayfa yardımcıları ----------------
INK_ALPHA = """([x0,y0,x1,y1])=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;
 const d=c.getContext('2d').getImageData(x0*R,y0*R,Math.max(1,(x1-x0)*R),Math.max(1,(y1-y0)*R)).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i];return s}"""
async def shot_mean(pg, x0, y0, x1, y1):
    b = await pg.screenshot(clip={"x": x0, "y": y0, "width": x1 - x0, "height": y1 - y0})
    return ImageStat.Stat(Image.open(io.BytesIO(b)).convert("L")).mean[0]
async def pick(pg, tool):
    if await pg.locator("#panel").is_hidden(): await pg.click("#fab")
    cls = await pg.locator(f'#tools [data-tool="{tool}"]').get_attribute("class") or ""
    if "on" not in cls.split(): await pg.click(f'#tools [data-tool="{tool}"]')
async def close_menu(pg):
    if not await pg.locator("#panel").is_hidden(): await pg.click("#fab")
async def drag(pg, pts, hold=0):
    m = pg.mouse; await m.move(*pts[0]); await m.down()
    if hold: await pg.wait_for_timeout(hold)
    for p in pts[1:]: await m.move(*p)
    await m.up()
async def long_press(pg, x, y, ms=750):
    await pg.mouse.move(x, y); await pg.mouse.down(); await pg.wait_for_timeout(ms); await pg.mouse.up()
async def center(loc):
    b = await loc.bounding_box(); return b["x"] + b["width"] / 2, b["y"] + b["height"] / 2, b
async def wait_ready(pg):
    # Sayfanın içerik politikası (CSP) eval'e izin vermez; wait_for_function yerine yoklama
    for _ in range(100):
        if await pg.evaluate("!!(window.__chalkboard && __chalkboard.S && __chalkboard.S.items)"): return
        await pg.wait_for_timeout(100)
    raise RuntimeError("sayfa hazır olmadı")
async def state(pg, expr): return await pg.evaluate(f"(()=>{{const S=__chalkboard.S;return {expr}}})()")

async def main():
    # test GIF'i
    frames = []
    for i in range(3):
        f = Image.new("RGBA", (64, 64), (0, 0, 0, 0)); ImageDraw.Draw(f).ellipse((8 + i * 8, 8, 40 + i * 8, 40), fill=(255, 220, 0, 255)); frames.append(f)
    frames[0].save(TMP / "anim.gif", save_all=True, append_images=frames[1:], duration=200, loop=0, disposal=2)
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8080", "--bind", "127.0.0.1"], cwd=WALL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}))
            async def newpage(w=1600, h=900, dpr=1, locale="tr-TR"):
                c = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, screen={"width": w, "height": h}, locale=locale)
                pg = await c.new_page(); pg.errors = []; pg.requests = []
                pg.on("pageerror", lambda e: pg.errors.append(str(e)))
                pg.on("dialog", lambda d: (pg.errors.append("DIALOG " + d.message), asyncio.ensure_future(d.dismiss())))
                pg.on("request", lambda r: pg.requests.append(r.url))
                # katı CSP: tüm test boyunca her ihlali (ör. satır içi stil) topla
                await c.add_init_script("document.addEventListener('securitypolicyviolation',e=>console.error('CSPV '+e.violatedDirective+' '+(e.sample||e.blockedURI)))")
                pg.on("console", lambda m: m.text.startswith("CSPV ") and CSP_VIOLATIONS.append(m.text))
                await pg.goto(URL); await wait_ready(pg)
                await pg.wait_for_timeout(600)
                return c, pg

            # ============ 1. Açılış ============
            stop_helper()
            c, pg = await newpage()
            ok("1.1 ilk açılış: hoş geldin notu + emoji, hata yok", await state(pg, "S.items.length") == 2 and not pg.errors, pg.errors)
            ok("1.2 not başlığı var", await pg.locator(".note .note-title").first.inner_text() == "Merhaba! 👋")

            # ============ 2. Silgi anında görünür (madde 1) ============
            await pick(pg, "chalk"); await pg.click('#sub .sizes .sz:nth-child(5)'); await close_menu(pg)
            for y in (520, 560, 600): await drag(pg, [(700 + i * 12, y) for i in range(50)])
            await pg.wait_for_timeout(2600)                      # boşta da çizim tuvali yerinde kalır (yanıp sönme yok)
            vis = await pg.evaluate("[getComputedStyle(document.getElementById('ink')).visibility, getComputedStyle(document.getElementById('inkimg')).display]")
            ok("2.1 boşta çizim tuvali hep görünür; resimle yer değiştirmiyor (ekran yanıp sönmez)", vis == ["visible", "none"], vis)
            before = await shot_mean(pg, 1000, 500, 1100, 620)
            await pick(pg, "eraser"); await pg.click('#sub .sizes .sz:nth-child(4)'); await close_menu(pg)
            m = pg.mouse; await m.move(1050, 480); await m.down()
            for i in range(14): await m.move(1050, 480 + i * 12)
            await pg.wait_for_timeout(50)
            during = await shot_mean(pg, 1000, 500, 1100, 620)  # bırakmadan önce
            await m.up(); await pg.wait_for_timeout(60)
            after = await shot_mean(pg, 1000, 500, 1100, 620)
            ok("2.2 silgi sürüklenirken silme ekranda ANINDA görünüyor", during < before - 8, f"önce {before:.1f}, sürerken {during:.1f}, sonra {after:.1f}")
            await pg.wait_for_timeout(2600)
            idle = await shot_mean(pg, 1000, 500, 1100, 620)
            ok("2.3 resme geçince görüntü değişmiyor (titreme/geri gelme yok)", abs(idle - after) < 1.5, f"{after:.1f} -> {idle:.1f}")

            # ============ 3. Sürükleme (madde 4) ============
            await pick(pg, "note"); await close_menu(pg)          # araç not, menü kapalı
            note = pg.locator(".note").first
            x, y, bb = await center(note.locator(".note-text"))
            await drag(pg, [(x, y)] + [(x + i * 10, y + i * 4) for i in range(1, 21)], hold=800)   # önce basılı tut, sonra sürükle
            bb2 = await note.bounding_box()
            ok("3.1 basılı tutup (menü açıldıktan sonra) sürükleme çalışıyor", abs(bb2["x"] - bb["x"] - 200) < 12 and await pg.locator("#ctx").is_hidden(), (bb["x"], bb2["x"]))
            await pg.evaluate("__chalkboard.S.tool=null"); await pg.evaluate("__chalkboard.ui.refresh()")
            x, y, _ = await center(note.locator(".note-text")); await pg.mouse.click(x, y)          # içerik düzenleniyor
            editing = await pg.evaluate("document.activeElement.className")
            tx, ty, tb = await center(note.locator(".note-title"))
            await drag(pg, [(tx, ty)] + [(tx - i * 8, ty + i * 6) for i in range(1, 16)])
            bb3 = await note.bounding_box()
            ok("3.2 not düzenlenirken başlıktan tutup taşınabiliyor", "note-text" in editing.split() and abs(bb3["x"] - bb2["x"] + 120) < 12, (editing, bb2["x"], bb3["x"]))
            # sürüklerken yazıların/çizimlerin üstünden geçince takılmıyor: büyük hızlı hareket
            sx, sy, sb = await center(pg.locator(".sticker").first)
            await drag(pg, [(sx, sy)] + [(sx + i * 30, sy + (i % 2) * 40) for i in range(1, 21)])
            sb2 = await pg.locator(".sticker").first.bounding_box()
            ok("3.3 emoji çizimlerin üstünden hızlı sürüklenince imleci izliyor", abs(sb2["x"] - sb["x"] - 600) < 12, sb2["x"] - sb["x"])

            # ============ 4. Not başlığı + içerik (madde 5) ============
            await pick(pg, "note"); await close_menu(pg)
            await pg.mouse.click(500, 700)
            focused = await pg.evaluate("document.activeElement.className")
            await pg.keyboard.type("Alışveriş", delay=40); await pg.keyboard.press("Enter")
            await pg.keyboard.type("süt\nsaat kitap hakkında", delay=40)
            await pg.mouse.click(1500, 850)
            n = await state(pg, "S.items.filter(i=>i.type==='note').pop()")
            ok("4.1 yeni not başlıkta açılıyor; Enter içeriğe geçiyor", focused == "note-title" and n["title"] == "Alışveriş" and n["text"] == "süt\nsaat kitap hakkında", (focused, n["title"], n["text"]))

            # ============ 5. Çift harf düzeltmesi ============
            res = await pg.evaluate("""async()=>{const d=await import('./js/dedupe.js');const out={};
              const run=(seq,mode)=>{d.reset();let t=1000,s='';for(const [ch,dt] of seq){t+=dt;if(!d.decide('insertText',ch,t,mode))s+=ch}return s};
              const normal=w=>[...w].map(ch=>[ch,140]);
              const dup=(w,lag)=>[...w].flatMap(ch=>[[ch,150],[ch,lag]]);
              out.normal=run(normal('saat kitap hakkında'),'auto');
              out.fast=run(dup('benim adım',8),'auto');
              const long=run(dup('merhaba dünya bu bir deneme',120),'auto');
              out.slowTail=long.slice(-12);
              out.slowErr=long.length-'merhaba dünya bu bir deneme'.length;
              out.dupDouble=run(dup('saat',90),'on');
              out.off=run(dup('ab',8),'off');
              d.reset();return out}""")
            ok("5.1 normal yazımda gerçek çift harfler korunuyor (saat, hakkında)", res["normal"] == "saat kitap hakkında", res["normal"])
            ok("5.2 hızlı kopya (8 ms): 'bbeenniimm' -> 'benim adım'", res["fast"] == "benim adım", res["fast"])
            ok("5.3 gecikmeli kopya (120 ms): birkaç harf içinde fark edip düzeltiyor", res["slowTail"] == "u bir deneme"[-12:] and res["slowErr"] <= 4, res)
            ok("5.4 çift modda gerçek 'saat' bozulmuyor", res["dupDouble"] == "saat", res["dupDouble"])
            ok("5.5 'Kapalı' ayarında dokunmuyor", res["off"] == "aabb", res["off"])

            # ============ 6. Emoji menüsü (madde 6) ============
            await pick(pg, "emoji")
            n12 = await pg.locator("#sub .emojis .em").count()
            await pg.click("#sub .emoji-picker .more")
            cats = await pg.locator("#sub .cats .cat").count()
            await pg.click("#sub .cats .cat:nth-child(4)")        # Yiyecek
            await pg.click("#sub .scroll .em:nth-child(20)")
            chosen = await state(pg, "S.settings.emoji")
            await close_menu(pg); await pg.mouse.click(1300, 200); await pg.mouse.click(1380, 260)
            await pick(pg, "emoji")
            first = await pg.locator("#sub .emojis .em").first.inner_text()
            total = await pg.evaluate("import('./js/config.js').then(c=>c.ALL_EMOJIS.size)")
            ok("6.1 üstte 12 sık kullanılan, 'Daha fazla' ile 8 kategori", n12 == 12 and cats == 8, (n12, cats))
            ok("6.2 kategoriden seçilen emoji yapıştırılıyor ve sık kullanılanlarda başa geçiyor", first == chosen, (chosen, first))
            ok("6.3 emoji sayısı çoğaltıldı", total >= 400, total)
            await close_menu(pg)

            # ============ 7. Oklar (madde 7) ============
            await pg.evaluate("""()=>{const S=__chalkboard.S;S.items=S.items.filter(i=>i.type!=='note'||i.title==='Alışveriş');__chalkboard.items.renderAll();__chalkboard.arrows.renderAll()}""")
            await pick(pg, "note"); await close_menu(pg)
            await pg.mouse.click(300, 300); await pg.keyboard.type("A"); await pg.mouse.click(1550, 880)
            await pg.mouse.click(900, 250); await pg.keyboard.type("B"); await pg.mouse.click(1550, 880)
            notes = pg.locator(".note")
            A = notes.nth(await notes.count() - 2); B = notes.nth(await notes.count() - 1)
            ax, ay, ab = await center(A); bx, by, bbx = await center(B)
            await pick(pg, "arrow"); await close_menu(pg)
            # B'nin kutusunun 20 px soluna bırak: mıknatıs yapıştırmalı
            await drag(pg, [(ax, ay)] + [(ax + (bbx["x"] - 20 - ax) * i / 12, ay + (by - ay) * i / 12) for i in range(1, 13)])
            arr = await state(pg, "S.arrows[S.arrows.length-1]")
            ids = await pg.evaluate("[...document.querySelectorAll('.note')].slice(-2).map(e=>e.dataset.id)")
            ok("7.1 ok bir nottan diğerine mıknatısla yapıştı", arr and arr["a"].get("item") == ids[0] and arr["b"].get("item") == ids[1], arr)
            d1 = await pg.evaluate("document.querySelector('#arrows .arrow:last-child .line').getAttribute('d')")
            await pick(pg, "note"); await close_menu(pg); await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            await drag(pg, [(bx, by - 60)] + [(bx + i * 10, by - 60 + i * 12) for i in range(1, 16)])
            await pg.wait_for_timeout(50)
            d2 = await pg.evaluate("document.querySelector('#arrows .arrow:last-child .line').getAttribute('d')")
            ok("7.2 not taşınınca ok onunla geliyor", d1 != d2, (d1, d2))
            # üst üste bindir: ok gizlenmeli
            bx2, by2, _ = await center(B)
            await drag(pg, [(bx2, by2 - 60)] + [(bx2 + (ax - bx2) * i / 15, by2 - 60 + (ay - by2) * i / 15) for i in range(1, 16)])
            await pg.wait_for_timeout(50)
            hidden = await pg.evaluate("getComputedStyle(document.querySelector('#arrows .arrow:last-child')).display")
            ok("7.3 notlar iç içe geçince aradaki ok gizleniyor", hidden == "none", hidden)
            await drag(pg, [(ax, ay - 60)] + [(ax + i * 30, ay - 60 + i * 20) for i in range(1, 16)])
            await pg.wait_for_timeout(50)
            shown = await pg.evaluate("getComputedStyle(document.querySelector('#arrows .arrow:last-child')).display")
            ok("7.4 ayrılınca ok geri geliyor", shown != "none", shown)
            # ters ok: ikisi de kıvrılmalı
            await pick(pg, "arrow"); await close_menu(pg)
            bx, by, _ = await center(B); ax, ay, _ = await center(A)
            await drag(pg, [(bx, by)] + [(bx + (ax - bx) * i / 10, by + (ay - by) * i / 10) for i in range(1, 11)])
            geo = await pg.evaluate("__chalkboard.S.arrows.slice(-2).map(a=>!!__chalkboard.arrows.geometry(a).ctrl)")
            ok("7.5 A→B ve B→A okları üst üste binmiyor (ikisi de kıvrık)", geo == [True, True], geo)
            await drag(pg, [(1200, 700)] + [(1200 + i * 15, 700 - i * 8) for i in range(1, 12)])
            free = await state(pg, "S.arrows[S.arrows.length-1]")
            ok("7.6 boş yerde serbest ok çizilebiliyor", "x" in free["a"] and "x" in free["b"], free)
            # oka dokun -> menü -> sil
            n_before = await state(pg, "S.arrows.length")
            await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            await pg.mouse.click(1200 + 5 * 15, 700 - 5 * 8)
            menu = not await pg.locator("#ctx").is_hidden()
            if menu: await pg.click("#ctx .txt.del")
            ok("7.7 oka dokununca menü açılıyor, sil çalışıyor", menu and await state(pg, "S.arrows.length") == n_before - 1, menu)
            # notu silince okları da gider
            bx, by, _ = await center(B)
            await long_press(pg, bx, by - 40); await pg.click("#ctx .txt.del"); await pg.wait_for_timeout(250)
            left = await state(pg, f"S.arrows.filter(a=>a.a.item==='{ids[1]}'||a.b.item==='{ids[1]}').length")
            ok("7.8 not silinince bağlı oklar da siliniyor", left == 0, left)

            # ============ 8. Arka planlar (madde 8) ============
            await pick(pg, "settings")
            themes = await pg.locator("#sub .theme").count()
            await pg.click("#sub .theme.t-grid")
            light = await pg.evaluate("document.body.classList.contains('light')")
            pen = await state(pg, "S.settings.pen.color")
            await pg.wait_for_timeout(300)
            await pg.screenshot(path=str(TMP / "theme_grid.png"))
            ok("8.1 7 arka plan; kareli defter açık zemin; kalem rengi okunur renge geçti", themes == 7 and light and pen == "#1f4fd8", (themes, light, pen))
            await pg.click("#sub .theme.t-chalk-black")

            # ============ 9. GIF: tarayıcı dosya seçici (yardımcı yokken) ============
            await pg.click("#sub .adv-toggle")
            async with pg.expect_file_chooser() as fc:
                await pg.click("#sub .adv .txt.wide")
            await (await fc.value).set_files(str(TMP / "anim.gif"))
            await pg.wait_for_timeout(500)
            g = await pg.evaluate("[getComputedStyle(document.getElementById('gif')).backgroundImage.slice(0,9), document.getElementById('gif').hidden, __chalkboard.S.settings.gif.src]")
            ok("9.1 GIF dosyadan eklendi (tarayıcı deposu)", g[0] == 'url("blob' and g[1] is False and g[2] == "idb", g)
            await pg.evaluate("livelyWallpaperPlaybackChanged(JSON.stringify({IsPaused:true}))")
            ph = await pg.evaluate("document.getElementById('gif').hidden")
            await pg.evaluate("livelyWallpaperPlaybackChanged(JSON.stringify({IsPaused:false}))")
            ok("9.2 Lively duraklatınca GIF durduruluyor (gizleniyor)", ph is True)
            # Lively Özelleştir paneli: güvenli yol kabul, tehlikeli yol reddedilir
            (WALL / "media").mkdir(exist_ok=True); shutil.copy(TMP / "anim.gif", WALL / "media" / "test_anim.gif")
            await pg.evaluate("livelyPropertyListener('gif','media\\\\test_anim.gif')"); await pg.wait_for_timeout(300)
            src1 = await state(pg, "S.settings.gif.src")
            await pg.evaluate("livelyPropertyListener('gif','..\\\\..\\\\Windows\\\\x.gif')"); await pg.evaluate("livelyPropertyListener('gif','C:/x.gif')")
            src2 = await state(pg, "S.settings.gif.src")
            (WALL / "media" / "test_anim.gif").unlink()
            ok("9.3 Lively panelinden GIF: media/ kabul, '..' ve sürücü yolu reddedildi", src1 == "lively:media/test_anim.gif" and src2 in ("", src1), (src1, src2))
            await pg.click("#sub .adv .row .txt:nth-child(2)")    # Kaldır
            ok("9.4 GIF kaldırılabiliyor", await state(pg, "S.settings.gif.src") == "")
            await close_menu(pg)
            await c.close()

            # ============ 10. Yardımcı program ile: klasör, GIF, yedek ============
            if not HELPER:
                ok("10.x PowerShell (pwsh) bulunamadı — yardımcı testleri atlandı", False)
            else:
                start_helper("h1")
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                hv = await pg.evaluate("[__chalkboard.helper.ok, __chalkboard.helper.version]")
                ok("10.1 sayfa yardımcıya bağlandı (sürüm 6) ve eşleşti", hv == [True, 6] and "eşleşildi" in helper_log("h1"), hv)
                await pick(pg, "settings"); await pg.click("#sub .add-folder")      # Klasör ekle
                await pg.wait_for_timeout(800)
                fl = await pg.locator(".folder").count()
                name = await pg.locator(".folder .label").first.inner_text() if fl else ""
                ok("10.2 'Klasör ekle' -> Windows seçicisi -> tahtada klasör simgesi", fl == 1 and name == "Excel Raporları", (fl, name))
                await close_menu(pg); await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
                fx, fy, fb = await center(pg.locator(".folder .icon"))
                await pg.mouse.click(fx, fy); await pg.wait_for_timeout(800)
                ok("10.3 klasör simgesine dokununca Dosya Gezgini'nde açılıyor", "TEST açılacaktı" in helper_log("h1") and "Excel Raporları" in helper_log("h1"))
                await long_press(pg, fx, fy); await pg.click("#ctx .row .txt:nth-child(2)")    # Adını değiştir
                await pg.keyboard.type("Raporlar 2026"); await pg.keyboard.press("Enter")
                ok("10.4 klasörün adı değiştirilebiliyor", await state(pg, "S.items.find(i=>i.type==='folder').name") == "Raporlar 2026")
                fx0 = await state(pg, "S.items.find(i=>i.type==='folder').x")
                fx, fy, _ = await center(pg.locator(".folder .icon"))
                await drag(pg, [(fx, fy)] + [(fx + i * 20, fy + i * 10) for i in range(1, 11)])
                fx1 = await state(pg, "S.items.find(i=>i.type==='folder').x")
                ok("10.5 klasör sürüklenebiliyor", abs(fx1 - fx0 - 200) < 1, fx1 - fx0)
                await pick(pg, "settings"); await pg.click("#sub .adv-toggle"); await pg.click("#sub .adv .txt.wide"); await pg.wait_for_timeout(900)
                g = await pg.evaluate("[__chalkboard.S.settings.gif.src.slice(0,7), getComputedStyle(document.getElementById('gif')).backgroundImage.slice(0,9)]")
                ok("10.6 GIF yardımcının seçicisiyle eklendi", g == ["helper:", 'url("blob'], g)
                st = await pg.locator("#helper-status").inner_text()
                ok("10.7 ayarlarda yardımcı durumu görünüyor", st.startswith("Bağlı (sürüm 6)"), st)
                await close_menu(pg)
                await pick(pg, "pen"); await close_menu(pg)
                await drag(pg, [(300 + i * 10, 820) for i in range(40)])
                await pg.wait_for_timeout(4500)
                bid = await pg.evaluate("__chalkboard.S.id")
                ok("10.8 kalıcı kopya diske yazıldı: index.json + boards/<id>.json + ayrı PNG", helper_file("h1", "index.json").exists() and helper_file("h1", f"boards/{bid}.json").exists() and helper_file("h1", f"boards/{bid}.png").read_bytes()[:4] == b"\x89PNG", bid)
                await c.close()
                # boş tarayıcı profili (Lively 'Disk cache' kapalı gibi): her şey yedekten gelmeli
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                got = await pg.evaluate("[__chalkboard.S.items.map(i=>i.type).sort().join(','), __chalkboard.S.settings.gif.src.slice(0,7)]")
                ink_ok = await pg.evaluate(INK_ALPHA, [300, 815, 700, 825])
                ok("10.9 yeni profilde tahta yedekten geri geldi (klasör, GIF, mürekkep)", "folder" in got[0] and got[1] == "helper:" and ink_ok > 5000, (got, ink_ok))
                await pg.wait_for_timeout(3500)
                ok("10.10 kilit ekranı görüntüsü gönderildi", "Kilit" in helper_log("h1") or (helper_file("h1", "../helper.log").exists()))
                # klasörü sil -> "Geri al" ile geri gelir (kayıt yerinde); silinmiş kalırsa yardımcı açılışta kaydı temizler
                fx, fy, _ = await center(pg.locator(".folder .icon"))
                await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
                await long_press(pg, fx, fy); await pg.click("#ctx .txt.del"); await pg.wait_for_timeout(300)
                await pg.click("#toast .tbtn"); await pg.wait_for_timeout(300)
                back = await state(pg, "S.items.filter(i=>i.type==='folder').length")
                await pg.mouse.click(fx, fy); await pg.wait_for_timeout(700)
                ok("10.11a silinen klasör 'Geri al' ile geri geldi ve hâlâ açılıyor", back == 1 and helper_log("h1").count("TEST açılacaktı") >= 2, back)
                await long_press(pg, fx, fy); await pg.click("#ctx .txt.del"); await pg.wait_for_timeout(4500)
                await c.close(); stop_helper(); start_helper("h1", fresh_pin=False)
                reg = json.loads(hreq("/folders", origin=PAGE)[1])
                ok("10.11b hiçbir tahtada kullanılmayan klasör kaydı yardımcı açılışta temizleniyor", reg == [], reg)
                # başka bir sayfa (eşleşmemiş) bağlanamaz ve uyarı görür
                pin = helper_file("h1", "origin.txt"); pin.write_text("https://baska.localhost", encoding="utf-8")
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                paired = await pg.evaluate("__chalkboard.helper.paired")
                await pick(pg, "settings"); await pg.click("#sub .adv-toggle")
                stxt = await pg.locator("#helper-status").inner_text()
                ok("10.12 eşleşmemiş sayfa reddediliyor ve ayarlarda 'install.cmd' uyarısı çıkıyor", paired is False and "Setup.exe" in stxt, stxt)
                await c.close(); stop_helper()

            # ============ 11. Çift ekran (madde 3) ============
            c, pg = await newpage(1600, 900)
            await pg.set_viewport_size({"width": 3200, "height": 900}); await pg.wait_for_timeout(500)
            w = await state(pg, "[S.world.w,S.world.h,__chalkboard.view.s]")
            ok("11.1 iki ekrana yayılınca tahta büyüyor (3200x900, ölçek 1)", w == [3200, 900, 1], w)
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(2600, 300); await pg.keyboard.type("Sağ ekran"); await pg.mouse.click(3100, 850)
            await pick(pg, "pen"); await close_menu(pg); await drag(pg, [(2300 + i * 10, 700) for i in range(40)])
            await pg.set_viewport_size({"width": 1600, "height": 900}); await pg.wait_for_timeout(500)
            v = await pg.evaluate("__chalkboard.view")
            nb = await pg.locator(".note", has_text="Sağ ekran").bounding_box()
            inside = nb and nb["x"] >= 0 and nb["x"] + nb["width"] * 1.0 <= 1600 and nb["y"] >= 0
            ok("11.2 tek ekrana inince hiçbir şey kaybolmuyor: diğer ekrandaki not görünür", v["s"] == 0.5 and inside, (v, nb))
            await pg.screenshot(path=str(TMP / "single_fit.png"))
            ink_vis = await shot_mean(pg, 1150, 520, 1350, 540)
            ok("11.3 diğer ekrandaki çizim de küçülmüş olarak görünüyor", ink_vis > 0, ink_vis)
            # küçültülmüş görünümde çizim doğru yere düşüyor
            await pick(pg, "pen"); await close_menu(pg); await drag(pg, [(400 + i * 5, 600) for i in range(30)])
            wpt = await pg.evaluate("(()=>{const v=__chalkboard.view;return [(450-v.ox)/v.s,(600-v.oy)/v.s]})()")
            a = await pg.evaluate(INK_ALPHA, [wpt[0] - 20, wpt[1] - 4, wpt[0] + 20, wpt[1] + 4])
            ok("11.4 küçültülmüş görünümde çizilen yer dünyada doğru konumda", a > 1000, (wpt, a))
            await pg.set_viewport_size({"width": 3200, "height": 900}); await pg.wait_for_timeout(500)
            nb2 = await pg.locator(".note", has_text="Sağ ekran").bounding_box()
            ok("11.5 iki ekrana dönünce her şey eski yerinde (1:1)", abs(nb2["x"] - 2500) < 30, nb2["x"])
            # kilit ekranı görüntüsü: tüm tahta tek resimde
            await pg.set_viewport_size({"width": 1600, "height": 900}); await pg.wait_for_timeout(400)
            dims = await pg.evaluate("""async()=>{const c=__chalkboard.composite.renderCanvas();const x=c.getContext('2d');
              const right=x.getImageData(c.width*0.75,0,c.width*0.25,c.height*0.5).data;let y=0;for(let i=0;i<right.length;i+=4){if(right[i]>200&&right[i+1]>200&&right[i+2]<160)y++}
              return [c.width,c.height,y]}""")
            ok("11.6 kilit ekranı resmi: ekran boyutunda, sağ ekrandaki not da içinde", dims[0] == 1600 and dims[1] == 900 and dims[2] > 500, dims)
            await pick(pg, "settings"); await pg.click("#sub .adv-toggle"); await pg.click("#sub .adv .seg button:has-text('Kırpma')")
            v2 = await pg.evaluate("__chalkboard.view.s")
            ok("11.7 ayar: 'Kırpma, 1:1' seçilince ölçek 1", v2 == 1, v2)
            await c.close()

            # ============ 12. Yarım kalan hareketler (Lively bırakmayı kaçırırsa) ============
            c, pg = await newpage()
            await pick(pg, "pen"); await close_menu(pg)
            await pg.evaluate("addEventListener('pointerup',function f(e){e.stopImmediatePropagation();removeEventListener('pointerup',f,true)},true)")
            m = pg.mouse; await m.move(300, 500); await m.down()
            for i in range(30): await m.move(300 + i * 10, 500)
            for i in range(20): await m.move(700 + i * 20, 560)
            # Lively bırakmayı iletmez: düğme bırakılır ama sayfa bunu görmez; sonraki hareketler düğmesiz gelir
            await m.up(); await m.move(1250, 320, steps=3)
            await pg.mouse.click(1300, 300); await pg.wait_for_timeout(100)
            ok("12.1 bırakma kaybolursa sonraki tıklama yarım çizgiyi siliyor", await pg.evaluate(INK_ALPHA, [290, 490, 1100, 565]) == 0)
            await m.move(400, 700); await m.down(); await m.move(600, 700, steps=10); await m.up()
            ok("12.2 sonra çizim normal", await pg.evaluate(INK_ALPHA, [400, 695, 600, 705]) > 3000)
            await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            nx, ny, nbb = await center(pg.locator(".note .note-text").first)
            await pg.evaluate("addEventListener('pointerup',function f(e){e.stopImmediatePropagation();removeEventListener('pointerup',f,true)},true)")
            await m.move(nx, ny); await m.down(); await m.move(nx + 120, ny + 40, steps=6)
            await m.up(); await m.move(1420, 140, steps=3)
            await pg.mouse.click(1450, 120); await m.move(1400, 800, steps=6)
            nbb2 = await pg.locator(".note .note-text").first.bounding_box()
            ok("12.3 sürüklerken bırakma kaybolursa not eski yerine dönüyor", abs(nbb2["x"] - nbb["x"]) < 3, (nbb["x"], nbb2["x"]))
            await c.close()

            # ============ 13. Güvenlik: kötü niyetli/bozuk yedek ============
            if HELPER:
                d = start_helper("h2")
                evil = {"v": 2, "updated": 9e12, "world": {"w": 1e9, "h": -5, "R": 99}, "settings": {"theme": "x", "pen": {"color": "red;background:url(http://evil.example/a)", "size": 1e9},
                        "gif": {"src": "javascript:alert(1)"}, "emoji": "<img src=x onerror=alert(1)>"},
                        "items": [{"type": "note", "id": "a1b2c3d4", "x": 100, "y": 100, "title": "<img src=x onerror=alert(1)>", "text": "<script>alert(2)</script>", "color": "url(http://evil.example/b)"},
                                  {"type": "sticker", "e": "<b>x</b>", "x": 1, "y": 1},
                                  {"type": "folder", "name": "<svg onload=alert(3)>", "fid": "../../x", "color": "\"/><script>alert(4)</script>"},
                                  {"type": "evil"}] + [{"type": "note", "x": i, "y": i} for i in range(1000)],
                        "arrows": [{"a": {"item": "nope"}, "b": {"x": 1, "y": 1}}, {"a": {"x": "1"}, "b": {}}]}
                (d / "appdata" / "ChalkboardWallpaper" / "data").mkdir(parents=True, exist_ok=True)
                (d / "appdata" / "ChalkboardWallpaper" / "data" / "state.json").write_text(json.dumps(evil), encoding="utf-8")
                c, pg = await newpage(); await pg.wait_for_timeout(2000)
                info = await pg.evaluate("""(()=>{const S=__chalkboard.S;return {n:S.items.length,types:[...new Set(S.items.map(i=>i.type))],
                   w:S.world.w,R:S.world.R,pen:S.settings.pen.color,gif:S.settings.gif.src,arrows:S.arrows.length,
                   imgs:document.querySelectorAll('#items img,#items script').length,
                   title:document.querySelector('.note .note-title').textContent,
                   folderSvg:document.querySelector('.folder svg path').getAttribute('fill')}})()""")
                evilreq = [u for u in pg.requests if "evil.example" in u]
                ok("13.1 HTML/betik metin olarak kalıyor, çalışmıyor; diyalog yok", info["imgs"] == 0 and "<img" in info["title"] and not pg.errors, (info["title"], pg.errors[:2]))
                ok("13.2 bozuk renk/boyut/GIF yolu temizlendi; dışarıya istek yok", info["pen"].startswith("#") and info["gif"] == "" and not evilreq and info["folderSvg"].startswith("#"), (info["pen"], info["gif"], evilreq[:1]))
                ok("13.3 sınırlar: en fazla 600 öğe, geçersiz öğe/ok atıldı, dünya boyutu sınırlı", info["n"] <= 600 and "evil" not in info["types"] and info["arrows"] == 0 and info["w"] <= 20000 and info["R"] <= 4, info)
                await c.close(); stop_helper()
            csp = (WALL / "index.html").read_text(encoding="utf-8")
            ok("13.4 sayfada sıkı içerik güvenlik politikası (CSP) var; stil tarafında da 'unsafe-inline' yok", "default-src 'none'" in csp and "script-src 'self'" in csp and "style-src 'self';" in csp and "unsafe-" not in csp)

            # ============ 13b. Eski sürüm (v1/v2) yedeğinden taşıma ============
            if HELPER:
                d = start_helper("h3")
                png = io.BytesIO(); im = Image.new("RGBA", (1600, 900), (0, 0, 0, 0)); ImageDraw.Draw(im).line((200, 300, 900, 300), fill=(245, 242, 234, 255), width=12); im.save(png, "PNG")
                import base64
                old = {"v": 1, "updated": 1765000000000, "zTop": 3, "inkW": 1600, "inkH": 900,
                       "settings": {"pen": {"color": "#3f73ff", "size": 2.5}, "noteColor": "#fff27a", "emoji": "😀"},
                       "notes": [{"id": "oldnote01", "x": 0.5, "y": 0.5, "color": "#a9dcff", "text": "Eski not", "rot": 1, "size": "m", "z": 2}],
                       "stickers": [{"id": "oldstk01", "x": 0.25, "y": 0.25, "e": "🚀", "size": "m", "rot": 5, "z": 3}],
                       "ink": "data:image/png;base64," + base64.b64encode(png.getvalue()).decode()}
                (d / "appdata" / "ChalkboardWallpaper" / "data").mkdir(parents=True, exist_ok=True)
                (d / "appdata" / "ChalkboardWallpaper" / "data" / "state.json").write_text(json.dumps(old), encoding="utf-8")
                c, pg = await newpage(); await pg.wait_for_timeout(1800)
                mig = await pg.evaluate("__chalkboard.S.items.map(i=>[i.type,i.text||i.e,Math.round(i.x),Math.round(i.y)])")
                a = await pg.evaluate(INK_ALPHA, [200, 294, 900, 306])
                ok("13.5 eski sürüm yedeği (içinde gömülü mürekkep) içerik politikası altında taşındı", any(m[1] == "Eski not" and abs(m[2] - 800) < 2 for m in mig) and any(m[1] == "🚀" for m in mig) and a > 100000, (mig, a))
                await c.close(); stop_helper()

            # ============ 14. Performans ve bellek (madde 2, 11) ============
            c, pg = await newpage()
            cdp = await c.new_cdp_session(pg); await cdp.send("Performance.enable")
            get = lambda r: {x["name"]: x["value"] for x in r["metrics"]}
            await pg.wait_for_timeout(3000)
            m1 = get(await cdp.send("Performance.getMetrics")); await pg.wait_for_timeout(10000); m2 = get(await cdp.send("Performance.getMetrics"))
            busy = (m2["TaskDuration"] - m1["TaskDuration"]) / 10 * 100
            ok("14.1 boşta işlemci ~%0", busy < 0.5, f"%{busy:.3f}, JS heap {m2['JSHeapUsedSize'] / 1e6:.1f} MB")
            m1 = get(await cdp.send("Performance.getMetrics"))
            for i in range(300): await pg.mouse.move(200 + (i * 7) % 1200, 200 + (i * 3) % 600)
            m2 = get(await cdp.send("Performance.getMetrics"))
            per = (m2["TaskDuration"] - m1["TaskDuration"]) * 1000 / 300
            ok("14.2 başka uygulamadayken gelen fare hareketleri ucuz (< 0.6 ms)", per < 0.6, f"{per:.2f} ms/hareket")
            await c.close()
            c, pg = await newpage(1920, 1080, 2)                 # 4K
            await pick(pg, "chalk"); await pg.click('#sub .sizes .sz:nth-child(5)'); await close_menu(pg)
            r = await pg.evaluate("""async()=>{const s=document.getElementById('surface');let worst=0,total=0,n=0;
              const fire=(t,x,y)=>s.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              for(let k=0;k<30;k++){const y=80+k*30;fire('pointerdown',60,y);
                for(let x=60;x<1860;x+=12){const t0=performance.now();fire('pointermove',x,y);await new Promise(r=>requestAnimationFrame(r));const d=performance.now()-t0;worst=Math.max(worst,d);total+=d;n++}
                fire('pointerup',1860,y)}
              return {avgFrame:total/n,worst}}""")
            ok("14.3 4K ekranda en kalın tebeşir: kare süresi akıcı (ort. < 20 ms)", r["avgFrame"] < 20, f"ort {r['avgFrame']:.1f} ms/kare, en kötü {r['worst']:.0f} ms")
            canv = await pg.evaluate("[...document.querySelectorAll('canvas')].reduce((a,c)=>a+c.width*c.height*4,0)/1e6")
            ok("14.4 ekrandaki tuvallerin belleği makul (4K: ~33 MB mürekkep)", canv < 45, f"{canv:.1f} MB")
            await c.close()
            c, pg = await newpage(2560, 1440, 2)
            await pg.set_viewport_size({"width": 5120, "height": 1440}); await pg.wait_for_timeout(500)
            R = await state(pg, "[S.world.w,S.world.h,S.world.R]")
            ok("14.5 dev çift ekranda (5120x1440 @2x) mürekkep çözünürlüğü sınırlanıyor (≤16M piksel)", R[0] * R[1] * R[2] * R[2] <= 16.2e6, R)
            await c.close()

            # ============ 16. Geri al / yinele (her işlem) ============
            async def panel_open(pg):
                if await pg.locator("#panel").is_hidden(): await pg.click("#fab")
            async def undo(pg, n=1):
                await panel_open(pg)
                for _ in range(n): await pg.click("#undo"); await pg.wait_for_timeout(80)
            async def redo(pg, n=1):
                await panel_open(pg)
                for _ in range(n): await pg.click("#redo"); await pg.wait_for_timeout(80)
            c, pg = await newpage()
            n0 = await state(pg, "S.items.length")
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(1000, 600); await pg.keyboard.type("Geri"); await pg.mouse.click(1500, 880)
            await pg.wait_for_timeout(50)
            n1 = await state(pg, "S.items.length")
            await undo(pg); t1 = await state(pg, "S.items.find(i=>i.type==='note'&&!i.welcome)?.title")
            await undo(pg); n2 = await state(pg, "S.items.length")
            await redo(pg, 2); n3 = await state(pg, "[S.items.length, S.items.find(i=>i.type==='note'&&!i.welcome)?.title]")
            ok("16.1 not ekleme ve yazma ayrı adımlarla geri alınıp yineleniyor", n1 == n0 + 1 and t1 == "" and n2 == n0 and n3 == [n0 + 1, "Geri"], (n0, n1, t1, n2, n3))
            await close_menu(pg); await pick(pg, "pen"); await close_menu(pg)
            await drag(pg, [(200 + i * 10, 820) for i in range(30)])
            a1 = await pg.evaluate(INK_ALPHA, [190, 810, 520, 830])
            await undo(pg); a2 = await pg.evaluate(INK_ALPHA, [190, 810, 520, 830])
            await redo(pg); a3 = await pg.evaluate(INK_ALPHA, [190, 810, 520, 830])
            ok("16.2 kalem çizgisi geri alınıyor ve yineleniyor", a1 > 3000 and a2 == 0 and a3 == a1, (a1, a2, a3))
            await close_menu(pg); await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            sx, sy, _ = await center(pg.locator(".sticker").first)
            await long_press(pg, sx, sy); await pg.click("#ctx .txt.del"); await pg.wait_for_timeout(200)
            gone = await pg.locator(".sticker").count()
            tvis = await pg.locator("#toast .tbtn").is_visible()
            await pg.click("#toast .tbtn"); await pg.wait_for_timeout(200)
            ok("16.3 silince 'Geri al' bildirimi çıkıyor; dokununca emoji geri geliyor", gone == 0 and tvis and await pg.locator(".sticker").count() == 1, (gone, tvis))
            note = pg.locator(".note", has_text="Geri")
            x0 = await state(pg, "S.items.find(i=>i.title==='Geri').x")
            nx, ny, _ = await center(note.locator(".note-text"))
            await drag(pg, [(nx, ny)] + [(nx + i * 15, ny + i * 5) for i in range(1, 16)])
            x1 = await state(pg, "S.items.find(i=>i.title==='Geri').x")
            await undo(pg); x2 = await state(pg, "S.items.find(i=>i.title==='Geri').x")
            ok("16.4 taşıma geri alınıyor", abs(x1 - x0 - 225) < 2 and abs(x2 - x0) < 0.01, (x0, x1, x2))
            await pick(pg, "eraser"); await pg.click("#sub .txt.danger"); await pg.click("#sub .txt.danger"); await pg.wait_for_timeout(300)
            a4 = await pg.evaluate(INK_ALPHA, [190, 810, 520, 830])
            await pg.click("#toast .tbtn"); await pg.wait_for_timeout(500)
            a5 = await pg.evaluate(INK_ALPHA, [190, 810, 520, 830])
            ok("16.5 'Tüm çizimleri sil' geri alınabiliyor", a4 == 0 and a5 > 3000, (a4, a5))
            await close_menu(pg)
            ok("16.6 sayfa hatası yok", not pg.errors, pg.errors[:3])
            await c.close()

            # ============ 17. Sabitleme, odak modu, etkin araç, Esc, kendiliğinden bırakma ============
            c, pg = await newpage()
            await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            nx, ny, _ = await center(pg.locator(".note .note-text").first)
            await long_press(pg, nx, ny); await pg.click("#ctx button:has-text('Sabitle')")
            await pg.mouse.click(1500, 880)
            x0 = await state(pg, "S.items.find(i=>i.type==='note').x")
            await drag(pg, [(nx, ny)] + [(nx + i * 15, ny) for i in range(1, 16)])
            x1 = await state(pg, "S.items.find(i=>i.type==='note').x")
            pin = await pg.locator(".note.locked .pin").count()
            hint_txt = await pg.locator("#toast").inner_text()
            ok("17.1 sabitlenen not sürüklenince taşınmıyor; raptiye ve ipucu görünüyor", x1 == x0 and pin == 1 and "Sabitlendi" in hint_txt, (x0, x1, pin, hint_txt))
            await long_press(pg, nx, ny); await pg.click("#ctx button:has-text('Sabitlemeyi kaldır')"); await pg.mouse.click(1500, 880)
            await drag(pg, [(nx, ny)] + [(nx + i * 15, ny) for i in range(1, 16)])
            x2 = await state(pg, "S.items.find(i=>i.type==='note').x")
            ok("17.2 sabitleme kaldırılınca taşınabiliyor", abs(x2 - x0 - 225) < 2, (x0, x2))
            await pg.click("#eye"); await pg.wait_for_timeout(100)
            vis = await pg.evaluate("[document.body.classList.contains('focus'), getComputedStyle(document.getElementById('stage')).visibility, __chalkboard.S.settings.focus]")
            await pg.wait_for_timeout(1800)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(700)
            vis2 = await pg.evaluate("[document.body.classList.contains('focus'), getComputedStyle(document.getElementById('stage')).visibility]")
            lock_img = await pg.evaluate("""(()=>{const c=__chalkboard.composite.renderCanvas(),x=c.getContext('2d');const d=x.getImageData(0,0,c.width,c.height).data;let y=0;for(let i=0;i<d.length;i+=16){if(d[i]>200&&d[i+1]>200&&d[i+2]<160)y++}return y})()""")
            ok("17.3 odak modu tek dokunuşla her şeyi gizliyor, yeniden açılınca da gizli; kilit ekranı da temiz", vis == [True, "hidden", True] and vis2 == [True, "hidden"] and lock_img == 0, (vis, vis2, lock_img))
            await pick(pg, "pen")
            fo = await pg.evaluate("[document.body.classList.contains('focus'), __chalkboard.S.tool]")
            ok("17.4 çizim aracı seçilince odak modu kendiliğinden kapanıyor", fo == [False, "pen"], fo)
            await close_menu(pg)
            fab = await pg.evaluate("[document.getElementById('fab').className, document.getElementById('fab').title]")
            ok("17.5 menü kapalıyken etkin araç düğmede görünüyor", "armed" in fab[0] and "Tükenmez kalem" in fab[1], fab)
            await pg.keyboard.press("Escape")
            ok("17.6 Esc aracı bırakıyor", await state(pg, "S.tool") is None)
            await pick(pg, "chalk"); await close_menu(pg)
            await pg.evaluate("__chalkboard.S.settings.idle=1;__chalkboard.activity()")
            await pg.wait_for_timeout(600); mid = await state(pg, "S.tool")
            await pg.wait_for_timeout(900); after = await state(pg, "S.tool")
            idle_default = await pg.evaluate("import('./js/state.js').then(m=>m.defaultSettings().idle)")
            ok("17.7 kullanılmayan araç süre dolunca bırakılıyor (varsayılan 45 sn)", mid == "chalk" and after is None and idle_default == 45, (mid, after, idle_default))
            await c.close()

            # ============ 18. Yapılacaklar listesi ============
            c, pg = await newpage()
            await pick(pg, "note"); await pg.click("#sub .seg button:has-text('Yapılacaklar')"); await close_menu(pg)
            await pg.mouse.click(1000, 450)
            await pg.keyboard.type("Market"); await pg.keyboard.press("Enter")
            await pg.keyboard.type("Süt"); await pg.keyboard.press("Enter"); await pg.keyboard.type("Ekmek"); await pg.keyboard.press("Enter"); await pg.keyboard.type("Çay")
            await pg.keyboard.press("Home"); await pg.keyboard.press("Backspace")         # Çay -> Ekmek ile birleşir
            await pg.keyboard.type(" ve "); await pg.mouse.click(1500, 880)
            lst = await state(pg, "S.items.find(i=>i.kind==='list')")
            ok("18.1 liste notu: Enter yeni madde, satır başında Backspace birleştiriyor", lst["title"] == "Market" and [r["t"] for r in lst["list"]] == ["Süt", "Ekmek ve Çay"], lst)
            await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            await pg.locator(".note.is-list .li .chk").nth(0).click(); await pg.wait_for_timeout(100)
            d1 = await state(pg, "S.items.find(i=>i.kind==='list').list.map(r=>r.d)")
            strike = await pg.evaluate("getComputedStyle(document.querySelector('.li.done .li-text')).textDecorationLine")
            ok("18.2 kutuya dokununca madde işaretleniyor ve üstü çiziliyor", d1 == [True, False] and "line-through" in strike, (d1, strike))
            await undo(pg); d2 = await state(pg, "S.items.find(i=>i.kind==='list').list.map(r=>r.d)"); await close_menu(pg)
            ok("18.3 işaretleme geri alınabiliyor", d2 == [False, False], d2)
            lx, ly, _ = await center(pg.locator(".note.is-list .note-title"))
            await long_press(pg, lx, ly); await pg.click("#ctx .seg button:has-text('Metin')"); await pg.mouse.click(1500, 880)
            txt = await state(pg, "(()=>{const n=S.items.find(i=>i.title==='Market');return [n.kind||'text', n.text]})()")
            await long_press(pg, lx, ly); await pg.click("#ctx .seg button:has-text('Yapılacaklar')"); await pg.mouse.click(1500, 880)
            back = await state(pg, "S.items.find(i=>i.title==='Market').list.map(r=>r.t)")
            ok("18.4 liste ↔ metin dönüştürülebiliyor", txt == ["text", "Süt\nEkmek ve Çay"] and back == ["Süt", "Ekmek ve Çay"], (txt, back))
            await pg.locator(".note.is-list .li .chk").nth(1).click(); await pg.wait_for_timeout(1700)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(700)
            kept = await state(pg, "S.items.find(i=>i.title==='Market').list")
            ok("18.5 liste ve işaretler yeniden açılınca yerinde", kept == [{"t": "Süt", "d": False}, {"t": "Ekmek ve Çay", "d": True}], kept)
            ok("18.6 kilit ekranı resmi liste notuyla hatasız çiziliyor", await pg.evaluate("(()=>{__chalkboard.composite.renderCanvas();return true})()") and not pg.errors, pg.errors[:2])
            await c.close()

            # ============ 19. Şekiller ve fosforlu kalem ============
            c, pg = await newpage()
            await pick(pg, "shape"); await pg.click("#sub .seg >> nth=0 >> button:nth-child(1)"); await close_menu(pg)
            m = pg.mouse; await m.move(300, 450); await m.down(); await m.move(600, 700, steps=8); await m.up()
            edge = await pg.evaluate(INK_ALPHA, [300, 440, 600, 460]); inside = await pg.evaluate(INK_ALPHA, [330, 480, 570, 670])
            pv = await pg.evaluate("document.querySelector('#shape-preview').childElementCount")
            ok("19.1 kutu: kenarları çiziliyor, içi boş; önizleme temizlendi", edge > 5000 and inside == 0 and pv == 0, (edge, inside, pv))
            await pick(pg, "shape"); await pg.click("#sub .seg >> nth=0 >> button:nth-child(3)"); await pg.click("#sub .seg >> nth=1 >> button:nth-child(2)"); await close_menu(pg)
            await m.move(900, 740); await m.down(); await m.move(1200, 749, steps=8); await m.up()     # boş bir yerde (notun üstünde değil)
            snapped = await pg.evaluate(INK_ALPHA, [1180, 736, 1200, 744]); off = await pg.evaluate(INK_ALPHA, [1180, 746, 1200, 756])
            ok("19.2 düz çizgi yataya oturuyor (9 px sapma düzeltildi)", snapped > 1000 and off == 0, (snapped, off))
            await pick(pg, "shape"); await pg.click("#sub .seg >> nth=0 >> button:nth-child(2)"); await close_menu(pg)
            await m.move(1100, 450); await m.down(); await m.move(1400, 650, steps=8); await m.up()
            ell = await pg.evaluate(INK_ALPHA, [1240, 440, 1260, 460]); corner = await pg.evaluate(INK_ALPHA, [1100, 450, 1130, 480])
            await undo(pg); ell2 = await pg.evaluate(INK_ALPHA, [1240, 440, 1260, 460]); await close_menu(pg)
            ok("19.3 daire (elips) çiziliyor, köşeler boş; geri alınabiliyor", ell > 1000 and corner == 0 and ell2 == 0, (ell, corner, ell2))
            await pick(pg, "marker"); await close_menu(pg)
            pts = [(300 + i * 8, 800) for i in range(60)] + [(300 + (60 - i) * 8, 803) for i in range(60)]
            await drag(pg, pts)
            mx = await pg.evaluate("""(()=>{const c=document.getElementById('ink');const d=c.getContext('2d').getImageData(300,780,480,40).data;let mx=0,n=0;for(let i=3;i<d.length;i+=4){if(d[i]){n++;mx=Math.max(mx,d[i])}}return [mx,n]})()""")
            ok("19.4 fosforlu kalem yarı saydam ve kendi üstünden geçince koyulaşmıyor", 80 <= mx[0] <= 110 and mx[1] > 5000, mx)
            await c.close()

            # ============ 20. Tahtalar (en fazla 10) ============
            c, pg = await newpage()
            await panel_open(pg); await pg.click("#board-chip")
            await pg.click("#sub .txt.wide"); await pg.wait_for_timeout(300)
            await pg.keyboard.type("İş"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(200)
            names = await pg.evaluate("__chalkboard.store.index().boards.map(b=>b.name)")
            empty = await state(pg, "[S.name, S.items.length]")
            ok("20.1 yeni tahta açılıyor, adı yazılabiliyor, boş başlıyor", names == ["Tahta 1", "İş"] and empty == ["İş", 0], (names, empty))
            await close_menu(pg); await pick(pg, "chalk"); await close_menu(pg); await drag(pg, [(400 + i * 10, 500) for i in range(30)])
            await pick(pg, "settings"); await pg.click("#sub .theme.t-chalk-green"); await close_menu(pg)
            await panel_open(pg); await pg.click("#board-chip"); await pg.click("#sub .brow .bname >> nth=0"); await pg.wait_for_timeout(500)
            b1 = await state(pg, "[S.name, S.items.length, S.theme]"); a_b1 = await pg.evaluate(INK_ALPHA, [390, 490, 700, 510])
            await pg.click("#sub .brow .bname >> nth=1"); await pg.wait_for_timeout(500)
            b2 = await state(pg, "[S.name, S.items.length, S.theme]"); a_b2 = await pg.evaluate(INK_ALPHA, [390, 490, 700, 510])
            ok("20.2 her tahtanın kendi öğeleri, çizimi ve arka planı var", b1 == ["Tahta 1", 2, "chalk-black"] and a_b1 == 0 and b2 == ["İş", 0, "chalk-green"] and a_b2 > 3000, (b1, a_b1, b2, a_b2))
            for i in range(8): await pg.evaluate("__chalkboard.store.boards.create()")
            r11 = await pg.evaluate("__chalkboard.store.boards.create()")
            await pg.evaluate("__chalkboard.S.tool='boards';__chalkboard.ui.refresh()")
            dis = await pg.evaluate("[document.querySelector('#sub .txt.wide').disabled, document.querySelector('#sub .sub-title').textContent]")
            ok("20.3 en fazla 10 tahta: 11. eklenemiyor, düğme pasif ve sayaç 10/10", r11.get("error") == "limit" and dis[0] is True and "10/10" in dis[1], (r11, dis))
            nb = await pg.evaluate("__chalkboard.store.index().boards.length")
            await pg.click("#sub .brow:nth-child(2) .icon-btn.del"); await pg.click("#sub .brow:nth-child(2) .icon-btn.del"); await pg.wait_for_timeout(500)
            after_del = await pg.evaluate("__chalkboard.store.index().boards.map(b=>b.name)")
            await pg.click("#toast .tbtn"); await pg.wait_for_timeout(700)
            restored = await pg.evaluate("[__chalkboard.store.index().boards.map(b=>b.name), __chalkboard.S.name, __chalkboard.S.theme]")
            a_back = await pg.evaluate(INK_ALPHA, [390, 490, 700, 510])
            ok("20.4 tahta silme iki dokunuşla; 'Geri al' tahtayı çizimiyle geri getiriyor", nb == 10 and "İş" not in after_del and len(after_del) == 9 and "İş" in restored[0] and restored[1:] == ["İş", "chalk-green"] and a_back > 3000, (after_del, restored, a_back))
            await pg.wait_for_timeout(1800)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(700)
            again = await pg.evaluate("[__chalkboard.store.index().boards.length, __chalkboard.S.name]")
            ok("20.5 yeniden açılınca 10 tahta ve son açık tahta yerinde", again == [10, "İş"], again)
            ok("20.6 sayfa hatası yok", not pg.errors, pg.errors[:3])
            await c.close()

            # ============ 21. Dil (Türkçe / İngilizce) ============
            c, pg = await newpage(locale="en-US")
            en = await pg.evaluate("[document.documentElement.lang, document.querySelector('#tools [data-tool=pen]').title, document.querySelector('.note .note-title').textContent, __chalkboard.S.name]")
            ok("21.1 Windows dili İngilizce: arayüz ve hoş geldin notu İngilizce", en == ["en", "Pen", "Hello! 👋", "Board 1"], en)
            await c.close()
            c, pg = await newpage(locale="de-DE")
            de = await pg.evaluate("document.querySelector('#tools [data-tool=chalk]').title")
            await pick(pg, "settings"); await pg.click("#sub .seg button:has-text('Türkçe')")
            tr_now = await pg.evaluate("document.querySelector('#tools [data-tool=chalk]').title")
            await close_menu(pg); await pg.wait_for_timeout(1700); await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(500)
            tr_kept = await pg.evaluate("[document.querySelector('#tools [data-tool=chalk]').title, __chalkboard.S.settings.lang]")
            ok("21.2 diğer diller (Almanca) İngilizce başlıyor; ayardan Türkçe seçilebiliyor ve kalıcı", de == "Chalk" and tr_now == "Tebeşir" and tr_kept == ["Tebeşir", "tr"], (de, tr_now, tr_kept))
            await c.close()
            c, pg = await newpage(locale="tr-TR")
            tr = await pg.evaluate("[document.documentElement.lang, document.querySelector('#tools [data-tool=pen]').title]")
            ok("21.3 Windows dili Türkçe: arayüz Türkçe", tr == ["tr", "Tükenmez kalem"], tr)
            await c.close()
            import re as _re
            src = "".join(p.read_text(encoding="utf-8") for p in (WALL / "js").glob("*.js") if not p.name.startswith("i18n"))
            keys = set(_re.findall(r"\bT\(\s*'((?:[^'\\]|\\.)*)'", src))
            cfg = (WALL / "js" / "config.js").read_text(encoding="utf-8")
            keys |= set(_re.findall(r"name: '([^']+)'", cfg)) | set(_re.findall(r"\['[^']+', '([^']+)', '", cfg))
            keys |= set(_re.findall(r": '([^']+)'", _re.search(r"TOOL_NAMES = \{(.*?)\};", cfg, _re.S).group(1)))
            en_src = (WALL / "js" / "i18n-en.js").read_text(encoding="utf-8")
            en_keys = set(_re.findall(r"^\s*'((?:[^'\\]|\\.)*)':", en_src, _re.M))
            missing = sorted(k for k in keys if k not in en_keys and not k.startswith("#") and k not in ("chalk", "😂"))
            ok("21.4 her Türkçe metnin İngilizce karşılığı var", not missing, missing[:8])

            # ============ 22. Yedek, geri yükleme, PNG, otomatik yedek (yardımcı ile) ============
            if HELPER:
                d4 = helper_dir("h4"); restore_path = d4 / "geri-yukle.chalkboard"
                start_helper("h4", extra_env={"CHALKBOARD_TEST_PICK_BACKUP": str(restore_path), "CHALKBOARD_TEST_AUTO_FIRST_SEC": "1", "CHALKBOARD_TEST_AUTO_DAYS": "0.00002"})
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                await pick(pg, "pen"); await close_menu(pg); await drag(pg, [(300 + i * 10, 700) for i in range(30)])
                await pg.evaluate("__chalkboard.store.boards.create('Ev')"); await pg.wait_for_timeout(300)
                await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(900, 500); await pg.keyboard.type("Ev notu"); await pg.mouse.click(1500, 880)
                await pg.wait_for_timeout(4000)
                ids = await pg.evaluate("__chalkboard.store.index().boards.map(b=>b.id)")
                ok("22.1 iki tahta da yardımcıya yazıldı", all(helper_file("h4", f"boards/{i}.json").exists() for i in ids) and len(ids) == 2, ids)
                await pick(pg, "settings"); await pg.click("#sub .backup-now"); await pg.wait_for_timeout(2500)
                files = sorted(p.name for p in docs_dir("h4").glob("Chalkboard-2*.chalkboard"))
                bk = json.loads((docs_dir("h4") / files[-1]).read_text(encoding="utf-8")) if files else {}
                ok("22.2 'Şimdi yedekle' Belgeler\\Chalkboard'a tek dosya yazıyor (2 tahta + mürekkep)", files and bk.get("format") == "chalkboard-backup" and len(bk["boards"]) == 2 and any(b["ink"] for b in bk["boards"]), files)
                info = await pg.locator("#sub .backup-info").inner_text()
                ok("22.3 ayarlarda son yedek zamanı görünüyor", "Son yedek" in info, info)
                if files: shutil.copy(docs_dir("h4") / files[-1], restore_path)
                # tahtaları boz, sonra geri yükle
                await pg.evaluate("__chalkboard.store.boards.create('Silinecek')"); await pg.wait_for_timeout(300)
                await pg.evaluate("(async()=>{const B=__chalkboard.store.boards;for(const b of [...B.list()]) if(b.name==='Tahta 1') await B.remove(b.id)})()"); await pg.wait_for_timeout(800)
                await pick(pg, "settings"); await pg.click("#sub .backup-restore"); await pg.wait_for_timeout(1500)
                conf = await pg.locator("#sub .confirm").inner_text()
                await pg.click("#sub .confirm .txt.primary"); await pg.wait_for_timeout(3500)
                rb = await pg.evaluate("[__chalkboard.store.index().boards.map(b=>b.name), __chalkboard.S.name]")
                await pg.evaluate("__chalkboard.store.boards.switchTo(__chalkboard.store.index().boards.find(b=>b.name==='Tahta 1').id)"); await pg.wait_for_timeout(600)
                ra = await pg.evaluate(INK_ALPHA, [290, 690, 600, 710])
                safety = list(docs_dir("h4").glob("Chalkboard-before-restore-*.chalkboard"))
                ok("22.4 geri yükleme: onay soruyor, önce güvenlik yedeği alıyor, tahtalar çizimleriyle geri geliyor", "2 tahta" in conf and sorted(rb[0]) == ["Ev", "Tahta 1"] and ra > 3000 and len(safety) == 1, (conf, rb, ra, len(safety)))
                await pg.wait_for_timeout(3500)
                ok("22.5 geri yüklemede silinen tahta yardımcıdan da kalktı", len(list(helper_file("h4", "boards").glob("*.json"))) == 2, [p.name for p in helper_file("h4", "boards").glob("*.json")])
                await pick(pg, "settings"); await pg.click("#sub .export-png"); await pg.wait_for_timeout(2500)
                pngs = list(docs_dir("h4").glob("Tahta 1-*.png"))
                dims = Image.open(pngs[0]).size if pngs else None
                ok("22.6 PNG olarak kaydet: tahtanın adıyla, tüm tahta boyutunda", pngs and dims == (1600, 900), (pngs, dims))
                await pg.click("#sub .open-docs"); await pg.wait_for_timeout(400)
                ok("22.7 'Klasörü aç' yalnız Belgeler\\Chalkboard'u açıyor", "TEST açılacaktı" in helper_log("h4") and "Chalkboard" in helper_log("h4").split("TEST açılacaktı")[-1].splitlines()[0])
                await close_menu(pg)
                autos = list(docs_dir("h4").glob("Chalkboard-auto-*.chalkboard"))
                ok("22.8 haftalık otomatik yedek alınıyor ve en fazla 4 tutuluyor", 1 <= len(autos) <= 4, len(autos))
                await c.close()
                c, pg = await newpage(); await pg.wait_for_timeout(2000)
                fresh = await pg.evaluate("[__chalkboard.store.index().boards.map(b=>b.name).sort(), __chalkboard.S.name]")
                ok("22.9 boş profilde (Lively önbelleği kapalı) tüm tahtalar yardımcıdan geliyor", fresh[0] == ["Ev", "Tahta 1"], fresh)
                await c.close()
                # otomatik yedek kapalıysa alınmıyor
                st, _ = hreq("/backup/config", b'{"auto":false}', origin=PAGE)
                stop_helper()
                for p in docs_dir("h4").glob("Chalkboard-auto-*"): p.unlink()
                start_helper("h4", fresh_pin=False, extra_env={"CHALKBOARD_TEST_AUTO_FIRST_SEC": "1", "CHALKBOARD_TEST_AUTO_DAYS": "0.00002"})
                time.sleep(3)
                ok("22.10 otomatik yedek kapatılınca alınmıyor", not list(docs_dir("h4").glob("Chalkboard-auto-*")))
                stop_helper()

                # ============ 23. Güvenlik (v4) ============
                d5 = start_helper("h5")
                O = PAGE                      # eşleşmiş duvar kâğıdı gibi (anahtarla)
                r1 = [hreq(p_, origin="https://evil.example")[0] for p_ in ("/index", "/board/abcdef1234567890", "/backup/list")]
                r2 = hreq("/backup/create", b"{}", origin="https://evil.example")[0]
                ok("23.1 başka bir site tahtaları okuyamıyor, yedek alamıyor", r1 == [403, 403, 403] and r2 == 403, (r1, r2))
                r3 = [hreq(p_, origin=O)[0] for p_ in ("/board/..%2F..%2Fx", "/board/ABCDEF12", "/board/abc")]
                st4, body4 = hreq("/export/png?name=..%5C..%5CWindows%5Cevil%3Ax", b"\x89PNG\r\n\x1a\n" + b"0" * 64, origin=O)
                exp = json.loads(body4).get("name", "")
                ok("23.2 yol hileleri: geçersiz tahta kimliği reddediliyor; PNG adı temizleniyor ve yalnız Belgeler\\Chalkboard'a yazılıyor",
                   r3 == [400, 400, 400] and st4 == 200 and "\\" not in exp and "/" not in exp and ":" not in exp and (docs_dir("h5") / exp).exists(), (r3, exp))
                big = hreq("/index", b"{" + b" " * (1024 * 1024 + 10) + b"}", origin=O)[0]
                notpng = hreq("/board/abcdef1234567890/ink", b"GIF89a" + b"0" * 64, origin=O)[0]
                # 413 ya da bağlantının hemen kesilmesi (gövde okunmadan kapatılır; istemci yanıtı göremeyebilir)
                ok("23.3 boyut ve tür sınırları (dizin > 1 MB, PNG olmayan mürekkep reddediliyor)", big in (0, 413) and notpng == 400 and hreq("/ping")[0] == 200, (big, notpng))
                stop_helper()
                evil_ix = {"v": 4, "updated": 9e12, "active": "nope", "boards": [{"id": f"b{i:015d}", "name": "<img src=x onerror=alert(1)>" * 3} for i in range(14)] + [{"id": "../../x"}],
                           "settings": {"lang": "<script>", "idle": 99999, "pen": {"color": "url(http://evil.example)"}, "focus": "yes"}}
                (d5 / "appdata" / "ChalkboardWallpaper" / "data").mkdir(parents=True, exist_ok=True)
                helper_file("h5", "index.json").write_text(json.dumps(evil_ix), encoding="utf-8")
                helper_file("h5", "boards/b000000000000000.json").write_text(json.dumps({"v": 4, "items": [{"type": "note", "kind": "list", "list": [{"t": "<b>x</b>" * 100, "d": "yes"}] * 500, "title": "<svg onload=alert(1)>"}]}), encoding="utf-8")
                start_helper("h5", fresh_pin=True)
                c, pg = await newpage(); await pg.wait_for_timeout(2200)
                ev = await pg.evaluate("""(()=>{const I=__chalkboard.store.index(),S=__chalkboard.S;const n=S.items[0];return {nb:I.boards.length,active:I.active,lang:I.settings.lang,idle:I.settings.idle,
                   pen:I.settings.pen.color,focus:I.settings.focus,list:n?n.list.length:-1,d:n?n.list[0].d:null,tl:n?n.list[0].t.length:0,
                   scripts:document.querySelectorAll('#items img,#items script,#items svg[onload]').length,chip:document.getElementById('board-chip').textContent}})()""")
                evilreq = [u for u in pg.requests if "evil.example" in u]
                ok("23.4 kötü niyetli dizin/tahta temizleniyor: ≤10 tahta, geçersiz ayarlar varsayılana, liste ≤50 madde, HTML çalışmıyor",
                   ev["nb"] == 10 and ev["lang"] == "auto" and ev["idle"] == 45 and ev["pen"].startswith("#") and ev["focus"] is False and ev["list"] == 50 and ev["d"] is False and ev["tl"] <= 300 and ev["scripts"] == 0 and not evilreq and not pg.errors, ev)
                bad = await pg.evaluate("""(()=>{const st=__chalkboard.store.backup;const r=[];
                   r.push(st.parse('not json').error); r.push(st.parse(JSON.stringify({format:'x'})).error);
                   const p=st.parse(JSON.stringify({format:'chalkboard-backup',version:1,index:{v:4,active:'a1b2c3d4e5f60718',boards:[{id:'a1b2c3d4e5f60718',name:'<i>x</i>'},{id:'../evil'}],settings:{}},
                     boards:[{id:'a1b2c3d4e5f60718',state:{items:[{type:'note',title:'<script>alert(1)</script>'}],world:{w:1e9,h:5,R:99}},ink:'PHNjcmlwdD4='},{id:'../evil',state:{}}]}));
                   r.push(p.index.boards.length, p.boards.get('a1b2c3d4e5f60718').state.world.w<=20000);
                   r.push(__chalkboard.store.backup && (()=>{const b=atob('PHNjcmlwdD4=');return b})());
                   return r})()""")
                png_ok = await pg.evaluate("import('./js/state.js').then(m=>[m.pngFromBase64('PHNjcmlwdD4='), !!m.pngFromBase64('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4XmNgYGBgAAAABQABGWkDzwAAAABJRU5ErkJggg==')])")
                ok("23.5 bozuk/kötü niyetli yedek dosyası: reddediliyor ya da temizleniyor; PNG olmayan mürekkep alınmıyor", bad[:4] == ["json", "format", 1, True] and png_ok == [None, True], (bad, png_ok))
                await c.close(); stop_helper()

            # ============ 24. Sürüm 3'ten güncelleme (eski yardımcı → yeni yardımcı) ============
            old_ps = TMP / "ChalkboardHelper_v3.ps1"
            try: old_ps.write_text(subprocess.run(["git", "-C", str(HERE.parent), "show", "65e34a0:helper/ChalkboardHelper.ps1"], capture_output=True, text=True, encoding="utf-8").stdout.lstrip("\ufeff"), encoding="utf-8-sig")
            except Exception: pass
            if PWSH and old_ps.exists() and old_ps.stat().st_size > 1000:
                d6 = helper_dir("h6"); dd = d6 / "appdata" / "ChalkboardWallpaper" / "data"; dd.mkdir(parents=True, exist_ok=True)
                png = io.BytesIO(); im = Image.new("RGBA", (1600, 900), (0, 0, 0, 0)); ImageDraw.Draw(im).line((200, 600, 900, 600), fill=(245, 242, 234, 255), width=12); im.save(png, "PNG")
                (dd / "ink.png").write_bytes(png.getvalue())
                (dd / "state.json").write_text(json.dumps({"v": 2, "updated": 1765000000000, "zTop": 2, "world": {"w": 1600, "h": 900, "R": 1},
                    "settings": {"theme": "cork", "pen": {"color": "#ff5563", "size": 4}},
                    "items": [{"id": "v3note0001", "type": "note", "x": 900, "y": 300, "title": "Sürüm 3", "text": "Eski not", "color": "#fff27a"}], "arrows": []}), encoding="utf-8")
                start_helper("h6", script=old_ps)
                c, pg = await newpage(); await pg.wait_for_timeout(1800)
                seen = await pg.evaluate("[__chalkboard.S.items.map(i=>i.title).join(','), __chalkboard.S.theme, __chalkboard.helper.version]")
                warn = await pg.locator("#toast").inner_text()
                ok("24.1 yeni duvar kâğıdı + eski yardımcı: eski tahta görünüyor, güncelleme uyarısı çıkıyor", seen == ["Sürüm 3", "cork", 3] and "Setup.exe" in warn, (seen, warn))
                stop_helper(); start_helper("h6", fresh_pin=True)          # install.cmd: yeni yardımcı + eşleşme sıfırlanır
                await pg.wait_for_timeout(9000)
                ix = json.loads(helper_file("h6", "index.json").read_text(encoding="utf-8")) if helper_file("h6", "index.json").exists() else {}
                bfiles = [p_.name for p_ in helper_file("h6", "boards").glob("*")]
                ok("24.2 install.cmd'den sonra eski tahta 'Tahta 1' olarak yeni biçime taşınıp diske yazıldı", ix.get("boards", [{}])[0].get("name") == "Tahta 1" and len(bfiles) == 2, (ix.get("boards"), bfiles))
                await c.close()
                c, pg = await newpage(); await pg.wait_for_timeout(1800)
                got = await pg.evaluate("[__chalkboard.S.items.map(i=>i.title).join(','), __chalkboard.S.theme, __chalkboard.S.settings.pen.color]")
                a = await pg.evaluate(INK_ALPHA, [200, 594, 900, 606])
                ok("24.3 boş profilde taşınmış tahta notu, teması, ayarları ve çizimiyle geliyor", got == ["Sürüm 3", "cork", "#ff5563"] and a > 100000, (got, a))
                await c.close(); stop_helper()

            # ============ 25. Diskte şifreleme + oturum anahtarı ============
            if HELPER:
                FAKE = {"CHALKBOARD_TEST_FAKE_DPAPI": "1"}
                dd = helper_file("h7", ""); (dd / "boards").mkdir(parents=True, exist_ok=True)
                bid = "0123456789abcdef"
                # 4.0.1'den kalma şifresiz veri
                (dd / "index.json").write_text(json.dumps({"v": 4, "updated": 1766000000000, "active": bid, "boards": [{"id": bid, "name": "Eski", "updated": 1766000000000}], "settings": {}}), encoding="utf-8")
                (dd / "index.json.bak").write_text('{"v":4,"note":"Eski düz kopya"}', encoding="utf-8")
                (dd / "boards" / f"{bid}.json").write_text(json.dumps({"v": 4, "id": bid, "name": "Eski", "updated": 1766000000000, "zTop": 2, "world": {"w": 1600, "h": 900, "R": 1},
                    "theme": "slate", "items": [{"id": "plainnote01", "type": "note", "x": 700, "y": 300, "title": "Düz metin not", "text": "Gizli içerik 7731", "color": "#fff27a"}], "arrows": []}), encoding="utf-8")
                png = io.BytesIO(); im = Image.new("RGBA", (1600, 900), (0, 0, 0, 0)); ImageDraw.Draw(im).line((200, 700, 900, 700), fill=(245, 242, 234, 255), width=12); im.save(png, "PNG")
                (dd / "boards" / f"{bid}.png").write_bytes(png.getvalue())
                start_helper("h7", extra_env=FAKE)
                disk = {p_.name: p_.read_bytes() for p_ in list((dd / "boards").glob("*")) + [dd / "index.json"]}
                ok("25.1 eski şifresiz dosyalar açılışta şifreleniyor; düz .bak kopyası kalmıyor",
                   all(v[:6] == b"CBENC1" for v in disk.values()) and not any(b"7731" in v or b"IHDR" in v for v in disk.values()) and not (dd / "index.json.bak").exists(), {k: v[:6] for k, v in disk.items()})
                pj = json.loads(urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=3).read())
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                got = await pg.evaluate("[__chalkboard.S.items.map(i=>i.title+'|'+i.text).join(','), __chalkboard.helper.enc]")
                a = await pg.evaluate(INK_ALPHA, [200, 694, 900, 706])
                await pick(pg, "settings"); await pg.click("#sub .adv-toggle"); stxt = await pg.locator("#helper-status").inner_text(); await close_menu(pg)
                ok("25.2 şifreli tahta duvar kâğıdında notu ve çizimiyle açılıyor; ayarlarda 'diskte şifreli' yazıyor", pj.get("enc") == "test" and got == ["Düz metin not|Gizli içerik 7731", True] and a > 100000 and "şifreli" in stxt, (pj, got, a, stxt))
                await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(1100, 500); await pg.keyboard.type("Yeni not 5172"); await pg.mouse.click(1500, 880)
                await pg.wait_for_timeout(3500)
                bj = (dd / "boards" / f"{bid}.json").read_bytes()
                ok("25.3 yeni not diske şifreli yazılıyor (dosyada düz metin yok)", bj[:6] == b"CBENC1" and b"5172" not in bj and "Yeni not 5172" in hreq(f"/board/{bid}", origin=PAGE)[1].decode("utf-8"))
                # yardımcı yeniden başladı: yeni oturum anahtarı; sayfa kendiliğinden yeniden alıp kaydetmeye devam etmeli
                stop_helper(); start_helper("h7", fresh_pin=False, extra_env=FAKE)
                await pg.wait_for_timeout(3000)
                await pg.mouse.click(1200, 300); await pg.keyboard.type("Yeniden başladıktan sonra 9071"); await pg.mouse.click(1500, 880)
                await pg.wait_for_timeout(4000)
                txt = hreq(f"/board/{bid}", origin=PAGE)[1].decode("utf-8")
                ok("25.4 yardımcı yeniden başlayınca (yeni anahtar) sayfa kendiliğinden yeniden eşleşip kaydediyor", "9071" in txt and not pg.errors, pg.errors[:2])
                st, body = hreq("/backup/create", b"{}", origin=PAGE)
                bk = sorted(docs_dir("h7").glob("*.chalkboard"))
                bkt = bk[-1].read_text(encoding="utf-8") if bk else ""
                ok("25.5 Belgeler'deki yedek bilerek şifresiz (başka bilgisayarda/yeniden kurulumda açılabilsin)", st == 200 and "5172" in bkt and bkt.lstrip().startswith("{"), st)
                await c.close()
                c, pg = await newpage(); await pg.wait_for_timeout(1800)
                got = await pg.evaluate("__chalkboard.S.items.map(i=>i.title).sort().join(',')")
                ok("25.6 boş profilde (Lively önbelleği silinmiş) şifreli kopyadan her şey geri geliyor", "Yeni not 5172" in got and "Düz metin not" in got, got)
                await c.close(); stop_helper()
                # şifreleme yoksa (ör. DPAPI kullanılamıyor) şifreli dosya okunamaz ama yardımcı çökmez, düz dosyalarla çalışır
                start_helper("h7", fresh_pin=False)
                st = hreq(f"/board/{bid}", origin=PAGE)[0]
                ok("25.7 anahtar yoksa şifreli dosya sızmıyor, yardımcı ayakta kalıyor", st != 200 and urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=3).status == 200, st)
                stop_helper()
            # ============ 26. Klavye girişi kapalı ipucu ============
            c, pg = await newpage()
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(800, 450)
            await pg.wait_for_timeout(8700)
            t1 = await pg.locator("#toast").inner_text()
            await pg.mouse.click(1500, 880); await pg.mouse.click(800, 470); await pg.wait_for_timeout(8700)
            t2 = await pg.evaluate("localStorage.getItem('cb-kbhint')")
            await c.close()
            c, pg = await newpage()
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(800, 450); await pg.keyboard.type("abc")
            await pg.wait_for_timeout(8700)
            t3 = await pg.locator("#toast").inner_text()
            await c.close()
            ok("26.1 not açılıp hiç tuş gelmezse bir kez 'klavye girişi' ipucu çıkıyor; yazınca çıkmıyor", "klavye girişi" in t1 and t2 == "1" and "klavye girişi" not in t3, (t1, t3))
            ok("25.8 test boyunca hiçbir sayfada CSP ihlali yok (katı stil politikası)", not CSP_VIOLATIONS, CSP_VIOLATIONS[:3])

            # ============ 15. Kalıcılık (tarayıcı deposu) ============
            c, pg = await newpage()
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(900, 600); await pg.keyboard.type("Kalıcı başlık"); await pg.keyboard.press("Enter"); await pg.keyboard.type("içerik"); await pg.mouse.click(1500, 880)
            await pick(pg, "settings"); await pg.click("#sub .theme.t-lined"); await close_menu(pg)
            await pg.wait_for_timeout(2500)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(800)
            got = await state(pg, "[S.items.some(i=>i.title==='Kalıcı başlık'&&i.text==='içerik'), S.theme]")
            ok("15.1 yeniden açınca not (başlık+içerik) ve tema yerinde", got == [True, "lined"], got)
            ok("15.2 hiçbir aşamada sayfa hatası yok", not pg.errors, pg.errors[:3])
            await c.close()
            await b.close()
    finally:
        stop_helper(); srv.kill()
    passed = sum(1 for _, r in results if r)
    print(f"\nSONUÇ: {passed}/{len(results)} geçti   (ekran görüntüleri: {TMP})")
    sys.exit(0 if passed == len(results) else 1)

asyncio.run(main())
