"""Chalkboard Wallpaper otomatik testleri (Windows gerekmez).
Çalıştırma:  pip install playwright && playwright install chromium && python tests/run_tests.py
Yardımcı programın yerine tests/mock_helper.py kullanılır (aynı HTTP arayüzü)."""
import asyncio, json, os, sys, shutil, subprocess, time, math, urllib.request
from playwright.async_api import async_playwright
import tempfile, pathlib
HERE=pathlib.Path(__file__).resolve().parent
T=tempfile.mkdtemp(prefix="chalkboard-test-"); WALL=str(HERE.parent/"wallpaper")
CHROME=os.environ.get("CHROME")  # örn. /usr/bin/google-chrome; boşsa Playwright Chromium
URL="http://localhost:8080/index.html"
results=[]
def ok(name, cond, info=""):
    results.append((name, bool(cond), info)); print(("PASS " if cond else "FAIL ")+name+("  | "+str(info) if info else ""))
helper=None
def start_helper(d):
    global helper; stop_helper()
    helper=subprocess.Popen([sys.executable,str(HERE/"mock_helper.py"),d]); time.sleep(0.6)
def stop_helper():
    global helper
    if helper: helper.kill(); helper.wait(); helper=None; time.sleep(0.3)
def state(d):
    p=d+"/state.json"; return json.load(open(p)) if os.path.exists(p) else None
INK_ALPHA="""([x0,y0,x1,y1])=>{const c=document.getElementById('ink'),k=c.width/innerWidth;
 const d=c.getContext('2d').getImageData(x0*k,y0*k,Math.max(1,(x1-x0)*k),Math.max(1,(y1-y0)*k)).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i];return s}"""
async def draw(pg, pts, tool=None):
    m=pg.mouse; await m.move(*pts[0]); await m.down()
    for p in pts[1:]: await m.move(*p)
    await m.up()
async def pick(pg, tool):
    if await pg.locator("#panel").is_hidden(): await pg.click("#fab")
    on = await pg.locator(f'[data-tool="{tool}"]').get_attribute("class") or ""
    if "on" not in on: await pg.click(f'[data-tool="{tool}"]')

async def main():
    srv=subprocess.Popen([sys.executable,"-m","http.server","8080","--bind","127.0.0.1"],cwd=WALL,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(0.5)
    async with async_playwright() as p:
        b=await p.chromium.launch(**({"executable_path":CHROME} if CHROME else {}))
        async def newpage(w=1600,h=900,dpr=1):
            c=await b.new_context(viewport={"width":w,"height":h},device_scale_factor=dpr)
            pg=await c.new_page(); errs=[]
            pg.on("pageerror",lambda e: errs.append(str(e)))
            await pg.goto(URL); await pg.wait_for_timeout(1500); return c,pg,errs

        # ---------- T1: helper kapalı, ilk açılış ----------
        stop_helper()
        c,pg,errs=await newpage()
        n=await pg.evaluate("[__chalkboard.state.notes.length, __chalkboard.state.stickers.length]")
        ok("T1 ilk açılışta hoş geldin notu", n==[1,1], n)
        await c.close()

        # ---------- T2: Lively 'Disk cache' kapalı + açılışta helper geç başlıyor ----------
        D=T+"/h2"; shutil.rmtree(D,ignore_errors=True)
        start_helper(D)
        c,pg,errs=await newpage()
        for sel in ['.sticker','.note']:   # hoş geldin öğelerini sil (basılı tut -> Sil)
            bb=await pg.locator(sel).first.bounding_box(); await pg.mouse.move(bb['x']+bb['width']/2,bb['y']+bb['height']/2)
            await pg.mouse.down(); await pg.wait_for_timeout(700); await pg.mouse.up(); await pg.click('#ctx .del'); await pg.wait_for_timeout(250)
        await pick(pg,"pen"); await draw(pg,[(700+i*8,250) for i in range(60)])
        await pick(pg,"note"); await pg.mouse.click(1300,500); await pg.keyboard.type("Kalıcı not"); await pg.mouse.click(1200,850)
        await pg.wait_for_timeout(3500)
        saved=state(D)
        ok("T2a yedek diske yazıldı", saved and any(x.get("text")=="Kalıcı not" for x in saved["notes"]), saved and len(saved["notes"]))
        await c.close(); stop_helper()
        # yeniden başlatma: tarayıcı deposu boş (yeni profil), helper 5 sn sonra açılıyor
        c,pg,errs=await newpage()
        await pg.wait_for_timeout(1000)
        start_helper(D)
        await pg.wait_for_timeout(5000)
        texts=await pg.evaluate("__chalkboard.state.notes.map(n=>n.text)")
        ok("T2b helper geç açılınca tahta yedekten geri geldi", "Kalıcı not" in texts and not any("Merhaba" in t for t in texts), texts)
        alpha=await pg.evaluate(INK_ALPHA,[700,245,1100,255])
        ok("T2c kalem çizgisi de geri geldi", alpha>20000, alpha)
        saved2=state(D)
        ok("T2d yedeğin üstüne hoş geldin ekranı yazılmadı", saved2 and not any("Merhaba" in x.get("text","") for x in saved2["notes"]), [x.get("text") for x in saved2["notes"]])
        await c.close(); stop_helper()

        # ---------- T3: helper açılmadan önce çizim yapıldı -> birleştir ----------
        c,pg,errs=await newpage()
        await pick(pg,"chalk"); await draw(pg,[(700+i*8,850) for i in range(60)])
        await pick(pg,"note"); await pg.mouse.click(1000,620); await pg.keyboard.type("Yeni"); await pg.mouse.click(1500,880)
        start_helper(D); await pg.wait_for_timeout(6000)
        texts=await pg.evaluate("__chalkboard.state.notes.map(n=>n.text)")
        a_old=await pg.evaluate(INK_ALPHA,[700,245,1100,255]); a_new=await pg.evaluate(INK_ALPHA,[700,840,1100,860])
        ok("T3 eski yedek + yeni eklenenler birleşti", "Kalıcı not" in texts and "Yeni" in texts and not any("Merhaba" in t for t in texts) and a_old>20000 and a_new>20000, (texts,a_old,a_new))
        await pg.wait_for_timeout(3000)
        s3=state(D); ok("T3b birleşik hâl yedeğe yazıldı", s3 and {"Kalıcı not","Yeni"}<= {x["text"] for x in s3["notes"]}, [x["text"] for x in s3["notes"]])
        await c.close()

        # ---------- T4: çizerken bırakma kayboldu (Lively'de başka pencere öne gelince) ----------
        stop_helper()
        c,pg,errs=await newpage(); await pick(pg,"pen"); await pg.click("#fab")
        m=pg.mouse; await m.move(300,500); await m.down()
        for i in range(30): await m.move(300+i*10,500)            # bırakma hiç gelmiyor; hareketler gelmeye devam ediyor
        for i in range(20): await m.move(700+i*20,560)
        a_before=await pg.evaluate(INK_ALPHA,[700,555,1100,565])
        await pg.mouse.click(1300,300)                            # kullanıcı masaüstüne dönüp tıklıyor
        await pg.wait_for_timeout(300)
        a_after=await pg.evaluate(INK_ALPHA,[290,490,1100,565])
        ok("T4 bırakma kaybolunca: istenmeyen çizgi bir sonraki tıklamada tamamen siliniyor", a_before>0 and a_after==0, (a_before,a_after))
        await m.move(400,700); await m.down(); await m.move(600,700,steps=10); await m.up()
        ok("T4b sonra normal çizim çalışıyor", await pg.evaluate(INK_ALPHA,[400,695,600,705])>5000)
        await c.close()

        # ---------- T5: not sürüklerken bırakma kayboldu -> yeni tıklamada bırakılır ----------
        start_helper(D)
        c,pg,errs=await newpage(); await pg.wait_for_timeout(1500)
        note=pg.locator(".note").first; bb=await note.bounding_box()
        m=pg.mouse; await m.move(bb["x"]+50,bb["y"]+50); await m.down(); await m.move(bb["x"]+150,bb["y"]+80,steps=5)
        await pg.mouse.click(1450,120)          # bırakma hiç gelmedi; kullanıcı başka yere tıklıyor
        await m.move(1400,800,steps=10)
        bb2=await note.bounding_box()
        ok("T5 sürüklerken bırakma kaybolunca not bir sonraki tıklamada eski yerine dönüyor", abs(bb2["x"]-bb["x"])<3, (bb["x"],bb2["x"]))
        # ---------- T6: çift gelen tuşlar ----------
        await pg.mouse.click(bb2["x"]+40,bb2["y"]+bb2["height"]-20)
        await pg.keyboard.press("End")
        await pg.evaluate("""()=>{const t=document.activeElement;
          for(const ch of ['x','x']) t.dispatchEvent(new KeyboardEvent('keydown',{key:ch,code:'KeyX',bubbles:true,cancelable:true}));}""")
        dup = await pg.evaluate("""async()=>{const t=document.activeElement; const r=[];
          const e1=new KeyboardEvent('keydown',{key:'q',code:'KeyQ',bubbles:true,cancelable:true}); t.dispatchEvent(e1);
          const e2=new KeyboardEvent('keydown',{key:'q',code:'KeyQ',bubbles:true,cancelable:true}); t.dispatchEvent(e2);
          await new Promise(r=>setTimeout(r,60));
          const e3=new KeyboardEvent('keydown',{key:'q',code:'KeyQ',bubbles:true,cancelable:true}); t.dispatchEvent(e3);
          return [e1.defaultPrevented,e2.defaultPrevented,e3.defaultPrevented]}""")
        ok("T6 25 ms içindeki ikinci aynı tuş engelleniyor, normal tekrar engellenmiyor", dup==[False,True,False], dup)
        await pg.keyboard.type("hello", delay=40)
        txt=await pg.evaluate("document.activeElement.innerText")
        ok("T6b normal hızda yazı eksiksiz (çift harf 'll' korunuyor)", txt.endswith("hello"), repr(txt[-12:]))

        # ---------- T7: biçimli metin yapıştırma ----------
        await pg.evaluate("""()=>{const t=document.activeElement;const dt=new DataTransfer();
          dt.setData('text/html','<b style="font-size:80px;color:red">KALIN</b><img src="x">');dt.setData('text/plain','KALIN');
          t.dispatchEvent(new ClipboardEvent('paste',{clipboardData:dt,bubbles:true,cancelable:true}));}""")
        html=await pg.evaluate("document.activeElement.innerHTML")
        ok("T7 yapıştırınca not biçimsiz kalıyor", "<b" not in html and "<img" not in html, html[-60:])
        await pg.mouse.click(1200,850)

        # ---------- T8: Ctrl+Z artık tahtayı geri almıyor ----------
        await pick(pg,"pen"); await draw(pg,[(300+i*8,880) for i in range(40)]); await pg.click("#fab")
        await pg.keyboard.press("Control+z")
        a=await pg.evaluate(INK_ALPHA,[300,875,600,885])
        ok("T8 Ctrl+Z çizimi silmiyor (Gezgin'in geri alması ile çakışmaz)", a>5000, a)

        # ---------- T9: Kilit ekranı görüntüsü gönderildi ----------
        await pg.wait_for_timeout(3500)
        ok("T9 kilit ekranı görüntüsü helper'a ham JPEG olarak gitti", os.path.exists(D+"/lock.jpg") and open(D+"/lock.jpg","rb").read(2)==b"\xff\xd8" and os.path.getsize(D+"/lock.jpg")>10000, os.path.getsize(D+"/lock.jpg") if os.path.exists(D+"/lock.jpg") else None)

        # ---------- T14: başka bir web sitesi yedeği okuyamaz / kilit ekranını değiştiremez ----------
        ev=await c.new_page(); await ev.goto("about:blank")
        r=await ev.evaluate("""async()=>{const o={};
          try{const x=await fetch('http://127.0.0.1:51777/state');o.read=await x.text()}catch(e){o.read='ENGELLENDİ'}
          try{await fetch('http://127.0.0.1:51777/snapshot',{method:'POST',headers:{'Content-Type':'text/plain'},body:'x'});o.write='?'}catch(e){o.write='ENGELLENDİ'}
          return o}""")
        await ev.close()
        ok("T14 yabancı sayfa yedeği okuyamıyor", r["read"]=="ENGELLENDİ", r)
        # ---------- T10: boşta kaynak kullanımı ----------
        cdp=await c.new_cdp_session(pg); await cdp.send("Performance.enable")
        m1={x["name"]:x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        await pg.wait_for_timeout(10000)
        m2={x["name"]:x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        busy=(m2["TaskDuration"]-m1["TaskDuration"])/10*100
        ok("T10 boşta CPU kullanımı ~0 (10 sn ölçüm)", busy<1, f"%{busy:.3f} ana iş parçacığı, JS heap {m2['JSHeapUsedSize']/1e6:.1f} MB")
        # fare başka pencerede gezerken (Lively hareketleri hep iletir)
        m1={x["name"]:x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        t0=time.time()
        for i in range(300): await pg.mouse.move(200+(i*7)%1200, 200+(i*3)%600)
        dt=time.time()-t0
        m2={x["name"]:x["value"] for x in (await cdp.send("Performance.getMetrics"))["metrics"]}
        per=(m2["TaskDuration"]-m1["TaskDuration"])*1000/300
        ok("T10b fare hareketi başına maliyet boş sayfaya yakın (<0.6 ms; boş sayfa ~0.25 ms)", per<0.6, f"{per:.2f} ms/hareket")
        # T13: çizimden sonra tuval gizlenip resim gösteriliyor ve görüntü aynı
        await pick(pg,"chalk"); await draw(pg,[(400+i*6,120) for i in range(80)]); await pg.click("#fab")
        vis_during=await pg.evaluate("document.getElementById('ink').style.visibility")
        await pg.wait_for_timeout(1500)
        st=await pg.evaluate("[document.getElementById('ink').style.visibility, document.getElementById('inkimg').naturalWidth, document.getElementById('ink').width]")
        ok("T13 çizimden sonra katman resme geçti (tuval gizli, resim aynı boyutta)", vis_during=="visible" and st[0]=="hidden" and st[1]==st[2], (vis_during,st))
        await pg.screenshot(path=T+"/t13_idle.png")
        await c.close()

        # ---------- T11: 4K ekran, yoğun tebeşir: çizim hızı ve kayıt boyutu ----------
        c,pg,errs=await newpage(1920,1080,2)
        await pick(pg,"chalk"); await pg.click('#sub .sizes .sz:nth-child(5)')
        res=await pg.evaluate("""async()=>{const ink=document.getElementById('ink'),surf=document.getElementById('surface');let worst=0,total=0,n=0;
          for(let s=0;s<40;s++){const y=60+s*25; const fire=(type,x)=>surf.dispatchEvent(new PointerEvent(type,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
            fire('pointerdown',60);
            for(let x=60;x<1860;x+=12){const t0=performance.now();fire('pointermove',x);const d=performance.now()-t0;worst=Math.max(worst,d);total+=d;n++;}
            fire('pointerup',1860);}
          const t0=performance.now(); const blob=await new Promise(r=>ink.toBlob(r,'image/png')); const enc=performance.now()-t0;
          return {avg:total/n, worst, encMs:enc, pngMB:blob.size/1e6}}""")
        ok("T11 4K ekranda en kalın tebeşir: hareket başına ortalama < 4 ms", res["avg"]<4, f"ort {res['avg']:.2f} ms, en kötü {res['worst']:.1f} ms")
        ok("T11b ekranı tamamen dolduran tebeşir kaydı makul boyutta", res["pngMB"]<40, f"PNG {res['pngMB']:.1f} MB, kodlama {res['encMs']:.0f} ms")
        await pg.screenshot(path=T+"/t11_4k.png")
        await c.close()

        # ---------- T12: ekran çözünürlüğü değişince ----------
        c,pg,errs=await newpage(1600,900)
        await pg.set_viewport_size({"width":1280,"height":720}); await pg.wait_for_timeout(800)
        inside=await pg.evaluate("[...document.querySelectorAll('.item')].every(e=>{const r=e.getBoundingClientRect();return r.left>-50&&r.top>-50&&r.left<innerWidth&&r.top<innerHeight})")
        ok("T12 çözünürlük değişince öğeler ekranda kalıyor", inside)
        allerrs=errs
        await c.close(); await b.close()
    stop_helper(); srv.kill()
    print("\nSONUÇ: %d/%d geçti"%(sum(r[1] for r in results),len(results)))
asyncio.run(main())
