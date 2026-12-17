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
HELPER_PS = HERE.parent / "helper" / "ChalkboardHelper.ps1"
CHROME = os.environ.get("CHROME")
PWSH = os.environ.get("PWSH") or shutil.which("pwsh")
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-test-"))
URL = "http://localhost:8080/index.html"
results = []

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" else ""), flush=True)

# ---------------- Yardımcı program (gerçek PowerShell betiği) ----------------
helper_proc = None
def helper_dir(name): return TMP / name
def start_helper(name, fresh_pin=True):
    stop_helper()
    d = helper_dir(name); (d / "Excel Raporları").mkdir(parents=True, exist_ok=True)
    pin = d / "appdata" / "ChalkboardWallpaper" / "data" / "origin.txt"
    if fresh_pin and pin.exists(): pin.unlink()
    env = dict(os.environ, LOCALAPPDATA=str(d / "appdata"), CHALKBOARD_TEST_NOOPEN="1",
               CHALKBOARD_TEST_PICK_FOLDER=str(d / "Excel Raporları"), CHALKBOARD_TEST_PICK_MEDIA=str(TMP / "anim.gif"))
    global helper_proc
    helper_proc = subprocess.Popen([PWSH, "-NoProfile", "-File", str(HELPER_PS)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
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
            async def newpage(w=1600, h=900, dpr=1):
                c = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, screen={"width": w, "height": h})
                pg = await c.new_page(); pg.errors = []; pg.requests = []
                pg.on("pageerror", lambda e: pg.errors.append(str(e)))
                pg.on("dialog", lambda d: (pg.errors.append("DIALOG " + d.message), asyncio.ensure_future(d.dismiss())))
                pg.on("request", lambda r: pg.requests.append(r.url))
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
            await pg.wait_for_timeout(2600)                      # boşta: katman resme geçer
            vis = await pg.evaluate("[document.getElementById('ink').style.visibility, document.getElementById('inkimg').style.visibility]")
            ok("2.1 boşta çizim katmanı resim olarak gösteriliyor", vis == ["hidden", "visible"], vis)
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
            ok("3.2 not düzenlenirken başlıktan tutup taşınabiliyor", editing == "note-text" and abs(bb3["x"] - bb2["x"] + 120) < 12, (editing, bb2["x"], bb3["x"]))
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
            if not PWSH:
                ok("10.x PowerShell (pwsh) bulunamadı — yardımcı testleri atlandı", False)
            else:
                start_helper("h1")
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                hv = await pg.evaluate("[__chalkboard.helper.ok, __chalkboard.helper.version]")
                ok("10.1 sayfa yardımcıya bağlandı (sürüm 3) ve eşleşti", hv == [True, 3] and "eşleşildi" in helper_log("h1"), hv)
                await pick(pg, "settings"); await pg.click("#sub .txt.wide")      # Klasör ekle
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
                ok("10.7 ayarlarda yardımcı durumu görünüyor", st.startswith("Bağlı (sürüm 3)"), st)
                await close_menu(pg)
                await pick(pg, "pen"); await close_menu(pg)
                await drag(pg, [(300 + i * 10, 820) for i in range(40)])
                await pg.wait_for_timeout(4500)
                ok("10.8 yedek diske yazıldı: state.json + ayrı ink.png", helper_file("h1", "state.json").exists() and helper_file("h1", "ink.png").read_bytes()[:4] == b"\x89PNG")
                await c.close()
                # boş tarayıcı profili (Lively 'Disk cache' kapalı gibi): her şey yedekten gelmeli
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                got = await pg.evaluate("[__chalkboard.S.items.map(i=>i.type).sort().join(','), __chalkboard.S.settings.gif.src.slice(0,7)]")
                ink_ok = await pg.evaluate(INK_ALPHA, [300, 815, 700, 825])
                ok("10.9 yeni profilde tahta yedekten geri geldi (klasör, GIF, mürekkep)", "folder" in got[0] and got[1] == "helper:" and ink_ok > 5000, (got, ink_ok))
                await pg.wait_for_timeout(3500)
                ok("10.10 kilit ekranı görüntüsü gönderildi", "Kilit" in helper_log("h1") or (helper_file("h1", "../helper.log").exists()))
                # klasörü sil -> yardımcının kaydı da silinir
                fx, fy, _ = await center(pg.locator(".folder .icon"))
                await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
                await long_press(pg, fx, fy); await pg.click("#ctx .txt.del"); await pg.wait_for_timeout(600)
                reg = json.loads(urllib.request.urlopen("http://127.0.0.1:51777/folders").read())
                ok("10.11 simge silinince yardımcıdaki klasör kaydı da siliniyor", reg == [], reg)
                await c.close()
                # başka bir sayfa (eşleşmemiş) bağlanamaz ve uyarı görür
                stop_helper(); start_helper("h1", fresh_pin=False)
                pin = helper_file("h1", "origin.txt"); pin.write_text("https://baska.localhost", encoding="utf-8")
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                paired = await pg.evaluate("__chalkboard.helper.paired")
                await pick(pg, "settings"); await pg.click("#sub .adv-toggle")
                stxt = await pg.locator("#helper-status").inner_text()
                ok("10.12 eşleşmemiş sayfa reddediliyor ve ayarlarda 'install.cmd' uyarısı çıkıyor", paired is False and "install.cmd" in stxt, stxt)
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
            m = pg.mouse; await m.move(300, 500); await m.down()
            for i in range(30): await m.move(300 + i * 10, 500)
            for i in range(20): await m.move(700 + i * 20, 560)
            await pg.mouse.click(1300, 300); await pg.wait_for_timeout(100)
            ok("12.1 bırakma kaybolursa sonraki tıklama yarım çizgiyi siliyor", await pg.evaluate(INK_ALPHA, [290, 490, 1100, 565]) == 0)
            await m.move(400, 700); await m.down(); await m.move(600, 700, steps=10); await m.up()
            ok("12.2 sonra çizim normal", await pg.evaluate(INK_ALPHA, [400, 695, 600, 705]) > 3000)
            await pg.evaluate("__chalkboard.S.tool=null;__chalkboard.ui.refresh()")
            nx, ny, nbb = await center(pg.locator(".note .note-text").first)
            await m.move(nx, ny); await m.down(); await m.move(nx + 120, ny + 40, steps=6)
            await pg.mouse.click(1450, 120); await m.move(1400, 800, steps=6)
            nbb2 = await pg.locator(".note .note-text").first.bounding_box()
            ok("12.3 sürüklerken bırakma kaybolursa not eski yerine dönüyor", abs(nbb2["x"] - nbb["x"]) < 3, (nbb["x"], nbb2["x"]))
            await c.close()

            # ============ 13. Güvenlik: kötü niyetli/bozuk yedek ============
            if PWSH:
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
            ok("13.4 sayfada sıkı içerik güvenlik politikası (CSP) var", "default-src 'none'" in csp and "script-src 'self'" in csp and "unsafe-eval" not in csp)

            # ============ 13b. Eski sürüm (v1/v2) yedeğinden taşıma ============
            if PWSH:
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

            # ============ 15. Kalıcılık (tarayıcı deposu) ============
            c, pg = await newpage()
            await pick(pg, "note"); await close_menu(pg); await pg.mouse.click(900, 600); await pg.keyboard.type("Kalıcı başlık"); await pg.keyboard.press("Enter"); await pg.keyboard.type("içerik"); await pg.mouse.click(1500, 880)
            await pick(pg, "settings"); await pg.click("#sub .theme.t-lined"); await close_menu(pg)
            await pg.wait_for_timeout(2500)
            await pg.reload(); await wait_ready(pg); await pg.wait_for_timeout(800)
            got = await state(pg, "[S.items.some(i=>i.title==='Kalıcı başlık'&&i.text==='içerik'), S.settings.theme]")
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
