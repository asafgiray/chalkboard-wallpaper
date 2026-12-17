// Mürekkep katmanı: kalem, tebeşir, silgi, geri al.
//
// Performans notları
// - Çizim, fare olaylarında değil ekran karesinde (requestAnimationFrame) toplu yapılır.
// - Tuval "desynchronized" açılır: Chromium çizimi ekrana daha az gecikmeyle gönderir.
// - Tebeşir, her harekette yüzlerce nokta yerine önceden hazırlanmış grenli damgalarla çizilir.
// - Boştayken çizim katmanı düz bir <img> olarak gösterilir (tam ekran tuval her fare
//   hareketinde yeniden birleştirilir; Lively fare hareketlerini başka uygulamalardayken de iletir).
//   Çizim başladığı an tuval gösterilir ve resim GİZLENİR: silgi anında görünür.
// - PNG kodlama ayrı iş parçacığında (Worker + OffscreenCanvas) yapılır: takılma olmaz.
import {app} from './app.js';
import {$, canvas, clamp} from './util.js';
import {LIMITS} from './config.js';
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
const undoStack = []; let undoBytes = 0;

/* ---------------- Kurulum ---------------- */
export function init() {
  ink = $('#ink'); img = $('#inkimg'); surface = $('#surface'); ring = $('#ring');
  img.decoding = 'async';
  surface.addEventListener('pointerdown', onDown);
  surface.addEventListener('pointermove', onMove);
  surface.addEventListener('pointerup', onUp);
  surface.addEventListener('pointercancel', onUp);
  surface.addEventListener('pointerleave', () => { ring.style.display = 'none'; });
  app.ink = {setup, resizeWorld, undo, clearAll, getBlob, loadFrom, source: () => ink, markChanged, isDrawing: () => !!stroke,
             versionNow: () => version};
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
  resetUndo();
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
  resetUndo();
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
function scheduleSwap(ms = 1500) {
  clearTimeout(swapT);
  swapT = setTimeout(swapToImage, ms);
}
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

/* ---------------- Geri al ---------------- */
function resetUndo() { undoStack.length = 0; undoBytes = 0; }
function pushUndo(x0, y0, x1, y1, source) {
  const X = clamp(Math.floor(x0 * R), 0, ink.width), Y = clamp(Math.floor(y0 * R), 0, ink.height);
  const W = clamp(Math.ceil(x1 * R), 0, ink.width) - X, H = clamp(Math.ceil(y1 * R), 0, ink.height) - Y;
  if (W <= 0 || H <= 0) return;
  const bytes = W * H * 4;
  if (bytes > LIMITS.undoBytes) return;              // çok büyük: geri alınamaz
  const data = source.getContext('2d').getImageData(X, Y, W, H);
  undoStack.push({X, Y, data, bytes}); undoBytes += bytes;
  while (undoBytes > LIMITS.undoBytes && undoStack.length) undoBytes -= undoStack.shift().bytes;
}
export function undo() {
  const u = undoStack.pop(); if (!u) return false;
  undoBytes -= u.bytes;
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.putImageData(u.data, u.X, u.Y); ctx.restore();
  markChanged(); app.touch();
  return true;
}
export function clearAll() {
  pushUndo(0, 0, ink.width / R, ink.height / R, ink);
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ink.width, ink.height); ctx.restore();
  markChanged(); app.touch();
}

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
  try { surface.setPointerCapture(e.pointerId); } catch (_) {}
  showCanvas();
  clearTimeout(swapT);
  pre = canvas(ink.width, ink.height);
  pre.getContext('2d').drawImage(ink, 0, 0);
  const S = app.S.settings, tool = app.S.tool;
  const cfg = tool === 'eraser' ? {size: S.eraser.size, color: '#000'} : S[tool];
  stroke = {tool, color: cfg.color, size: cfg.size, last: p, mid: p, x0: p.x, y0: p.y, x1: p.x, y1: p.y, acc: 0};
  if (tool === 'chalk') stroke.stamps = chalkStamps(cfg.color, cfg.size);
  gesture.begin('stroke', endStroke, cancelStroke);
  dot(p);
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
  const s = stroke; if (!s) return;
  flush();
  if (s.tool !== 'chalk') {
    ctx.save();
    if (s.tool === 'eraser') ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.mid.x, s.mid.y); ctx.lineTo(s.last.x, s.last.y); ctx.stroke();
    ctx.restore();
  }
  const pad = s.size + 4;
  pushUndo(s.x0 - pad, s.y0 - pad, s.x1 + pad, s.y1 + pad, pre);
  pre.width = pre.height = 0; pre = null;
  stroke = null;
  gesture.clearIf('stroke');
  markChanged(); app.touch();
}
function cancelStroke() {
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
  if (!tool || tool === 'settings') { app.closeMenu(); return; }
  const p = app.toWorld(e.clientX, e.clientY);
  if (tool === 'pen' || tool === 'chalk' || tool === 'eraser') startStroke(p, e);
  else if (tool === 'note') app.items.addNote(p);
  else if (tool === 'emoji') app.items.addSticker(p);
  else if (tool === 'arrow') app.arrows.beginAt(p, null, e);
}
function onMove(e) {
  if (app.S.tool === 'eraser') moveRing(e.clientX, e.clientY);
  if (!stroke) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
  for (const ev of (evs && evs.length ? evs : [e])) queuePoint(app.toWorld(ev.clientX, ev.clientY));
}
function onUp() { if (stroke) endStroke(); }

function moveRing(x, y) {
  const d = app.S.settings.eraser.size * app.view.s;
  ring.style.display = 'block';
  ring.style.width = ring.style.height = d + 'px';
  ring.style.transform = `translate(${x - d / 2}px,${y - d / 2}px)`;
}
