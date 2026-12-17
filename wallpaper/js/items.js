// Tahtadaki öğeler: yapışkan not (başlık + içerik), emoji çıkartma, klasör.
// Konumlar dünya pikseli (sol üst köşe). Ekrana yerleştirme yalnız transform ile yapılır
// (yerleşim hesabı tetiklemez; sürükleme akıcı olur).
import {app} from './app.js';
import {$, h, uid, rand, canvas} from './util.js';
import {NOTE_SIZES, STICKER_SIZES, FOLDER_SIZES, NOTE_COLORS, FOLDER_COLORS, LONG_PRESS_MS, DRAG_SLOP_PX,
        LIMITS, FOLDER_PATHS, ICONS} from './config.js';
import * as gesture from './gesture.js';
import {attachDedupe} from './dedupe.js';

let layer;
const els = new Map();       // id -> öğe elemanı
const boxes = new Map();     // id -> {w, h} (ölçülen boyut)
let ro;

export function init() {
  layer = $('#items');
  ro = new ResizeObserver(entries => {
    for (const e of entries) {
      const id = e.target.dataset.id; if (!id) continue;
      boxes.set(id, {w: e.target.offsetWidth, h: e.target.offsetHeight});
      app.arrows && app.arrows.updateFor(id);
    }
  });
  app.items = {renderAll, addNote, addSticker, addFolder, welcome, remove, box, find, el: id => els.get(id),
               itemAt, highlight, startEdit,
               openFolder: f => openFolder(els.get(f.id), f)};
}

export const find = id => app.S.items.find(i => i.id === id);
export function box(it) {
  const b = boxes.get(it.id) || {w: 100, h: 100};
  return {x: it.x, y: it.y, w: b.w, h: b.h};
}
// Dünya noktasına en yakın öğe (mıknatıs için). pad: dünya pikseli
export function itemAt(p, pad = 0, exceptId = null) {
  let best = null, bestD = Infinity;
  for (const it of app.S.items) {
    if (it.id === exceptId) continue;
    const b = box(it);
    const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
    const d = Math.hypot(dx, dy);
    if (d <= pad && (d < bestD || (d === bestD && (it.z || 0) > (best.z || 0)))) { best = it; bestD = d; }
  }
  return best;
}
export function highlight(id) {
  for (const [k, e] of els) e.classList.toggle('magnet', k === id);
}

/* ---------------- Çizim / yerleşim ---------------- */
function place(el, it) {
  el.style.transform = `translate(${it.x}px,${it.y}px)`;
  el.style.zIndex = it.z || 1;
  el.style.setProperty('--r', (it.rot || 0) + 'deg');
}

export function renderAll() {
  for (const e of els.values()) { ro.unobserve(e); e.remove(); }
  els.clear(); boxes.clear();
  for (const it of app.S.items) render(it);
}

function render(it) {
  let el;
  if (it.type === 'note') el = renderNote(it);
  else if (it.type === 'sticker') el = renderSticker(it);
  else el = renderFolder(it);
  el.dataset.id = it.id;
  place(el, it);
  layer.append(el);
  boxes.set(it.id, {w: el.offsetWidth, h: el.offsetHeight});
  ro.observe(el);
  bindPress(el, it);
  els.set(it.id, el);
  return el;
}
function rerender(it) {
  const old = els.get(it.id); if (old) { ro.unobserve(old); old.remove(); els.delete(it.id); }
  const el = render(it);
  app.arrows.updateFor(it.id);
  return el;
}

/* ---------- Not ---------- */
function renderNote(n) {
  const w = NOTE_SIZES[n.size] || NOTE_SIZES.m;
  const title = h('div', {class: 'note-title', 'data-ph': 'Başlık', spellcheck: 'false', text: n.title});
  const text = h('div', {class: 'note-text', 'data-ph': 'Yazmak için dokun', spellcheck: 'false', text: n.text});
  const body = h('div', {class: 'body', vars: {'--c': n.color, '--w': w + 'px'}}, title, text);
  const el = h('div', {class: 'item note' + (n.title ? ' has-title' : '')}, body);
  for (const [f, key, max] of [[title, 'title', LIMITS.titleLen], [text, 'text', LIMITS.textLen]]) {
    attachDedupe(f);
    f.addEventListener('input', () => {
      let v = f.innerText.replace(/\n$/, '');
      if (key === 'title') v = v.replace(/\n/g, ' ');
      if (v.length > max) { v = v.slice(0, max); f.textContent = v; }
      n[key] = v; el.classList.toggle('has-title', !!n.title);
      app.touch();
    });
    f.addEventListener('blur', () => { f.contentEditable = 'false'; el.classList.remove('editing'); app.touch(); });
    f.addEventListener('keydown', ev => {
      if (ev.key === 'Escape') f.blur();
      if (key === 'title' && ev.key === 'Enter') { ev.preventDefault(); startEdit(el, 'text'); }
      ev.stopPropagation();
    });
  }
  return el;
}
export function startEdit(el, which = 'text') {
  const f = el.querySelector(which === 'title' ? '.note-title' : '.note-text');
  if (!f) return;
  el.classList.add('editing');
  try { f.contentEditable = 'plaintext-only'; } catch (_) {}
  if (f.contentEditable !== 'plaintext-only') f.contentEditable = 'true';
  f.focus({preventScroll: true});
  const r = document.createRange(); r.selectNodeContents(f); r.collapse(false);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}

/* ---------- Emoji çıkartma (kâğıttan kesilmiş) ---------- */
// Çıkartma bir kez tuvalde üretilir, sonra düz <img> olarak gösterilir:
// DOM'da duran <canvas> her fare hareketinde yeniden birleştirilir (Lively hareketleri hep iletir).
const stickerCache = new Map();
function makeSticker(emoji, s) {
  const k = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const key = emoji + '|' + s + '|' + k;
  if (stickerCache.has(key)) return stickerCache.get(key);
  const pad = Math.round(s * 0.32), W = s + pad * 2, P = Math.round(W * k);
  const em = canvas(P, P), ex = em.getContext('2d');
  ex.scale(k, k); ex.textAlign = 'center'; ex.textBaseline = 'middle';
  ex.font = `${s}px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif`;
  ex.fillText(emoji, W / 2, W / 2 + s * 0.04);
  const sil = canvas(P, P), sx = sil.getContext('2d');
  sx.drawImage(em, 0, 0); sx.globalCompositeOperation = 'source-in'; sx.fillStyle = '#fff'; sx.fillRect(0, 0, P, P);
  const edge = canvas(P, P), gx = edge.getContext('2d'), rr = s * 0.085 * k;
  for (let a = 0; a < 24; a++) { const t = a / 24 * Math.PI * 2; gx.drawImage(sil, Math.cos(t) * rr, Math.sin(t) * rr); }
  for (const f of [0.5, 0.25]) for (let a = 0; a < 12; a++) { const t = a / 12 * Math.PI * 2; gx.drawImage(sil, Math.cos(t) * rr * f, Math.sin(t) * rr * f); }
  gx.drawImage(sil, 0, 0);
  gx.globalCompositeOperation = 'source-atop';
  const pg = gx.createLinearGradient(0, 0, P, P); pg.addColorStop(0, '#ffffff'); pg.addColorStop(1, '#ebe7de');
  gx.fillStyle = pg; gx.fillRect(0, 0, P, P);
  const out = canvas(P, P), o = out.getContext('2d');
  o.save(); o.shadowColor = 'rgba(0,0,0,.5)'; o.shadowBlur = s * 0.12 * k; o.shadowOffsetY = s * 0.06 * k;
  o.drawImage(edge, 0, 0); o.restore();
  o.drawImage(em, 0, 0);
  const res = {url: out.toDataURL('image/png'), W};
  for (const c of [em, sil, edge, out]) c.width = c.height = 0;   // geçici tuvalleri hemen bırak
  if (stickerCache.size > 60) stickerCache.delete(stickerCache.keys().next().value);
  stickerCache.set(key, res);
  return res;
}
function renderSticker(st) {
  const {url, W} = makeSticker(st.e, STICKER_SIZES[st.size] || STICKER_SIZES.m);
  const img = h('img', {class: 'body', alt: '', draggable: 'false', src: url, style: {width: W + 'px', height: W + 'px'}});
  return h('div', {class: 'item sticker'}, img);
}

/* ---------- Klasör ---------- */
function folderSVG(color) {
  const p = FOLDER_PATHS;
  return `<svg viewBox="0 0 100 80" aria-hidden="true">
    <path d="${p.back}" fill="${color}" style="filter:brightness(.82)"/>
    <path d="${p.paper}" fill="#fbfaf6"/>
    <path d="${p.front}" fill="${color}"/>
    <path d="${p.shine}" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round" fill="none"/>
  </svg>`;
}
function renderFolder(f) {
  const s = FOLDER_SIZES[f.size] || FOLDER_SIZES.m;
  const label = h('div', {class: 'label', spellcheck: 'false', text: f.name});
  label.addEventListener('input', () => {
    f.name = label.innerText.replace(/\n/g, ' ').slice(0, LIMITS.nameLen); app.touch();
  });
  label.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); label.blur(); } ev.stopPropagation(); });
  label.addEventListener('blur', () => { label.contentEditable = 'false'; if (!f.name.trim()) { f.name = 'Klasör'; label.textContent = f.name; } app.touch(); });
  attachDedupe(label);
  // Renk değeri doğrulanmış bir #rrggbb'dir (state.js), SVG'ye güvenle yazılabilir
  const icon = h('div', {class: 'icon', html: folderSVG(/^#[0-9a-f]{3,8}$/i.test(f.color) ? f.color : FOLDER_COLORS[0])});
  return h('div', {class: 'item folder' + (f.fid ? '' : ' broken')}, h('div', {class: 'body', vars: {'--s': s + 'px'}}, icon, label));
}

/* ---------------- Ekleme / silme ---------------- */
function full() {
  if (app.S.items.length >= LIMITS.items) { app.ui.toast('Tahta dolu: önce birkaç öğe sil.'); return true; }
  return false;
}
export function addNote(p) {
  if (full()) return;
  const w = NOTE_SIZES.m;
  const n = {id: uid(), type: 'note', x: p.x - w / 2, y: p.y - 18, z: ++app.S.zTop, rot: +rand(-3.5, 3.5).toFixed(1), size: 'm',
             color: app.S.settings.noteColor, title: '', text: ''};
  app.S.items.push(n);
  const el = render(n);
  pop(el);
  startEdit(el, 'title');
  app.touch();
}
export function addSticker(p) {
  if (full()) return;
  const e = app.S.settings.emoji, Wpx = (STICKER_SIZES.m) * 1.64;
  const st = {id: uid(), type: 'sticker', x: p.x - Wpx / 2, y: p.y - Wpx / 2, z: ++app.S.zTop, rot: +rand(-12, 12).toFixed(1), size: 'm', e};
  app.S.items.push(st);
  app.ui.countEmoji(e);
  pop(render(st));
  app.touch();
}
export function addFolder(fid, name) {
  if (full()) return null;
  const c = app.S.items.filter(i => i.type === 'folder').length;
  const ctr = app.world.visibleCenter();
  const f = {id: uid(), type: 'folder', x: ctr.x - 50 + (c % 5) * 26, y: ctr.y - 50 + (c % 5) * 22, z: ++app.S.zTop,
             rot: +rand(-4, 4).toFixed(1), size: 'm', color: FOLDER_COLORS[c % FOLDER_COLORS.length], name: name || 'Klasör', fid};
  app.S.items.push(f);
  pop(render(f));
  app.touch();
  return f;
}
function pop(el) {
  el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(.6)', opacity: 0}, {transform: 'rotate(var(--r)) scale(1)', opacity: 1}],
    {duration: 180, easing: 'cubic-bezier(.3,1.4,.5,1)'});
}
export function remove(it) {
  app.S.items = app.S.items.filter(i => i !== it);
  app.arrows.removeFor(it.id);
  const el = els.get(it.id);
  if (el) {
    els.delete(it.id); boxes.delete(it.id); ro.unobserve(el);
    const a = el.querySelector('.body').animate([{opacity: 1}, {opacity: 0, transform: 'rotate(var(--r)) scale(.7)'}], {duration: 140});
    a.onfinish = () => el.remove();
  }
  if (it.type === 'folder' && it.fid && !app.S.items.some(i => i.fid === it.fid) && app.helper.ok) {
    app.store.helperApi.removeFolder(it.fid).catch(() => {});
  }
  app.touch();
}
export function welcome() {
  const p = app.toWorld(Math.min(420, app.view.vw * 0.3), 150);
  const n = {id: uid(), type: 'note', welcome: true, x: p.x, y: p.y, z: ++app.S.zTop, rot: -2.5, size: 'm', color: NOTE_COLORS[0],
             title: 'Merhaba! 👋', text: 'Sol üstteki butona dokun.\nBeni silmek için basılı tut.'};
  const st = {id: uid(), type: 'sticker', welcome: true, x: p.x + 250, y: p.y + 150, z: ++app.S.zTop, rot: 10, size: 'm', e: '🚀'};
  app.S.items.push(n, st);
  render(n); render(st);
}

/* ---------------- Basma, sürükleme, uzun basma ---------------- */
function bindPress(el, it) {
  el.addEventListener('contextmenu', e => { e.preventDefault(); openCtx(el, it); });
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const editing = e.target.closest('[contenteditable="true"],[contenteditable="plaintext-only"]');
    if (editing) return;                                     // yazarken imleç serbest
    e.preventDefault();
    if (gesture.interceptStale()) return;
    const hadCtx = app.ui.closeCtx();
    const ae = document.activeElement; if (ae && ae.isContentEditable) ae.blur();
    if (app.S.tool === 'arrow') { app.arrows.beginAt(app.toWorld(e.clientX, e.clientY), it, e); return; }
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    it.z = ++app.S.zTop; el.style.zIndex = it.z;
    const sx = e.clientX, sy = e.clientY, ox = it.x, oy = it.y, s = app.view.s;
    let moved = false, long = false, done = false;
    el.classList.add('holding');
    const timer = setTimeout(() => { long = true; el.classList.remove('holding'); openCtx(el, it); }, LONG_PRESS_MS);
    const move = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) > DRAG_SLOP_PX) {
        // Uzun basma menüsü açıldıktan sonra da sürüklenebilir: menü kapanır, sürükleme başlar
        moved = true; clearTimeout(timer);
        if (long) { app.ui.closeCtx(); long = false; }
        el.classList.remove('holding'); el.classList.add('dragging');
      }
      if (moved) {
        it.x = ox + dx / s; it.y = oy + dy / s;
        el.style.transform = `translate(${it.x}px,${it.y}px)`;
        app.arrows.updateFor(it.id);
      }
    };
    const finish = ev => {
      if (done) return; done = true;
      gesture.clearIf('item');
      clearTimeout(timer);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', finish); el.removeEventListener('pointercancel', finish);
      el.classList.remove('holding', 'dragging');
      if (moved) { app.touch(); return; }
      if (long || hadCtx || ev.type !== 'pointerup') { app.touch(false); return; }
      tap(el, it, ev);
    };
    const cancel = () => {
      if (done) return; done = true;
      clearTimeout(timer);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', finish); el.removeEventListener('pointercancel', finish);
      el.classList.remove('holding', 'dragging');
      it.x = ox; it.y = oy; place(el, it); app.arrows.updateFor(it.id);
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    gesture.begin('item', () => finish({type: 'guard'}), cancel);
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', finish); el.addEventListener('pointercancel', finish);
  });
}

function tap(el, it, ev) {
  if (it.type === 'note') startEdit(el, ev.target.closest('.note-title') ? 'title' : 'text');
  else if (it.type === 'folder') openFolder(el, it);
  else el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(1.12)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 220});
}

async function openFolder(el, f) {
  if (!app.helper.ok) { app.ui.toast('Klasörleri açmak için yardımcı program gerekli (helper/install.cmd).'); return; }
  if (!f.fid) { app.ui.toast('Bu simge bir klasöre bağlı değil. Basılı tut → Klasörü değiştir.'); return; }
  el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(.92)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 200});
  try {
    const ok = await app.store.helperApi.openFolder(f.fid);
    if (!ok) app.ui.toast('Klasör bulunamadı. Taşınmış ya da silinmiş olabilir.');
  } catch (_) { app.ui.toast('Yardımcı programa ulaşılamadı.'); }
}

/* ---------------- Uzun basma menüleri ---------------- */
function openCtx(el, it) {
  const U = app.ui;
  U.openCtx(el, menu => {
    if (it.type === 'note') {
      menu.append(U.title('Not rengi'), U.swatchRow(NOTE_COLORS, it.color, c => { it.color = c; rerender(it); app.touch(); openCtx(els.get(it.id), it); }, {paper: true}));
    } else if (it.type === 'sticker') {
      menu.append(U.title('Emoji değiştir'), U.emojiPicker(it.e, e2 => { it.e = e2; U.countEmoji(e2); rerender(it); app.touch(); openCtx(els.get(it.id), it); }));
    } else {
      menu.append(U.row(
        U.textButton(ICONS.open, 'Aç', () => { U.closeCtx(); openFolder(els.get(it.id), it); }),
        U.textButton(ICONS.edit, 'Adını değiştir', () => {
          U.closeCtx(); const lab = els.get(it.id).querySelector('.label');
          try { lab.contentEditable = 'plaintext-only'; } catch (_) { lab.contentEditable = 'true'; }
          lab.focus(); const r = document.createRange(); r.selectNodeContents(lab); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        })));
      menu.append(U.textButton(ICONS.folder, 'Klasörü değiştir', async () => {
        U.closeCtx();
        const res = await app.ui.pickFolder(); if (!res) return;
        const oldName = it.name, oldFid = it.fid;
        it.fid = res.id; if (!oldName || oldName === 'Klasör' || oldName === (res.prevName || '')) it.name = res.name;
        rerender(it); app.touch();
        if (oldFid && oldFid !== it.fid && !app.S.items.some(i => i.fid === oldFid)) app.store.helperApi.removeFolder(oldFid).catch(() => {});
      }));
      menu.append(U.title('Renk'), U.swatchRow(FOLDER_COLORS, it.color, c => { it.color = c; rerender(it); app.touch(); openCtx(els.get(it.id), it); }));
    }
    menu.append(U.title('Boyut'), U.seg([['s', 'Küçük'], ['m', 'Orta'], ['l', 'Büyük']], it.size, v => {
      if (it.type === 'sticker') {           // merkez sabit kalsın
        const b = box(it), c = {x: b.x + b.w / 2, y: b.y + b.h / 2}, W = (STICKER_SIZES[v]) * 1.64;
        it.x = c.x - W / 2; it.y = c.y - W / 2;
      }
      it.size = v; rerender(it); app.touch(); openCtx(els.get(it.id), it);
    }));
    menu.append(U.deleteButton(() => { U.closeCtx(); remove(it); }));
  });
}
