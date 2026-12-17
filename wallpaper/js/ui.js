// Menü, alt paneller, ayarlar, emoji seçici, uzun basma menüsü, bildirimler.
import {app} from './app.js';
import {$, $$, h, clamp} from './util.js';
import {ICONS, TOOL_NAMES, PALETTES, NOTE_COLORS, PEN_SIZES, CHALK_SIZES, ERASER_SIZES, ARROW_WIDTHS,
        EMOJI_DEFAULT, EMOJI_CATEGORIES, THEMES, HELPER_MIN_VERSION} from './config.js';
import * as gesture from './gesture.js';

const TOOLS = [['pen', 'chalk', 'eraser'], ['note', 'emoji', 'arrow'], ['settings']];
let ui, fab, panel, tools, sub, ctxEl, toastEl, fileInput;
let emojiMore = false, emojiCat = 0, advOpen = false;

export function init() {
  ui = $('#ui'); fab = $('#fab'); panel = $('#panel'); tools = $('#tools'); sub = $('#sub'); ctxEl = $('#ctx'); toastEl = $('#toast');
  for (const group of TOOLS) {
    for (const t of group) tools.append(h('button', {'data-tool': t, 'aria-label': TOOL_NAMES[t], title: TOOL_NAMES[t], html: ICONS[t]}));
    if (group !== TOOLS[TOOLS.length - 1]) tools.append(h('span', {class: 'sep'}));
  }
  fab.addEventListener('click', () => { closeCtx(); panel.hidden ? openMenu() : closeMenu(); });
  tools.addEventListener('click', e => {
    const b = e.target.closest('button[data-tool]'); if (!b) return;
    app.S.tool = app.S.tool === b.dataset.tool ? null : b.dataset.tool;
    emojiMore = false;
    refresh();
  });
  // Menülerdeki tıklamalar tahtaya geçmesin
  for (const el of [ui, ctxEl]) el.addEventListener('pointerdown', e => { if (gesture.interceptStale()) e.preventDefault(); e.stopPropagation(); });
  document.addEventListener('keydown', e => {
    if (document.activeElement && document.activeElement.isContentEditable) return;
    // Not: Ctrl+Z bilerek yok. Lively tuşları masaüstüne de iletir; orada Ctrl+Z dosya işlemini geri alır.
    if (e.key === 'Escape') { closeCtx(); closeMenu(); }
  });
  fileInput = h('input', {type: 'file', accept: 'image/gif,image/webp,image/png', hidden: true});
  document.body.append(fileInput);
  fileInput.addEventListener('change', onGifFile);
  app.ui = {refresh, refreshStatus, openCtx, openCtxAt, closeCtx, toast, title, swatchRow, seg, row, textButton, deleteButton,
            emojiPicker, countEmoji, palette, icon: n => ICONS[n], pickFolder};
  app.closeMenu = closeMenu;
  app.closeTransient = () => {
    if (closeCtx()) return true;
    const ae = document.activeElement;
    if (ae && ae.isContentEditable) { ae.blur(); return true; }
    return false;
  };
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
    const lab = h('label', {class: 'sw custom' + (matched ? '' : ' on'), title: 'Özel renk'});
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
  return h('div', {class: 'seg'}, options.map(([v, label]) =>
    h('button', {class: v === current ? 'on' : '', text: label, onclick: () => onPick(v)})));
}
export function textButton(icon, label, fn, cls = '') {
  return h('button', {class: 'txt ' + cls, onclick: fn, html: icon || ''}, h('span', {text: label}));
}
export function deleteButton(fn) { return textButton(ICONS.trash, 'Sil', fn, 'del'); }
const iconBtn = (icon, label, fn) => h('button', {class: 'icon-btn', 'aria-label': label, title: label, html: icon, onclick: fn});
const hint = t => h('div', {class: 'hint', text: t});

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
      wrap.append(h('button', {class: 'more', text: 'Daha fazla ▾', onclick: () => { emojiMore = true; draw(); }}));
    } else {
      wrap.append(h('div', {class: 'cats'}, EMOJI_CATEGORIES.map((c, i) =>
        h('button', {class: 'cat' + (i === emojiCat ? ' on' : ''), text: c.icon, title: c.name, 'aria-label': c.name,
                     onclick: () => { emojiCat = i; draw(); }}))));
      wrap.append(h('div', {class: 'cat-name', text: EMOJI_CATEGORIES[emojiCat].name}));
      wrap.append(h('div', {class: 'scroll'}, grid(EMOJI_CATEGORIES[emojiCat].list)));
      wrap.append(h('button', {class: 'more', text: 'Sık kullanılanlar ▴', onclick: () => { emojiMore = false; draw(); }}));
    }
  };
  draw();
  return wrap;
}

/* ---------------- Ana menü ---------------- */
function openMenu() { panel.hidden = false; emojiMore = false; refresh(); }
export function closeMenu() { panel.hidden = true; }

export function refresh() {
  const S = app.S, t = S.tool;
  for (const b of $$('button[data-tool]', tools)) b.classList.toggle('on', b.dataset.tool === t);
  ui.classList.toggle('right', S.settings.menuSide === 'right');
  document.body.dataset.tool = t || '';
  buildSub();
  // buton simgesi: seçili araç + rengi
  fab.querySelector('.ico').innerHTML = t ? ICONS[t] : ICONS.menu;
  const st = S.settings;
  const c = t === 'pen' ? st.pen.color : t === 'chalk' ? st.chalk.color : t === 'note' ? st.noteColor : t === 'arrow' ? st.arrow.color : null;
  fab.classList.toggle('has-badge', !!c);
  if (c) fab.style.setProperty('--b', c);
  if (t !== 'eraser') $('#ring').style.display = 'none';
}

function buildSub() {
  const S = app.S, st = S.settings, t = S.tool;
  sub.innerHTML = '';
  sub.className = 'sub';
  sub.hidden = !t;
  if (!t) return;
  sub.append(title(TOOL_NAMES[t]));
  const save = () => app.touch(false);
  if (t === 'pen' || t === 'chalk') {
    const cfg = st[t];
    sub.append(swatchRow(palette(t), cfg.color, c => { cfg.color = c; refresh(); save(); }, {custom: true}));
    sub.append(row(sizeRow(t === 'pen' ? PEN_SIZES : CHALK_SIZES, cfg.size, s => { cfg.size = s; refresh(); save(); }, t === 'pen' ? 1.7 : 0.58),
                   iconBtn(ICONS.undo, 'Geri al', () => app.ink.undo())));
  } else if (t === 'eraser') {
    sub.append(row(sizeRow(ERASER_SIZES, st.eraser.size, s => { st.eraser.size = s; refresh(); save(); }, 0.24),
                   iconBtn(ICONS.undo, 'Geri al', () => app.ink.undo())));
    const clr = h('button', {class: 'txt danger', text: 'Tüm çizimleri sil'});
    let armed = 0;
    clr.onclick = () => {
      if (armed) { clearTimeout(armed); armed = 0; app.ink.clearAll(); clr.classList.remove('armed'); clr.textContent = 'Silindi ✓'; return; }
      clr.classList.add('armed'); clr.textContent = 'Emin misin? Tekrar dokun';
      armed = setTimeout(() => { armed = 0; clr.classList.remove('armed'); clr.textContent = 'Tüm çizimleri sil'; }, 3000);
    };
    sub.append(clr, hint('Silgi yalnız kalem ve tebeşir izlerini siler.'));
  } else if (t === 'note') {
    sub.append(swatchRow(NOTE_COLORS, st.noteColor, c => { st.noteColor = c; refresh(); save(); }, {paper: true}),
               hint('Tahtaya dokun, not yapışsın. Başlığa ve içeriğe dokunarak yaz. Basılı tut: renk, boyut, sil.'));
  } else if (t === 'emoji') {
    sub.append(emojiPicker(st.emoji, e => { st.emoji = e; refresh(); save(); }),
               hint('Tahtaya dokun, çıkartma yapışsın. Basılı tut: değiştir, sil.'));
  } else if (t === 'arrow') {
    sub.append(swatchRow(palette('arrow'), st.arrow.color, c => { st.arrow.color = c; refresh(); save(); }, {custom: true}),
               seg(ARROW_WIDTHS.map((w, i) => [String(w), ['İnce', 'Orta', 'Kalın'][i]]), String(st.arrow.width), v => { st.arrow.width = +v; refresh(); save(); }),
               seg([['0', 'Düz'], ['1', 'Kıvrık']], st.arrow.curve ? '1' : '0', v => { st.arrow.curve = v === '1'; refresh(); save(); }),
               hint('Bir nottan, emojiden ya da klasörden başlayıp diğerine sürükle: ok ona yapışır. Oka dokun: renk, yön, sil.'));
  } else if (t === 'settings') buildSettings();
}

/* ---------------- Ayarlar ---------------- */
function buildSettings() {
  const st = app.S.settings;
  sub.classList.add('settings');
  // Arka plan
  sub.append(title('Arka plan'), h('div', {class: 'themes'}, THEMES.map(th =>
    h('button', {class: 'theme t-' + th.id + (st.theme === th.id ? ' on' : ''), onclick: () => setTheme(th.id)},
      h('span', {class: 'swatch'}), h('span', {class: 'name', text: th.name})))));
  // Klasörler
  const folders = app.S.items.filter(i => i.type === 'folder');
  const list = h('div', {class: 'folder-list'}, folders.length ? folders.map(f =>
    h('div', {class: 'frow'},
      h('span', {class: 'fdot', vars: {'--c': f.color}}),
      h('span', {class: 'fname', text: f.name}),
      iconBtn(ICONS.open, 'Aç', () => app.items.openFolder(f)),
      iconBtn(ICONS.trash, 'Kaldır', () => { app.items.remove(f); refresh(); })))
    : [hint('Henüz klasör yok.')]);
  sub.append(title('Klasörlerim'), list, textButton(ICONS.folder, 'Klasör ekle', addFolderFlow, 'wide'));
  // Gelişmiş
  const adv = h('div', {class: 'adv' + (advOpen ? ' open' : '')});
  sub.append(h('button', {class: 'adv-toggle', text: advOpen ? 'Gelişmiş ayarlar ▴' : 'Gelişmiş ayarlar ▾', onclick: () => { advOpen = !advOpen; refresh(); }}), adv);
  if (!advOpen) return;
  // GIF
  const g = st.gif;
  adv.append(title('Hareketli katman (saydam GIF)'));
  adv.append(row(textButton('', g.src ? 'GIF değiştir' : 'GIF seç', pickGif, 'wide'),
                 g.src ? textButton('', 'Kaldır', async () => { await app.bg.setGif(''); app.store.delGif(); refresh(); }) : null));
  if (g.src) {
    const range = h('input', {type: 'range', min: '0.05', max: '1', step: '0.05', value: String(g.opacity), 'aria-label': 'Saydamlık'});
    range.addEventListener('input', () => { g.opacity = +range.value; app.styleGif(); });
    range.addEventListener('change', () => app.touch(false));
    adv.append(row(h('span', {class: 'lbl', text: 'Görünürlük'}), range));
    adv.append(seg([['cover', 'Kapla'], ['contain', 'Sığdır'], ['tile', 'Döşe']], g.fit, v => { g.fit = v; app.styleGif(); app.touch(false); refresh(); }));
  }
  adv.append(hint('Lively\'de duvar kâğıdına sağ tık → Özelleştir → "Hareketli GIF" ile de ekleyebilirsin.'));
  // Ekran
  adv.append(title('Ekranlar'));
  adv.append(seg([['1', 'Tek ekranda hepsini sığdır'], ['0', 'Kırpma, 1:1']], st.fit ? '1' : '0', v => { st.fit = v === '1'; app.layout(); app.touch(false); refresh(); }));
  adv.append(seg([['left', 'Menü solda'], ['right', 'Menü sağda']], st.menuSide, v => { st.menuSide = v; app.touch(false); refresh(); }));
  // Klavye
  adv.append(title('Çift harf düzeltmesi'));
  adv.append(seg([['auto', 'Otomatik'], ['on', 'Açık'], ['off', 'Kapalı']], st.dupFix, v => { st.dupFix = v; app.touch(false); refresh(); }));
  // Yardımcı
  adv.append(title('Yardımcı program'), h('div', {class: 'status', id: 'helper-status'}));
  refreshStatus();
}
export function refreshStatus() {
  const el = $('#helper-status'); if (!el) return;
  const H = app.helper;
  el.className = 'status ' + (H.ok && H.paired ? 'ok' : 'off');
  el.textContent = !H.paired ? 'Eşleşme hatası: helper/install.cmd dosyasını yeniden çalıştır.'
    : H.ok ? `Bağlı (sürüm ${H.version})${H.version < HELPER_MIN_VERSION ? ' — klasörler için güncelle: install.cmd' : ''}${H.lockscreen ? ' · kilit ekranı açık' : ''}`
    : 'Bağlı değil. Klasörler ve kilit ekranı için helper/install.cmd';
}
function setTheme(id) {
  const st = app.S.settings, before = app.bg.theme().light;
  st.theme = id;
  app.bg.apply();
  const after = app.bg.theme().light;
  if (before !== after) {          // açık/koyu zemin değişti: renkler okunur kalsın
    const from = PALETTES[before ? 'light' : 'dark'], to = PALETTES[after ? 'light' : 'dark'];
    for (const k of ['pen', 'chalk', 'arrow']) {
      const i = from[k].indexOf(st[k].color);
      if (i >= 0) st[k].color = to[k][i];
    }
  }
  app.touch(); refresh();
}

/* ---------------- Klasör ve GIF seçme ---------------- */
function needHelper(min = HELPER_MIN_VERSION) {
  const H = app.helper;
  if (!H.paired) { toast('Yardımcı program eşleşmesi bozuk: helper/install.cmd dosyasını yeniden çalıştır.'); return false; }
  if (!H.ok) { toast('Bu özellik için yardımcı program gerekli: helper/install.cmd'); return false; }
  if (H.version < min) { toast('Yardımcı programı güncelle: helper/install.cmd dosyasını yeniden çalıştır.'); return false; }
  return true;
}
export async function pickFolder() {
  if (!needHelper()) return null;
  toast('Klasör seçme penceresi açılıyor…');
  try {
    const r = await app.store.helperApi.pickFolder();
    if (r && r.id) return r;
    if (r && r.error) toast(r.error === 'busy' ? 'Zaten açık bir seçim penceresi var.' : 'Klasör eklenemedi.');
  } catch (_) { toast('Yardımcı programa ulaşılamadı.'); }
  return null;
}
async function addFolderFlow() {
  const r = await pickFolder(); if (!r) return;
  app.items.addFolder(r.id, r.name);
  refresh();
}
async function pickGif() {
  const H = app.helper;
  if (H.ok && H.paired && H.version >= HELPER_MIN_VERSION) {
    toast('Dosya seçme penceresi açılıyor…');
    try {
      const r = await app.store.helperApi.pickMedia();
      if (r && r.id) { await app.bg.setGif('helper:' + r.id); refresh(); return; }
      if (r && r.error === 'size') toast('Dosya çok büyük (en fazla 15 MB).');
      else if (r && r.error === 'type') toast('Yalnız GIF, WebP ya da PNG.');
      return;
    } catch (_) { /* tarayıcı seçicisine düş */ }
  }
  fileInput.value = ''; fileInput.click();
}
async function onGifFile() {
  const f = fileInput.files && fileInput.files[0]; if (!f) return;
  if (f.size > 15 * 1024 * 1024) { toast('Dosya çok büyük (en fazla 15 MB).'); return; }
  const head = new Uint8Array(await f.slice(0, 12).arrayBuffer());
  const isGif = head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46;
  const isPng = head[0] === 0x89 && head[1] === 0x50;
  const isWebp = head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50;
  if (!isGif && !isPng && !isWebp) { toast('Yalnız GIF, WebP ya da PNG.'); return; }
  await app.store.putGif(f);
  await app.bg.setGif('idb');
  refresh();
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
  ctxEl.style.transform = `translate(${Math.round(x)}px,${Math.round(y)}px)`;
}
export function closeCtx() {
  if (ctxEl.hidden) return false;
  ctxEl.hidden = true; ctxEl.innerHTML = '';
  return true;
}

/* ---------------- Bildirim ---------------- */
let toastT = 0;
export function toast(msg) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  toastEl.classList.remove('show'); void toastEl.offsetWidth; toastEl.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => { toastEl.hidden = true; }, 3600);
}
