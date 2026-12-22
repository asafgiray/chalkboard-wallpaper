// Kement (serbest seçim): tahtada bir alanı çevir; içindeki çizimler ve öğeler birlikte taşınır,
// kopyalanır, silinir ya da bir tebeşir çerçeveye alınır.
//
// Çizimler resim (piksel) olarak saklandığı için seçilen alanın pikselleri sürükleme başlayınca
// "kaldırılır" (ayrı küçük bir tuvale alınır), bırakınca yeni yerine işlenir. Her sürükleme ayrı ve
// tek bir "Geri al" adımıdır (piksel + öğeler birlikte). Uzun süre havada piksel kalmaz: bilgisayar
// kapansa bile çizim kaybolmaz.
// Aynı makine tebeşir çerçeve (grup) taşınırken içindeki çizimleri taşımak için de kullanılır.
import {app} from './app.js';
import {$, h, canvas, uid} from './util.js';
import {LIMITS, ICONS} from './config.js';
import * as gesture from './gesture.js';
import {T} from './i18n.js';

const NS = 'http://www.w3.org/2000/svg';
let svg, box, bar, path = null;
let sel = null;                 // {poly:[{x,y}], ids:Set, ends:[{arrow, key}]}

export function init() {
  svg = $('#lasso'); box = $('#selbox');
  bar = h('div', {id: 'selbar', class: 'glass', hidden: true});
  document.body.append(bar);
  for (const el of [bar]) el.addEventListener('pointerdown', e => { e.stopPropagation(); app.activity && app.activity(); });
  box.addEventListener('pointerdown', onBoxDown);
  app.select = {down, clear, has: id => !!(sel && sel.ids.has(id)), active: () => !!sel, liftPoly, polyOfRect, refreshBar: placeBar};
}

/* ---------------- Geometri ---------------- */
function inside(p, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function bounds(poly) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y); }
  return {x: x0, y: y0, w: x1 - x0, h: y1 - y0};
}
export const polyOfRect = r => [{x: r.x, y: r.y}, {x: r.x + r.w, y: r.y}, {x: r.x + r.w, y: r.y + r.h}, {x: r.x, y: r.y + r.h}];
const polyPath = (x, poly) => { x.beginPath(); poly.forEach((p, i) => (i ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y))); x.closePath(); };
const dOf = poly => 'M' + poly.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' L') + ' Z';

/* ---------------- Piksel kaldırma ---------------- */
// Çokgenin içindeki mürekkebi ayrı bir tuvale al. keep: true ise tahtadan silinmez (kopya)
// Dönüş: {el, finish(dx,dy) -> değişen bölge kaydedildi mi, cancel()}
export function liftPoly(poly, keep = false) {
  const b = bounds(poly), pad = 4;
  const rg = app.ink.regionOf(b.x - pad, b.y - pad, b.x + b.w + pad, b.y + b.h + pad);
  if (!rg) return null;
  const R = app.ink.R(), src = app.ink.source(), ctx = app.ink.ctx();
  const pre = app.ink.snapshot();
  const lift = canvas(rg.W, rg.H), lx = lift.getContext('2d');
  lx.drawImage(src, rg.X, rg.Y, rg.W, rg.H, 0, 0, rg.W, rg.H);
  lx.setTransform(R, 0, 0, R, -rg.X, -rg.Y);
  lx.globalCompositeOperation = 'destination-in'; lx.fillStyle = '#000'; polyPath(lx, poly); lx.fill();
  lx.setTransform(1, 0, 0, 1, 0, 0); lx.globalCompositeOperation = 'source-over';
  // Boş mu? (seçimde çizim yoksa kaldırmaya gerek yok)
  const d = lx.getImageData(0, 0, rg.W, rg.H).data;
  let any = false; for (let i = 3; i < d.length; i += 16) if (d[i]) { any = true; break; }
  if (!any) { lift.width = lift.height = 0; pre.width = pre.height = 0; return {empty: true, finish: () => false, cancel() {}, el: null}; }
  if (!keep) { ctx.save(); ctx.globalCompositeOperation = 'destination-out'; polyPath(ctx, poly); ctx.fill(); ctx.restore(); app.ink.markChanged(); }
  // Ekranda havadaki parça (dünya koordinatında; sahne ile birlikte ölçeklenir)
  lift.className = 'lift';
  lift.style.left = rg.X / R + 'px'; lift.style.top = rg.Y / R + 'px';
  lift.style.width = rg.W / R + 'px'; lift.style.height = rg.H / R + 'px';
  $('#stage').insertBefore(lift, $('#surface'));
  return {
    el: lift,
    move(dx, dy) { lift.style.transform = `translate(${dx}px,${dy}px)`; },
    finish(dx, dy) {
      const ox = Math.round(dx * R), oy = Math.round(dy * R);
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(lift, rg.X + ox, rg.Y + oy); ctx.restore();
      const x0 = Math.max(0, Math.min(rg.X, rg.X + ox)), y0 = Math.max(0, Math.min(rg.Y, rg.Y + oy));
      const x1 = Math.min(src.width, Math.max(rg.X, rg.X + ox) + rg.W), y1 = Math.min(src.height, Math.max(rg.Y, rg.Y + oy) + rg.H);
      if (x1 > x0 && y1 > y0) app.ink.recordFrom({X: x0, Y: y0, W: x1 - x0, H: y1 - y0}, pre);
      done(); app.ink.markChanged();
      return true;
    },
    cancel() {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(pre, 0, 0); ctx.restore();
      done(); app.ink.markChanged();
    }
  };
  function done() { lift.remove(); lift.width = lift.height = 0; pre.width = pre.height = 0; }
}
// Çokgenin içindeki mürekkebi sil (kaydıyla)
function erasePoly(poly) {
  const b = bounds(poly), rg = app.ink.regionOf(b.x - 4, b.y - 4, b.x + b.w + 4, b.y + b.h + 4); if (!rg) return;
  const pre = app.ink.snapshot(), ctx = app.ink.ctx();
  ctx.save(); ctx.globalCompositeOperation = 'destination-out'; polyPath(ctx, poly); ctx.fill(); ctx.restore();
  app.ink.recordFrom(rg, pre); pre.width = pre.height = 0;
  app.ink.markChanged();
}

/* ---------------- Kement çizme ---------------- */
export function down(p, e) {
  clear();
  const target = e.target;
  try { target.setPointerCapture(e.pointerId); } catch (_) {}
  const pts = [p];
  path = document.createElementNS(NS, 'path'); path.setAttribute('class', 'lasso-path');
  svg.append(path);
  const draw = () => path.setAttribute('d', 'M' + pts.map(q => q.x.toFixed(1) + ',' + q.y.toFixed(1)).join(' L'));
  const move = ev => {
    const evs = ev.getCoalescedEvents ? ev.getCoalescedEvents() : null;
    for (const v of (evs && evs.length ? evs : [ev])) {
      const q = app.toWorld(v.clientX, v.clientY), l = pts[pts.length - 1];
      if (Math.hypot(q.x - l.x, q.y - l.y) * app.view.s >= 3) pts.push(q);
    }
    if (pts.length > 3000) pts.splice(1, pts.length - 2000);
    draw();
  };
  const cleanup = () => {
    window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', cancel, true);
    if (path) { path.remove(); path = null; }
  };
  const up = () => { gesture.clearIf('lasso'); cleanup(); finishLasso(pts); };
  const cancel = () => { cleanup(); };
  gesture.begin('lasso', up, cancel);
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', cancel, true);
  draw();
}
function finishLasso(pts) {
  const b = bounds(pts);
  if (pts.length < 3 || (b.w + b.h) * app.view.s < 18) return;
  const ids = new Set();
  for (const it of app.S.items) {
    if (it.locked || app.items.hidden(it.id)) continue;
    const bx = app.items.box(it);
    if (it.type === 'group' || it.type === 'desk') {                 // çerçeve: dört köşesi de içinde olmalı
      if (polyOfRect(bx).every(q => inside(q, pts))) ids.add(it.id);
    } else if (inside({x: bx.x + bx.w / 2, y: bx.y + bx.h / 2}, pts)) ids.add(it.id);
  }
  // içinde çizim var mı (küçük örnek)
  const probe = liftProbe(pts);
  if (!ids.size && !probe) { app.ui.toast(T('Seçilen alanda bir şey yok.')); return; }
  sel = {poly: pts, ids};
  show();
  app.tips.show('select');
}
function liftProbe(poly) {
  const b = bounds(poly), rg = app.ink.regionOf(b.x, b.y, b.x + b.w, b.y + b.h); if (!rg) return false;
  const R = app.ink.R(), k = Math.min(1, 256 / Math.max(rg.W, rg.H));
  const c = canvas(Math.max(1, rg.W * k), Math.max(1, rg.H * k)), x = c.getContext('2d');
  x.drawImage(app.ink.source(), rg.X, rg.Y, rg.W, rg.H, 0, 0, c.width, c.height);
  x.setTransform(R * k, 0, 0, R * k, -rg.X * k, -rg.Y * k);
  x.globalCompositeOperation = 'destination-in'; polyPath(x, poly); x.fill();
  const d = x.getImageData(0, 0, c.width, c.height).data;
  c.width = c.height = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return true;
  return false;
}

/* ---------------- Seçimi gösterme ---------------- */
function show() {
  svg.querySelectorAll('.sel-outline').forEach(n => n.remove());
  if (!sel) { box.hidden = true; bar.hidden = true; app.items.markSelected(new Set()); return; }
  const o = document.createElementNS(NS, 'path'); o.setAttribute('class', 'sel-outline'); o.setAttribute('d', dOf(sel.poly));
  svg.append(o);
  const b = bounds(sel.poly);
  box.hidden = false;
  box.style.transform = `translate(${b.x - 6}px,${b.y - 6}px)`;
  box.style.width = b.w + 12 + 'px'; box.style.height = b.h + 12 + 'px';
  app.items.markSelected(sel.ids);
  buildBar(); placeBar();
}
function buildBar() {
  bar.innerHTML = '';
  const n = sel.ids.size;
  const btn = (icon, label, fn, cls = '') => h('button', {class: 'txt ' + cls, html: icon, onclick: fn}, h('span', {text: label}));
  bar.append(h('span', {class: 'sel-info', text: n ? T('{n} öğe seçildi · sürükleyerek taşı', {n}) : T('Sürükleyerek taşı')}),
    btn(ICONS.copy, T('Kopyala'), duplicate), btn(ICONS.frame, T('Çerçeveye al'), frameIt),
    btn(ICONS.trash, T('Sil'), removeSel, 'del'), btn(ICONS.check, T('Bitti'), clear));
  bar.hidden = false;
}
function placeBar() {
  if (!sel || bar.hidden) return;
  const b = bounds(sel.poly), p0 = app.toScreen(b.x, b.y), p1 = app.toScreen(b.x + b.w, b.y + b.h);
  const bw = bar.offsetWidth, bh = bar.offsetHeight;
  let y = p1.y + 14; if (y + bh > innerHeight - 8) y = Math.max(8, p0.y - bh - 14);
  const x = Math.min(Math.max(8, (p0.x + p1.x) / 2 - bw / 2), innerWidth - bw - 8);
  bar.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}
export function clear() {
  if (!sel) return;
  sel = null; show();
}

/* ---------------- Taşıma ---------------- */
function freeEnds(poly, ids) {
  // Seçimin içinde kalan, bir öğeye bağlı olmayan ok uçları da taşınır
  const out = [];
  for (const a of app.S.arrows) for (const key of ['a', 'b']) {
    const e = a[key];
    if (!e.item && inside(e, poly)) out.push({a, key, x: e.x, y: e.y});
    else if (e.item && ids.has(e.item)) { /* öğeyle birlikte gelir */ }
  }
  return out;
}
function onBoxDown(e) {
  if (e.button !== 0 || !sel) return;
  e.preventDefault(); e.stopPropagation();
  if (gesture.interceptStale()) return;
  app.activity && app.activity();
  try { box.setPointerCapture(e.pointerId); } catch (_) {}
  const sx = e.clientX, sy = e.clientY, s = app.view.s;
  const items = app.S.items.filter(it => sel.ids.has(it.id)), start = items.map(it => [it, it.x, it.y]);
  const ends = freeEnds(sel.poly, sel.ids);
  let lifted = null, moved = false, dx = 0, dy = 0, before = null;
  const move = ev => {
    dx = (ev.clientX - sx) / s; dy = (ev.clientY - sy) / s;
    if (!moved) {
      if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true; before = app.history.snap();
      lifted = liftPoly(sel.poly);
      box.classList.add('dragging');
    }
    if (lifted && lifted.move) lifted.move(dx, dy);
    for (const [it, x, y] of start) { it.x = x + dx; it.y = y + dy; app.items.place(it); app.arrows.updateFor(it.id); }
    for (const f of ends) { f.a[f.key] = {x: f.x + dx, y: f.y + dy}; app.arrows.repaint(f.a); }
    box.style.translate = `${dx}px ${dy}px`;
    svg.querySelectorAll('.sel-outline').forEach(n => { n.style.translate = `${dx}px ${dy}px`; });
    placeBarAt(dx, dy);
  };
  const finish = () => {
    cleanup();
    if (!moved) return;
    app.history.beginGroup();
    if (lifted) lifted.finish(dx, dy);
    app.history.commit(before);
    app.history.endGroup();
    sel.poly = sel.poly.map(p => ({x: p.x + dx, y: p.y + dy}));
    box.style.translate = ''; svg.querySelectorAll('.sel-outline').forEach(n => { n.style.translate = ''; });
    show();
    app.touch();
  };
  const cancel = () => {
    cleanup();
    if (!moved) return;
    if (lifted) lifted.cancel();
    for (const [it, x, y] of start) { it.x = x; it.y = y; app.items.place(it); app.arrows.updateFor(it.id); }
    for (const f of ends) { f.a[f.key] = {x: f.x, y: f.y}; app.arrows.repaint(f.a); }
    box.style.translate = ''; show();
  };
  const cleanup = () => {
    gesture.clearIf('selmove');
    box.classList.remove('dragging');
    window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', finish, true); window.removeEventListener('pointercancel', cancel, true);
  };
  gesture.begin('selmove', finish, cancel);
  window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', finish, true); window.addEventListener('pointercancel', cancel, true);
}
function placeBarAt(dx, dy) {
  if (!sel) return;
  const saved = sel.poly; sel.poly = saved.map(p => ({x: p.x + dx, y: p.y + dy})); placeBar(); sel.poly = saved;
}

/* ---------------- Kopyala / sil / çerçeveye al ---------------- */
function duplicate() {
  if (!sel) return;
  const items = app.S.items.filter(it => sel.ids.has(it.id));
  if (app.S.items.length + items.length > LIMITS.items) { app.ui.toast(T('Tahta dolu: önce birkaç öğe sil.')); return; }
  const off = 28;
  const before = app.history.snap();
  app.history.beginGroup();
  const lifted = liftPoly(sel.poly, true);
  if (lifted && !lifted.empty) lifted.finish(off, off);
  const map = new Map(), fresh = [];
  for (const it of items) {
    const c = JSON.parse(JSON.stringify(it)); c.id = uid(); c.x += off; c.y += off; c.z = it.type === 'group' || it.type === 'desk' ? it.z : ++app.S.zTop;
    delete c.welcome; if (c.type === 'group') delete c.members;
    map.set(it.id, c.id); fresh.push(c);
  }
  app.S.items.push(...fresh);
  for (const a of [...app.S.arrows]) {
    if (app.S.arrows.length >= LIMITS.arrows) break;
    const A = a.a.item ? map.get(a.a.item) : null, B = a.b.item ? map.get(a.b.item) : null;
    const inA = a.a.item ? !!A : inside(a.a, sel.poly), inB = a.b.item ? !!B : inside(a.b, sel.poly);
    if (!inA || !inB) continue;
    const mv = e => (e.item ? {item: map.get(e.item)} : {x: e.x + off, y: e.y + off});
    app.S.arrows.push({...a, id: uid(), a: mv(a.a), b: mv(a.b)});
  }
  app.items.sync(); app.arrows.renderAll();
  app.history.commit(before);
  app.history.endGroup();
  sel = {poly: sel.poly.map(p => ({x: p.x + off, y: p.y + off})), ids: new Set(fresh.map(c => c.id))};
  show(); app.touch();
}
function removeSel() {
  if (!sel) return;
  const before = app.history.snap();
  app.history.beginGroup();
  if (liftProbe(sel.poly)) erasePoly(sel.poly);
  const gone = sel.ids;
  app.S.items = app.S.items.filter(it => !gone.has(it.id));
  app.S.arrows = app.S.arrows.filter(a => !(a.a.item && gone.has(a.a.item)) && !(a.b.item && gone.has(a.b.item))
                                       && !(!a.a.item && !a.b.item && inside(a.a, sel.poly) && inside(a.b, sel.poly)));
  app.items.sync(); app.arrows.renderAll();
  app.history.commit(before);
  app.history.endGroup();
  sel = null; show(); app.touch();
  app.ui.undoToast(T('Seçim silindi'));
}
function frameIt() {
  if (!sel) return;
  const b = bounds(sel.poly);
  app.items.addGroup({x: b.x - 26, y: b.y - 46, w: b.w + 52, h: b.h + 72});
  clear();
}
