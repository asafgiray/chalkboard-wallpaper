// Menü, alt paneller, tahtalar, ayarlar, emoji seçici, uzun basma menüsü, bildirimler.
import {app} from './app.js';
import {$, $$, h, clamp} from './util.js';
import {ICONS, TOOL_NAMES, DRAW_TOOLS, PALETTES, NOTE_COLORS, PEN_SIZES, CHALK_SIZES, ERASER_SIZES, ARROW_WIDTHS, MARKER_SIZES,
        SHAPE_PEN_SIZES, SHAPE_CHALK_SIZES, IDLE_OPTIONS, EMOJI_DEFAULT, EMOJI_CATEGORIES, THEMES, HELPER_MIN_VERSION, LIMITS, MENU_TOOLS} from './config.js';
import * as gesture from './gesture.js';
import {T, setLang, getLang} from './i18n.js';
import {attachDedupe} from './dedupe.js';

const TOOLS = [['pen', 'chalk', 'marker', 'eraser'], ['shape', 'note', 'emoji', 'arrow'], ['select', 'add'], ['settings']];
let ui, fab, eye, panel, tools, sub, ctxEl, toastEl, fileInput, backupInput, imageInput, chip, undoBtn, redoBtn, searchBtn, helpBtn;
let searchQ = '', searchSeq = 0;
let emojiMore = false, emojiCat = 0, advOpen = false, restoreOffer = null, renaming = null;

export function init() {
  ui = $('#ui'); fab = $('#fab'); eye = $('#eye'); panel = $('#panel'); tools = $('#tools'); sub = $('#sub'); ctxEl = $('#ctx'); toastEl = $('#toast');
  chip = $('#board-chip'); undoBtn = $('#undo'); redoBtn = $('#redo'); searchBtn = $('#search'); helpBtn = $('#help');
  buildStatic();
  fab.addEventListener('click', () => { closeCtx(); panel.hidden ? openMenu() : closeMenu(); });
  eye.addEventListener('click', () => { closeCtx(); setFocus(!app.S.settings.focus); });
  chip.addEventListener('click', () => selectTool(app.S.tool === 'boards' ? null : 'boards'));
  undoBtn.addEventListener('click', () => { app.select.clear(); app.history.undo(); });
  redoBtn.addEventListener('click', () => { app.select.clear(); app.history.redo(); });
  searchBtn.addEventListener('click', () => selectTool(app.S.tool === 'search' ? null : 'search'));
  helpBtn.addEventListener('click', () => selectTool(app.S.tool === 'help' ? null : 'help'));
  tools.addEventListener('click', e => {
    const b = e.target.closest('button[data-tool]'); if (!b) return;
    selectTool(app.S.tool === b.dataset.tool ? null : b.dataset.tool);
  });
  dragScroll(ui); dragScroll(ctxEl);
  // Menülerdeki tıklamalar tahtaya geçmesin
  for (const el of [ui, ctxEl, toastEl]) el.addEventListener('pointerdown', e => {
    if (gesture.interceptStale()) e.preventDefault();
    e.stopPropagation(); activity();
  });
  document.addEventListener('keydown', e => {
    activity();
    if (document.activeElement && (document.activeElement.isContentEditable || document.activeElement.tagName === 'INPUT')) return;
    // Not: Ctrl+Z bilerek yok. Lively tuşları masaüstüne de iletir; orada Ctrl+Z dosya işlemini geri alır.
    if (e.key === 'Escape') { closeCtx(); releaseTool(); }
  });
  keyboardHint();
  fileInput = h('input', {type: 'file', accept: 'image/gif,image/webp,image/png', hidden: true});
  backupInput = h('input', {type: 'file', accept: '.chalkboard,.json,application/json', hidden: true});
  document.body.append(fileInput, backupInput);
  fileInput.addEventListener('change', onGifFile);
  imageInput = h('input', {type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif', hidden: true});
  document.body.append(imageInput);
  imageInput.addEventListener('change', async () => {
    const f = imageInput.files && imageInput.files[0]; if (!f) return;
    if (f.size > 25 * 1024 * 1024) { toast(T('Dosya çok büyük (en fazla 25 MB).')); return; }
    await placeImage(new Uint8Array(await f.arrayBuffer()));
  });
  backupInput.addEventListener('change', async () => {
    const f = backupInput.files && backupInput.files[0]; if (!f) return;
    if (f.size > 300 * 1024 * 1024) { toast(T('Dosya çok büyük.')); return; }
    offerRestore(await f.text());
  });
  app.ui = {setFocus, refresh, refreshStatus, openCtx, openCtxAt, closeCtx, toast, undoToast, title, swatchRow, seg, row, textButton, deleteButton,
            emojiPicker, countEmoji, palette, icon: n => ICONS[n], pickFolder, releaseTool, hint,
            selectNone: close => { selectTool(null); if (close) closeMenu(); }};
  app.closeMenu = closeMenu;
  app.closeTransient = () => {
    if (closeCtx()) return true;
    const ae = document.activeElement;
    if (ae && (ae.isContentEditable || ae.tagName === 'INPUT')) { ae.blur(); return true; }
    return false;
  };
  app.activity = activity;
  app.applySettings = applySettings;
  app.onSystemLang = () => { if (app.S && app.S.settings.lang === 'auto') applySettings(); };
  app.history.onChange(refreshUndo);
}

// Dile bağlı sabit parçalar (araç düğmeleri, başlıklar)
function buildStatic() {
  tools.innerHTML = '';
  for (const group of TOOLS) {
    for (const t of group) tools.append(h('button', {'data-tool': t, 'aria-label': T(TOOL_NAMES[t]), title: T(TOOL_NAMES[t]), html: ICONS[t]}));
    if (group !== TOOLS[TOOLS.length - 1]) tools.append(h('span', {class: 'sep'}));
  }
  fab.setAttribute('aria-label', T('Menü'));
  undoBtn.innerHTML = ICONS.undo; undoBtn.title = T('Geri al'); undoBtn.setAttribute('aria-label', T('Geri al'));
  searchBtn.innerHTML = ICONS.search; searchBtn.title = T('Tahtalarda ara'); searchBtn.setAttribute('aria-label', T('Tahtalarda ara'));
  helpBtn.innerHTML = ICONS.help; helpBtn.title = T('Yardım ve hata bildirimi'); helpBtn.setAttribute('aria-label', T('Yardım ve hata bildirimi'));
  redoBtn.innerHTML = ICONS.redo; redoBtn.title = T('Yinele'); redoBtn.setAttribute('aria-label', T('Yinele'));
}
function applySettings() {
  const G = app.store.index().settings;
  if (setLang(G.lang)) { buildStatic(); }
  document.body.classList.toggle('focus', !!G.focus);
  if (app.S) refresh();
}

/* ---------------- Araç seçimi, odak modu, kendiliğinden bırakma ---------------- */
function selectTool(t) {
  const S = app.S;
  if (t && S.settings.focus && !MENU_TOOLS.includes(t)) setFocus(false, true);
  if (t !== 'select') app.select.clear();
  if (t !== 'help') app.help.resetMode();
  S.tool = t;
  emojiMore = false; restoreOffer = null; renaming = null;
  refresh(); activity();
}
export function releaseTool() {
  if (!app.S) return;
  const had = app.S.tool || !panel.hidden;
  app.select.clear();
  app.S.tool = null; closeMenu(); refresh();
  if (had) fab.animate([{transform: 'scale(1)'}, {transform: 'scale(.88)'}, {transform: 'scale(1)'}], {duration: 260});
}
let idleT = 0;
function activity() {
  clearTimeout(idleT);
  const S = app.S; if (!S) return;
  const sec = S.settings.idle;
  if (!sec || (!S.tool && panel.hidden)) return;
  idleT = setTimeout(() => {
    if (app.ink.isDrawing() || gesture.active()) { activity(); return; }
    const ae = document.activeElement;
    if (ae && (ae.isContentEditable || ae.tagName === 'INPUT')) { activity(); return; }
    releaseTool();
  }, sec * 1000);
}
function setFocus(on, quiet) {
  const G = app.S.settings;
  G.focus = !!on;
  document.body.classList.toggle('focus', G.focus);
  if (G.focus && app.S.tool && !MENU_TOOLS.includes(app.S.tool)) app.S.tool = null;
  refresh();
  app.touch(false);
  if (!quiet) toast(G.focus ? T('Odak modu: tahta gizlendi. Göstermek için göz simgesine dokun.') : T('Tahta yeniden görünüyor.'));
}

/* ---------------- Yardımcı yapı taşları ---------------- */
export const palette = tool => PALETTES[app.bg.theme().light ? 'light' : 'dark'][tool];
export const title = t => h('div', {class: 'sub-title', text: t});
export const row = (...c) => h('div', {class: 'row'}, ...c);
export function swatchRow(colors, current, onPick, opt = {}) {
  const r = h('div', {class: 'swatches'});
  let matched = false;
  for (const c of colors) {
    const on = c.toLowerCase() === String(current).toLowerCase(); if (on) matched = true;
    r.append(h('button', {class: 'sw' + (opt.paper ? ' paper' : '') + (on ? ' on' : ''), vars: {'--c': c}, 'aria-label': c, onclick: () => onPick(c)}));
  }
  if (opt.custom) {
    const lab = h('label', {class: 'sw custom' + (matched ? '' : ' on'), title: T('Özel renk')});
    if (!matched) lab.style.background = current;
    const inp = h('input', {type: 'color', value: /^#[0-9a-f]{6}$/i.test(current) ? current : '#ffffff'});
    inp.addEventListener('change', () => onPick(inp.value));
    lab.append(inp); r.append(lab);
  }
  return r;
}
function sizeRow(sizes, current, onPick, scale) {
  const r = h('div', {class: 'sizes'});
  for (const s of sizes) {
    const d = clamp(s * scale, 3, 20);
    r.append(h('button', {class: 'sz' + (s === current ? ' on' : ''), 'aria-label': String(s), onclick: () => onPick(s)},
      h('i', {style: {width: d + 'px', height: d + 'px'}})));
  }
  return r;
}
export function seg(options, current, onPick) {
  return h('div', {class: 'seg'}, options.map(([v, label, icon]) =>
    h('button', {class: (v === current ? 'on' : '') + (icon ? ' ic' : ''), onclick: () => onPick(v), html: icon || ''}, h('span', {text: label}))));
}
export function textButton(icon, label, fn, cls = '') {
  return h('button', {class: 'txt ' + cls, onclick: fn, html: icon || ''}, h('span', {text: label}));
}
export function deleteButton(fn) { return textButton(ICONS.trash, T('Sil'), fn, 'del'); }
const iconBtn = (icon, label, fn, cls = '') => h('button', {class: 'icon-btn ' + cls, 'aria-label': label, title: label, html: icon, onclick: fn});
const hint = t => h('div', {class: 'hint', text: t});
// İki dokunuşla onaylanan düğme
function armedButton(label, confirmLabel, fn, cls = 'txt danger') {
  const b = h('button', {class: cls, text: label});
  let armed = 0;
  b.onclick = () => {
    if (armed) { clearTimeout(armed); armed = 0; b.classList.remove('armed'); b.textContent = label; fn(); return; }
    b.classList.add('armed'); b.textContent = confirmLabel;
    armed = setTimeout(() => { armed = 0; b.classList.remove('armed'); b.textContent = label; }, 3000);
  };
  return b;
}

/* ---------------- Emoji seçici: sık kullanılanlar + kategoriler ---------------- */
export function countEmoji(e) {
  const u = app.S.settings.emojiUse;
  u[e] = (u[e] || 0) + 1;
  const keys = Object.keys(u);
  if (keys.length > 300) { keys.sort((a, b) => u[a] - u[b]); for (const k of keys.slice(0, keys.length - 300)) delete u[k]; }
}
function frequent() {
  const u = app.S.settings.emojiUse;
  const used = Object.keys(u).sort((a, b) => u[b] - u[a]);
  const out = [];
  for (const e of [...used, ...EMOJI_DEFAULT]) { if (!out.includes(e)) out.push(e); if (out.length === 12) break; }
  return out;
}
export function emojiPicker(current, onPick) {
  const wrap = h('div', {class: 'emoji-picker'});
  const draw = () => {
    wrap.innerHTML = '';
    const grid = list => h('div', {class: 'emojis'}, list.map(e =>
      h('button', {class: 'em' + (e === current ? ' on' : ''), text: e, onclick: () => onPick(e)})));
    if (!emojiMore) {
      wrap.append(grid(frequent()));
      wrap.append(h('button', {class: 'more', text: T('Daha fazla ▾'), onclick: () => { emojiMore = true; draw(); }}));
    } else {
      wrap.append(h('div', {class: 'cats'}, EMOJI_CATEGORIES.map((c, i) =>
        h('button', {class: 'cat' + (i === emojiCat ? ' on' : ''), text: c.icon, title: T(c.name), 'aria-label': T(c.name),
                     onclick: () => { emojiCat = i; draw(); }}))));
      wrap.append(h('div', {class: 'cat-name', text: T(EMOJI_CATEGORIES[emojiCat].name)}));
      wrap.append(h('div', {class: 'scroll'}, grid(EMOJI_CATEGORIES[emojiCat].list)));
      wrap.append(h('button', {class: 'more', text: T('Sık kullanılanlar ▴'), onclick: () => { emojiMore = false; draw(); }}));
    }
  };
  draw();
  return wrap;
}

/* ---------------- Ana menü ---------------- */
function openMenu() { panel.hidden = false; emojiMore = false; refresh(); activity(); }
export function closeMenu() { panel.hidden = true; restoreOffer = null; renaming = null; }

function refreshUndo() {
  if (!undoBtn) return;
  undoBtn.disabled = !app.history.canUndo();
  redoBtn.disabled = !app.history.canRedo();
}

export function refresh() {
  const S = app.S, t = S.tool;
  for (const b of $$('button[data-tool]', tools)) b.classList.toggle('on', b.dataset.tool === t);
  ui.classList.toggle('right', S.settings.menuSide === 'right');
  document.body.dataset.tool = t || '';
  document.body.classList.toggle('focus', !!S.settings.focus);
  chip.innerHTML = '';
  chip.append(h('span', {class: 'dot'}), h('span', {class: 'nm', text: S.name}), h('span', {class: 'car', text: '▾'}));
  chip.title = T('Tahtalar');
  chip.classList.toggle('on', t === 'boards');
  searchBtn.classList.toggle('on', t === 'search');
  helpBtn.classList.toggle('on', t === 'help');
  eye.innerHTML = S.settings.focus ? ICONS.eyeOff : ICONS.eye;
  eye.title = S.settings.focus ? T('Tahtayı göster') : T('Odak modu: tahtayı gizle');
  eye.setAttribute('aria-label', eye.title);
  eye.classList.toggle('on', !!S.settings.focus);
  refreshUndo();
  buildSub();
  // buton simgesi: seçili araç + rengi (menü kapalıyken de hangi aracın açık olduğu görünür)
  const drawing = t && !MENU_TOOLS.includes(t);
  fab.querySelector('.ico').innerHTML = drawing ? ICONS[t] : ICONS.menu;
  fab.title = drawing ? T('Etkin araç: {x} (Esc ile bırak)', {x: T(TOOL_NAMES[t])}) : T('Menü');
  const st = S.settings;
  const c = t === 'pen' ? st.pen.color : t === 'chalk' ? st.chalk.color : t === 'marker' ? st.marker.color : t === 'shape' ? st.shape.color
          : t === 'note' ? st.noteColor : t === 'arrow' ? st.arrow.color : null;
  fab.classList.toggle('has-badge', !!c);
  fab.classList.toggle('armed', !!drawing);
  if (c) fab.style.setProperty('--b', c);
  if (t !== 'eraser') $('#ring').style.display = 'none';
}

function buildSub() {
  const S = app.S, st = S.settings, t = S.tool;
  sub.innerHTML = '';
  sub.className = 'sub';
  sub.hidden = !t;
  if (!t) return;
  sub.append(title(T(TOOL_NAMES[t])));
  sub.dataset.tool = t;
  const save = () => app.touch(false);
  if (t === 'pen' || t === 'chalk') {
    const cfg = st[t];
    sub.append(swatchRow(palette(t), cfg.color, c => { cfg.color = c; refresh(); save(); }, {custom: true}));
    sub.append(sizeRow(t === 'pen' ? PEN_SIZES : CHALK_SIZES, cfg.size, s => { cfg.size = s; refresh(); save(); }, t === 'pen' ? 1.7 : 0.58));
  } else if (t === 'marker') {
    const cfg = st.marker;
    sub.append(swatchRow(palette('marker'), cfg.color, c => { cfg.color = c; refresh(); save(); }, {custom: true}),
               sizeRow(MARKER_SIZES, cfg.size, s => { cfg.size = s; refresh(); save(); }, 0.6),
               hint(T('Yarı saydam boyar; altındaki yazı okunur kalır.')));
  } else if (t === 'eraser') {
    sub.append(sizeRow(ERASER_SIZES, st.eraser.size, s => { st.eraser.size = s; refresh(); save(); }, 0.24));
    sub.append(armedButton(T('Tüm çizimleri sil'), T('Emin misin? Tekrar dokun'), async () => {
      await app.ink.clearAll(); undoToast(T('Tüm çizimler silindi'));
    }), hint(T('Silgi yalnız kalem, tebeşir, fosforlu kalem ve şekil izlerini siler.')));
  } else if (t === 'shape') {
    const cfg = st.shape;
    const pal = palette(cfg.style === 'pen' ? 'pen' : 'chalk');
    const sizes = cfg.style === 'pen' ? SHAPE_PEN_SIZES : SHAPE_CHALK_SIZES;
    if (!sizes.includes(cfg.size)) cfg.size = sizes[1];
    sub.append(seg([['rect', T('Kutu'), ICONS.rect], ['ellipse', T('Daire'), ICONS.ellipse], ['line', T('Çizgi'), ICONS.line]], cfg.kind, v => { cfg.kind = v; refresh(); save(); }),
               seg([['chalk', T('Tebeşir')], ['pen', T('Kalem')]], cfg.style, v => {
                 const from = palette(cfg.style === 'pen' ? 'pen' : 'chalk'), i = from.indexOf(cfg.color);
                 cfg.style = v; const to = palette(v === 'pen' ? 'pen' : 'chalk'); if (i >= 0) cfg.color = to[i];
                 refresh(); save(); }),
               swatchRow(pal, cfg.color, c => { cfg.color = c; refresh(); save(); }, {custom: true}),
               sizeRow(sizes, cfg.size, s => { cfg.size = s; refresh(); save(); }, cfg.style === 'pen' ? 1.7 : 0.7),
               hint(T('Sürükleyerek çiz. Çizgi yatay, dikey ve 45 dereceye kendiliğinden oturur.')));
  } else if (t === 'note') {
    sub.append(swatchRow(NOTE_COLORS, st.noteColor, c => { st.noteColor = c; refresh(); save(); }, {paper: true}),
               seg([['text', T('Metin'), ICONS.text], ['list', T('Yapılacaklar'), ICONS.list]], st.noteKind, v => { st.noteKind = v; refresh(); save(); }),
               hint(st.noteKind === 'list'
                 ? T('Tahtaya dokun, liste yapışsın. Enter yeni madde açar; kutuya dokununca işaretlenir.')
                 : T('Tahtaya dokun, not yapışsın. Başlığa ve içeriğe dokunarak yaz. Basılı tut: renk, boyut, sabitle, sil.')));
  } else if (t === 'emoji') {
    sub.append(emojiPicker(st.emoji, e => { st.emoji = e; refresh(); save(); }),
               hint(T('Tahtaya dokun, çıkartma yapışsın. Basılı tut: değiştir, sabitle, sil.')));
  } else if (t === 'arrow') {
    sub.append(swatchRow(palette('arrow'), st.arrow.color, c => { st.arrow.color = c; refresh(); save(); }, {custom: true}),
               seg(ARROW_WIDTHS.map((w, i) => [String(w), [T('İnce'), T('Orta'), T('Kalın')][i]]), String(st.arrow.width), v => { st.arrow.width = +v; refresh(); save(); }),
               seg([['0', T('Düz')], ['1', T('Kıvrık')]], st.arrow.curve ? '1' : '0', v => { st.arrow.curve = v === '1'; refresh(); save(); }),
               hint(T('Bir nottan, emojiden ya da klasörden başlayıp diğerine sürükle: ok ona yapışır. Oka dokun: renk, yön, sil.')));
  } else if (t === 'select') {
    sub.append(hint(T('Tahtada bir alanın etrafını çiz: içindeki çizimler, notlar ve simgeler seçilir. Sonra sürükleyerek taşı, kopyala, sil ya da bir çerçeveye al.')));
  } else if (t === 'add') buildAdd();
  else if (t === 'search') buildSearch();
  else if (t === 'help') app.help.build(sub);
  else if (t === 'boards') buildBoards();
  else if (t === 'settings') buildSettings();
}

/* ---------------- Ekle: resim, saat, takvim, çerçeve, masaüstü, kısayol, klasör ---------------- */
function buildAdd() {
  const item = (icon, label, desc, fn, cls = '') => h('button', {class: 'add-item ' + cls, onclick: async () => { await fn(); }},
    h('span', {class: 'ai-ic', html: icon}), h('span', {class: 'ai-tx'}, h('b', {text: label}), h('small', {text: desc})));
  const done = () => { selectTool(null); closeMenu(); };
  sub.append(h('div', {class: 'add-grid'},
    item(ICONS.desktop, T('Masaüstü alanı'), T('Masaüstündeki dosyalar, canlı'), () => { app.items.addDesk(); app.widgets.startDesk(); done(); }, 'add-desk'),
    item(ICONS.frame, T('Çerçeve'), T('Grupla, başlık ver, katla'), () => { app.items.addGroup(); done(); }, 'add-group'),
    item(ICONS.shortcut, T('Kısayol'), T('Dosya ya da uygulama'), addShortcutFlow, 'add-shortcut'),
    item(ICONS.folder, T('Klasör'), T('Dosya Gezgini\'nde açılır'), async () => { await addFolderFlow(); }, 'add-folder2'),
    item(ICONS.image, T('Resim'), T('Fotoğraf ya da görsel'), pickImage, 'add-image'),
    item(ICONS.clock, T('Saat'), T('Tebeşirle dijital saat'), () => { app.items.addClock(); done(); }, 'add-clock'),
    item(ICONS.calendar, T('Takvim yaprağı'), T('Her gün kendiliğinden koparılır'), () => { app.items.addCalendar(); done(); }, 'add-calendar')));
  sub.append(hint(T('Öğeler tahtanın ortasına eklenir. Basılı tutunca ayarları açılır.')));
}
async function addShortcutFlow() {
  if (!needHelper(6)) return;
  toast(T('Dosya seçme penceresi açılıyor…'));
  try {
    const r = await app.store.helperApi.pickShortcut();
    if (r && r.id) { app.items.addShortcut(r); selectTool(null); closeMenu(); return; }
    if (r && r.error) toast(r.error === 'busy' ? T('Zaten açık bir seçim penceresi var.') : T('Kısayol eklenemedi.'));
  } catch (_) { toast(T('Yardımcı programa ulaşılamadı.')); }
}
async function pickImage() {
  const H = app.helper;
  if (H.ok && H.paired && H.version >= 6) {
    toast(T('Dosya seçme penceresi açılıyor…'));
    try {
      const r = await app.store.helperApi.pickImage();
      if (r && r.bytes) { await placeImage(r.bytes); return; }
      if (r && r.error) toast(r.error === 'size' ? T('Dosya çok büyük (en fazla 25 MB).') : r.error === 'type' ? T('Yalnız PNG, JPEG, WebP ya da GIF.') : T('Resim eklenemedi.'));
      return;
    } catch (_) { /* tarayıcı seçicisine düş */ }
  }
  imageInput.value = ''; imageInput.click();
}
async function placeImage(bytes) {
  toast(T('Resim hazırlanıyor…'));
  try {
    const r = await app.store.images.add(bytes);
    if (r.error) { toast(r.error === 'type' ? T('Yalnız PNG, JPEG, WebP ya da GIF.') : T('Resim eklenemedi.')); return; }
    app.items.addImage(r.id, r.ar);
    selectTool(null); closeMenu();
    toast(T('Resim eklendi. Basılı tutarak boyutunu değiştirebilirsin.'));
  } catch (_) { toast(T('Resim eklenemedi.')); }
}

/* ---------------- Tahtalarda arama ---------------- */
function buildSearch() {
  sub.classList.add('search');
  const inp = h('input', {type: 'search', class: 'search-input', placeholder: T('Not, liste, kısayol, çerçeve…'), value: searchQ, 'aria-label': T('Ara')});
  attachDedupe(inp);
  const list = h('div', {class: 'search-results'});
  sub.append(inp, list);
  const run = async () => {
    const q = inp.value; searchQ = q; const my = ++searchSeq;
    if (q.trim().length < 2) { list.textContent = ''; list.append(hint(T('En az 2 harf yaz. Tüm tahtalarda aranır.'))); return; }
    const res = await app.store.search(q);
    if (my !== searchSeq || !list.isConnected) return;
    list.textContent = '';
    if (!res.length) { list.append(hint(T('Bulunamadı.'))); return; }
    const cur = app.S.id;
    for (const r of res) {
      const a = Math.max(0, r.at - 28), snip = (a ? '…' : '') + r.text.slice(a, r.at), hit = r.text.slice(r.at, r.at + r.len),
            rest = r.text.slice(r.at + r.len, r.at + r.len + 60) + (r.text.length > r.at + r.len + 60 ? '…' : '');
      list.append(h('button', {class: 'sres', onclick: async () => {
          if (r.board !== app.S.id) { await app.store.boards.switchTo(r.board); }
          closeMenu(); selectTool(null);
          setTimeout(() => app.items.reveal(r.id), 120);
        }},
        h('span', {class: 'sr-ic', html: ICONS[{note: 'note', folder: 'folder', group: 'frame', desk: 'desktop', shortcut: 'shortcut'}[r.type] || 'note']}),
        h('span', {class: 'sr-tx'}, h('span', {class: 'sr-snip'}, snip, h('b', {text: hit}), rest),
          r.board !== cur ? h('small', {text: r.boardName}) : null)));
    }
  };
  let t = 0;
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 160); });
  inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') { inp.blur(); selectTool(null); } });
  run();
  setTimeout(() => { inp.focus(); inp.select(); }, 0);
}

/* ---------------- Tahtalar ---------------- */
function buildBoards() {
  const B = app.store.boards, list = B.list(), active = B.activeId();
  sub.classList.add('boards');
  sub.firstChild.textContent = T('Tahtalar ({n}/{max})', {n: list.length, max: B.limit});
  const wrap = h('div', {class: 'board-list'});
  for (const b of list) {
    const on = b.id === active;
    if (renaming === b.id) {
      const inp = h('input', {type: 'text', class: 'bname-input', value: b.name, maxlength: String(LIMITS.boardName), 'aria-label': T('Tahta adı')});
      attachDedupe(inp);
      const done = ok => { if (renaming !== b.id) return; renaming = null; if (ok) B.rename(b.id, inp.value); refresh(); };
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      inp.addEventListener('blur', () => done(true));
      wrap.append(h('div', {class: 'brow editing'}, h('span', {class: 'bdot' + (on ? ' on' : '')}), inp));
      setTimeout(() => { inp.focus(); inp.select(); }, 0);
      continue;
    }
    const del = armedButton('', '', async () => {
      const r = await B.remove(b.id);
      if (r.error === 'last') { toast(T('Son tahta silinemez.')); return; }
      if (r.ok) { refresh(); undoToast(T('“{x}” silindi', {x: b.name}), async () => { const rr = await r.undo(); if (rr && rr.error === 'limit') toast(T('Önce bir tahta sil: en fazla {n} tahta olabilir.', {n: B.limit})); refresh(); }); }
    }, 'icon-btn del');
    del.innerHTML = ICONS.trash; del.title = T('Sil (iki kez dokun)'); del.setAttribute('aria-label', T('Sil'));
    const relabel = () => { del.innerHTML = del.classList.contains('armed') ? '<span class="sure">' + T('Sil?') + '</span>' : ICONS.trash; };
    del.addEventListener('click', () => setTimeout(relabel, 0));
    wrap.append(h('div', {class: 'brow' + (on ? ' on' : '')},
      h('button', {class: 'bname', onclick: async () => { if (!on) { await B.switchTo(b.id); refresh(); } }},
        h('span', {class: 'bdot' + (on ? ' on' : '')}), h('span', {class: 'nm', text: b.name})),
      iconBtn(ICONS.edit, T('Adını değiştir'), () => { renaming = b.id; refresh(); }),
      list.length > 1 ? del : null));
  }
  sub.append(wrap);
  const full = list.length >= B.limit;
  const add = textButton(ICONS.plus, T('Yeni tahta'), async () => {
    const r = await B.create();
    if (r.error === 'limit') { toast(T('En fazla {n} tahta olabilir. Yenisi için önce birini sil.', {n: B.limit})); return; }
    if (r.ok) { renaming = r.id; refresh(); }
  }, 'wide');
  if (full) add.disabled = true;
  sub.append(add, hint(full ? T('En fazla {n} tahta olabilir. Yenisi için önce birini sil.', {n: B.limit})
                            : T('Her tahtanın kendi çizimi, notları ve arka planı vardır.')));
}

/* ---------------- Ayarlar ---------------- */
function buildSettings() {
  const st = app.S.settings;
  sub.classList.add('settings');
  // Arka plan (bu tahtaya özel)
  sub.append(title(T('Arka plan (bu tahta)')), h('div', {class: 'themes'}, THEMES.map(th =>
    h('button', {class: 'theme t-' + th.id + (app.S.theme === th.id ? ' on' : ''), onclick: () => setTheme(th.id)},
      h('span', {class: 'swatch'}), h('span', {class: 'name', text: T(th.name)})))));
  // Klasörler
  const folders = app.S.items.filter(i => i.type === 'folder');
  const list = h('div', {class: 'folder-list'}, folders.length ? folders.map(f =>
    h('div', {class: 'frow'},
      h('span', {class: 'fdot', vars: {'--c': f.color}}),
      h('span', {class: 'fname', text: app.items.displayName(f)}),
      iconBtn(ICONS.open, T('Aç'), () => app.items.openFolder(f)),
      iconBtn(ICONS.trash, T('Kaldır'), () => { app.items.remove(f); refresh(); })))
    : [hint(T('Henüz klasör yok.'))]);
  sub.append(title(T('Klasörlerim')), list, textButton(ICONS.folder, T('Klasör ekle'), addFolderFlow, 'wide add-folder'));
  buildBackup();
  // Dil
  sub.append(title(T('Dil / Language')), seg([['auto', T('Otomatik')], ['tr', 'Türkçe'], ['en', 'English']], st.lang, v => {
    st.lang = v; applySettings(); app.touch(false);
  }));
  // Gelişmiş
  const adv = h('div', {class: 'adv' + (advOpen ? ' open' : '')});
  sub.append(h('button', {class: 'adv-toggle', text: advOpen ? T('Gelişmiş ayarlar ▴') : T('Gelişmiş ayarlar ▾'), onclick: () => { advOpen = !advOpen; refresh(); }}), adv);
  if (!advOpen) return;
  // GIF
  const g = st.gif;
  adv.append(title(T('Hareketli katman (saydam GIF)')));
  adv.append(row(textButton('', g.src ? T('GIF değiştir') : T('GIF seç'), pickGif, 'wide gif-pick'),
                 g.src ? textButton('', T('Kaldır'), async () => { await app.bg.setGif(''); app.store.delGif(); refresh(); }, 'gif-remove') : null));
  if (g.src) {
    const range = h('input', {type: 'range', min: '0.05', max: '1', step: '0.05', value: String(g.opacity), 'aria-label': T('Saydamlık')});
    range.addEventListener('input', () => { g.opacity = +range.value; app.styleGif(); });
    range.addEventListener('change', () => app.touch(false));
    adv.append(row(h('span', {class: 'lbl', text: T('Görünürlük')}), range));
    adv.append(seg([['cover', T('Kapla')], ['contain', T('Sığdır')], ['tile', T('Döşe')]], g.fit, v => { g.fit = v; app.styleGif(); app.touch(false); refresh(); }));
  }
  adv.append(hint(T('Lively\'de duvar kâğıdına sağ tık → Özelleştir → "Hareketli GIF" ile de ekleyebilirsin.')));
  // Araç bırakma
  adv.append(title(T('Kullanılmayan araç bırakılsın')));
  adv.append(seg(IDLE_OPTIONS.map(s => [String(s), s === 0 ? T('Hiç') : s < 60 ? T('{n} sn', {n: s}) : T('{n} dk', {n: s / 60})]), String(st.idle),
    v => { st.idle = +v; app.touch(false); refresh(); activity(); }));
  adv.append(hint(T('Kalem seçili kalıp masaüstünde yanlışlıkla çizilmesin diye. Esc her zaman bırakır.')));
  // Ekran
  adv.append(title(T('Ekranlar')));
  adv.append(seg([['1', T('Tek ekranda hepsini sığdır')], ['0', T('Kırpma, 1:1')]], st.fit ? '1' : '0', v => { st.fit = v === '1'; app.layout(); app.touch(false); refresh(); }));
  adv.append(seg([['left', T('Menü solda')], ['right', T('Menü sağda')]], st.menuSide, v => { st.menuSide = v; app.touch(false); refresh(); }));
  // Klavye
  adv.append(title(T('Çift harf düzeltmesi')));
  adv.append(seg([['auto', T('Otomatik')], ['on', T('Açık')], ['off', T('Kapalı')]], st.dupFix, v => { st.dupFix = v; app.touch(false); refresh(); }));
  // Yardımcı
  adv.append(title(T('Yardımcı program')), h('div', {class: 'status', id: 'helper-status'}));
  refreshStatus();
}

function buildBackup() {
  const st = app.S.settings, B = app.store.backup, connected = app.store.connected();
  sub.append(title(T('Yedek ve dışa aktarma')));
  if (restoreOffer) {
    const p = restoreOffer;
    sub.append(h('div', {class: 'confirm'},
      h('div', {class: 'ctext', text: T('Yedekte {n} tahta var{d}. Şu anki tüm tahtaların yerini alacak.', {n: p.index.boards.length, d: p.created ? ' (' + fmtDate(p.created) + ')' : ''})}),
      connected ? hint(T('Önce şu anki hâlin yedeği otomatik alınır.')) : hint(T('Yardımcı program kapalı: şu anki hâlin yedeği alınamayacak.')),
      row(textButton(ICONS.restore, T('Geri yükle'), async () => {
        restoreOffer = null; toast(T('Geri yükleniyor…'));
        const r = await B.restore(p);
        refresh();
        if (r && r.ok) toast(r.safety ? T('Geri yüklendi. Önceki hâlin yedeği: {x}', {x: r.safety}) : T('Geri yüklendi.'));
        else toast(T('Geri yüklenemedi.'));
      }, 'wide primary'), textButton('', T('Vazgeç'), () => { restoreOffer = null; refresh(); }))));
    return;
  }
  sub.append(row(textButton(ICONS.save, T('Şimdi yedekle'), doBackup, 'wide backup-now'),
                 textButton(ICONS.restore, T('Geri yükle'), doRestore, 'wide backup-restore')));
  sub.append(row(textButton(ICONS.image, T('PNG olarak kaydet'), doExport, 'wide export-png'),
                 connected ? textButton(ICONS.folder, T('Klasörü aç'), () => B.openFolder(), 'open-docs') : null));
  sub.append(row(h('span', {class: 'lbl', text: T('Haftalık otomatik yedek')}),
                 seg([['1', T('Açık')], ['0', T('Kapalı')]], st.autoBackup ? '1' : '0', v => { B.setAuto(v === '1'); refresh(); })));
  const info = h('div', {class: 'hint backup-info', text: connected ? T('Yedekler: Belgeler\\Chalkboard') :
    T('Yardımcı program kapalı: dosyalar İndirilenler klasörüne kaydedilir. Otomatik yedek için yardımcı program gerekir.')});
  sub.append(info);
  if (connected) B.info().then(j => {
    if (!j || !info.isConnected) return;
    const last = j.last ? fmtDate(j.last) : T('henüz yok');
    info.textContent = T('Belgeler\\Chalkboard · Son yedek: {x}', {x: last}) + (j.lastAuto ? ' · ' + T('otomatik: {x}', {x: fmtDate(j.lastAuto)}) : '');
  });
}
function fmtDate(s) {
  const d = new Date(s); if (isNaN(d)) return String(s).slice(0, 16);
  return d.toLocaleString(getLang() === 'tr' ? 'tr-TR' : 'en-GB', {day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'});
}
async function doBackup() {
  toast(T('Yedekleniyor…'));
  try {
    const r = await app.store.backup.create();
    toast(r.where === 'docs' ? T('Yedeklendi: Belgeler\\Chalkboard\\{x}', {x: r.name}) : T('Yedek indirildi: {x}', {x: r.name}));
  } catch (_) { toast(T('Yedeklenemedi.')); }
  refresh();
}
async function doRestore() {
  if (app.store.connected()) {
    toast(T('Dosya seçme penceresi açılıyor…'));
    try {
      const r = await app.store.backup.pick();
      if (r.cancel) return;
      if (r.error) { toast(r.error === 'size' ? T('Dosya çok büyük.') : T('Bu bir Chalkboard yedek dosyası değil.')); return; }
      offerRestore(r.text);
    } catch (_) { toast(T('Yardımcı programa ulaşılamadı.')); }
    return;
  }
  backupInput.value = ''; backupInput.click();
}
function offerRestore(text) {
  const p = app.store.backup.parse(text);
  if (p.error) { toast(T('Bu bir Chalkboard yedek dosyası değil.')); return; }
  restoreOffer = p;
  if (app.S.tool !== 'settings') { app.S.tool = 'settings'; panel.hidden = false; }
  refresh();
}
async function doExport() {
  toast(T('PNG hazırlanıyor…'));
  try {
    const r = await app.store.backup.exportPNG();
    toast(r.where === 'docs' ? T('Kaydedildi: Belgeler\\Chalkboard\\{x}', {x: r.name}) : T('İndirildi: {x}', {x: r.name}));
  } catch (_) { toast(T('Kaydedilemedi.')); }
}

// Lively'de "klavye girişi" kapalıysa notlara yazılamaz ve sayfa hiç tuş almaz.
// Bir yazı alanı açılıp 8 sn boyunca hiç tuş gelmezse bir kez nasıl açılacağını söyle.
function keyboardHint() {
  let keys = false, timer = 0;
  addEventListener('keydown', () => { keys = true; clearTimeout(timer); }, true);
  document.addEventListener('focusin', e => {
    const t = e.target;
    if (keys || !t || !(t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    try { if (localStorage.getItem('cb-kbhint')) return; } catch (_) {}
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (keys || document.activeElement !== t) return;
      try { localStorage.setItem('cb-kbhint', '1'); } catch (_) {}
      toast(T('Yazamıyor musun? Lively\'de klavye girişi kapalı olabilir: Lively > Ayarlar > Duvar Kâğıdı > Giriş > Klavye. (ChalkboardWallpaper-Setup.exe bunu kendisi açar.)'), {ms: 14000});
    }, 8000);
  });
}

export function refreshStatus() {
  const el = $('#helper-status'); if (!el) return;
  const H = app.helper;
  el.className = 'status ' + (H.ok && H.paired && H.version >= HELPER_MIN_VERSION ? 'ok' : 'off');
  el.textContent = !H.paired ? T('Eşleşme hatası: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.')
    : H.ok ? (H.version < HELPER_MIN_VERSION ? T('Eski sürüm ({v}): ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştırarak güncelle.', {v: H.version})
              : T('Bağlı (sürüm {v})', {v: H.version}) + (H.enc ? ' · ' + T('diskte şifreli') : '') + (H.lockscreen ? ' · ' + T('kilit ekranı açık') : ''))
    : T('Bağlı değil. Kalıcı kayıt, klasörler, yedek ve kilit ekranı için ChalkboardWallpaper-Setup.exe');
}
function setTheme(id) {
  const S = app.S, prev = S.theme; if (prev === id) return;
  const before = app.bg.theme().light;
  const H = app.history;
  H.beginGroup();
  const apply = t => { S.theme = t; app.bg.apply(); app.items.themeChanged && app.items.themeChanged(); refresh(); };
  apply(id);
  H.push({kind: 'doc', bytes: 64, undo: () => { apply(prev); app.touch(); }, redo: () => { apply(id); app.touch(); }});
  const isLight = app.bg.theme().light;
  app.remapPalette(before, isLight);                  // açık/koyu zemin değişti: renkler okunur kalsın
  if (before !== isLight) {
    // Mevcut çizimler ve oklar da zemine uyar (aynı "Geri al" adımında)
    try { app.ink.recolor(isLight); } catch (err) { console.warn('Renk dönüşümü', err); }
    const snap = H.snap();
    let n = 0;
    for (const a of S.arrows) {
      const m = /^#[0-9a-f]{6}$/i.test(a.color) ? app.ink.mapColor(...[1, 3, 5].map(i => parseInt(a.color.slice(i, i + 2), 16)), isLight) : null;
      if (m) { a.color = '#' + m.map(v => v.toString(16).padStart(2, '0')).join(''); n++; }
    }
    if (n) { app.arrows.renderAll(); H.commit(snap); }
  }
  H.endGroup();
  app.touch(); refresh();
}
// Açık/koyu zemine geçince seçili renkler karşılık gelen okunur renge döner
app.remapPalette = (wasLight, isLight) => {
  if (wasLight === isLight) return;
  const st = app.S.settings, from = PALETTES[wasLight ? 'light' : 'dark'], to = PALETTES[isLight ? 'light' : 'dark'];
  for (const k of ['pen', 'chalk', 'arrow', 'marker']) { const i = from[k].indexOf(st[k].color); if (i >= 0) st[k].color = to[k][i]; }
  const sk = st.shape.style === 'pen' ? 'pen' : 'chalk', i = from[sk].indexOf(st.shape.color);
  if (i >= 0) st.shape.color = to[sk][i];
};

/* ---------------- Klasör ve GIF seçme ---------------- */
function needHelper(min = HELPER_MIN_VERSION) {
  const H = app.helper;
  if (!H.paired) { toast(T('Yardımcı program eşleşmesi bozuk: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.')); return false; }
  if (!H.ok) { toast(T('Bu özellik için yardımcı program gerekli: ChalkboardWallpaper-Setup.exe')); return false; }
  if (H.version < min) { toast(T('Yardımcı programı güncelle: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.')); return false; }
  return true;
}
export async function pickFolder() {
  if (!needHelper(3)) return null;
  toast(T('Klasör seçme penceresi açılıyor…'));
  try {
    const r = await app.store.helperApi.pickFolder();
    if (r && r.id) return r;
    if (r && r.error) toast(r.error === 'busy' ? T('Zaten açık bir seçim penceresi var.') : T('Klasör eklenemedi.'));
  } catch (_) { toast(T('Yardımcı programa ulaşılamadı.')); }
  return null;
}
async function addFolderFlow() {
  const r = await pickFolder(); if (!r) return;
  app.items.addFolder(r.id, r.name);
  refresh();
}
async function pickGif() {
  const H = app.helper;
  if (H.ok && H.paired && H.version >= 3) {
    toast(T('Dosya seçme penceresi açılıyor…'));
    try {
      const r = await app.store.helperApi.pickMedia();
      if (r && r.id) { await app.bg.setGif('helper:' + r.id); refresh(); return; }
      if (r && r.error === 'size') toast(T('Dosya çok büyük (en fazla 15 MB).'));
      else if (r && r.error === 'type') toast(T('Yalnız GIF, WebP ya da PNG.'));
      return;
    } catch (_) { /* tarayıcı seçicisine düş */ }
  }
  fileInput.value = ''; fileInput.click();
}
async function onGifFile() {
  const f = fileInput.files && fileInput.files[0]; if (!f) return;
  if (f.size > 15 * 1024 * 1024) { toast(T('Dosya çok büyük (en fazla 15 MB).')); return; }
  const head = new Uint8Array(await f.slice(0, 12).arrayBuffer());
  const isGif = head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46;
  const isPng = head[0] === 0x89 && head[1] === 0x50;
  const isWebp = head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
  if (!isGif && !isPng && !isWebp) { toast(T('Yalnız GIF, WebP ya da PNG.')); return; }
  await app.store.putGif(f);
  await app.bg.setGif('idb');
  refresh();
}

/* ---------------- Sürükleyerek kaydırma ----------------
   Lively fare tekerleğini ve orta tuşu duvar kâğıdına her zaman iletmiyor. Bu yüzden kaydırılabilen
   her liste (emoji, arama, yardım...) fareyle tutup sürüklenerek de kaydırılabilir. */
function scrollParent(el, root) {
  for (let n = el; n && n !== root.parentNode; n = n.parentElement) {
    if (n.scrollHeight > n.clientHeight + 2) {
      const o = getComputedStyle(n).overflowY;
      if (o === 'auto' || o === 'scroll') return n;
    }
  }
  return null;
}
function dragScroll(root) {
  root.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    if (e.target.closest('input,textarea,select,[contenteditable="true"]')) return;
    const sc = scrollParent(e.target, root); if (!sc) return;
    if (e.button === 1) e.preventDefault();
    const sy = e.clientY, top0 = sc.scrollTop, id = e.pointerId;
    let moved = false;
    const mv = ev => {
      if (ev.pointerId !== id) return;
      const dy = ev.clientY - sy;
      if (!moved && Math.abs(dy) < 6) return;
      if (!moved) { moved = true; try { sc.setPointerCapture(id); } catch (_) {} sc.classList.add('drag-scrolling'); }
      sc.scrollTop = top0 - dy;
    };
    const up = ev => {
      if (ev.pointerId !== id) return;
      window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      sc.classList.remove('drag-scrolling');
      if (moved) {                                    // kaydırma bir tıklama sayılmasın (emoji eklenmesin)
        const kill = c => { c.stopPropagation(); c.preventDefault(); window.removeEventListener('click', kill, true); };
        window.addEventListener('click', kill, true);
        setTimeout(() => window.removeEventListener('click', kill, true), 0);
      }
    };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }, true);
}

/* ---------------- Uzun basma menüsü ---------------- */
export function openCtx(anchor, build) {
  const r = anchor.getBoundingClientRect();
  show(build, (cw, chh) => {
    let x = r.right + 10, y = r.top;
    if (x + cw > innerWidth - 8) x = r.left - cw - 10;
    if (x < 8) x = clamp(r.left, 8, innerWidth - cw - 8);
    return [x, clamp(y, 8, innerHeight - chh - 8)];
  });
}
export function openCtxAt(px, py, build) {
  show(build, (cw, chh) => [clamp(px + 12, 8, innerWidth - cw - 8), clamp(py - 20, 8, innerHeight - chh - 8)]);
}
function show(build, pos) {
  ctxEl.innerHTML = '';
  build(ctxEl);
  ctxEl.hidden = false;
  const [x, y] = pos(ctxEl.offsetWidth, ctxEl.offsetHeight);
  // left/top ile: açılış animasyonu (transform) konumu ezmesin, menü önce köşede belirip sonra zıplamasın
  ctxEl.style.left = Math.round(x) + "px"; ctxEl.style.top = Math.round(y) + "px";
}
export function closeCtx() {
  if (ctxEl.hidden) return false;
  ctxEl.hidden = true; ctxEl.innerHTML = '';
  return true;
}

/* ---------------- Bildirim (isteğe bağlı "Geri al" düğmesiyle) ---------------- */
let toastT = 0;
export function toast(msg, opt = {}) {
  toastEl.innerHTML = '';
  toastEl.append(h('span', {text: msg}));
  toastEl.classList.toggle('has-action', !!opt.action);
  if (opt.action) {
    toastEl.append(h('button', {class: 'tbtn', text: opt.action, onclick: async () => {
      toastEl.hidden = true; clearTimeout(toastT);
      await opt.onAction(); refresh();
    }}));
  }
  toastEl.hidden = false;
  toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.hidden = true; }, opt.ms || (opt.action ? 6000 : 3600));
}
export function undoToast(msg, fn) {
  toast(msg, {action: T('Geri al'), onAction: fn || (() => app.history.undo())});
}
