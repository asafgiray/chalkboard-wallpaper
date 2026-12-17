// Tahta durumu: varsayılanlar, eski sürümden taşıma ve yüklenen verinin temizlenmesi.
// Yüklenen her değer (tarayıcı deposu ya da disk yedeği) burada doğrulanır;
// bozuk ya da kötü niyetli bir yedek sayfaya kod/stil sızdıramaz.
import {PALETTES, NOTE_COLORS, FOLDER_COLORS, PEN_SIZES, CHALK_SIZES, ERASER_SIZES, ARROW_WIDTHS,
        THEMES, LIMITS, ALL_EMOJIS, EMOJI_DEFAULT} from './config.js';
import {num, str, color, oneOf, uid} from './util.js';

const THEME_IDS = THEMES.map(t => t.id);
const SIZE_KEYS = ['s', 'm', 'l'];

export function defaultSettings() {
  return {
    pen:   {color: PALETTES.dark.pen[0],   size: PEN_SIZES[1]},
    chalk: {color: PALETTES.dark.chalk[0], size: CHALK_SIZES[1]},
    eraser:{size: ERASER_SIZES[1]},
    noteColor: NOTE_COLORS[0],
    emoji: EMOJI_DEFAULT[0],
    emojiUse: {},
    arrow: {color: PALETTES.dark.arrow[0], width: ARROW_WIDTHS[1], curve: false},
    theme: 'chalk-black',
    gif: {src: '', opacity: 0.6, fit: 'cover'},
    fit: true,               // tek ekrana inince tüm tahtayı sığdır
    menuSide: 'left',
    dupFix: 'auto'           // çift gelen tuş düzeltmesi: auto | on | off
  };
}

export function newState(w, h, R) {
  return {v: 2, updated: 0, zTop: 1, world: {w, h, R}, settings: defaultSettings(), items: [], arrows: []};
}

function cleanSettings(st) {
  const d = defaultSettings();
  if (!st || typeof st !== 'object') return d;
  const s = d;
  if (st.pen)   s.pen   = {color: color(st.pen.color, d.pen.color),     size: num(st.pen.size, d.pen.size, 0.5, 40)};
  if (st.chalk) s.chalk = {color: color(st.chalk.color, d.chalk.color), size: num(st.chalk.size, d.chalk.size, 1, 80)};
  if (st.eraser) s.eraser = {size: num(st.eraser.size, d.eraser.size, 4, 200)};
  s.noteColor = color(st.noteColor, d.noteColor);
  s.emoji = ALL_EMOJIS.has(st.emoji) ? st.emoji : d.emoji;
  if (st.emojiUse && typeof st.emojiUse === 'object') {
    for (const [e, n] of Object.entries(st.emojiUse).slice(0, 300)) if (ALL_EMOJIS.has(e)) s.emojiUse[e] = num(n, 0, 0, 1e6);
  }
  if (st.arrow) s.arrow = {color: color(st.arrow.color, d.arrow.color), width: num(st.arrow.width, d.arrow.width, 1, 12), curve: !!st.arrow.curve};
  s.theme = oneOf(st.theme, THEME_IDS, d.theme);
  if (st.gif) s.gif = {
    src: /^(lively:media\/[^\\:*?"<>|]{1,200}|helper:[a-f0-9]{16}|idb)$/.test(st.gif.src || '') && !/\.\./.test(st.gif.src) ? st.gif.src : '',
    opacity: num(st.gif.opacity, d.gif.opacity, 0.05, 1),
    fit: oneOf(st.gif.fit, ['cover', 'contain', 'tile'], d.gif.fit)
  };
  s.fit = st.fit !== false;
  s.menuSide = oneOf(st.menuSide, ['left', 'right'], 'left');
  s.dupFix = oneOf(st.dupFix, ['auto', 'on', 'off'], 'auto');
  return s;
}

function cleanItem(it, W, H) {
  if (!it || typeof it !== 'object') return null;
  const base = {
    id: /^[a-z0-9]{6,32}$/i.test(it.id || '') ? it.id : uid(),
    type: it.type,
    x: num(it.x, 100, -2000, W + 2000), y: num(it.y, 100, -2000, H + 2000),
    z: num(it.z, 1, 0, 1e7) | 0, rot: num(it.rot, 0, -30, 30),
    size: oneOf(it.size, SIZE_KEYS, 'm')
  };
  if (it.welcome === true) base.welcome = true;
  if (it.type === 'note') return {...base, color: color(it.color, NOTE_COLORS[0]),
    title: str(it.title, LIMITS.titleLen), text: str(it.text, LIMITS.textLen)};
  if (it.type === 'sticker') return ALL_EMOJIS.has(it.e) ? {...base, e: it.e} : null;
  if (it.type === 'folder') return {...base, color: color(it.color, FOLDER_COLORS[0]),
    name: str(it.name, LIMITS.nameLen, 'Klasör'), fid: /^[a-f0-9]{16}$/.test(it.fid || '') ? it.fid : ''};
  return null;
}

function cleanEnd(e, ids, W, H) {
  if (!e || typeof e !== 'object') return null;
  if (typeof e.item === 'string') return ids.has(e.item) ? {item: e.item} : null;
  if (typeof e.x === 'number' && typeof e.y === 'number') return {x: num(e.x, 0, -2000, W + 2000), y: num(e.y, 0, -2000, H + 2000)};
  return null;
}

// Eski sürüm (v1): konumlar ekranın oranı, mürekkep cihaz pikseli
function migrateV1(m) {
  const k = Math.max(1, window.devicePixelRatio || 1);
  const W = Math.round((m.inkW || innerWidth * k) / k), H = Math.round((m.inkH || innerHeight * k) / k);
  const items = [];
  for (const n of (m.notes || [])) items.push({...n, type: 'note', x: (n.x || 0) * W, y: (n.y || 0) * H, title: ''});
  for (const s of (m.stickers || [])) {
    const px = ({s: 46, m: 70, l: 106}[s.size] || 70) * 1.64;
    items.push({...s, type: 'sticker', x: (s.x || 0) * W - px / 2, y: (s.y || 0) * H - px / 2});
  }
  return {v: 2, updated: m.updated || 0, zTop: m.zTop || 1, world: {w: W, h: H, R: k}, settings: m.settings || {}, items, arrows: []};
}

export function sanitize(raw, fallbackW, fallbackH, fallbackR) {
  if (!raw || typeof raw !== 'object') return null;
  let m = raw;
  if (!m.v || m.v < 2 || Array.isArray(m.notes)) m = migrateV1(m);
  const wd = m.world || {};
  const W = num(wd.w, fallbackW, 200, 20000) | 0, H = num(wd.h, fallbackH, 200, 20000) | 0;
  const R = num(wd.R, fallbackR, 0.25, 4);
  const items = [];
  for (const it of (Array.isArray(m.items) ? m.items : []).slice(0, LIMITS.items)) {
    const c = cleanItem(it, W, H); if (c) items.push(c);
  }
  const ids = new Set(items.map(i => i.id));
  const arrows = [];
  for (const a of (Array.isArray(m.arrows) ? m.arrows : []).slice(0, LIMITS.arrows)) {
    if (!a) continue;
    const A = cleanEnd(a.a, ids, W, H), B = cleanEnd(a.b, ids, W, H);
    if (!A || !B) continue;
    arrows.push({id: /^[a-z0-9]{6,32}$/i.test(a.id || '') ? a.id : uid(), a: A, b: B,
      color: color(a.color, '#f5f2ea'), width: num(a.width, 3.5, 1, 12), curve: !!a.curve});
  }
  return {
    v: 2, updated: num(m.updated, 0, 0, 1e15), zTop: num(m.zTop, items.length + 1, 1, 1e7) | 0,
    world: {w: W, h: H, R}, settings: cleanSettings(m.settings), items, arrows
  };
}

export function serialize(S) {
  return {v: 2, updated: S.updated, zTop: S.zTop, world: S.world, settings: S.settings, items: S.items, arrows: S.arrows};
}
