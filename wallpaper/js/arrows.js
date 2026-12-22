// Mıknatıslı oklar: notlar, emojiler ve klasörler arasında.
// - Ok aracıyla bir öğeden (ya da boş bir yerden) başla, sürükle; uç bir öğeye yaklaşınca ona yapışır.
// - Bağlı öğe taşınınca ok da onunla gelir; öğe silinince oku da silinir.
// - İç içe geçme: iki öğe üst üste binerse aralarındaki ok gizlenir (ayrılınca geri gelir).
//   A→B ve B→A okları otomatik olarak karşı yönlere kıvrılır, üst üste çizilmez.
// - Uçlar öğenin kenarında durur; ok notun içine girmez.
import {app} from './app.js';
import {$, uid} from './util.js';
import {MAGNET_PX, LONG_PRESS_MS, DRAG_SLOP_PX, LIMITS, ARROW_WIDTHS} from './config.js';
import * as gesture from './gesture.js';
import {T} from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';
let svg, liveSvg, temp = null, liveIds = [];
const nodes = new Map();      // ok id -> {g, hit, line, head}
const dirty = new Set();
let frame = false;

export function init() {
  svg = $('#arrows');
  liveSvg = $('#arrows-live');
  app.arrows = {renderAll, updateFor, removeFor, beginAt, drawTo, geometry, live, repaint: a => paint(a)};
}

/* ---------------- Geometri ---------------- */
function end(e) {
  if (e.item) {
    const it = app.items.find(e.item); if (!it || app.items.hidden(e.item)) return null;
    const b = app.items.box(it);
    return {box: b, c: {x: b.x + b.w / 2, y: b.y + b.h / 2}};
  }
  return {c: {x: e.x, y: e.y}};
}
function overlap(a, b, m = 6) {
  return a.x - m < b.x + b.w && b.x - m < a.x + a.w && a.y - m < b.y + b.h && b.y - m < a.y + a.h;
}
// Kutunun merkezinden hedefe giden ışının kutudan çıktığı nokta (+ boşluk)
function border(b, c, t, gap) {
  const dx = t.x - c.x, dy = t.y - c.y, len = Math.hypot(dx, dy) || 1;
  const kx = dx ? (b.w / 2) / Math.abs(dx) : Infinity, ky = dy ? (b.h / 2) / Math.abs(dy) : Infinity;
  const k = Math.min(kx, ky);
  return {x: c.x + dx * k + dx / len * gap, y: c.y + dy * k + dy / len * gap};
}
export function geometry(a, override) {
  const A = override && override.a || end(a.a), B = override && override.b || end(a.b);
  if (!A || !B) return null;
  if (A.box && B.box && overlap(A.box, B.box)) return null;
  const reverse = a.a.item && a.b.item && app.S.arrows.some(o => o !== a && o.a.item === a.b.item && o.b.item === a.a.item);
  const bend = reverse ? Math.max(a.curve ? 0.2 : 0, 0.16) : (a.curve ? 0.2 : 0);
  // Kıvrımlıysa uçlar kontrol noktasına doğru hesaplanır
  const mid0 = {x: (A.c.x + B.c.x) / 2, y: (A.c.y + B.c.y) / 2};
  const dx0 = B.c.x - A.c.x, dy0 = B.c.y - A.c.y, L0 = Math.hypot(dx0, dy0) || 1;
  const ctrl = {x: mid0.x - dy0 / L0 * L0 * bend, y: mid0.y + dx0 / L0 * L0 * bend};
  // Ok, kutunun tam kenarından çıkar (küçük bir boşlukla)
  const pA = A.box ? border(A.box, A.c, bend ? ctrl : B.c, 3) : A.c;
  const pB = B.box ? border(B.box, B.c, bend ? ctrl : A.c, 3) : B.c;
  const L = Math.hypot(pB.x - pA.x, pB.y - pA.y);
  if (L < 16) return null;
  const w = a.width, hl = 8 + w * 2.4, hw = hl * 0.55;
  const tx = pB.x - (bend ? ctrl.x : pA.x), ty = pB.y - (bend ? ctrl.y : pA.y), tl = Math.hypot(tx, ty) || 1;
  const ux = tx / tl, uy = ty / tl;
  const base = {x: pB.x - ux * hl, y: pB.y - uy * hl};
  const head = [pB, {x: base.x - uy * hw, y: base.y + ux * hw}, {x: base.x + uy * hw, y: base.y - ux * hw}];
  const lineEnd = {x: pB.x - ux * hl * 0.7, y: pB.y - uy * hl * 0.7};
  return {pA, pB, lineEnd, ctrl: bend ? ctrl : null, head};
}
function pathD(g) {
  const f = n => n.toFixed(1);
  return g.ctrl ? `M${f(g.pA.x)},${f(g.pA.y)} Q${f(g.ctrl.x)},${f(g.ctrl.y)} ${f(g.lineEnd.x)},${f(g.lineEnd.y)}`
                : `M${f(g.pA.x)},${f(g.pA.y)} L${f(g.lineEnd.x)},${f(g.lineEnd.y)}`;
}
const headD = g => 'M' + g.head.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L') + ' Z';

/* ---------------- Çizim ---------------- */
function mk(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; }

function build(a) {
  const g = mk('g', {class: 'arrow'});
  const hit = mk('path', {class: 'hit'});
  const line = mk('path', {class: 'line'});
  const head = mk('path', {class: 'head'});
  g.append(hit, line, head);
  g.dataset.id = a.id;
  svg.append(g);
  const n = {g, hit, line, head};
  nodes.set(a.id, n);
  bindPress(n, a);
  paint(a);
}
function paint(a) {
  const n = nodes.get(a.id); if (!n) return;
  const g = geometry(a);
  if (!g) { n.g.style.display = 'none'; return; }
  n.g.style.display = '';
  const d = pathD(g);
  n.hit.setAttribute('d', d); n.line.setAttribute('d', d); n.head.setAttribute('d', headD(g));
  n.line.setAttribute('stroke', a.color); n.line.setAttribute('stroke-width', a.width);
  n.head.setAttribute('fill', a.color); n.head.setAttribute('stroke', a.color);
}
// Sürüklenen öğenin okları ayrı, küçük bir katmana alınır: 800 okluk ana katman her karede yeniden çizilmez
export function live(itemId) {
  for (let i = liveIds.length - 1; i >= 0; i--) {             // eski sıralarına geri koy
    const {g, next} = liveIds[i];
    if (next && next.parentNode === svg) svg.insertBefore(g, next); else svg.append(g);
  }
  liveIds = [];
  if (!itemId) return;
  for (const a of app.S.arrows) if (a.a.item === itemId || a.b.item === itemId) {
    const n = nodes.get(a.id); if (!n || n.g.parentNode !== svg) continue;
    liveIds.push({g: n.g, next: n.g.nextSibling}); liveSvg.append(n.g);
  }
}
export function renderAll() {
  liveIds = [];
  for (const n of nodes.values()) n.g.remove();
  nodes.clear();
  for (const a of app.S.arrows) build(a);
}
export function updateFor(id) {
  for (const a of app.S.arrows) if (a.a.item === id || a.b.item === id) dirty.add(a);
  if (!frame && dirty.size) { frame = true; requestAnimationFrame(() => { frame = false; for (const a of dirty) paint(a); dirty.clear(); }); }
}
export function removeFor(id) {
  const keep = [];
  for (const a of app.S.arrows) {
    if (a.a.item === id || a.b.item === id) { const n = nodes.get(a.id); if (n) n.g.remove(); nodes.delete(a.id); }
    else keep.push(a);
  }
  app.S.arrows = keep;
}
function removeArrow(a) {
  const b = app.history.snap();
  app.S.arrows = app.S.arrows.filter(o => o !== a);
  const n = nodes.get(a.id); if (n) n.g.remove(); nodes.delete(a.id);
  // ters yönlü ok varsa artık kıvrılmasına gerek yok
  for (const o of app.S.arrows) if (o.a.item && o.a.item === a.b.item && o.b.item === a.a.item) paint(o);
  app.history.commit(b);
  app.touch();
  app.ui.undoToast(T('Ok silindi'));
}

/* ---------------- Ok çekme ---------------- */
export function beginAt(p, item, e) {
  if (app.S.arrows.length >= LIMITS.arrows) { app.ui.toast(T('Çok fazla ok var: önce birkaçını sil.')); return; }
  const S = app.S.settings.arrow;
  const start = item ? {item: item.id} : {x: p.x, y: p.y};
  const proto = {id: 'temp', a: start, b: {x: p.x, y: p.y}, color: S.color, width: S.width, curve: S.curve};
  const target = e.target;
  try { target.setPointerCapture(e.pointerId); } catch (_) {}
  temp = {proto, g: mk('g', {class: 'arrow temp'})};
  temp.line = mk('path', {class: 'line'}); temp.head = mk('path', {class: 'head'});
  temp.g.append(temp.line, temp.head); svg.append(temp.g);
  const draw = () => {
    const g = geometry(proto);
    if (!g) { temp.g.style.display = 'none'; return; }
    temp.g.style.display = '';
    temp.line.setAttribute('d', pathD(g)); temp.head.setAttribute('d', headD(g));
    temp.line.setAttribute('stroke', proto.color); temp.line.setAttribute('stroke-width', proto.width);
    temp.head.setAttribute('fill', proto.color); temp.head.setAttribute('stroke', proto.color);
  };
  const move = ev => {
    const q = app.toWorld(ev.clientX, ev.clientY);
    const hit = app.items.itemAt(q, MAGNET_PX / app.view.s, item ? item.id : null);
    app.items.highlight(hit ? hit.id : null);
    proto.b = hit ? {item: hit.id} : {x: q.x, y: q.y};
    draw();
  };
  const cleanup = () => {
    window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', cancel, true);
    app.items.highlight(null);
    if (temp) { temp.g.remove(); temp = null; }
  };
  const up = () => {
    gesture.clearIf('arrow');
    const a = proto.a, b = proto.b;
    cleanup();
    if (a.item && b.item === a.item) return;
    if (!a.item && !b.item && Math.hypot(a.x - b.x, a.y - b.y) < 24) return;
    if (a.item && b.item && app.S.arrows.some(o => o.a.item === a.item && o.b.item === b.item)) { app.ui.toast(T('Bu iki öğe arasında zaten ok var.')); return; }
    const arrow = {id: uid(), a, b, color: proto.color, width: proto.width, curve: proto.curve};
    const before = app.history.snap();
    app.S.arrows.push(arrow);
    app.history.commit(before);
    build(arrow);
    for (const o of app.S.arrows) if (o !== arrow && o.a.item && o.a.item === b.item && o.b.item === a.item) paint(o);
    app.touch();
    app.tips.show('arrow', arrow.id);
  };
  const cancel = () => { cleanup(); };
  gesture.begin('arrow', up, cancel);
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', cancel, true);
  draw();
}

/* ---------------- Ok menüsü (dokun ya da basılı tut) ---------------- */
function bindPress(n, a) {
  n.hit.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); e.stopPropagation();
    if (gesture.interceptStale()) return;
    // Ok aracındayken bir notun üstündeki ok ucuna basmak: o nottan yeni bir ok başlatır
    // (aynı nottan birden fazla ok çekilebilsin; eski okun tıklama alanı engel olmasın)
    if (app.S.tool === 'arrow') {
      const q = app.toWorld(e.clientX, e.clientY), it = app.items.itemAt(q, 0);
      app.ui.closeCtx();
      beginAt(q, it, e); return;
    }
    if (app.ui.closeCtx()) return;
    const sx = e.clientX, sy = e.clientY;
    let fired = false;
    const t = setTimeout(() => { fired = true; openMenu(n, a, sx, sy); }, LONG_PRESS_MS);
    const up = ev => {
      clearTimeout(t);
      window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); window.removeEventListener('pointermove', mv, true);
      if (!fired && ev.type === 'pointerup') openMenu(n, a, sx, sy);
    };
    const mv = ev => { if (Math.hypot(ev.clientX - sx, ev.clientY - sy) > DRAG_SLOP_PX) { clearTimeout(t); fired = true; } };
    try { n.hit.setPointerCapture(e.pointerId); } catch (_) {}
    window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true); window.addEventListener('pointermove', mv, true);
  });
}
function openMenu(n, a, x, y) {
  const U = app.ui;
  const change = fn => { const b = app.history.snap(); fn(); paint(a); app.history.commit(b); app.touch(); openMenu(n, a, x, y); };
  U.openCtxAt(x, y, m => {
    m.append(U.title(T('Ok rengi')), U.swatchRow(app.ui.palette('arrow'), a.color, c => change(() => { a.color = c; })));
    m.append(U.title(T('Biçim')), U.seg([['0', T('Düz')], ['1', T('Kıvrık')]], a.curve ? '1' : '0', v => change(() => { a.curve = v === '1'; })));
    m.append(U.title(T('Kalınlık')), U.seg(ARROW_WIDTHS.map((w, i) => [String(w), [T('İnce'), T('Orta'), T('Kalın')][i]]), String(a.width), v => change(() => { a.width = +v; })));
    m.append(U.textButton(app.ui.icon('swap'), T('Yönünü çevir'), () => {
      if (a.a.item && a.b.item && app.S.arrows.some(o => o !== a && o.a.item === a.b.item && o.b.item === a.a.item)) { U.toast(T('Ters yönde zaten bir ok var.')); return; }
      const b = app.history.snap(); [a.a, a.b] = [a.b, a.a]; paint(a); app.history.commit(b); app.touch(); U.closeCtx();
    }));
    m.append(U.deleteButton(() => { U.closeCtx(); removeArrow(a); }));
  });
}

/* ---------------- Kilit ekranı görüntüsü için ---------------- */
export function drawTo(x) {
  for (const a of app.S.arrows) {
    const g = geometry(a); if (!g) continue;
    x.save();
    x.strokeStyle = a.color; x.fillStyle = a.color; x.lineWidth = a.width; x.lineCap = 'round'; x.lineJoin = 'round';
    x.stroke(new Path2D(pathD(g)));
    const hp = new Path2D(headD(g)); x.fill(hp); x.lineWidth = 1.5; x.stroke(hp);
    x.restore();
  }
}
