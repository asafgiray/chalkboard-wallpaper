// Veri modeli: varsayılanlar, eski sürümlerden taşıma ve yüklenen her verinin temizlenmesi.
//
// Sürüm 4:
//   Dizin  (index):  {v:4, updated, active, boards:[{id, name, updated}], settings}   — genel ayarlar burada
//   Tahta  (board):  {v:4, id, name, updated, zTop, world:{w,h,R}, theme, items, arrows} + ayrı mürekkep PNG'si
// Çalışırken app.S = etkin tahta; app.S.settings = genel ayarlar (dizindeki nesnenin kendisi).
//
// Yüklenen her değer (tarayıcı deposu, disk yedeği, yedek dosyası) burada doğrulanır;
// bozuk ya da kötü niyetli bir yedek sayfaya kod/stil sızdıramaz.
import {PALETTES, NOTE_COLORS, FOLDER_COLORS, PEN_SIZES, CHALK_SIZES, ERASER_SIZES, ARROW_WIDTHS, MARKER_SIZES,
        SHAPE_PEN_SIZES, IDLE_OPTIONS, THEMES, LIMITS, ALL_EMOJIS, EMOJI_DEFAULT} from './config.js';
import {num, str, color, oneOf, uid, pngSize, pngSafe} from './util.js';
import {clean as cleanRich, isPlain} from './rich.js';

const THEME_IDS = THEMES.map(t => t.id);
const SIZE_KEYS = ['s', 'm', 'l'];
export const isBoardId = id => typeof id === 'string' && /^[a-z0-9]{8,32}$/.test(id);
export const newBoardId = () => uid();          // 16 küçük onaltılık karakter

/* ---------------- Genel ayarlar ---------------- */
export function defaultSettings() {
  return {
    pen:   {color: PALETTES.dark.pen[0],   size: PEN_SIZES[1]},
    chalk: {color: PALETTES.dark.chalk[0], size: CHALK_SIZES[1]},
    marker:{color: PALETTES.dark.marker[0], size: MARKER_SIZES[1]},
    eraser:{size: ERASER_SIZES[1]},
    shape: {kind: 'rect', style: 'chalk', color: PALETTES.dark.chalk[0], size: SHAPE_PEN_SIZES[1]},
    noteColor: NOTE_COLORS[0],
    noteKind: 'text',
    emoji: EMOJI_DEFAULT[0],
    emojiUse: {},
    arrow: {color: PALETTES.dark.arrow[0], width: ARROW_WIDTHS[1], curve: false},
    gif: {src: '', opacity: 0.6, fit: 'cover'},
    fit: true,               // tek ekrana inince tüm tahtayı sığdır
    menuSide: 'left',
    dupFix: 'auto',          // çift gelen tuş düzeltmesi: auto | on | off
    lang: 'auto',            // auto | tr | en
    idle: 45,                // araç bu kadar saniye kullanılmazsa bırakılır (0: kapalı)
    autoBackup: true,        // haftalık otomatik yedek (yardımcı program)
    focus: false,            // odak modu: tahtadaki her şey gizli
    tour: false,             // ilk açılış rehberi görüldü mü
    tips: {seen: {}}         // özellik ipuçları: hangileri gösterildi, kapalı mı (off)
  };
}

export function cleanSettings(st) {
  const d = defaultSettings();
  if (!st || typeof st !== 'object') return d;
  const s = d;
  if (st.pen)   s.pen   = {color: color(st.pen.color, d.pen.color),     size: num(st.pen.size, d.pen.size, 0.5, 40)};
  if (st.chalk) s.chalk = {color: color(st.chalk.color, d.chalk.color), size: num(st.chalk.size, d.chalk.size, 1, 80)};
  if (st.marker) s.marker = {color: color(st.marker.color, d.marker.color), size: num(st.marker.size, d.marker.size, 4, 80)};
  if (st.eraser) s.eraser = {size: num(st.eraser.size, d.eraser.size, 4, 200)};
  if (st.shape) s.shape = {kind: oneOf(st.shape.kind, ['rect', 'ellipse', 'line'], 'rect'), style: oneOf(st.shape.style, ['pen', 'chalk'], 'chalk'),
                           color: color(st.shape.color, d.shape.color), size: num(st.shape.size, d.shape.size, 1, 60)};
  s.noteColor = color(st.noteColor, d.noteColor);
  s.noteKind = oneOf(st.noteKind, ['text', 'list'], 'text');
  s.emoji = ALL_EMOJIS.has(st.emoji) ? st.emoji : d.emoji;
  if (st.emojiUse && typeof st.emojiUse === 'object') {
    for (const [e, n] of Object.entries(st.emojiUse).slice(0, 300)) if (ALL_EMOJIS.has(e)) s.emojiUse[e] = num(n, 0, 0, 1e6);
  }
  if (st.arrow) s.arrow = {color: color(st.arrow.color, d.arrow.color), width: num(st.arrow.width, d.arrow.width, 1, 12), curve: !!st.arrow.curve};
  if (st.gif) s.gif = {
    src: /^(lively:media\/[^\\:*?"<>|]{1,200}|helper:[a-f0-9]{16}|idb)$/.test(st.gif.src || '') && !/\.\./.test(st.gif.src) ? st.gif.src : '',
    opacity: num(st.gif.opacity, d.gif.opacity, 0.05, 1),
    fit: oneOf(st.gif.fit, ['cover', 'contain', 'tile'], d.gif.fit)
  };
  s.fit = st.fit !== false;
  s.menuSide = oneOf(st.menuSide, ['left', 'right'], 'left');
  s.dupFix = oneOf(st.dupFix, ['auto', 'on', 'off'], 'auto');
  s.lang = oneOf(st.lang, ['auto', 'tr', 'en'], 'auto');
  s.idle = oneOf(st.idle, IDLE_OPTIONS, 45);
  s.autoBackup = st.autoBackup !== false;
  s.focus = st.focus === true;
  s.tour = st.tour === true;
  if (st.tips && typeof st.tips === 'object') {
    if (st.tips.off === true) s.tips.off = true;
    if (st.tips.seen && typeof st.tips.seen === 'object') for (const k of Object.keys(st.tips.seen).slice(0, 60)) if (/^[a-z]{2,12}$/.test(k) && st.tips.seen[k] === true) s.tips.seen[k] = true;
  }
  return s;
}

/* ---------------- Tahta ---------------- */
export function newBoard(w, h, R, name, id = newBoardId()) {
  return {v: 4, id, name: str(name, LIMITS.boardName, 'Tahta'), updated: 0, zTop: 1, world: {w, h, R}, theme: 'chalk-black', items: [], arrows: []};
}

function cleanList(list) {
  const out = [];
  for (const r of (Array.isArray(list) ? list : []).slice(0, LIMITS.listItems)) {
    if (!r || typeof r !== 'object') continue;
    out.push({t: str(r.t, LIMITS.listText).replace(/\n/g, ' '), d: r.d === true});
  }
  return out;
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
  if (it.locked === true) base.locked = true;
  if (it.type === 'note') {
    const n = {...base, color: color(it.color, NOTE_COLORS[0]), title: str(it.title, LIMITS.titleLen), text: str(it.text, LIMITS.textLen)};
    if (it.kind === 'list') { n.kind = 'list'; n.list = cleanList(it.list); if (!n.list.length) n.list.push({t: '', d: false}); }
    else if (it.rich) { const r = cleanRich(it.rich, LIMITS.textLen); if (r && !isPlain(r)) n.rich = r; }
    if (it.fs === 's' || it.fs === 'l') n.fs = it.fs;
    // elle boyutlandırılmış not (kenarlardan/köşelerden)
    if (Number.isFinite(it.nw)) n.nw = num(it.nw, 210, 120, 1600) | 0;
    if (Number.isFinite(it.nh)) n.nh = num(it.nh, 210, 90, 1600) | 0;
    return n;
  }
  const hex16 = v => (typeof v === 'string' && /^[a-f0-9]{16}$/.test(v) ? v : '');
  const ci = num(it.ci, 0, 0, 5) | 0;
  if (it.type === 'group' || it.type === 'desk') {
    const g = {...base, rot: 0, z: num(it.z, 0, 0, 1e7) | 0, w: num(it.w, 480, 120, 20000) | 0, title: str(it.title, 60)};
    if (it.type === 'group') g.h = num(it.h, 340, 80, 20000) | 0;
    if (ci) g.ci = ci;
    if (it.dash === true) g.dash = true;
    if (it.type === 'desk') {
      if (it.isz === 's' || it.isz === 'l') g.isz = it.isz;
      if (['paper', 'kraft', 'windows'].includes(it.dfs)) g.dfs = it.dfs;
      if (it.sort === 'name' || it.sort === 'date') g.sort = it.sort;
      if (Number.isFinite(it.dh)) g.dh = num(it.dh, 300, 80, 20000) | 0;
    }
    if (it.folded === true) {
      g.folded = true;
      if (it.type === 'group') g.members = (Array.isArray(it.members) ? it.members : []).filter(x => typeof x === 'string' && /^[a-z0-9]{6,32}$/i.test(x)).slice(0, LIMITS.items);
    }
    return g;
  }
  if (it.type === 'shortcut') return {...base, lid: hex16(it.lid), name: str(it.name, LIMITS.nameLen, 'Kısayol'),
    kind: oneOf(it.kind, ['folder', 'link', 'url', 'app', 'file'], 'file'), ext: str(it.ext, 8).toLowerCase().replace(/[^a-z0-9]/g, '')};
  if (it.type === 'image') {
    const src = hex16(it.src); if (!src) return null;
    const im = {...base, src, ar: num(it.ar, 0.75, 0.2, 5)};
    if (it.fr === 'tape' || it.fr === 'none') im.fr = it.fr;
    return im;
  }
  if (it.type === 'clock') {
    const c = {...base}; if (it.h12 === true) c.h12 = true; if (it.noDate === true) c.noDate = true;
    if (ci) c.ci = ci; if (it.font === 'plain') c.font = 'plain';
    return c;
  }
  if (it.type === 'calendar') { const c = {...base}; const hc = num(it.hc, 0, 0, 5) | 0; if (hc) c.hc = hc;
    if (it.cs === 'month' || it.cs === 'chalk' || it.cs === 'week') c.cs = it.cs;
    if (ci) c.ci = ci;
    return c; }
  if (it.type === 'sticker') return ALL_EMOJIS.has(it.e) ? {...base, e: it.e} : null;
  if (it.type === 'folder') {
    const f = {...base, color: color(it.color, FOLDER_COLORS[0]), name: str(it.name, LIMITS.nameLen, 'Klasör'), fid: /^[a-f0-9]{16}$/.test(it.fid || '') ? it.fid : ''};
    if (it.st === 'chalk' || it.st === 'kraft') f.st = it.st;
    return f;
  }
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

// Herhangi bir sürümün tahta verisi -> temiz v4 tahtası (settings v2/v1'den geliyorsa tema oradan alınır)
export function sanitizeBoard(raw, fallbackW, fallbackH, fallbackR) {
  if (!raw || typeof raw !== 'object') return null;
  let m = raw;
  if (!m.v || m.v < 2 || Array.isArray(m.notes)) m = {...migrateV1(m), id: raw.id};
  const wd = m.world || {};
  const W = num(wd.w, fallbackW, 200, 20000) | 0, H = num(wd.h, fallbackH, 200, 20000) | 0;
  const R = num(wd.R, fallbackR, 0.25, 4);
  const items = [];
  for (const it of (Array.isArray(m.items) ? m.items : []).slice(0, LIMITS.items)) {
    const c = cleanItem(it, W, H); if (c) items.push(c);
  }
  const ids = new Set(items.map(i => i.id));
  for (const g of items) if (g.members) g.members = g.members.filter(x => ids.has(x) && x !== g.id);
  const arrows = [];
  for (const a of (Array.isArray(m.arrows) ? m.arrows : []).slice(0, LIMITS.arrows)) {
    if (!a) continue;
    const A = cleanEnd(a.a, ids, W, H), B = cleanEnd(a.b, ids, W, H);
    if (!A || !B) continue;
    arrows.push({id: /^[a-z0-9]{6,32}$/i.test(a.id || '') ? a.id : uid(), a: A, b: B,
      color: color(a.color, '#f5f2ea'), width: num(a.width, 3.5, 1, 12), curve: !!a.curve});
  }
  const theme = m.theme || (m.settings && m.settings.theme);
  return {
    v: 4, id: isBoardId(m.id) ? m.id : newBoardId(), name: str(m.name, LIMITS.boardName).trim(),
    updated: num(m.updated, 0, 0, 1e15), zTop: num(m.zTop, items.length + 1, 1, 1e7) | 0,
    world: {w: W, h: H, R}, theme: oneOf(theme, THEME_IDS, 'chalk-black'), items, arrows
  };
}

export function serializeBoard(S) {
  return {v: 4, id: S.id, name: S.name, updated: S.updated, zTop: S.zTop, world: S.world, theme: S.theme, items: S.items, arrows: S.arrows};
}

/* ---------------- Dizin ---------------- */
export function sanitizeIndex(raw) {
  if (!raw || typeof raw !== 'object' || raw.v !== 4) return null;
  const boards = [], seen = new Set();
  for (const b of (Array.isArray(raw.boards) ? raw.boards : []).slice(0, LIMITS.boards)) {
    if (!b || !isBoardId(b.id) || seen.has(b.id)) continue;
    seen.add(b.id);
    boards.push({id: b.id, name: str(b.name, LIMITS.boardName).trim(), updated: num(b.updated, 0, 0, 1e15)});
  }
  if (!boards.length) return null;
  return {v: 4, updated: num(raw.updated, 0, 0, 1e15), active: seen.has(raw.active) ? raw.active : boards[0].id,
          boards, settings: cleanSettings(raw.settings)};
}
export function serializeIndex(ix) {
  return {v: 4, updated: ix.updated, active: ix.active, boards: ix.boards.map(b => ({id: b.id, name: b.name, updated: b.updated})), settings: ix.settings};
}

/* ---------------- Yedek dosyası ---------------- */
// {format:"chalkboard-backup", version:1, created, index:{...}, boards:[{id, state:{...}, ink:"<base64 png>"}]}
export function parseBackup(text) {
  let j;
  try { j = JSON.parse(text); } catch (_) { return {error: 'json'}; }
  if (!j || j.format !== 'chalkboard-backup' || typeof j.version !== 'number' || j.version > 1) return {error: 'format'};
  const index = sanitizeIndex(j.index);
  if (!index) return {error: 'format'};
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const byId = new Map();
  for (const b of (Array.isArray(j.boards) ? j.boards : []).slice(0, LIMITS.boards)) {
    if (!b || !isBoardId(b.id) || !index.boards.some(x => x.id === b.id) || byId.has(b.id)) continue;
    const st = sanitizeBoard({...(b.state || {}), id: b.id}, innerWidth, innerHeight, dpr);
    if (!st) continue;
    const ink = typeof b.ink === 'string' && /^[A-Za-z0-9+/=]+$/.test(b.ink.slice(0, 64)) ? b.ink : '';
    byId.set(b.id, {state: st, ink});
  }
  index.boards = index.boards.filter(b => byId.has(b.id));
  if (!index.boards.length) return {error: 'empty'};
  if (!byId.has(index.active)) index.active = index.boards[0].id;
  for (const b of index.boards) { const s = byId.get(b.id).state; s.name = b.name || s.name; }
  // Resimler (4.2+): {id: base64}. Yalnız tahtalarda kullanılanlar alınır.
  const used = new Set();
  for (const {state} of byId.values()) for (const it of state.items) if (it.type === 'image') used.add(it.src);
  const images = {};
  if (j.images && typeof j.images === 'object') for (const [id, b64] of Object.entries(j.images).slice(0, 2000)) {
    if (used.has(id) && /^[a-f0-9]{16}$/.test(id) && typeof b64 === 'string') images[id] = b64;
  }
  return {index, boards: byId, images, created: typeof j.created === 'string' ? j.created.slice(0, 40) : ''};
}
// base64 PNG -> Blob (yalnız gerçek PNG başlığıyla)
export function pngFromBase64(b64) {
  if (!b64) return null;
  try {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    if (!pngSafe(pngSize(u8))) return null;              // PNG değil ya da açılınca dev boyutta (bomba)
    return new Blob([u8], {type: 'image/png'});
  } catch (_) { return null; }
}
