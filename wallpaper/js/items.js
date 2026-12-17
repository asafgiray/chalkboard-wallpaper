// Tahtadaki öğeler: yapışkan not (başlık + metin ya da yapılacaklar listesi), emoji çıkartma, klasör.
// Konumlar dünya pikseli (sol üst köşe). Ekrana yerleştirme yalnız transform ile yapılır
// (yerleşim hesabı tetiklemez; sürükleme akıcı olur).
// Her değişiklik geri alınabilir (history.js); sabitlenen öğe yanlışlıkla taşınmaz.
import {app} from './app.js';
import {$, h, uid, rand, canvas} from './util.js';
import {NOTE_SIZES, STICKER_SIZES, FOLDER_SIZES, NOTE_COLORS, FOLDER_COLORS, LONG_PRESS_MS, DRAG_SLOP_PX,
        LIMITS, FOLDER_PATHS, ICONS} from './config.js';
import * as gesture from './gesture.js';
import {attachDedupe} from './dedupe.js';
import {T} from './i18n.js';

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
  app.items = {renderAll, sync, addNote, addSticker, addFolder, welcome, remove, box, find, el: id => els.get(id),
               itemAt, highlight, startEdit, label,
               openFolder: f => openFolder(els.get(f.id), f)};
}

const hist = () => app.history;
export const find = id => app.S.items.find(i => i.id === id);
export function box(it) {
  const b = boxes.get(it.id) || {w: 100, h: 100};
  return {x: it.x, y: it.y, w: b.w, h: b.h};
}
export const label = it => it.type === 'note' ? T('Not') : it.type === 'sticker' ? T('Emoji') : T('Klasör');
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

// Hepsi önce eklenir, sonra tek seferde ölçülür: öğe başına ayrı yerleşim hesabı (600 öğede saniyeler) olmaz
export function renderAll() {
  for (const e of els.values()) { ro.unobserve(e); e.remove(); }
  els.clear(); boxes.clear(); shown.clear();
  const frag = document.createDocumentFragment(), made = [];
  for (const it of app.S.items) { const el = build(it); frag.append(el); made.push([it, el]); }
  layer.append(frag);
  for (const [it, el] of made) { boxes.set(it.id, {w: el.offsetWidth, h: el.offsetHeight}); ro.observe(el); }
}

// Yalnız değişen öğeleri yeniden çiz (geri al/yinele dolu tahtada da anlık olsun)
const shown = new Map();        // id -> son çizilen hâlin JSON'u
export function sync() {
  const want = new Map(app.S.items.map(it => [it.id, it]));
  for (const [id, el] of els) if (!want.has(id)) { ro.unobserve(el); el.remove(); els.delete(id); boxes.delete(id); shown.delete(id); }
  for (const it of app.S.items) {
    const j = JSON.stringify(it);
    if (shown.get(it.id) === j && els.has(it.id)) continue;
    rerender(it);
  }
}
function render(it) {
  const el = build(it);
  layer.append(el);
  boxes.set(it.id, {w: el.offsetWidth, h: el.offsetHeight});
  ro.observe(el);
  return el;
}
function build(it) {
  shown.set(it.id, JSON.stringify(it));
  let el;
  if (it.type === 'note') el = renderNote(it);
  else if (it.type === 'sticker') el = renderSticker(it);
  else el = renderFolder(it);
  el.dataset.id = it.id;
  if (it.locked) { el.classList.add('locked'); el.append(h('span', {class: 'pin', html: ICONS.pin, title: T('Sabitlendi')})); }
  place(el, it);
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

/* ---------- Düzenleme oturumu: bir notta yazmaya başlayıp çıkana kadar tek geri alma adımı ---------- */
const sessions = new Map();          // öğe id -> önceki hâl
function beginSession(id) { if (!sessions.has(id) && hist()) sessions.set(id, hist().snap()); }
function endSessionSoon(id) {
  setTimeout(() => {
    const el = els.get(id), ae = document.activeElement;
    if (el && ae && el.contains(ae) && ae.isContentEditable) return;    // aynı notta başka alana geçti
    const b = sessions.get(id); sessions.delete(id);
    if (b != null) hist().commit(b);
  }, 0);
}
function makeEditable(f) {
  try { f.contentEditable = 'plaintext-only'; } catch (_) {}
  if (f.contentEditable !== 'plaintext-only') f.contentEditable = 'true';
}
function caretTo(f, pos = 'end') {
  f.focus({preventScroll: true});
  const r = document.createRange(), sel = getSelection();
  const tn = f.firstChild;
  if (typeof pos === 'number' && tn && tn.nodeType === 3) { r.setStart(tn, Math.min(pos, tn.length)); r.collapse(true); }
  else { r.selectNodeContents(f); r.collapse(pos === 'start'); }
  sel.removeAllRanges(); sel.addRange(r);
}
function caretOffset(f) {
  const sel = getSelection(); if (!sel.rangeCount) return 0;
  const r = sel.getRangeAt(0); if (!f.contains(r.startContainer)) return 0;
  const pre = document.createRange(); pre.selectNodeContents(f); pre.setEnd(r.startContainer, r.startOffset);
  return pre.toString().length;
}

/* ---------- Uzun yapıştırma/yazma sınırı ---------- */
// Sınırı aşacak metin, alana girmeden kesilir (yüz binlerce karakter önce eklenip sonra silinmez)
function limitInput(f, max, oneLine) {
  const insert = (e, text) => {
    if (e.defaultPrevented) return;
    let t = oneLine ? text.replace(/\s*\n\s*/g, ' ') : text;
    const sel = getSelection(), selected = sel.rangeCount && f.contains(sel.anchorNode) ? sel.toString().length : 0;
    const room = max - (f.innerText.replace(/\n$/, '').length - selected);
    if (t.length <= room && t === text) return;
    e.preventDefault();
    t = t.slice(0, Math.max(0, room));
    if (t) document.execCommand('insertText', false, t);
  };
  f.addEventListener('paste', e => { const t = e.clipboardData && e.clipboardData.getData('text/plain'); if (t != null) insert(e, t); });
  f.addEventListener('beforeinput', e => { if ((e.inputType === 'insertText' || e.inputType === 'insertReplacementText') && e.data && e.data.length > 1) insert(e, e.data); });
}

/* ---------- Not ---------- */
function renderNote(n) {
  const w = NOTE_SIZES[n.size] || NOTE_SIZES.m;
  const title = h('div', {class: 'note-title', 'data-ph': T('Başlık'), spellcheck: 'false', text: n.title});
  let content;
  if (n.kind === 'list') {
    content = h('div', {class: 'note-list'}, n.list.map((r, i) =>
      h('div', {class: 'li' + (r.d ? ' done' : ''), 'data-i': String(i)},
        h('span', {class: 'chk', role: 'checkbox', 'aria-checked': r.d ? 'true' : 'false'}),
        h('div', {class: 'li-text', 'data-ph': T('Yapılacak…'), spellcheck: 'false', text: r.t}))));
  } else content = h('div', {class: 'note-text', 'data-ph': T('Yazmak için dokun'), spellcheck: 'false', text: n.text});
  const body = h('div', {class: 'body', vars: {'--c': n.color, '--w': w + 'px'}}, title, content);
  const el = h('div', {class: 'item note' + (n.title ? ' has-title' : '') + (n.kind === 'list' ? ' is-list' : '')}, body);
  const fields = [[title, 'title']];
  if (n.kind === 'list') content.querySelectorAll('.li-text').forEach((f, i) => fields.push([f, 'row', i]));
  else fields.push([content, 'text']);
  for (const [f, key, idx] of fields) {
    attachDedupe(f);
    const max = key === 'title' ? LIMITS.titleLen : key === 'row' ? LIMITS.listText : LIMITS.textLen;
    limitInput(f, max, key !== 'text');
    f.addEventListener('input', () => {
      let v = f.innerText.replace(/\n$/, '');
      if (key !== 'text') v = v.replace(/\n/g, ' ');
      const max = key === 'title' ? LIMITS.titleLen : key === 'row' ? LIMITS.listText : LIMITS.textLen;
      if (v.length > max) { v = v.slice(0, max); f.textContent = v; caretTo(f); }
      if (key === 'row') n.list[idx].t = v; else n[key] = v;
      el.classList.toggle('has-title', !!n.title);
      app.touch();
    });
    f.addEventListener('blur', () => { f.contentEditable = 'false'; el.classList.remove('editing'); app.touch(); endSessionSoon(n.id); });
    f.addEventListener('keydown', ev => {
      ev.stopPropagation();
      if (ev.key === 'Escape') { f.blur(); return; }
      if (key === 'title' && ev.key === 'Enter') { ev.preventDefault(); startEdit(els.get(n.id), n.kind === 'list' ? 'row:0' : 'text'); return; }
      if (key === 'row') rowKeys(ev, n, idx, f);
    });
  }
  return el;
}
// Yapılacaklar listesinde Enter / Backspace / oklar
function rowKeys(ev, n, i, f) {
  const list = n.list, off = caretOffset(f), text = list[i].t;
  const refocus = (row, pos) => { const el = rerender(n); startEdit(el, 'row:' + row, pos); };
  if (ev.key === 'Enter') {
    ev.preventDefault();
    if (list.length >= LIMITS.listItems) { app.ui.toast(T('Bir listede en fazla {n} madde olabilir.', {n: LIMITS.listItems})); return; }
    list[i].t = text.slice(0, off);
    list.splice(i + 1, 0, {t: text.slice(off), d: false});
    app.touch(); refocus(i + 1, 'start');
  } else if (ev.key === 'Backspace' && off === 0 && !getSelection().toString()) {
    if (i === 0) { if (!text && list.length > 1) { ev.preventDefault(); list.splice(0, 1); app.touch(); refocus(0, 'start'); } return; }
    ev.preventDefault();
    const prev = list[i - 1], at = prev.t.length;
    prev.t = (prev.t + text).slice(0, LIMITS.listText);
    list.splice(i, 1);
    app.touch(); refocus(i - 1, at);
  } else if (ev.key === 'ArrowUp' && i > 0) { ev.preventDefault(); startEdit(els.get(n.id), 'row:' + (i - 1)); }
  else if (ev.key === 'ArrowDown' && i < list.length - 1) { ev.preventDefault(); startEdit(els.get(n.id), 'row:' + (i + 1)); }
}
// which: 'title' | 'text' | 'row:<i>' | 'row:last'
export function startEdit(el, which = 'text', pos = 'end') {
  if (!el) return;
  const id = el.dataset.id, n = find(id);
  let f;
  if (which === 'title') f = el.querySelector('.note-title');
  else if (which.startsWith('row:')) {
    const rows = el.querySelectorAll('.li-text');
    f = which === 'row:last' ? rows[rows.length - 1] : rows[+which.slice(4)];
  } else f = el.querySelector('.note-text');
  if (!f) return;
  if (n) beginSession(id);
  el.classList.add('editing');
  makeEditable(f);
  caretTo(f, pos);
}
function toggleRow(el, n, i) {
  const b = hist().snap();
  n.list[i].d = !n.list[i].d;
  const li = el.querySelector(`.li[data-i="${i}"]`);
  if (li) { li.classList.toggle('done', n.list[i].d); li.querySelector('.chk').setAttribute('aria-checked', String(n.list[i].d)); }
  hist().commit(b);
  app.touch();
}
function setKind(n, kind) {
  if ((n.kind || 'text') === kind) return;
  if (kind === 'list') {
    const lines = n.text.split('\n').map(s => s.trim()).filter(Boolean).slice(0, LIMITS.listItems);
    n.list = (lines.length ? lines : ['']).map(t => {
      const done = /^(✓|✔|\[x\])\s*/i.test(t);
      return {t: t.replace(/^(✓|✔|\[x\]|\[ \]|[-•*])\s*/i, '').slice(0, LIMITS.listText), d: done};
    });
    n.kind = 'list'; n.text = '';
  } else {
    n.text = n.list.filter(r => r.t || r.d).map(r => (r.d ? '✓ ' : '') + r.t).join('\n').slice(0, LIMITS.textLen);
    delete n.kind; delete n.list;
  }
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
  const lab = h('div', {class: 'label', spellcheck: 'false', text: f.name});
  lab.addEventListener('input', () => {
    f.name = lab.innerText.replace(/\n/g, ' ').slice(0, LIMITS.nameLen); app.touch();
  });
  lab.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); lab.blur(); } ev.stopPropagation(); });
  lab.addEventListener('blur', () => {
    lab.contentEditable = 'false';
    if (!f.name.trim()) { f.name = T('Klasör'); lab.textContent = f.name; }
    app.touch(); endSessionSoon(f.id);
  });
  attachDedupe(lab);
  // Renk değeri doğrulanmış bir #rrggbb'dir (state.js), SVG'ye güvenle yazılabilir
  const icon = h('div', {class: 'icon', html: folderSVG(/^#[0-9a-f]{3,8}$/i.test(f.color) ? f.color : FOLDER_COLORS[0])});
  return h('div', {class: 'item folder' + (f.fid ? '' : ' broken')}, h('div', {class: 'body', vars: {'--s': s + 'px'}}, icon, lab));
}

/* ---------------- Ekleme / silme ---------------- */
function full() {
  if (app.S.items.length >= LIMITS.items) { app.ui.toast(T('Tahta dolu: önce birkaç öğe sil.')); return true; }
  return false;
}
export function addNote(p) {
  if (full()) return;
  const b = hist().snap();
  const w = NOTE_SIZES.m;
  const n = {id: uid(), type: 'note', x: p.x - w / 2, y: p.y - 18, z: ++app.S.zTop, rot: +rand(-3.5, 3.5).toFixed(1), size: 'm',
             color: app.S.settings.noteColor, title: '', text: ''};
  if (app.S.settings.noteKind === 'list') { n.kind = 'list'; n.list = [{t: '', d: false}]; }
  app.S.items.push(n);
  hist().commit(b);
  const el = render(n);
  pop(el);
  startEdit(el, 'title');
  app.touch();
}
export function addSticker(p) {
  if (full()) return;
  const b = hist().snap();
  const e = app.S.settings.emoji, Wpx = (STICKER_SIZES.m) * 1.64;
  const st = {id: uid(), type: 'sticker', x: p.x - Wpx / 2, y: p.y - Wpx / 2, z: ++app.S.zTop, rot: +rand(-12, 12).toFixed(1), size: 'm', e};
  app.S.items.push(st);
  hist().commit(b);
  app.ui.countEmoji(e);
  pop(render(st));
  app.touch();
}
export function addFolder(fid, name) {
  if (full()) return null;
  const b = hist().snap();
  const c = app.S.items.filter(i => i.type === 'folder').length;
  const ctr = app.world.visibleCenter();
  const f = {id: uid(), type: 'folder', x: ctr.x - 50 + (c % 5) * 26, y: ctr.y - 50 + (c % 5) * 22, z: ++app.S.zTop,
             rot: +rand(-4, 4).toFixed(1), size: 'm', color: FOLDER_COLORS[c % FOLDER_COLORS.length], name: name || T('Klasör'), fid};
  app.S.items.push(f);
  hist().commit(b);
  pop(render(f));
  app.touch();
  return f;
}
function pop(el) {
  el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(.6)', opacity: 0}, {transform: 'rotate(var(--r)) scale(1)', opacity: 1}],
    {duration: 180, easing: 'cubic-bezier(.3,1.4,.5,1)'});
}
// Silinen öğe "Geri al" ile döner (yardımcıdaki klasör kaydı da yerinde kalır; kullanılmayanları
// yardımcı program kendisi açılışta temizler)
export function remove(it, opts = {}) {
  const b = hist().snap();
  app.S.items = app.S.items.filter(i => i !== it);
  app.arrows.removeFor(it.id);
  const el = els.get(it.id);
  if (el) {
    els.delete(it.id); boxes.delete(it.id); ro.unobserve(el);
    const a = el.querySelector('.body').animate([{opacity: 1}, {opacity: 0, transform: 'rotate(var(--r)) scale(.7)'}], {duration: 140});
    a.onfinish = () => el.remove();
  }
  hist().commit(b);
  app.touch();
  if (opts.toast !== false) app.ui.undoToast(T('{x} silindi', {x: label(it)}));
}
export function welcome() {
  const p = app.toWorld(Math.min(540, app.view.vw * 0.36), 170);
  const n = {id: uid(), type: 'note', welcome: true, x: p.x, y: p.y, z: ++app.S.zTop, rot: -2.5, size: 'm', color: NOTE_COLORS[0],
             title: T('Merhaba! 👋'), text: T('Sol üstteki butona dokun.\nBeni silmek için basılı tut.')};
  const st = {id: uid(), type: 'sticker', welcome: true, x: p.x + 250, y: p.y + 150, z: ++app.S.zTop, rot: 10, size: 'm', e: '🚀'};
  app.S.items.push(n, st);
  render(n); render(st);
}

/* ---------------- Basma, sürükleme, uzun basma ---------------- */
let lockHintT = 0;
function bindPress(el, it) {
  el.addEventListener('contextmenu', e => { e.preventDefault(); openCtx(el, it); });
  el.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const editing = e.target.closest('[contenteditable="true"],[contenteditable="plaintext-only"]');
    if (editing) return;                                     // yazarken imleç serbest
    e.preventDefault();
    if (gesture.interceptStale()) return;
    app.activity && app.activity();
    const hadCtx = app.ui.closeCtx();
    const ae = document.activeElement; if (ae && ae.isContentEditable) ae.blur();
    if (app.S.tool === 'arrow') { app.arrows.beginAt(app.toWorld(e.clientX, e.clientY), it, e); return; }
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
    it.z = ++app.S.zTop; el.style.zIndex = it.z;
    const sx = e.clientX, sy = e.clientY, ox = it.x, oy = it.y, s = app.view.s, downTarget = e.target;
    let moved = false, long = false, done = false, blocked = false, before = null;
    el.classList.add('holding');
    const timer = setTimeout(() => { long = true; el.classList.remove('holding'); openCtx(el, it); }, LONG_PRESS_MS);
    const move = ev => {
      const dx = ev.clientX - sx, dy = ev.clientY - sy;
      if (!moved && !blocked && Math.hypot(dx, dy) > DRAG_SLOP_PX) {
        clearTimeout(timer);
        if (it.locked) {                                     // sabitlenmiş: taşınmaz
          blocked = true; el.classList.remove('holding');
          el.querySelector('.body').animate([{translate: '0 0'}, {translate: '-5px 0'}, {translate: '5px 0'}, {translate: '0 0'}], {duration: 220});
          if (Date.now() - lockHintT > 8000) { lockHintT = Date.now(); app.ui.toast(T('Sabitlendi. Taşımak için basılı tut → Sabitlemeyi kaldır.')); }
          return;
        }
        // Uzun basma menüsü açıldıktan sonra da sürüklenebilir: menü kapanır, sürükleme başlar
        moved = true; before = hist().snap();
        app.arrows.live(it.id);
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
      app.arrows.live(null);
      if (moved) { hist().commit(before); app.touch(); return; }
      if (blocked || long || hadCtx || ev.type !== 'pointerup') { app.touch(false); return; }
      tap(el, it, {target: downTarget});        // yakalama yüzünden bırakma olayı öğenin kendisine gelir
    };
    const cancel = () => {
      if (done) return; done = true;
      clearTimeout(timer);
      el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', finish); el.removeEventListener('pointercancel', finish);
      el.classList.remove('holding', 'dragging');
      app.arrows.live(null);
      it.x = ox; it.y = oy; place(el, it); app.arrows.updateFor(it.id);
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    gesture.begin('item', () => finish({type: 'guard'}), cancel);
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', finish); el.addEventListener('pointercancel', finish);
  });
}

function tap(el, it, ev) {
  if (it.type === 'note') {
    if (it.kind === 'list') {
      const li = ev.target.closest && ev.target.closest('.li');
      if (ev.target.closest && ev.target.closest('.chk') && li) { toggleRow(el, it, +li.dataset.i); return; }
      if (ev.target.closest && ev.target.closest('.note-title')) { startEdit(el, 'title'); return; }
      startEdit(el, li ? 'row:' + li.dataset.i : 'row:last');
      return;
    }
    startEdit(el, ev.target.closest('.note-title') ? 'title' : 'text');
  }
  else if (it.type === 'folder') openFolder(el, it);
  else el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(1.12)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 220});
}

async function openFolder(el, f) {
  if (!app.helper.ok) { app.ui.toast(T('Klasörleri açmak için yardımcı program gerekli (helper/install.cmd).')); return; }
  if (!f.fid) { app.ui.toast(T('Bu simge bir klasöre bağlı değil. Basılı tut → Klasörü değiştir.')); return; }
  el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(.92)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 200});
  try {
    const ok = await app.store.helperApi.openFolder(f.fid);
    if (!ok) app.ui.toast(T('Klasör bulunamadı. Taşınmış ya da silinmiş olabilir.'));
  } catch (_) { app.ui.toast(T('Yardımcı programa ulaşılamadı.')); }
}

/* ---------------- Uzun basma menüleri ---------------- */
// Menüdeki her değişiklik tek bir geri alma adımıdır
function change(it, fn) {
  const b = hist().snap();
  fn();
  rerender(it);
  hist().commit(b);
  app.touch();
  openCtx(els.get(it.id), it);
}
function openCtx(el, it) {
  const U = app.ui;
  U.openCtx(el, menu => {
    if (it.type === 'note') {
      menu.append(U.title(T('Not rengi')), U.swatchRow(NOTE_COLORS, it.color, c => change(it, () => { it.color = c; }), {paper: true}));
      menu.append(U.title(T('Tür')), U.seg([['text', T('Metin')], ['list', T('Yapılacaklar')]], it.kind === 'list' ? 'list' : 'text',
        v => change(it, () => setKind(it, v))));
    } else if (it.type === 'sticker') {
      menu.append(U.title(T('Emoji değiştir')), U.emojiPicker(it.e, e2 => { U.countEmoji(e2); change(it, () => { it.e = e2; }); }));
    } else {
      menu.append(U.row(
        U.textButton(ICONS.open, T('Aç'), () => { U.closeCtx(); openFolder(els.get(it.id), it); }),
        U.textButton(ICONS.edit, T('Adını değiştir'), () => {
          U.closeCtx(); const lab = els.get(it.id).querySelector('.label');
          beginSession(it.id);
          makeEditable(lab);
          lab.focus(); const r = document.createRange(); r.selectNodeContents(lab); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
        })));
      menu.append(U.textButton(ICONS.folder, T('Klasörü değiştir'), async () => {
        U.closeCtx();
        const res = await app.ui.pickFolder(); if (!res) return;
        const b = hist().snap();
        const oldName = it.name;
        it.fid = res.id; if (!oldName || oldName === 'Klasör' || oldName === 'Folder' || oldName === (res.prevName || '')) it.name = res.name;
        rerender(it); hist().commit(b); app.touch();
      }));
      menu.append(U.title(T('Renk')), U.swatchRow(FOLDER_COLORS, it.color, c => change(it, () => { it.color = c; })));
    }
    menu.append(U.title(T('Boyut')), U.seg([['s', T('Küçük')], ['m', T('Orta')], ['l', T('Büyük')]], it.size, v => change(it, () => {
      if (it.type === 'sticker') {           // merkez sabit kalsın
        const bx = box(it), c = {x: bx.x + bx.w / 2, y: bx.y + bx.h / 2}, W = (STICKER_SIZES[v]) * 1.64;
        it.x = c.x - W / 2; it.y = c.y - W / 2;
      }
      it.size = v;
    })));
    menu.append(U.textButton(it.locked ? ICONS.unpin : ICONS.pin, it.locked ? T('Sabitlemeyi kaldır') : T('Sabitle (taşınmasın)'),
      () => change(it, () => { if (it.locked) delete it.locked; else it.locked = true; }), 'wide'));
    menu.append(U.deleteButton(() => { U.closeCtx(); remove(it); }));
  });
}
