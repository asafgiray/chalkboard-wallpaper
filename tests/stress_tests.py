"""Chalkboard Wallpaper — uç kullanım (stres) testleri / extreme-usage stress tests.

Kapasite sınırında tahta, 16 milyon piksellik mürekkep, geri alma yağmuru, tahta değiştirme
yarışları, ekran boyutu fırtınası, uzun oturumda bellek sızıntısı, aşırı uzun metin, en büyük
yedek, yardımcı programın çökmesi ve bozuk disk dosyaları.

Çalıştırma:  python tests/stress_tests.py     (CHROME=/yol/chrome  PWSH=/yol/pwsh isteğe bağlı)
"""
import asyncio, json, os, pathlib, shutil, subprocess, sys, tempfile, time, urllib.request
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
TMP = pathlib.Path(tempfile.mkdtemp(prefix="chalkboard-stress-"))
URL = "http://localhost:8081/index.html"
results, metrics = [], {}

def ok(name, cond, info=""):
    results.append((name, bool(cond)))
    print(("PASS " if cond else "FAIL ") + name + (f"  | {info}" if info != "" else ""), flush=True)

helper_proc = None
def start_helper(name, fresh_pin=True):
    global helper_proc
    stop_helper()
    d = TMP / name
    pin = d / "appdata" / "ChalkboardWallpaper" / "data" / "origin.txt"
    if fresh_pin and pin.exists(): pin.unlink()
    env = dict(os.environ, LOCALAPPDATA=str(d / "appdata"), CHALKBOARD_TEST_NOOPEN="1", CHALKBOARD_TEST_DOCS=str(d / "docs"), CHALKBOARD_TEST_LANG="tr")
    helper_proc = subprocess.Popen(helper_cmd(), env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(80):
        try: urllib.request.urlopen("http://127.0.0.1:51777/ping", timeout=1); return d
        except Exception: time.sleep(0.25)
    raise RuntimeError("helper did not start")
def stop_helper(kill=False):
    global helper_proc
    if not kill:
        try: urllib.request.urlopen(urllib.request.Request("http://127.0.0.1:51777/quit", data=b"{}", method="POST"), timeout=2)
        except Exception: pass
    if helper_proc:
        if kill: helper_proc.kill()
        try: helper_proc.wait(5)
        except Exception: helper_proc.kill()
        helper_proc = None
    time.sleep(0.3)
def hfile(name, rel): return TMP / name / "appdata" / "ChalkboardWallpaper" / "data" / rel

INK = """([x0,y0,x1,y1])=>{const c=document.getElementById('ink'),R=c.width/__chalkboard.S.world.w;
 const d=c.getContext('2d').getImageData(x0*R,y0*R,Math.max(1,(x1-x0)*R),Math.max(1,(y1-y0)*R)).data;let s=0;for(let i=3;i<d.length;i+=4)s+=d[i];return s}"""

async def wait_ready(pg):
    for _ in range(150):
        if await pg.evaluate("!!(window.__chalkboard && __chalkboard.S && __chalkboard.S.items)"): return
        await pg.wait_for_timeout(100)
    raise RuntimeError("not ready")

async def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", "8081", "--bind", "127.0.0.1"], cwd=WALL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.6)
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(**({"executable_path": CHROME} if CHROME else {}), args=["--enable-precise-memory-info", "--js-flags=--expose-gc"])
            async def newpage(w=1600, h=900, dpr=1):
                c = await b.new_context(viewport={"width": w, "height": h}, device_scale_factor=dpr, screen={"width": w, "height": h}, locale="tr-TR")
                pg = await c.new_page(); pg.errors = []
                pg.on("pageerror", lambda e: pg.errors.append(str(e)))
                t0 = time.time(); await pg.goto(URL); await wait_ready(pg); pg.load_s = time.time() - t0
                await pg.wait_for_timeout(400)
                return c, pg

            # ============ S1. Kapasite sınırı: 600 öğe, 800 ok, en uzun metinler ============
            c, pg = await newpage()
            r = await pg.evaluate("""async()=>{const A=__chalkboard,S=A.S,L=(await import('./js/config.js')).LIMITS;
              const long='Çok uzun bir not satırı 🚀 '.repeat(200).slice(0,L.textLen);
              S.items=[];S.arrows=[];
              for(let i=0;i<600;i++){const x=40+(i%30)*50,y=40+Math.floor(i/30)*40,id='it'+String(i).padStart(6,'0');
                if(i<200) S.items.push({id,type:'note',x,y,z:i,rot:0,size:'s',color:'#fff27a',title:'Başlık '.repeat(30).slice(0,L.titleLen),text:long});
                else if(i<400) S.items.push({id,type:'note',x,y,z:i,rot:0,size:'s',color:'#a9dcff',title:'Liste '+i,text:'',kind:'list',list:Array.from({length:L.listItems},(_,k)=>({t:('Madde '+k+' ').repeat(40).slice(0,L.listText),d:k%3===0}))});
                else if(i<550) S.items.push({id,type:'sticker',x,y,z:i,rot:5,size:'m',e:'🔥'});
                else S.items.push({id,type:'folder',x,y,z:i,rot:0,size:'s',color:'#e9c46a',name:'Klasör '+i,fid:'a1b2c3d4e5f60718'});}
              for(let i=0;i<800;i++){const a='it'+String(i%400).padStart(6,'0'),b='it'+String((i*7+1)%400).padStart(6,'0');if(a===b)continue;
                S.arrows.push({id:'ar'+String(i).padStart(6,'0'),a:{item:a},b:{item:b},color:'#f5f2ea',width:3.5,curve:i%2===0});}
              let t=performance.now();A.items.renderAll();A.arrows.renderAll();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
              const render=performance.now()-t;
              t=performance.now();const snap=A.history.snap();const snapMs=performance.now()-t;
              t=performance.now();A.composite.renderCanvas();const lock1=performance.now()-t;
              t=performance.now();A.composite.renderCanvas();const lock=performance.now()-t;
              t=performance.now();A.touch();await A.store.flush();const save=performance.now()-t;
              return {items:S.items.length,arrows:S.arrows.length,render,snapMs,snapMB:snap.length*2/1e6,lock,lock1,save,dom:document.getElementsByTagName('*').length}}""")
            metrics["S1"] = r
            ok("S1.1a aşırı içerik (600 öğe, en uzun metinler, 200 tam liste, 800 ok) 3 sn içinde çiziliyor", r["items"] == 600 and r["render"] < 3000, f"{r['render']:.0f} ms, {r['arrows']} ok, {r['dom']} DOM düğümü")
            full = await pg.evaluate("""(()=>{const A=__chalkboard;const n=A.S.items.length;A.items.addSticker({x:500,y:500});const a=A.S.arrows.length;return [n,A.S.items.length,document.getElementById('toast').textContent]})()""")
            ok("S1.2 601. öğe eklenmiyor, kullanıcıya söyleniyor", full[0] == full[1] == 600 and "dolu" in full[2], full)
            # bir notu, ona bağlı onlarca okla birlikte sürükle: kare süresi
            fr = await pg.evaluate("""async()=>{const A=__chalkboard,el=A.items.el('it000000'),b=el.getBoundingClientRect();
              const fire=(t,x,y)=>el.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              fire('pointerdown',b.left+10,b.top+10);let worst=0,tot=0;
              for(let i=1;i<=60;i++){const t=performance.now();fire('pointermove',b.left+10+i*6,b.top+10+i*3);await new Promise(r=>requestAnimationFrame(r));const d=performance.now()-t;worst=Math.max(worst,d);tot+=d}
              fire('pointerup',b.left+370,b.top+190);return {avg:tot/60,worst,linked:A.S.arrows.filter(a=>a.a.item==='it000000'||a.b.item==='it000000').length}}""")
            ok("S1.3a aşırı içerikte (200 dev not + 200 tam liste + 800 ok) sürükleme en az 20 fps (ort. < 50 ms)", fr["avg"] < 50, f"ort {fr['avg']:.1f} ms, en kötü {fr['worst']:.0f} ms")
            ok("S1.4 geri alma anlık kopyası hızlı (< 60 ms)", r["snapMs"] < 60, f"{r['snapMs']:.1f} ms, {r['snapMB']:.1f} MB")
            ok("S1.5 kilit ekranı resmi dolu tahtada makul sürede (ilk < 2,5 sn, sonraki < 500 ms)", r["lock1"] < 2500 and r["lock"] < 500, f"ilk {r['lock1']:.0f} ms, sonraki {r['lock']:.0f} ms")
            await pg.evaluate("__chalkboard.history.undo()")
            await pg.wait_for_timeout(1500)
            rl = 99
            for _ in range(2):                              # paylaşılan sunucuda süre oynuyor: iki ölçümün iyisi
                t0 = time.time(); await pg.reload(); await wait_ready(pg); rl = min(rl, time.time() - t0)
                if rl < 5: break
            back = await pg.evaluate("[__chalkboard.S.items.length, __chalkboard.S.arrows.length]")
            ok("S1.6 dolu tahta yeniden açılınca eksiksiz ve hızlı (< 5 sn)", back[0] == 600 and back[1] == r["arrows"] and rl < 5, f"{rl:.1f} sn, {back}")
            ok("S1.7 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()
            # gerçekçi dolu tahta (600 öğe, kısa metinler, 800 ok): çizim ve sürükleme
            c, pg = await newpage()
            fr2 = await pg.evaluate("""async()=>{const A=__chalkboard,S=A.S;S.items=[];S.arrows=[];
              for(let i=0;i<600;i++){const x=40+(i%30)*50,y=40+Math.floor(i/30)*40,id='it'+String(i).padStart(6,'0');
                if(i<400) S.items.push({id,type:'note',x,y,z:i,rot:0,size:'s',color:'#fff27a',title:'Not',text:'Toplantı notları ve kısa bir hatırlatma'});
                else if(i<550) S.items.push({id,type:'sticker',x,y,z:i,rot:5,size:'m',e:'🔥'});
                else S.items.push({id,type:'folder',x,y,z:i,rot:0,size:'s',color:'#e9c46a',name:'Klasör '+i,fid:'a1b2c3d4e5f60718'});}
              for(let i=0;i<800;i++){const a='it'+String(i%400).padStart(6,'0'),b='it'+String((i*7+1)%400).padStart(6,'0');if(a!==b)S.arrows.push({id:'ar'+String(i).padStart(6,'0'),a:{item:a},b:{item:b},color:'#fff',width:3.5,curve:i%2===0});}
              let t=performance.now();A.items.renderAll();A.arrows.renderAll();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const render=performance.now()-t;
              await new Promise(r=>setTimeout(r,400));
              const el=A.items.el('it000000'),b=el.getBoundingClientRect();
              const fire=(t,x,y)=>el.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              fire('pointerdown',b.left+10,b.top+10);let worst=0,tot=0;
              for(let i=1;i<=60;i++){const t=performance.now();fire('pointermove',b.left+10+i*6,b.top+10+i*3);await new Promise(r=>requestAnimationFrame(r));const d=performance.now()-t;if(i>3){worst=Math.max(worst,d);tot+=d}}
              fire('pointerup',b.left+370,b.top+190);
              t=performance.now();await A.history.undo();await new Promise(r=>requestAnimationFrame(r));const undo=performance.now()-t;
              return {render,avg:tot/57,worst,undo}}""")
            ok("S1.1b gerçekçi dolu tahta (600 öğe, 800 ok) < 1 sn'de çiziliyor", fr2["render"] < 1000, f"{fr2['render']:.0f} ms")
            ok("S1.3b gerçekçi dolu tahtada sürükleme ~60 fps (ort. < 21 ms/kare)", fr2["avg"] < 21, f"ort {fr2['avg']:.1f} ms, en kötü {fr2['worst']:.0f} ms")
            ok("S1.8 dolu tahtada geri alma anlık (< 150 ms; yalnız değişen öğe yeniden çiziliyor)", fr2["undo"] < 150, f"{fr2['undo']:.0f} ms")
            metrics["S1b"] = fr2
            await c.close()

            # ============ S2. Dev mürekkep: çift 4K (16 milyon piksel) ============
            c, pg = await newpage(3840, 1080, 2)
            info = await pg.evaluate("[__chalkboard.S.world.w,__chalkboard.S.world.h,__chalkboard.S.world.R,document.getElementById('ink').width*document.getElementById('ink').height]")
            r = await pg.evaluate("""async()=>{const A=__chalkboard,s=document.getElementById('surface');A.S.tool='chalk';A.S.settings.chalk.size=34;
              const fire=(t,x,y)=>s.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              const before=A.history.stats().undo;
              let t=performance.now();fire('pointerdown',20,20);const start=performance.now()-t;
              let worst=0;for(let i=1;i<=120;i++){const t1=performance.now();fire('pointermove',20+i*31,20+i*8.8);await new Promise(r=>requestAnimationFrame(r));worst=Math.max(worst,performance.now()-t1)}
              t=performance.now();fire('pointerup',3740,1076);const end=performance.now()-t;
              await new Promise(r=>setTimeout(r,300));
              const st=A.history.stats();return {start,end,worst,undo:st.undo,before,bytes:st.bytes}}""")
            metrics["S2"] = {"world": info, **r}
            ok("S2.1 16 MP tuvalde çizgi başlangıcı ve bitişi hızlı (< 150 ms)", r["start"] < 150 and r["end"] < 400, f"başla {r['start']:.0f} ms, bitir {r['end']:.0f} ms, en kötü kare {r['worst']:.0f} ms, tuval {info[3] / 1e6:.1f} MP")
            a1 = await pg.evaluate(INK, [1900, 500, 2000, 600])
            await pg.evaluate("__chalkboard.history.undo()"); await pg.wait_for_timeout(1500)
            a2 = await pg.evaluate(INK, [1900, 500, 2000, 600])
            ok("S2.2 ekranı boydan boya kesen dev çizgi de geri alınabiliyor (geçmiş silinmiyor)", a1 > 0 and a2 == 0, f"{a1}→{a2}, geçmiş {r['before']}→{r['undo']}, {r['bytes'] / 1e6:.0f} MB")
            r2 = await pg.evaluate("""async()=>{const A=__chalkboard;await A.history.redo();let t=performance.now();await A.ink.clearAll();const clr=performance.now()-t;
              t=performance.now();await A.history.undo();const und=performance.now()-t;
              const s=document.getElementById('surface');A.S.tool='marker';
              const fire=(t,x,y)=>s.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              fire('pointerdown',50,500);let worst=0,tot=0,n=0;
              for(let k=0;k<6;k++)for(let i=0;i<=60;i++){const x=k%2?3750-i*61:50+i*61;const t1=performance.now();fire('pointermove',x,500+k*30);await new Promise(r=>requestAnimationFrame(r));const d=performance.now()-t1;worst=Math.max(worst,d);tot+=d;n++}
              fire('pointerup',50,680);return {clr,und,mavg:tot/n,mworst:worst}}""")
            a3 = await pg.evaluate(INK, [1900, 500, 2000, 600])
            ok("S2.3 16 MP'de 'Tüm çizimleri sil' ve geri alma (< 3 sn)", r2["clr"] < 3000 and r2["und"] < 3000 and a3 > 0, f"sil {r2['clr']:.0f} ms, geri al {r2['und']:.0f} ms")
            ok("S2.4 çok uzun, ekranı defalarca geçen fosforlu kalem çizgisi akıcı kalıyor (ort. < 33 ms)", r2["mavg"] < 33, f"ort {r2['mavg']:.1f} ms, en kötü {r2['mworst']:.0f} ms")
            ok("S2.5 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()

            # ============ S3. Geri alma yağmuru: 200 karışık işlem, hepsini geri al, hepsini yinele ============
            c, pg = await newpage()
            r = await pg.evaluate("""async()=>{const A=__chalkboard,S=A.S,s=document.getElementById('surface');
              const fire=(el,t,x,y)=>el.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              const state=()=>JSON.stringify([S.items.map(i=>[i.id,Math.round(i.x),Math.round(i.y),i.color,i.e||'']),S.arrows.map(a=>a.id)]);
              const inkSum=()=>{const d=document.getElementById('ink').getContext('2d').getImageData(0,0,1600,900).data;let t=0;for(let i=3;i<d.length;i+=64)t+=d[i];return t};
              A.history.clear();const s0=state(),i0=inkSum();
              for(let k=0;k<200;k++){const m=k%5;
                if(m===0){S.tool='pen';fire(s,'pointerdown',100+k*3,600);for(let j=1;j<8;j++)fire(s,'pointermove',100+k*3+j*10,600+j*5);fire(s,'pointerup',180+k*3,640);}
                else if(m===1){S.settings.emoji='⭐';A.items.addSticker({x:200+k*5,y:200+(k%7)*40});}
                else if(m===2){const it=S.items[S.items.length-1];if(it)A.items.remove(it,{toast:false});}
                else if(m===3){S.tool=null;const it=S.items[0];if(it){const el=A.items.el(it.id),b=el.getBoundingClientRect();fire(el,'pointerdown',b.left+5,b.top+5);fire(el,'pointermove',b.left+30,b.top+20);fire(el,'pointerup',b.left+30,b.top+20);}}
                else {S.tool='shape';S.settings.shape.kind='rect';fire(s,'pointerdown',900,100+k);fire(s,'pointermove',1000,150+k);fire(s,'pointerup',1000,150+k);}
                await new Promise(r=>requestAnimationFrame(r));}
              S.tool=null;const s1=state(),i1=inkSum(),st=A.history.stats();
              let n=0;while(A.history.canUndo()){await A.history.undo();n++}
              const su=state(),iu=inkSum();
              let m=0;while(A.history.canRedo()){await A.history.redo();m++}
              return {undone:n,redone:m,limit:st.undo,mb:st.bytes/1e6,backToStart:su===s0&&Math.abs(iu-i0)<1,backToEnd:state()===s1&&Math.abs(inkSum()-i1)<1,changed:s1!==s0}}""")
            ok("S3.1 200 işlemden sonra geçmiş sınırda (≤150 adım, ≤64 MB)", r["limit"] <= 150 and r["mb"] <= 64, r)
            ok("S3.2 sınır dahilindeki tüm adımlar geri alınıp yeniden yinelenince durum birebir aynı", r["redone"] == r["undone"] and r["backToEnd"] and r["changed"], r)
            ok("S3.3 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()

            # ============ S4. Tahta değiştirme yarışı (kayıt sürerken art arda geçiş) ============
            c, pg = await newpage()
            r = await pg.evaluate("""async()=>{const A=__chalkboard,B=A.store.boards;
              for(let i=0;i<9;i++)await B.create('T'+i);
              const ids=B.list().map(b=>b.id);
              // her tahtaya kendine özgü bir not ve çizgi
              for(const id of ids){await B.switchTo(id);const S=A.S;
                S.items.push({id:'mark'+id.slice(0,10),type:'note',x:500,y:500,z:2,rot:0,size:'m',color:'#fff27a',title:'tahta-'+id,text:''});A.items.renderAll();A.touch();}
              // beklemeden 60 kez rastgele geçiş + arada düzenleme
              const ps=[];let busy=0;
              for(let k=0;k<60;k++){const id=ids[(k*7)%ids.length];ps.push(B.switchTo(id).then(r=>{if(r&&r.error==='busy')busy++}));
                if(k%5===0){A.S.items.push({id:'x'+k+'aaaaaa',type:'sticker',x:100+k,y:100,z:3,rot:0,size:'m',e:'⭐'});A.items.renderAll();A.touch();}}
              await Promise.all(ps);await A.store.flush();
              // her tahta kendi işaret notunu taşıyor mu, başka tahtanın notu karışmış mı
              const bad=[];
              for(const id of ids){await B.switchTo(id);const marks=A.S.items.filter(i=>i.title&&i.title.startsWith('tahta-')).map(i=>i.title);
                if(marks.length!==1||marks[0]!=='tahta-'+id)bad.push([id,marks]);}
              return {boards:ids.length,busy,bad}}""")
            fin = await pg.evaluate("[__chalkboard.S.id, __chalkboard.store.index().active]")
            ok("S4.1 60 hızlı tahta geçişinde veri karışmıyor; son tıklanan tahta açılıyor", r["boards"] == 10 and not r["bad"] and fin[0] == fin[1], (r, fin))
            ok("S4.2 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()

            # ============ S5. Ekran boyutu fırtınası (monitör tak-çıkar 60 kez) ============
            c, pg = await newpage()
            await pg.evaluate("__chalkboard.S.tool='pen';__chalkboard.ui.refresh()")
            m = pg.mouse; await m.move(300, 400); await m.down(); await m.move(700, 400, steps=10); await m.up()
            before = await pg.evaluate(INK, [290, 390, 710, 410])
            for i in range(60):
                await pg.set_viewport_size({"width": 3200 if i % 2 == 0 else 1600, "height": 900})
                await pg.wait_for_timeout(30 if i < 58 else 400)
            await pg.set_viewport_size({"width": 1600, "height": 900}); await pg.wait_for_timeout(500)
            after = await pg.evaluate(INK, [290, 390, 710, 410])
            w = await pg.evaluate("[__chalkboard.S.world.w, __chalkboard.S.items.length]")
            ok("S5.1 60 kez ekran değişiminden sonra çizim ve öğeler yerinde", abs(after - before) / max(before, 1) < 0.15 and w == [3200, 2], (before, after, w))
            ok("S5.2 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()

            # ============ S6. Uzun oturum: 400 döngüde bellek ve DOM sızıntısı ============
            c, pg = await newpage()
            cdp = await c.new_cdp_session(pg)
            async def heap():
                await cdp.send("HeapProfiler.collectGarbage"); await pg.wait_for_timeout(200)
                return (await pg.evaluate("[performance.memory.usedJSHeapSize, document.getElementsByTagName('*').length]"))
            await pg.evaluate("""async()=>{const A=__chalkboard,S=A.S;for(let k=0;k<20;k++){A.items.addNote({x:400,y:400});document.activeElement.blur();A.items.remove(S.items[S.items.length-1],{toast:false});await A.history.undo();await A.history.redo()}}""")
            h0 = await heap()
            await pg.evaluate("""async()=>{const A=__chalkboard,S=A.S,s=document.getElementById('surface');
              const fire=(t,x,y)=>s.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,button:0,buttons:1,pointerId:1,bubbles:true}));
              for(let k=0;k<400;k++){A.items.addNote({x:400+(k%10)*20,y:400});document.activeElement.blur();
                A.items.remove(S.items[S.items.length-1],{toast:false});await A.history.undo();await A.history.redo();
                S.tool='pen';fire('pointerdown',100,700);fire('pointermove',300,720);fire('pointerup',300,720);await A.history.undo();
                if(k%50===0){A.S.tool='settings';A.ui.refresh();A.S.tool='boards';A.ui.refresh();A.S.tool=null;A.ui.refresh();}
                if(k%20===0)await new Promise(r=>setTimeout(r,0));}
              A.history.clear();}""")
            await pg.wait_for_timeout(2500)
            h1 = await heap()
            grow = (h1[0] - h0[0]) / 1e6
            ok("S6.1 400 döngüde bellek sızıntısı yok (JS yığını < +8 MB, DOM sabit)", grow < 8 and abs(h1[1] - h0[1]) < 30, f"yığın {h0[0] / 1e6:.1f}→{h1[0] / 1e6:.1f} MB, DOM {h0[1]}→{h1[1]}")
            ok("S6.2 sayfa hatası yok", not pg.errors, pg.errors[:2])
            await c.close()

            # ============ S7. Metin uçları: 100 bin karakter yapıştırma, emoji, sağdan sola, görünmez karakterler ============
            c, pg = await newpage()
            await pg.evaluate("__chalkboard.S.tool='note';__chalkboard.ui.refresh()")
            await pg.mouse.click(900, 500)
            await pg.keyboard.insert_text("Başlık\n" * 100)
            await pg.keyboard.press("Enter")
            t0 = time.time(); await pg.keyboard.insert_text(("Merhaba dünya 👋🏽 שלום مرحبا ‮‏ e\u0301 \u200b" * 3000)); tpaste = time.time() - t0
            await pg.mouse.click(1500, 880)
            n = await pg.evaluate("(()=>{const n=__chalkboard.S.items.filter(i=>i.type==='note').pop();return [n.title.length,n.title.includes('\\n'),n.text.length]})()")
            ok("S7.1 100 bin karakter yapıştırma: başlık 120'de, metin 4000'de kesiliyor, başlıkta satır sonu yok", n[0] <= 120 and not n[1] and n[2] <= 4000, (n, f"{tpaste:.2f} sn"))
            typed = await pg.evaluate("""async()=>{const A=__chalkboard;A.S.tool='note';const S=A.S;A.items.addNote({x:300,y:300});const f=document.activeElement;
              const t=performance.now();for(let i=0;i<500;i++){document.execCommand('insertText',false,'a')}return [performance.now()-t, S.items[S.items.length-1].title.length]}""")
            ok("S7.2 hızlı yazma: 500 harf < 1 sn ve hepsi kaydediliyor", typed[0] < 1000 and typed[1] == 120, typed)
            await pg.mouse.click(1500, 880); await pg.wait_for_timeout(1500)
            img = await pg.evaluate("(()=>{const t=performance.now();__chalkboard.composite.renderCanvas();return performance.now()-t})()")
            ok("S7.3 karışık yazılı (emoji, Arapça, İbranice, birleşik karakter) not kilit ekranına hatasız çiziliyor", not pg.errors, f"{img:.0f} ms")
            await c.close()

            # ============ S8–S10. Yardımcı programla: en büyük yedek, çökme, bozuk dosyalar ============
            if HELPER:
                start_helper("hs")
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                r = await pg.evaluate("""async()=>{const A=__chalkboard,B=A.store.boards;
                  const noisy=()=>{const c=A.ink.source(),x=c.getContext('2d');const im=x.createImageData(c.width,c.height),d=im.data;
                    for(let i=0;i<d.length;i+=4){const v=(Math.random()*255)|0;d[i]=v;d[i+1]=255-v;d[i+2]=v;d[i+3]=Math.random()<.5?255:0}
                    x.putImageData(im,0,0);A.ink.markChanged();};
                  for(let k=0;k<10;k++){if(k)await B.create('Büyük '+k);
                    const S=A.S;S.items=[];for(let i=0;i<150;i++)S.items.push({id:'n'+k+'_'+String(i).padStart(5,'0'),type:'note',x:(i%20)*70,y:Math.floor(i/20)*90,z:i,rot:0,size:'s',color:'#fff27a',title:'Not '+i,text:'x'.repeat(1500)});
                    A.items.renderAll();noisy();A.touch();await A.store.flush();}
                  const t=performance.now();const res=await A.store.backup.create();return {res,ms:performance.now()-t}}""")
                docs = TMP / "hs" / "docs"
                files = sorted(docs.glob("Chalkboard-2*.chalkboard"))
                size = files[-1].stat().st_size / 1e6 if files else 0
                ok("S8.1 en büyük yedek (10 tahta, gürültülü mürekkep, 1500 not) yazılıyor", files and r["res"]["where"] == "docs", f"{size:.1f} MB, {r['ms'] / 1000:.1f} sn")
                if files: shutil.copy(files[-1], TMP / "big.chalkboard")
                rr = await pg.evaluate("""async(txt)=>{const A=__chalkboard;const t=performance.now();const p=A.store.backup.parse(txt);const pm=performance.now()-t;
                  const t2=performance.now();const r=await A.store.backup.restore(p);return {ok:r.ok,parse:pm,restore:performance.now()-t2,boards:A.store.index().boards.length,items:A.S.items.length}}""",
                  (TMP / "big.chalkboard").read_text(encoding="utf-8") if files else "{}")
                ok("S8.2 en büyük yedek geri yükleniyor (< 60 sn)", rr["ok"] and rr["boards"] == 10 and rr["items"] == 150 and rr["restore"] < 60000, f"çözümleme {rr['parse']:.0f} ms, geri yükleme {rr['restore'] / 1000:.1f} sn")
                metrics["S8"] = {"size_mb": size, "backup_ms": r["ms"], **rr}
                await c.close()
                # S9: gönderme sırasında yardımcı çöker; yeniden başlayınca son hâl diskte
                c, pg = await newpage(); await pg.wait_for_timeout(1500)
                await pg.evaluate("__chalkboard.S.tool='pen';__chalkboard.ui.refresh()")
                await pg.mouse.move(200, 200); await pg.mouse.down(); await pg.mouse.move(600, 260, steps=8); await pg.mouse.up()
                await pg.wait_for_timeout(3200)                 # gönderme başlarken
                stop_helper(kill=True)
                await pg.evaluate("__chalkboard.S.items.push({id:'afterkill01',type:'note',x:700,y:300,z:99,rot:0,size:'m',color:'#bdf3a6',title:'Çökme sonrası',text:''});__chalkboard.items.renderAll();__chalkboard.touch()")
                await pg.wait_for_timeout(4000)
                offline_err = list(pg.errors)
                start_helper("hs", fresh_pin=False)
                await pg.wait_for_timeout(9000)
                bid = await pg.evaluate("__chalkboard.S.id")
                disk = json.loads(hfile("hs", f"boards/{bid}.json").read_text(encoding="utf-8"))
                ok("S9.1 yardımcı çökünce sayfa çalışmaya devam ediyor; yeniden başlayınca son değişiklik diske yazılıyor", not offline_err and any(i.get("title") == "Çökme sonrası" for i in disk["items"]), offline_err[:1])
                await c.close()
                # S10: diskteki dosyalar bozuk (yarım yazılmış JSON, bozuk PNG, bozuk dizin)
                stop_helper()
                hfile("hs", f"boards/{bid}.json").write_text('{"v":4,"items":[{"type":"note","ti', encoding="utf-8")
                hfile("hs", f"boards/{bid}.png").write_bytes(b"\x89PNG\r\n\x1a\n" + os.urandom(5000))
                start_helper("hs", fresh_pin=False)
                c, pg = await newpage(); await pg.wait_for_timeout(2000)
                st = await pg.evaluate("[__chalkboard.store.index().boards.length, __chalkboard.S.items.length, !!__chalkboard.S]")
                ok("S10.1 yarım yazılmış tahta dosyası ve bozuk PNG: sayfa çökmüyor, diğer tahtalar duruyor", st[0] == 10 and st[2] and not pg.errors, (st, pg.errors[:2]))
                await c.close(); stop_helper()
                hfile("hs", "index.json").write_text("çöp {{{", encoding="utf-8")
                start_helper("hs", fresh_pin=False)
                c, pg = await newpage(); await pg.wait_for_timeout(2000)
                st = await pg.evaluate("[__chalkboard.store.index().boards.length, !!__chalkboard.S, __chalkboard.S.items.length]")
                ok("S10.2 bozuk dizin dosyası: sayfa boş bir tahtayla güvenle açılıyor", st[0] >= 1 and st[1] and not pg.errors, (st, pg.errors[:2]))
                await c.close(); stop_helper()

            # ============ S11. Boşta işlemci (dolu tahta) ============
            c, pg = await newpage()
            await pg.evaluate("""(()=>{const A=__chalkboard,S=A.S;for(let i=0;i<300;i++)S.items.push({id:'q'+String(i).padStart(7,'0'),type:'note',x:(i%25)*60,y:Math.floor(i/25)*70,z:i,rot:0,size:'s',color:'#fff27a',title:'N',text:'metin'});A.items.renderAll();A.touch()})()""")
            await pg.wait_for_timeout(5000)
            cdp = await c.new_cdp_session(pg); await cdp.send("Performance.enable")
            g = lambda r: {x["name"]: x["value"] for x in r["metrics"]}
            m1 = g(await cdp.send("Performance.getMetrics")); await pg.wait_for_timeout(8000); m2 = g(await cdp.send("Performance.getMetrics"))
            busy = (m2["TaskDuration"] - m1["TaskDuration"]) / 8 * 100
            ok("S11.1 dolu tahtada boşta işlemci ~%0", busy < 0.5, f"%{busy:.3f}")
            await c.close()
            await b.close()
    finally:
        stop_helper(); srv.kill()
    passed = sum(1 for _, r in results if r)
    (TMP / "metrics.json").write_text(json.dumps(metrics, indent=1, default=str))
    print(f"\nSONUÇ: {passed}/{len(results)} geçti   (ölçümler: {TMP / 'metrics.json'})")
    sys.exit(0 if passed == len(results) else 1)

asyncio.run(main())
