// Tahtadaki öğeler: yapışkan not (başlık + metin ya da yapılacaklar listesi), emoji çıkartma, klasör.
// Konumlar dünya pikseli (sol üst köşe). Ekrana yerleştirme yalnız transform ile yapılır
// (yerleşim hesabı tetiklemez; sürükleme akıcı olur).
// Her değişiklik geri alınabilir (history.js); sabitlenen öğe yanlışlıkla taşınmaz.
import {app} from './app.js';
import {$, h, uid, rand, canvas, shade, clamp} from './util.js';
import {NOTE_SIZES, STICKER_SIZES, FOLDER_SIZES, NOTE_COLORS, FOLDER_COLORS, LONG_PRESS_MS, DRAG_SLOP_PX,
        LIMITS, FOLDER_PATHS, ICONS} from './config.js';
import * as gesture from './gesture.js';
import {attachDedupe, dropKey} from './dedupe.js';
import {T} from './i18n.js';
import * as rich from './rich.js';
import * as W from './widgets.js';
import {folderSVG, FOLDER_STYLES} from './folders.js';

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
               itemAt, highlight, startEdit, label, place, rerender, hidden: id => hiddenIds.has(id), markSelected, reveal,
               openCtx: (el, it) => openCtx(el, it), renameTitle, renameLabel, themeChanged: W.themeChanged,
               addGroup, addDesk, addShortcut, addImage, addClock, addCalendar,
               openFolder: f => openFolder(els.get(f.id), f), displayName, welcomeView: n => welcomeView(n)};
}

const hist = () => app.history;
export const find = id => app.S.items.find(i => i.id === id);
export function box(it) {
  const b = boxes.get(it.id) || {w: 100, h: 100};
  return {x: it.x, y: it.y, w: b.w, h: b.h};
}
const LABELS = {note: 'Not', sticker: 'Emoji', folder: 'Klasör', group: 'Çerçeve', desk: 'Masaüstü alanı', shortcut: 'Kısayol',
                image: 'Resim', clock: 'Saat', calendar: 'Takvim'};
export const label = it => T(LABELS[it.type] || 'Öğe');
// Dünya noktasına en yakın öğe (mıknatıs için). pad: dünya pikseli
export function itemAt(p, pad = 0, exceptId = null) {
  let best = null, bestD = Infinity, bestA = Infinity;
  for (const it of app.S.items) {
    if (it.id === exceptId || hiddenIds.has(it.id)) continue;
    const b = box(it);
    const dx = Math.max(b.x - p.x, 0, p.x - (b.x + b.w)), dy = Math.max(b.y - p.y, 0, p.y - (b.y + b.h));
    const d = Math.hypot(dx, dy);
    if (d > pad) continue;
    // Aynı uzaklıkta: çerçeve/masaüstü alanı yerine içindeki öğe, sonra daha küçük olan, sonra üstteki
    const fr = W.FRAME_TYPES.has(it.type), bfr = best && W.FRAME_TYPES.has(best.type);
    const better = !best || d < bestD - 0.5 || (Math.abs(d - bestD) <= 0.5 &&
      (bfr !== fr ? bfr : (b.w * b.h !== bestA ? b.w * b.h < bestA : (it.z || 0) > (best.z || 0))));
    if (better) { best = it; bestD = d; bestA = b.w * b.h; }
  }
  return best;
}
export function highlight(id) {
  for (const [k, e] of els) e.classList.toggle('magnet', k === id);
}

/* ---------------- Çizim / yerleşim ---------------- */
// Katlanmış çerçevelerin içindeki (gizli) öğeler
const hiddenIds = new Set();
function computeHidden() {
  hiddenIds.clear();
  for (const g of app.S.items) if (g.type === 'group' && g.folded && Array.isArray(g.members)) for (const id of g.members) hiddenIds.add(id);
  for (const [id, e] of els) e.classList.toggle('in-folded', hiddenIds.has(id));
}
function markSelected(ids) { for (const [id, e] of els) e.classList.toggle('selected', ids.has(id)); }
// Aramada bulunan öğeyi göster: katlı çerçevedeyse aç, kısa bir parıltı
function reveal(id) {
  const g = app.S.items.find(x => x.type === 'group' && x.folded && (x.members || []).includes(id));
  if (g) { delete g.folded; delete g.members; sync(); rerender(g); app.touch(); }
  const el = els.get(id); if (!el) return;
  el.classList.remove('found'); void el.offsetWidth; el.classList.add('found');
  setTimeout(() => el.classList.remove('found'), 2400);
}
export function place(it, el = els.get(it.id)) {
  if (!el) return;
  el.style.transform = `translate(${it.x}px,${it.y}px)`;
  el.style.zIndex = it.z == null ? 1 : it.z;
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
  computeHidden();
  if (W.startDesk) W.startDesk();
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
  computeHidden();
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
  else if (it.type === 'folder') el = renderFolder(it);
  else el = W.render(it);
  el.dataset.id = it.id;
  if (it.locked) { el.classList.add('locked'); el.append(h('span', {class: 'pin', html: ICONS.pin, title: T('Sabitlendi')})); }
  if (hiddenIds.has(it.id)) el.classList.add('in-folded');
  if (app.select && app.select.has(it.id)) el.classList.add('selected');
  place(it, el);
  if (W.FRAME_TYPES.has(it.type)) W.bindFrame(el, it); else { if (it.type === 'note') bindResize(el, it); bindPress(el, it); }
  els.set(it.id, el);
  return el;
}
export function rerender(it) {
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
// Hoş geldin notu, kullanıcı değiştirmediyse arayüz diliyle gösterilir
const WELCOME = [['Merhaba! 👋', 'Sol üstteki butona dokun.\nBeni silmek için basılı tut.'], ['Hello! 👋', 'Tap the button at the top left.\nPress and hold me to delete.']];
function welcomeView(n) {
  if (!n.welcome || n.rich || !WELCOME.some(([t, x]) => t === n.title && x === n.text)) return n;
  return {...n, title: T(WELCOME[0][0]), text: T(WELCOME[0][1])};
}
function renderNote(n0) {
  const n = n0.welcome ? new Proxy(n0, {get: (o, k) => (k === 'title' || k === 'text') ? welcomeView(o)[k] : o[k], set: (o, k, v) => { o[k] = v; return true; }}) : n0;
  const w = NOTE_SIZES[n.size] || NOTE_SIZES.m;
  const title = h('div', {class: 'note-title', 'data-ph': T('Başlık'), spellcheck: 'false', text: n.title});
  let content;
  if (n.kind === 'list') {
    content = h('div', {class: 'note-list'}, n.list.map((r, i) =>
      h('div', {class: 'li' + (r.d ? ' done' : ''), 'data-i': String(i)},
        h('span', {class: 'chk', role: 'checkbox', 'aria-checked': r.d ? 'true' : 'false'}),
        h('div', {class: 'li-text', 'data-ph': T('Yapılacak…'), spellcheck: 'false', text: r.t}))));
  } else {
    content = h('div', {class: 'note-text rich', 'data-ph': T('Yazmak için dokun'), spellcheck: 'false'});
    viewNote(content, n);
  }
  const hl = n.color === NOTE_COLORS[0] || n.color === NOTE_COLORS[4];          // sarı/turuncu kâğıtta vurgu pembe olur
  const vars = {'--c': n.color, '--w': w + 'px'};
  if (n.nw) vars['--nw'] = n.nw + 'px';
  if (n.nh) vars['--nh'] = n.nh + 'px';
  const body = h('div', {class: 'body' + (hl ? ' hl-alt' : ''), vars}, title, content,
    ...RZ.map(d => h('div', {class: 'rz rz-' + d, 'data-rz': d, 'aria-hidden': 'true'})));
  const el = h('div', {class: 'item note' + (n.title ? ' has-title' : '') + (n.kind === 'list' ? ' is-list' : '') + (n.fs && n.fs !== 'm' ? ' fs-' + n.fs : '')}, body);
  const fields = [[title, 'title']];
  if (n.kind === 'list') content.querySelectorAll('.li-text').forEach((f, i) => fields.push([f, 'row', i]));
  else fields.push([content, 'text']);
  for (const [f, key, idx] of fields) {
    attachDedupe(f);
    const max = key === 'title' ? LIMITS.titleLen : key === 'row' ? LIMITS.listText : LIMITS.textLen;
    if (key === 'text') { bindRich(f, n, el); continue; }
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
      if (key === 'title' && ev.key === 'Enter') { ev.preventDefault(); if (dropKey(ev, 'insertParagraph')) return; startEdit(els.get(n.id), n.kind === 'list' ? 'row:0' : 'text'); return; }
      if (key === 'row') rowKeys(ev, n, idx, f);
    });
  }
  return el;
}
/* ---------- Biçimli not metni (rich.js) ---------- */
// Görüntüleme: biçimsiz ve bağlantısız not düz metin olarak yazılır (dolu tahtada hızlı açılış)
function viewNote(f, n) {
  if (!n.rich && !/https?:\/\/|www\./i.test(n.text || '')) { f.textContent = n.text || ''; return; }
  rich.render(f, noteBlocks(n));
}
export const noteBlocks = n => (n.rich && n.rich.length ? n.rich : rich.fromText(n.text));
function setBlocks(n, blocks) {
  if (rich.isPlain(blocks)) { delete n.rich; n.text = blocks.map(rich.blockText).join('\n'); }
  else { n.rich = blocks; n.text = rich.toText(blocks); }
  if (n.text.length > LIMITS.textLen) n.text = n.text.slice(0, LIMITS.textLen);
}
function bindRich(f, n, el) {
  let pending = null;                                       // imleç dururken seçilen biçim: sonraki harfe uygulanır
  const apply = (blocks, s, e = s) => {
    setBlocks(n, blocks);
    rich.render(f, blocks, {edit: true});
    rich.setSel(f, s, e);
    app.touch(); fmt.update();
  };
  const cur = () => rich.getSel(f) || {s: rich.endPos(noteBlocks(n)), e: rich.endPos(noteBlocks(n)), collapsed: true};
  f.richApi = {
    toggle(flag) {
      const blocks = rich.parse(f), sel = cur();
      if (sel.collapsed) { pending = {mask: ((pending && pending.mask) || 0) ^ flag, pos: sel.s}; fmt.update(); return; }
      apply(rich.toggleFlag(blocks, sel.s, sel.e, flag), sel.s, sel.e);
    },
    kind(k) { const blocks = rich.parse(f), sel = cur(); apply(rich.toggleKind(blocks, sel.s, sel.e, k), sel.s, sel.e); },
    state() {
      const blocks = rich.parse(f), sel = cur(), out = {kind: (blocks[sel.s.b] || {}).k || 'p'};
      for (const [k, v] of Object.entries(rich.F)) {
        let on;
        if (sel.collapsed) {                                   // imlecin solundaki harfin biçimi
          const p = sel.s.o > 0 ? {b: sel.s.b, o: sel.s.o - 1} : null;
          on = p ? rich.hasFlag(blocks, p, sel.s, v) : false;
          if (pending && pending.mask & v) on = !on;
        } else on = rich.hasFlag(blocks, sel.s, sel.e, v);
        out[k] = on;
      }
      return out;
    }
  };
  f.addEventListener('keydown', ev => {
    if (ev.isComposing) return;
    const k = ev.key;
    if ((ev.ctrlKey || ev.metaKey) && /^[biusBIUS]$/.test(k)) {     // tarayıcının kendi biçim komutları kapalı
      ev.preventDefault();
      if (/^[bB]$/.test(k)) f.richApi.toggle(rich.F.b); else if (/^[iI]$/.test(k)) f.richApi.toggle(rich.F.i);
      return;
    }
    if (k === 'Enter') {
      ev.preventDefault();
      if (dropKey(ev, 'insertParagraph')) return;              // Lively'nin çift gönderdiği Enter: tek satır
      let blocks = rich.parse(f), sel = cur(), pos = sel.s;
      if (!sel.collapsed) { const d = rich.deleteRange(blocks, sel.s, sel.e); blocks = d.blocks; pos = d.pos; }
      if (blocks.length >= 200) return;
      const r = rich.splitBlock(blocks, pos); apply(r.blocks, r.pos);
    } else if (k === 'Backspace' || k === 'Delete') {
      const sel = rich.getSel(f); if (!sel || !sel.collapsed) return;
      const blocks = rich.parse(f);
      const r = k === 'Backspace' ? (sel.s.o === 0 ? rich.backspaceAtStart(blocks, sel.s) : null)
                                  : (sel.s.o === rich.blockText(blocks[sel.s.b] || {r: []}).length ? rich.deleteAtEnd(blocks, sel.s) : null);
      if (!r) return;
      ev.preventDefault();
      if (dropKey(ev, k === 'Backspace' ? 'deleteContentBackward' : 'deleteContentForward')) return;
      apply(r.blocks, r.pos);
    }
  });
  f.addEventListener('beforeinput', ev => {
    if (ev.defaultPrevented) return;
    const t = ev.inputType;
    if (t === 'insertParagraph' || t === 'insertLineBreak' || t.startsWith('format') || t === 'insertFromDrop' || t === 'insertFromPaste') { ev.preventDefault(); return; }
    if (t !== 'insertText' || !ev.data || ev.isComposing) return;
    const blocks = rich.parse(f), sel = cur();
    const len = rich.toText(blocks).length - (sel.collapsed ? 0 : 1);
    if (len + ev.data.length > LIMITS.textLen) { ev.preventDefault(); return; }
    if (!pending || !sel.collapsed || sel.s.b !== pending.pos.b || sel.s.o !== pending.pos.o) { pending = null; return; }
    ev.preventDefault();
    const left = sel.s.o > 0 ? [0, 1, 2, 3].reduce((m, i) => m | (rich.hasFlag(blocks, {b: sel.s.b, o: sel.s.o - 1}, sel.s, 1 << i) ? 1 << i : 0), 0) : 0;
    const r = rich.insertText(blocks, sel.s, ev.data, left ^ pending.mask);
    pending = null; apply(r.blocks, r.pos);
  });
  f.addEventListener('paste', ev => {
    ev.preventDefault();
    let t = ev.clipboardData && ev.clipboardData.getData('text/plain'); if (!t) return;
    let blocks = rich.parse(f), sel = cur(), pos = sel.s;
    if (!sel.collapsed) { const d = rich.deleteRange(blocks, sel.s, sel.e); blocks = d.blocks; pos = d.pos; }
    const room = LIMITS.textLen - rich.toText(blocks).length; if (room <= 0) return;
    t = t.replace(/\r\n?/g, '\n').slice(0, room).split('\n').slice(0, Math.max(1, 200 - blocks.length)).join('\n');
    const r = rich.insertText(blocks, pos, t); apply(r.blocks, r.pos);
  });
  f.addEventListener('drop', ev => ev.preventDefault());
  f.addEventListener('input', ev => {
    if (ev.isComposing) return;
    let blocks = rich.parse(f);
    const sel = rich.getSel(f);
    if (ev.inputType === 'insertText' && ev.data === ' ' && sel && sel.collapsed) {
      const r = rich.shortcut(blocks, sel.s);
      if (r) { apply(r.blocks, r.pos); return; }
    }
    setBlocks(n, blocks);
    el.classList.toggle('has-title', !!n.title);
    app.touch(); fmt.update();
  });
  f.addEventListener('compositionend', () => { setBlocks(n, rich.parse(f)); app.touch(); });
  f.addEventListener('focus', () => fmt.show(f, el));
  f.addEventListener('blur', () => {
    pending = null;
    f.contentEditable = 'false'; el.classList.remove('editing');
    viewNote(f, n);
    fmt.hide(f);
    app.touch(); endSessionSoon(n.id);
  });
  f.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Escape') f.blur(); });
}
// Biçim çubuğu: düzenlenen notun üstünde B, I, S, vurgu, başlık, madde
const fmt = (() => {
  let bar = null, field = null, note = null;
  const B = [['b', 'B', 'Kalın'], ['i', 'I', 'İtalik'], ['s', 'S', 'Üstü çizili'], ['m', '', 'Fosforlu vurgu'], ['h', 'H', 'Başlık'], ['li', '', 'Madde işareti']];
  function build() {
    bar = h('div', {id: 'fmtbar', class: 'glass', hidden: true});
    for (const [k, label, tip] of B) {
      const b = h('button', {class: 'fb fb-' + k, 'data-k': k, title: T(tip), 'aria-label': T(tip), text: label});
      if (k === 'm') b.innerHTML = ICONS.marker;
      if (k === 'li') b.innerHTML = ICONS.bullets;
      bar.append(b);
    }
    // Basılınca not odağını kaybetmesin
    bar.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); });
    bar.addEventListener('mousedown', e => e.preventDefault());
    bar.addEventListener('click', e => {
      const b = e.target.closest('button[data-k]'); if (!b || !field || !field.richApi) return;
      const k = b.dataset.k;
      if (k === 'h' || k === 'li') field.richApi.kind(k); else field.richApi.toggle(rich.F[k]);
      app.activity && app.activity();
    });
    document.body.append(bar);
  }
  function place() {
    if (!bar || !note) return;
    const r = note.getBoundingClientRect(), bw = bar.offsetWidth, bh = bar.offsetHeight;
    let y = r.top - bh - 10; if (y < 8) y = Math.min(innerHeight - bh - 8, r.bottom + 10);
    const x = Math.min(Math.max(8, r.left + r.width / 2 - bw / 2), innerWidth - bw - 8);
    bar.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
  }
  function update() {
    if (!bar || bar.hidden || !field || !field.richApi) return;
    const st = field.richApi.state();
    for (const b of bar.querySelectorAll('button[data-k]')) {
      const k = b.dataset.k;
      b.classList.toggle('on', k === 'h' || k === 'li' ? st.kind === k : !!st[k]);
    }
  }
  document.addEventListener('selectionchange', () => { if (field && document.activeElement === field) update(); });
  return {
    show(f, el) { if (!bar) build(); field = f; note = el; bar.hidden = false; place(); update(); },
    hide(f) { if (field !== f) return; field = null; note = null; if (bar) bar.hidden = true; },
    update, place
  };
})();
export const formatBar = fmt;

// Yapılacaklar listesinde Enter / Backspace / oklar
function rowKeys(ev, n, i, f) {
  const list = n.list, off = caretOffset(f), text = list[i].t;
  const refocus = (row, pos) => { const el = rerender(n); startEdit(el, 'row:' + row, pos); };
  if (ev.key === 'Enter') {
    ev.preventDefault();
    if (dropKey(ev, 'insertParagraph')) return;               // Lively'nin çift gönderdiği Enter: tek madde
    if (list.length >= LIMITS.listItems) { app.ui.toast(T('Bir listede en fazla {n} madde olabilir.', {n: LIMITS.listItems})); return; }
    list[i].t = text.slice(0, off);
    list.splice(i + 1, 0, {t: text.slice(off), d: false});
    app.touch(); refocus(i + 1, 'start');
  } else if (ev.key === 'Backspace' && off === 0 && !getSelection().toString()) {
    if (i === 0) { if (!text && list.length > 1) { ev.preventDefault(); list.splice(0, 1); app.touch(); refocus(0, 'start'); } return; }
    ev.preventDefault();
    if (dropKey(ev, 'deleteContentBackward')) return;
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
  if (f.classList.contains('rich') && n) {
    const blocks = noteBlocks(n);
    rich.render(f, blocks, {edit: true});
    f.contentEditable = 'true';
    f.focus({preventScroll: true});
    rich.setSel(f, pos === 'start' ? {b: 0, o: 0} : rich.endPos(blocks));
    fmt.show(f, el);
    return;
  }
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
    const lines = (n.rich ? noteBlocks(n).map(rich.blockText) : n.text.split('\n')).map(s => s.trim()).filter(Boolean).slice(0, LIMITS.listItems);
    delete n.rich;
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
// Varsayılan adlar ("Klasör", "Kısayol") arayüz diline göre gösterilir
const DEFAULT_NAMES = {Klasör: 'Klasör', Folder: 'Klasör', Kısayol: 'Kısayol', Shortcut: 'Kısayol'};
export const displayName = it => (DEFAULT_NAMES[it.name] ? T(DEFAULT_NAMES[it.name]) : it.name);
function renderFolder(f) {
  const s = FOLDER_SIZES[f.size] || FOLDER_SIZES.m;
  const lab = h('div', {class: 'label', spellcheck: 'false', text: displayName(f)});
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
  const icon = h('div', {class: 'icon' + (f.st === 'chalk' ? ' chalk' : ''), html: folderSVG(f.st || 'paper', /^#[0-9a-f]{6}$/i.test(f.color) ? f.color : FOLDER_COLORS[0], app.bg.theme().light)});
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
  app.tips.show(n.kind === 'list' ? 'list' : 'note', n.id);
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
  app.tips.show('sticker', st.id);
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
  app.tips.show('folder', f.id);
  return f;
}
function addAt(it, p) {
  if (full()) return null;
  const b = hist().snap();
  const ctr = p || app.world.visibleCenter();
  it.id = uid(); it.z = it.z === 0 ? 0 : ++app.S.zTop; it.rot = it.rot ?? 0; it.size = it.size || 'm';
  if (it.x == null) {
    const bx = it.w ? {w: it.w, h: it.h || 200} : {w: 240, h: 200};
    const p0 = freeSpot(ctr, bx.w, bx.h);
    it.x = Math.round(p0.x); it.y = Math.round(p0.y);
  }
  app.S.items.push(it);
  hist().commit(b);
  const el = render(it);
  if (!W.FRAME_TYPES.has(it.type)) pop(el);
  computeHidden();
  app.touch();
  app.tips.show(it.type, it.id);
  return it;
}
// Ortaya yakın, başka öğelerle çakışmayan bir yer (bulamazsa tam orta)
// avoidInk: çizimlerin üstüne de oturmasın (masaüstü alanı ve çerçeve gibi büyük öğeler için)
function inkMap(W, H) {
  const src = app.ink.source(), k = 16, cw = Math.max(1, Math.ceil(W / k)), ch = Math.max(1, Math.ceil(H / k));
  const c = canvas(cw, ch), x = c.getContext('2d', {willReadFrequently: true});
  x.drawImage(src, 0, 0, cw, ch);
  const d = x.getImageData(0, 0, cw, ch).data; c.width = c.height = 0;
  return (rx, ry, rw, rh) => {
    const x0 = Math.max(0, Math.floor(rx / k)), y0 = Math.max(0, Math.floor(ry / k)), x1 = Math.min(cw - 1, Math.floor((rx + rw) / k)), y1 = Math.min(ch - 1, Math.floor((ry + rh) / k));
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) if (d[(yy * cw + xx) * 4 + 3] > 8) return true;
    return false;
  };
}
function freeSpot(ctr, w, h, avoidInk = false) {
  const W = app.S.world.w, H = app.S.world.h, boxesNow = app.S.items.filter(i => !hiddenIds.has(i.id)).map(box);
  let hasInk = null;
  try { if (avoidInk && !app.ink.isEmpty()) hasInk = inkMap(W, H); } catch (_) {}
  const free = (x, y) => x >= 10 && y >= 70 && x + w <= W - 10 && y + h <= H - 10 &&
    !boxesNow.some(b => x < b.x + b.w + 12 && b.x < x + w + 12 && y < b.y + b.h + 12 && b.y < y + h + 12) &&
    !(hasInk && hasInk(x - 8, y - 8, w + 16, h + 16));
  const x0 = ctr.x - w / 2, y0 = ctr.y - h / 2;
  for (let pass = 0; pass < (hasInk ? 2 : 1); pass++) {   // çizimlerden uzak yer yoksa yalnız öğelerden kaçın
    if (pass) hasInk = null;
    if (free(x0, y0)) return {x: x0, y: y0};
    for (let r = 1; r <= 14; r++) for (let k = 0; k < 8 * r; k++) {
      const a = k / (8 * r) * Math.PI * 2, x = x0 + Math.cos(a) * r * 70, y = y0 + Math.sin(a) * r * 55;
      if (free(x, y)) return {x, y};
    }
  }
  return {x: x0, y: y0};
}
export function addGroup(rect) {
  const r = rect || (() => { const c = app.world.visibleCenter(); const p = freeSpot(c, 480, 340, true); return {x: p.x, y: p.y, w: 480, h: 340}; })();
  const g = addAt({type: 'group', x: Math.round(r.x), y: Math.round(r.y), w: Math.round(Math.max(180, r.w)), h: Math.round(Math.max(120, r.h)), z: 0, title: ''});
  if (g) renameTitle(g);
  return g;
}
export function addDesk() {
  const d = app.S.items.find(i => i.type === 'desk');
  if (d) { reveal(d.id); app.ui.toast(T('Bu tahtada zaten bir masaüstü alanı var.')); return d; }
  const c = app.world.visibleCenter(), w = Math.min(Math.round(app.S.world.w * 0.42), 96 * 6 + 24), p = freeSpot(c, w, 260, true);
  return addAt({type: 'desk', x: Math.round(p.x), y: Math.round(p.y), w, z: 0, title: ''});
}
export function addShortcut(r) {
  return addAt({type: 'shortcut', rot: +rand(-3, 3).toFixed(1), name: r.name || T('Kısayol'), lid: r.id, kind: r.kind || 'file', ext: r.ext || ''});
}
export function addImage(id, ar) {
  return addAt({type: 'image', rot: +rand(-3, 3).toFixed(1), src: id, ar: +(+ar || 0.75).toFixed(4)});
}
export function addClock() { return addAt({type: 'clock'}); }
export function addCalendar() { return addAt({type: 'calendar', rot: +rand(-2.5, 2.5).toFixed(1)}); }
// Çerçeve başlığı / kısayol adı yerinde düzenleme
function editInPlace(it, sel, key, fallback, max) {
  const el = els.get(it.id), lab = el && el.querySelector(sel); if (!lab) return;
  beginSession(it.id);
  if (!it[key]) lab.textContent = '';
  makeEditable(lab); attachOnce(lab, () => {
    lab.addEventListener('input', () => { it[key] = lab.innerText.replace(/\n/g, ' ').slice(0, max); app.touch(); });
    lab.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter' || ev.key === 'Escape') { ev.preventDefault(); lab.blur(); } });
    lab.addEventListener('blur', () => {
      lab.contentEditable = 'false';
      it[key] = (it[key] || '').trim();
      if (!it[key] && fallback) it[key] = fallback;
      rerender(it); app.touch(); endSessionSoon(it.id);
    });
    attachDedupe(lab);
  });
  lab.focus(); const r = document.createRange(); r.selectNodeContents(lab); const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(r);
}
function attachOnce(el, fn) { if (el.dataset.bound) return; el.dataset.bound = '1'; fn(); }
export function renameTitle(it) { editInPlace(it, '.g-title', 'title', '', 60); }
export function renameLabel(it) { editInPlace(it, '.label', 'name', T('Kısayol'), LIMITS.nameLen); }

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

/* ---------------- Not boyutlandırma (dört kenar, dört köşe) ---------------- */
const RZ = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'];
export const NOTE_MIN = {w: 120, h: 90}, NOTE_MAX = 1600;
function bindResize(el, it) {
  el.addEventListener('pointerdown', e => {
    const hd = e.target.closest && e.target.closest('.rz'); if (!hd || e.button !== 0) return;
    if (app.S.tool === 'arrow' || it.locked) return;
    e.preventDefault(); e.stopPropagation();
    if (gesture.interceptStale()) return;
    app.ui.closeCtx();
    const d = hd.dataset.rz, body = el.querySelector('.body'), s = app.view.s;
    try { hd.setPointerCapture(e.pointerId); } catch (_) {}
    const sx = e.clientX, sy = e.clientY, x0 = it.x, y0 = it.y, w0 = body.offsetWidth, h0 = body.offsetHeight, before = hist().snap();
    it.z = ++app.S.zTop; el.style.zIndex = it.z;
    el.classList.add('resizing');
    let changed = false;
    const move = ev => {
      const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s;
      let w = w0, hh = h0, x = x0, y = y0;
      if (d.includes('e')) w = clamp(w0 + dx, NOTE_MIN.w, NOTE_MAX);
      if (d.includes('w')) { w = clamp(w0 - dx, NOTE_MIN.w, NOTE_MAX); x = x0 + (w0 - w); }
      if (d.includes('s')) hh = clamp(h0 + dy, NOTE_MIN.h, NOTE_MAX);
      if (d.includes('n')) { hh = clamp(h0 - dy, NOTE_MIN.h, NOTE_MAX); y = y0 + (h0 - hh); }
      if (d !== 'n' && d !== 's') { it.nw = Math.round(w); body.style.setProperty('--nw', it.nw + 'px'); }
      if (d !== 'e' && d !== 'w') { it.nh = Math.round(hh); body.style.setProperty('--nh', it.nh + 'px'); }
      it.x = Math.round(x); it.y = Math.round(y); place(it, el);
      boxes.set(it.id, {w: el.offsetWidth, h: el.offsetHeight});
      app.arrows.updateFor(it.id); changed = true;
    };
    const up = () => {
      gesture.clearIf('note-resize'); el.classList.remove('resizing');
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      if (changed) { boxes.set(it.id, {w: el.offsetWidth, h: el.offsetHeight}); hist().commit(before); app.touch(); }
    };
    gesture.begin('note-resize', up, up);
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }, true);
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
    const timer = setTimeout(() => { long = true; el.classList.remove('holding'); openCtx(el.isConnected ? el : (els.get(it.id) || el), it); }, LONG_PRESS_MS);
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
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', finish, true); window.removeEventListener('pointercancel', finish, true);
      el.classList.remove('holding', 'dragging');
      app.arrows.live(null);
      if (moved) { hist().commit(before); app.touch(); return; }
      if (blocked || long || hadCtx || ev.type !== 'pointerup') { app.touch(false); return; }
      tap(el, it, {target: downTarget});        // yakalama yüzünden bırakma olayı öğenin kendisine gelir
    };
    const cancel = () => {
      if (done) return; done = true;
      clearTimeout(timer);
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', finish, true); window.removeEventListener('pointercancel', finish, true);
      el.classList.remove('holding', 'dragging');
      app.arrows.live(null);
      it.x = ox; it.y = oy; place(it, el); app.arrows.updateFor(it.id);
      try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    gesture.begin('item', () => finish({type: 'guard'}), cancel);
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', finish, true); window.addEventListener('pointercancel', finish, true);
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
    const ln = ev.target.closest && ev.target.closest('.lnk');
    if (ln && ln.dataset.url) { openLink(el, ln.dataset.url); return; }
    startEdit(el, ev.target.closest('.note-title') ? 'title' : 'text');
  }
  else if (it.type === 'folder') openFolder(el, it);
  else if (W.tap(el, it)) return;
  else el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(1.12)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 220});
}

// Nottaki bağlantı: önce sorulur, sonra varsayılan tarayıcıda açılır (yardımcı program)
function openLink(el, raw) {
  const url = rich.safeUrl(raw);
  if (!url) { app.ui.toast(T('Bu bağlantı açılamaz.')); return; }
  const U = app.ui;
  U.openCtx(el, m => {
    m.append(U.title(T('Bağlantıyı aç')), h('div', {class: 'link-url', text: url.length > 120 ? url.slice(0, 117) + '…' : url}));
    m.append(U.row(U.textButton(ICONS.open, T('Tarayıcıda aç'), async () => {
      U.closeCtx();
      if (!app.helper.ok || app.helper.version < 6) { U.toast(T('Bağlantıları açmak için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe')); return; }
      try { if (!(await app.store.helperApi.openUrl(url))) U.toast(T('Bağlantı açılamadı.')); }
      catch (_) { U.toast(T('Yardımcı programa ulaşılamadı.')); }
    }, 'wide primary'), U.textButton('', T('Vazgeç'), () => U.closeCtx())));
  });
}

async function openFolder(el, f) {
  if (!app.helper.ok) { app.ui.toast(T('Klasörleri açmak için yardımcı program gerekli (ChalkboardWallpaper-Setup.exe).')); return; }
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
      menu.append(U.title(T('Yazı boyutu')), U.seg([['s', T('Küçük')], ['m', T('Orta')], ['l', T('Büyük')]], it.fs || 'm',
        v => change(it, () => { if (v === 'm') delete it.fs; else it.fs = v; })));
    } else if (it.type === 'sticker') {
      menu.append(U.title(T('Emoji değiştir')), U.emojiPicker(it.e, e2 => { U.countEmoji(e2); change(it, () => { it.e = e2; }); }));
    } else if (it.type !== 'folder') {
      if (!W.menu(it, menu, change)) {
        menu.append(U.textButton(it.locked ? ICONS.unpin : ICONS.pin, it.locked ? T('Sabitlemeyi kaldır') : T('Sabitle (taşınmasın)'),
          () => change(it, () => { if (it.locked) delete it.locked; else it.locked = true; }), 'wide'));
        menu.append(U.deleteButton(() => { U.closeCtx(); remove(it); }));
        return;
      }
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
      menu.append(U.title(T('Simge')), U.seg([['paper', T('Kâğıt')], ['chalk', T('Tebeşir')], ['kraft', T('Kraft')]], it.st || 'paper',
        v => change(it, () => { if (v === 'paper') delete it.st; else it.st = v; })));
      menu.append(U.title(T('Renk')), U.swatchRow(FOLDER_COLORS, it.color, c => change(it, () => { it.color = c; })));
    }
    menu.append(U.title(T('Boyut')), U.seg([['s', T('Küçük')], ['m', T('Orta')], ['l', T('Büyük')]], it.size, v => change(it, () => {
      if (it.type === 'sticker') {           // merkez sabit kalsın
        const bx = box(it), c = {x: bx.x + bx.w / 2, y: bx.y + bx.h / 2}, Wd = (STICKER_SIZES[v]) * 1.64;
        it.x = c.x - Wd / 2; it.y = c.y - Wd / 2;
      }
      it.size = v;
      if (it.type === 'note') { delete it.nw; delete it.nh; }      // hazır boyut seçilince elle verilen boyut sıfırlanır
    })));
    menu.append(U.textButton(it.locked ? ICONS.unpin : ICONS.pin, it.locked ? T('Sabitlemeyi kaldır') : T('Sabitle (taşınmasın)'),
      () => change(it, () => { if (it.locked) delete it.locked; else it.locked = true; }), 'wide'));
    menu.append(U.deleteButton(() => { U.closeCtx(); remove(it); }));
  });
}
