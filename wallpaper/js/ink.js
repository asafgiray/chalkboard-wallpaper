// Mürekkep katmanı: kalem, tebeşir, fosforlu kalem, silgi, şekiller (kutu, daire, çizgi).
//
// Performans notları
// - Çizim, fare olaylarında değil ekran karesinde (requestAnimationFrame) toplu yapılır.
// - Tuval "desynchronized" açılır: Chromium çizimi ekrana daha az gecikmeyle gönderir.
// - Tebeşir, her harekette yüzlerce nokta yerine önceden hazırlanmış grenli damgalarla çizilir.
// - Boştayken çizim katmanı düz bir <img> olarak gösterilir (tam ekran tuval her fare
//   hareketinde yeniden birleştirilir; Lively fare hareketlerini başka uygulamalardayken de iletir).
//   Çizim başladığı an tuval gösterilir ve resim GİZLENİR: silgi anında görünür.
// - PNG kodlama ayrı iş parçacığında (Worker + OffscreenCanvas) yapılır: takılma olmaz.
// - Fosforlu kalem her karede çizginin tamamını tek yol olarak yeniden çizer (yalnız değişen
//   dikdörtgende): saydam boya kendi üstüne binince koyulaşıp lekelenmez.
// - Şekiller de kalem gibi doğrudan bu tuvale çizilir: her karede yalnız değişen dikdörtgen çizim öncesi
//   kopyadan geri konur. (Eskiden ayrı bir SVG katmanıydı; gerçek bilgisayarda gecikmeli beliriyordu.)
// - Geri al kayıtları piksel OKUMADAN (getImageData) tuval kopyasıyla alınır: okuma ekran kartını bekletir,
//   tekrarlanınca Chromium tuvali yavaş (yazılım) yola düşürür.
import {app} from './app.js';
import {$, canvas, clamp, pngSize, pngSafe} from './util.js';
import {LIMITS, MARKER_ALPHA, PALETTES, MENU_TOOLS} from './config.js';
import * as gesture from './gesture.js';

let ink, ctx, img, surface, ring;
let R = 1;                       // dünya pikseli başına tuval pikseli
let version = 0;                 // her değişiklikte artar
let shownVersion = -1;           // <img>'de gösterilen sürüm
let blobCache = null;            // {version, blob}
let encoding = null;             // {version, promise}
let swapT = 0;
let stroke = null;
let queue = [];
let pre = null;                  // çizim öncesi kopya (geri al / iptal için)
let shape = null;

/* ---------------- Kurulum ---------------- */
export function init() {
  ink = $('#ink'); img = $('#inkimg'); surface = $('#surface'); ring = $('#ring');
  img.decoding = 'async';
  surface.addEventListener('pointerdown', onDown);
  surface.addEventListener('pointermove', onMove);
  surface.addEventListener('pointerup', onUp);
  surface.addEventListener('pointercancel', onUp);
  surface.addEventListener('pointerleave', () => { ring.style.display = 'none'; });
  app.ink = {setup, resizeWorld, clearAll, getBlob, loadFrom, source: () => ink, markChanged, isDrawing: () => !!(stroke || shape),
             versionNow: () => version, isEmpty, recolor, mapColor, snapshot, recordFrom, regionOf: region, ctx: () => ctx, R: () => R};
}

function pickR(W, H, want) {
  return clamp(Math.min(want, Math.sqrt(LIMITS.worldPx / (W * H))), 0.25, 4);
}

// Dünya boyutunda boş tuval
export function setup(W, H, wantR) {
  R = pickR(W, H, wantR);
  ink.width = Math.round(W * R); ink.height = Math.round(H * R);
  ink.style.width = W + 'px'; ink.style.height = H + 'px';
  img.style.width = W + 'px'; img.style.height = H + 'px';
  ctx = ink.getContext('2d', {desynchronized: true});
  ctx.setTransform(R, 0, 0, R, 0, 0);
  return R;
}

// Dünya büyüdü (ör. ikinci ekran eklendi): içerik sol üstte aynen kalır
export function resizeWorld(W, H) {
  const old = canvas(ink.width, ink.height);
  old.getContext('2d').drawImage(ink, 0, 0);
  const oldR = R;
  R = pickR(W, H, R);
  ink.width = Math.round(W * R); ink.height = Math.round(H * R);
  ink.style.width = W + 'px'; ink.style.height = H + 'px';
  img.style.width = W + 'px'; img.style.height = H + 'px';
  ctx = ink.getContext('2d', {desynchronized: true});
  ctx.drawImage(old, 0, 0, old.width * R / oldR, old.height * R / oldR);
  old.width = old.height = 0;
  ctx.setTransform(R, 0, 0, R, 0, 0);
  app.history && app.history.clear();          // eski piksel kayıtları yeni ölçeğe uymaz
  markChanged();
  return R;
}

// Kayıtlı mürekkebi yükle (Blob ya da URL)
export async function loadFrom(src) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ink.width, ink.height); ctx.restore();
  version++;
  if (!src) { blobCache = null; showCanvas(); scheduleSwap(); return; }
  try {
    let blob;
    if (src instanceof Blob) blob = src;
    else if (typeof src === 'string' && src.startsWith('data:image/png;base64,')) {
      // eski yedek biçimi: fetch(data:) içerik politikasınca engellenir, elle çözülür
      const bin = atob(src.slice(22)), u8 = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
      blob = new Blob([u8], {type: 'image/png'});
    } else return;
    // açmadan önce boyutu denetle: bozuk/kötü niyetli dosya belleği tüketemesin
    if (!pngSafe(pngSize(new Uint8Array(await blob.slice(0, 24).arrayBuffer())))) { blobCache = null; showCanvas(); scheduleSwap(50); return; }
    const bmp = await createImageBitmap(blob);
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(bmp, 0, 0, ink.width, ink.height);
    ctx.restore(); bmp.close();
    // Aynı boyuttaysa kodlamaya gerek yok: dosyanın kendisi gösterilir
    blobCache = (bmp.width === ink.width && bmp.height === ink.height) ? {version, blob} : null;
  } catch (_) { blobCache = null; }
  showCanvas(); scheduleSwap(50);
}

/* ---------------- Görünüm: tuval <-> resim ---------------- */
function showCanvas() {
  if (ink.style.visibility !== 'visible') ink.style.visibility = 'visible';
  if (img.style.visibility !== 'hidden') img.style.visibility = 'hidden';
}
// Tuval her zaman görünür kalır. Eskiden boştayken tuval yerine aynı görüntünün resmi gösteriliyordu;
// gerçek bilgisayarlarda (Lively) her çizimde katman değişimi ekranın yanıp sönmesine ve takılmaya yol açıyordu.
function scheduleSwap() { clearTimeout(swapT); }
async function swapToImage() {
  if (stroke) return scheduleSwap();
  const v = version;
  let blob;
  try { blob = await getBlob(); } catch (_) { return; }
  if (v !== version || stroke) return scheduleSwap();
  if (shownVersion === v) { finishSwap(v); return; }
  const url = URL.createObjectURL(blob);
  const prev = img.dataset.url;
  img.onload = () => {
    if (prev) URL.revokeObjectURL(prev);
    shownVersion = v;
    finishSwap(v);
  };
  img.onerror = () => URL.revokeObjectURL(url);
  img.dataset.url = url;
  img.src = url;
}
function finishSwap(v) {
  if (v !== version || stroke) return;
  img.style.visibility = 'visible';
  ink.style.visibility = 'hidden';
}

export function markChanged() {
  version++;
  showCanvas();
  scheduleSwap();
  app.onInkChanged && app.onInkChanged();
}

/* ---------------- PNG kodlama (ayrı iş parçacığı) ---------------- */
let worker = null, jobs = new Map(), jobId = 0;
function getWorker() {
  if (worker !== null) return worker;
  try {
    if (typeof OffscreenCanvas === 'undefined') throw 0;
    const src = `self.onmessage=async e=>{const{id,bmp}=e.data;try{const c=new OffscreenCanvas(bmp.width,bmp.height);
      c.getContext('2d').drawImage(bmp,0,0);bmp.close();const b=await c.convertToBlob({type:'image/png'});
      self.postMessage({id,blob:b})}catch(err){self.postMessage({id,error:String(err)})}}`;
    const url = URL.createObjectURL(new Blob([src], {type: 'text/javascript'}));
    worker = new Worker(url);
    worker.onmessage = e => { const j = jobs.get(e.data.id); if (!j) return; jobs.delete(e.data.id);
      e.data.blob ? j.res(e.data.blob) : j.rej(new Error(e.data.error)); };
    worker.onerror = () => { worker = false; for (const j of jobs.values()) j.rej(new Error('worker')); jobs.clear(); };
  } catch (_) { worker = false; }
  return worker;
}
async function encodeNow() {
  const w = getWorker();
  if (w) {
    try {
      const bmp = await createImageBitmap(ink);
      return await new Promise((res, rej) => { const id = ++jobId; jobs.set(id, {res, rej}); w.postMessage({id, bmp}, [bmp]); });
    } catch (_) { /* yedek yola düş */ }
  }
  return new Promise(res => ink.toBlob(b => res(b || new Blob([], {type: 'image/png'})), 'image/png'));
}
// Güncel sürümün PNG'si (aynı anda gelen istekler tek kodlamayı paylaşır)
export async function getBlob() {
  while (!blobCache || blobCache.version !== version) {
    if (!encoding || encoding.version !== version) {
      const v = version;
      encoding = {version: v, promise: encodeNow().then(b => { if (v === version) blobCache = {version: v, blob: b}; return b; })};
    }
    const v = encoding.version, b = await encoding.promise;
    if (v === version) return b;
  }
  return blobCache.blob;
}

/* ---------------- Geri al / yinele ---------------- */
// Değişen dikdörtgenin önceki (src: çizim öncesi kopya) ve sonraki pikselleri saklanır
function region(x0, y0, x1, y1) {
  const X = clamp(Math.floor(x0 * R), 0, ink.width), Y = clamp(Math.floor(y0 * R), 0, ink.height);
  const W = clamp(Math.ceil(x1 * R), 0, ink.width) - X, H = clamp(Math.ceil(y1 * R), 0, ink.height) - Y;
  return W > 0 && H > 0 ? {X, Y, W, H} : null;
}
const BIG_REGION = 3e6;            // piksel: bundan büyük kayıtlar boşta PNG'ye sıkıştırılır (az bellek)
function crop(src, x, y, w, h) { const c = canvas(w, h); c.getContext('2d').drawImage(src, x, y, w, h, 0, 0, w, h); return c; }
function record(rg, before, sx = rg && rg.X, sy = rg && rg.Y) {
  if (!rg || !app.history) return;
  const mk = c => ({c, blob: null}), big = rg.W * rg.H > BIG_REGION;
  const b = mk(crop(before, sx, sy, rg.W, rg.H)), a = mk(crop(ink, rg.X, rg.Y, rg.W, rg.H));
  const paint = src => {
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(rg.X, rg.Y, rg.W, rg.H); ctx.drawImage(src, rg.X, rg.Y); ctx.restore();
    markChanged(); app.touch();
  };
  const put = s => (s.c ? paint(s.c) : createImageBitmap(s.blob).then(bm => { paint(bm); bm.close(); }));
  const entry = {kind: 'ink', bytes: big ? 4e6 : rg.W * rg.H * 8, undo: () => put(b), redo: () => put(a)};   // büyük kayıt: sıkışınca olacağı boyutla sayılır, yoksa bellek sınırına takılıp silinir
  app.history.push(entry);
  if (big) packLater(entry, [b, a]);
}
// Büyük kaydı kullanıcı çizmezken sıkıştır; bitene dek kopya kullanılabilir kalır
function packLater(entry, parts) {
  setTimeout(async () => {
    if (stroke || shape) { packLater(entry, parts); return; }
    let n = 0;
    for (const s of parts) {
      const blob = await new Promise(res => s.c.toBlob(res, 'image/png')); if (!blob) return;
      s.blob = blob; s.c.width = s.c.height = 0; s.c = null; n += blob.size;
    }
    entry.bytes = n;
  }, 1500);
}
async function drawBlob(blob) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ink.width, ink.height);
  if (blob) { try { const bm = await createImageBitmap(blob); ctx.drawImage(bm, 0, 0, ink.width, ink.height); bm.close(); } catch (_) {} }
  ctx.restore(); markChanged(); app.touch();
}
export function isEmpty() {
  // küçük bir kopya üzerinden hızlı denetim
  const c = canvas(64, Math.max(1, Math.round(64 * ink.height / ink.width))), x = c.getContext('2d');
  x.drawImage(ink, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i]) { c.width = c.height = 0; return false; }
  c.width = c.height = 0; return true;
}
// Tüm çizimleri sil: önceki hâl sıkıştırılmış PNG olarak saklanır (az bellek)
export async function clearAll() {
  const before = await getBlob();
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ink.width, ink.height); ctx.restore();
  markChanged(); app.touch();
  app.history && app.history.push({kind: 'ink', bytes: before.size, undo: () => drawBlob(before), redo: () => drawBlob(null)});
}

/* ---------------- Zemine uyan renkler ---------------- */
// Açık/koyu zemin değişince çizimler okunur kalsın: paletteki her renk karşılığına döner
// (koyu zeminde beyaz tebeşir -> açık zeminde koyu gri; kırmızı kalem -> zemine uygun kırmızı...).
// Paletin dışındaki renklerden yalnız çok açık (açık zeminde) ya da çok koyu (koyu zeminde) olanlar değişir.
const hex = c => { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
const pairCache = new Map();
function pairs(toLight) {
  const key = toLight ? 'l' : 'd';
  if (pairCache.has(key)) return pairCache.get(key);
  const from = PALETTES[toLight ? 'dark' : 'light'], to = PALETTES[toLight ? 'light' : 'dark'], out = [], seen = new Set();
  for (const k of ['chalk', 'pen', 'marker', 'arrow']) from[k].forEach((c, i) => {
    const sig = c.toLowerCase(); if (seen.has(sig)) return; seen.add(sig);
    out.push([hex(c), hex(to[k][i])]);
  });
  pairCache.set(key, out);
  return out;
}
// [r,g,b] -> yeni [r,g,b] ya da null (değişmez)
export function mapColor(r, g, b, toLight) {
  let best = null, bestD = 52 * 52;
  for (const [f, t] of pairs(toLight)) {
    const d = (r - f[0]) ** 2 + (g - f[1]) ** 2 + (b - f[2]) ** 2;
    if (d < bestD) { bestD = d; best = t; }
  }
  if (best) return best;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255, sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
  if (toLight && lum > 0.8 && sat < 0.25) return [58, 58, 58];
  if (!toLight && lum < 0.2 && sat < 0.25) return [245, 242, 234];
  return null;
}
// Tüm mürekkebi yeniden renklendir (geri alınabilir). Dönüş: değişen piksel var mı
export function recolor(toLight) {
  const W = ink.width, H = ink.height; if (!W || !H) return false;
  showCanvas(); clearTimeout(swapT);
  const before = canvas(W, H); before.getContext('2d').drawImage(ink, 0, 0);
  const cache = new Map(), band = 256;
  let changed = false;
  for (let y = 0; y < H; y += band) {
    const h = Math.min(band, H - y), im = ctx.getImageData(0, y, W, h), d = im.data;
    let bandChanged = false;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const key = (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
      let m = cache.get(key);
      if (m === undefined) { m = mapColor(d[i], d[i + 1], d[i + 2], toLight); cache.set(key, m); if (cache.size > 200000) cache.clear(); }
      if (!m) continue;
      d[i] = m[0]; d[i + 1] = m[1]; d[i + 2] = m[2]; bandChanged = true;
    }
    if (bandChanged) { ctx.putImageData(im, 0, y); changed = true; }
  }
  if (changed) record({X: 0, Y: 0, W, H}, before);
  before.width = before.height = 0;
  if (changed) markChanged();
  return changed;
}
// Seçim/kement için: mürekkebin şu anki kopyası ve değişen bölgenin kaydı
export function snapshot() { const c = canvas(ink.width, ink.height); c.getContext('2d').drawImage(ink, 0, 0); return c; }
export function recordFrom(rg, before) { record(rg, before); }

/* ---------------- Tebeşir damgaları ---------------- */
const stamps = new Map();
function chalkStamps(color, size) {
  const key = color + '|' + size + '|' + R;
  let list = stamps.get(key);
  if (list) return list;
  if (stamps.size > 24) stamps.clear();               // bellek: en fazla birkaç renk/boyut
  const px = Math.max(3, Math.ceil(size * R)), r = px / 2;
  list = [];
  for (let v = 0; v < 4; v++) {
    const c = canvas(px, px), x = c.getContext('2d');
    const im = x.createImageData(px, px), d = im.data;
    const edge = [];
    for (let k = 0; k < 16; k++) edge.push(0.78 + Math.random() * 0.22);   // pürüzlü kenar
    for (let yy = 0; yy < px; yy++) for (let xx = 0; xx < px; xx++) {
      const dx = xx + 0.5 - r, dy = yy + 0.5 - r, dist = Math.hypot(dx, dy) / r;
      const ang = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) * 16 | 0;
      if (dist > edge[ang % 16]) continue;
      const grain = Math.random();
      if (grain < 0.38) continue;                      // tebeşirin boşlukları
      const a = (0.35 + grain * 0.65) * (1 - Math.pow(dist, 6) * 0.6);
      d[(yy * px + xx) * 4 + 3] = a * 255;
    }
    x.putImageData(im, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, px, px);
    list.push(c);
  }
  stamps.set(key, list);
  return list;
}

/* ---------------- Çizim ---------------- */
function startStroke(p, e) {
  document.body.classList.add('stroking');
  try { surface.setPointerCapture(e.pointerId); } catch (_) {}
  showCanvas();
  clearTimeout(swapT);
  pre = canvas(ink.width, ink.height);
  pre.getContext('2d').drawImage(ink, 0, 0);
  const S = app.S.settings, tool = app.S.tool;
  const cfg = tool === 'eraser' ? {size: S.eraser.size, color: '#000'} : S[tool];
  stroke = {tool, color: cfg.color, size: cfg.size, last: p, mid: p, x0: p.x, y0: p.y, x1: p.x, y1: p.y, acc: 0};
  if (tool === 'chalk') stroke.stamps = chalkStamps(cfg.color, cfg.size);
  if (tool === 'marker') {
    const light = app.bg.theme().light;
    stroke.pts = [p]; stroke.alpha = MARKER_ALPHA[light ? 'light' : 'dark']; stroke.op = light ? 'multiply' : 'source-over';
    stroke.dirty = null;
  }
  gesture.begin('stroke', endStroke, cancelStroke);
  if (tool === 'marker') { paintMarker(); return; }
  dot(p);
}
// Fosforlu kalem: çizginin tamamı, çizim öncesi kopyanın üstüne tek seferde (eşit saydamlık)
function paintMarker() {
  const s = stroke, pad = s.size + 4;
  const rg = region(s.x0 - pad, s.y0 - pad, s.x1 + pad, s.y1 + pad); if (!rg) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'copy';
  ctx.beginPath(); ctx.rect(rg.X, rg.Y, rg.W, rg.H); ctx.clip();
  ctx.drawImage(pre, rg.X, rg.Y, rg.W, rg.H, rg.X, rg.Y, rg.W, rg.H);
  ctx.restore();
  ctx.save();
  ctx.globalAlpha = s.alpha; ctx.globalCompositeOperation = s.op;
  ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const P = s.pts;
  ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y);
  if (P.length === 1) ctx.lineTo(P[0].x + 0.01, P[0].y);
  for (let i = 1; i < P.length - 1; i++) ctx.quadraticCurveTo(P[i].x, P[i].y, (P[i].x + P[i + 1].x) / 2, (P[i].y + P[i + 1].y) / 2);
  if (P.length > 1) ctx.lineTo(P[P.length - 1].x, P[P.length - 1].y);
  ctx.stroke(); ctx.restore();
}
function dot(p) {
  const s = stroke;
  if (s.tool === 'pen') { ctx.fillStyle = s.color; ctx.beginPath(); ctx.arc(p.x, p.y, s.size / 2, 0, 7); ctx.fill(); }
  else if (s.tool === 'chalk') stampAt(p.x, p.y);
  else { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; ctx.beginPath(); ctx.arc(p.x, p.y, s.size / 2, 0, 7); ctx.fill(); ctx.restore(); }
}
function stampAt(x, y) {
  const s = stroke, st = s.stamps, sz = s.size, j = sz * 0.07;
  ctx.globalAlpha = 0.5 + Math.random() * 0.4;
  ctx.drawImage(st[(Math.random() * 4) | 0], x - sz / 2 + (Math.random() - 0.5) * j, y - sz / 2 + (Math.random() - 0.5) * j, sz, sz);
  ctx.globalAlpha = 1;
}
const flush = () => {
  frameQueued = false;
  const s = stroke; if (!s || !queue.length) { queue.length = 0; return; }
  const pts = queue; queue = [];
  for (const p of pts) {
    s.x0 = Math.min(s.x0, p.x); s.y0 = Math.min(s.y0, p.y); s.x1 = Math.max(s.x1, p.x); s.y1 = Math.max(s.y1, p.y);
  }
  if (s.tool === 'marker') {
    for (const p of pts) { const l = s.pts[s.pts.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) >= 1.5) s.pts.push(p); }
    if (s.pts.length > 4000) s.pts = s.pts.filter((_, i) => i % 2 === 0 || i === s.pts.length - 1);
    paintMarker();
    return;
  }
  if (s.tool === 'chalk') {
    const step = Math.max(0.8, s.size * 0.22);
    for (const p of pts) {
      const dx = p.x - s.last.x, dy = p.y - s.last.y, d = Math.hypot(dx, dy);
      let t = step - s.acc;                            // önceki parçadan kalan mesafe
      while (t <= d) { stampAt(s.last.x + dx * t / d, s.last.y + dy * t / d); t += step; }
      s.acc = d - (t - step);
      s.last = p;
    }
    return;
  }
  // kalem ve silgi: tek yolda yumuşatılmış eğri
  ctx.save();
  if (s.tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
  ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(s.mid.x, s.mid.y);
  for (const p of pts) {
    const m = {x: (s.last.x + p.x) / 2, y: (s.last.y + p.y) / 2};
    ctx.quadraticCurveTo(s.last.x, s.last.y, m.x, m.y);
    s.mid = m; s.last = p;
  }
  ctx.stroke(); ctx.restore();
};
let frameQueued = false;
function queuePoint(p) {
  queue.push(p);
  if (!frameQueued) { frameQueued = true; requestAnimationFrame(flush); }
}
function endStroke() {
  document.body.classList.remove('stroking');
  const s = stroke; if (!s) return;
  flush();
  if (s.tool === 'marker') paintMarker();
  else if (s.tool !== 'chalk') {
    ctx.save();
    if (s.tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.mid.x, s.mid.y); ctx.lineTo(s.last.x, s.last.y); ctx.stroke();
    ctx.restore();
  }
  const pad = s.size + 4;
  record(region(s.x0 - pad, s.y0 - pad, s.x1 + pad, s.y1 + pad), pre);
  pre.width = pre.height = 0; pre = null;
  stroke = null;
  gesture.clearIf('stroke');
  markChanged(); app.touch();
  app.tips.show(s.tool === 'chalk' ? 'pen' : s.tool);
}
function cancelStroke() {
  document.body.classList.remove('stroking');
  if (!stroke) return;
  stroke = null; queue.length = 0;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'copy'; ctx.drawImage(pre, 0, 0);
  ctx.restore();
  pre.width = pre.height = 0; pre = null;
  markChanged(); app.touch();
}

/* ---------------- Olaylar ---------------- */
function onDown(e) {
  if (e.button !== 0) return;
  e.preventDefault();
  if (gesture.interceptStale()) return;
  if (app.closeTransient()) return;
  const tool = app.S.tool;
  app.activity && app.activity();
  if (!tool || MENU_TOOLS.includes(tool)) { app.closeMenu(); return; }
  const p = app.toWorld(e.clientX, e.clientY);
  if (tool === 'pen' || tool === 'chalk' || tool === 'eraser' || tool === 'marker') startStroke(p, e);
  else if (tool === 'shape') startShape(p, e);
  else if (tool === 'note') app.items.addNote(p);
  else if (tool === 'emoji') app.items.addSticker(p);
  else if (tool === 'arrow') app.arrows.beginAt(p, null, e);
  else if (tool === 'select') app.select.down(p, e);
}
function onMove(e) {
  if (app.S.tool === 'eraser') moveRing(e.clientX, e.clientY);
  if (shape) { moveShape(app.toWorld(e.clientX, e.clientY)); return; }
  if (!stroke) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  for (const ev of (evs && evs.length ? evs : [e])) queuePoint(app.toWorld(ev.clientX, ev.clientY));
}
function onUp() { if (stroke) endStroke(); if (shape) endShape(); }

function moveRing(x, y) {
  const d = app.S.settings.eraser.size * app.view.s;
  ring.style.display = 'block';
  ring.style.width = ring.style.height = d + 'px';
  ring.style.transform = `translate(${x - d / 2}px,${y - d / 2}px)`;
}

/* ---------------- Şekiller: kutu, daire (elips), düz çizgi ---------------- */
function startShape(p, e) {
  document.body.classList.add('stroking');
  try { surface.setPointerCapture(e.pointerId); } catch (_) {}
  const c = app.S.settings.shape;
  showCanvas(); clearTimeout(swapT);
  pre = canvas(ink.width, ink.height);
  pre.getContext('2d').drawImage(ink, 0, 0);
  shape = {kind: c.kind, style: c.style, color: c.color, size: c.size, a: p, b: p, dirty: null, raf: 0};
  gesture.begin('shape', endShape, cancelShape);
}
// Çizgi: 0/45/90 derecelere 6 derece yakınsa oraya oturur
function snapLine(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy); if (!L) return b;
  const ang = Math.atan2(dy, dx), step = Math.PI / 4, k = Math.round(ang / step) * step;
  return Math.abs(ang - k) < 6 * Math.PI / 180 ? {x: a.x + Math.cos(k) * L, y: a.y + Math.sin(k) * L} : b;
}
function moveShape(p) {
  if (!shape) return;
  shape.b = shape.kind === 'line' ? snapLine(shape.a, p) : p;
  if (!shape.raf) shape.raf = requestAnimationFrame(() => { if (shape) { shape.raf = 0; paintShape(shape); } });
}
function shapePoints(sh) {
  const {a, b} = sh;
  if (sh.kind === 'line') return [[a, b]];
  const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x, b.x), y1 = Math.max(a.y, b.y);
  if (sh.kind === 'rect') return [[{x: x0, y: y0}, {x: x1, y: y0}, {x: x1, y: y1}, {x: x0, y: y1}, {x: x0, y: y0}]];
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
  const n = Math.max(48, Math.min(240, Math.round((rx + ry) / 3)));
  const pts = [];
  for (let i = 0; i <= n; i++) { const t = i / n * Math.PI * 2; pts.push({x: cx + Math.cos(t) * rx, y: cy + Math.sin(t) * ry}); }
  return [pts];
}
function tooSmall(sh) { return Math.hypot(sh.b.x - sh.a.x, sh.b.y - sh.a.y) < 6; }
function shapeRegion(sh) {
  const pad = sh.size + 6;
  return region(Math.min(sh.a.x, sh.b.x) - pad, Math.min(sh.a.y, sh.b.y) - pad, Math.max(sh.a.x, sh.b.x) + pad, Math.max(sh.a.y, sh.b.y) + pad);
}
// Şeklin son kapladığı yeri çizim öncesi hâline getir
function restoreShape(sh) {
  const d = sh.dirty; if (!d || !pre) return;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(d.X, d.Y, d.W, d.H); ctx.drawImage(pre, d.X, d.Y, d.W, d.H, d.X, d.Y, d.W, d.H);
  ctx.restore(); sh.dirty = null;
}
// Tebeşir dokulu fırça: sürüklerken şekil, bırakınca olacağı gibi görünür
let grain = null;
function chalkPattern(color) {
  const key = color + '|' + R;
  if (grain && grain.key === key) return grain.pat;
  const n = 128, c = canvas(n, n), x = c.getContext('2d'), im = x.createImageData(n, n);
  for (let i = 3; i < im.data.length; i += 4) im.data[i] = 150 + Math.random() * 105;
  x.putImageData(im, 0, 0);
  x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, n, n);
  const pat = ctx.createPattern(c, 'repeat'); pat.setTransform(new DOMMatrix().scale(1 / R));
  grain = {key, pat};
  return pat;
}
function strokeShape(sh, style) {
  ctx.save();
  ctx.strokeStyle = style; ctx.lineWidth = sh.size * (sh.style === 'chalk' ? 0.85 : 1); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const pl of shapePoints(sh)) { ctx.moveTo(pl[0].x, pl[0].y); for (const q of pl.slice(1)) ctx.lineTo(q.x, q.y); }
  if (sh.kind === 'rect') ctx.closePath();
  ctx.stroke(); ctx.restore();
}
function paintShape(sh) {
  restoreShape(sh);
  if (tooSmall(sh)) return;
  sh.dirty = shapeRegion(sh);
  strokeShape(sh, sh.style === 'chalk' ? chalkPattern(sh.color) : sh.color);
}
function dropPre() { if (pre) { pre.width = pre.height = 0; pre = null; } }
function endShape() {
  document.body.classList.remove('stroking');
  const sh = shape; if (!sh) return;
  cancelAnimationFrame(sh.raf);
  shape = null; gesture.clearIf('shape');
  restoreShape(sh);
  if (tooSmall(sh)) { dropPre(); return; }
  const rg = shapeRegion(sh);
  if (sh.style === 'chalk') {
    stroke = {tool: 'chalk', color: sh.color, size: sh.size, stamps: chalkStamps(sh.color, sh.size)};
    const step = Math.max(0.8, sh.size * 0.22);
    for (const pl of shapePoints(sh)) {
      let acc = 0;
      for (let i = 1; i < pl.length; i++) {
        const A = pl[i - 1], B = pl[i], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
        let t = step - acc;
        while (t <= d) { stampAt(A.x + dx * t / d, A.y + dy * t / d); t += step; }
        acc = d - (t - step);
      }
    }
    stroke = null;
  } else strokeShape(sh, sh.color);
  record(rg, pre);
  dropPre();
  markChanged(); app.touch();
  app.tips.show('shape');
}
function cancelShape() {
  document.body.classList.remove('stroking');
  if (!shape) return;
  cancelAnimationFrame(shape.raf);
  restoreShape(shape); shape = null; dropPre();
  markChanged();
}
