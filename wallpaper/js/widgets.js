// Yeni tahta öğeleri: tebeşir çerçeve (grup), canlı masaüstü alanı, dosya/uygulama kısayolu,
// resim, tebeşir dijital saat, günlük koparılan takvim yaprağı.
// items.js öğeleri yerleştirir, taşır ve kaydeder; burada yalnız bu türlerin görünümü ve kendilerine
// özgü davranışları vardır.
import {app} from './app.js';
import {h, canvas, mulberry32, clamp, dragScroll} from './util.js';
import {ICONS, PALETTES, DRAG_SLOP_PX, LONG_PRESS_MS, HELPER} from './config.js';
import * as gesture from './gesture.js';
import {T, getLang} from './i18n.js';
import {authHeaders} from './storage.js';
import {folderSVG} from './folders.js';

export const FRAME_TYPES = new Set(['group', 'desk']);
export const IMAGE_W = {s: 220, m: 320, l: 460};
export const CLOCK_W = {s: 210, m: 290, l: 400};
export const CAL_W = {s: 130, m: 170, l: 230};
export const ICON_W = {s: 64, m: 88, l: 116};
const HEAD = 44;                       // çerçeve başlık şeridi
// Masaüstü alanı ızgarası (simge boyutuna göre): hücre genişliği, yüksekliği, simge
const CELLS = {s: {w: 80, h: 84, i: 36}, m: {w: 96, h: 100, i: 48}, l: {w: 118, h: 124, i: 64}};
const cell = it => CELLS[it.isz] || CELLS.m;
export const CAL_COLORS = ['#c4312d', '#2f6fd0', '#2e8b57', '#3a3a3a', '#e07a1f', '#8e44ad'];

export function init() {
  app.widgets = {render, bindFrame, tap, menu, themeChanged, frameRect, membersOf, deskSize, startDesk, imageURL, refreshDesk,
                 clockText, calendarParts, hasDesk: () => !!(app.S && app.S.items.some(i => i.type === 'desk'))};
  tick();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { tick(); pollDesk(true); } });
}

/* ---------------- Tebeşir çizgisi (çerçeveler için) ---------------- */
const stampCache = new Map();
function stamps(color, size, k) {
  const key = color + '|' + size + '|' + k;
  if (stampCache.has(key)) return stampCache.get(key);
  if (stampCache.size > 20) stampCache.clear();
  const px = Math.max(3, Math.ceil(size * k)), r = px / 2, rnd = mulberry32(px * 977 + color.length), out = [];
  for (let v = 0; v < 4; v++) {
    const c = canvas(px, px), x = c.getContext('2d'), im = x.createImageData(px, px), d = im.data;
    for (let yy = 0; yy < px; yy++) for (let xx = 0; xx < px; xx++) {
      const dist = Math.hypot(xx + 0.5 - r, yy + 0.5 - r) / r, g = rnd();
      if (dist > 0.92 || g < 0.36) continue;
      d[(yy * px + xx) * 4 + 3] = (0.35 + g * 0.65) * (1 - Math.pow(dist, 6) * 0.6) * 255;
    }
    x.putImageData(im, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, px, px);
    out.push(c);
  }
  stampCache.set(key, out);
  return out;
}
function chalkLine(x, pts, color, size, k, rnd, dash = false) {
  const st = stamps(color, size, k), step = Math.max(0.8, size * 0.24);
  let acc = 0, run = 0;
  for (let i = 1; i < pts.length; i++) {
    const A = pts[i - 1], B = pts[i], dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
    let t = step - acc;
    while (t <= d) {
      run += step;
      if (dash && run % 30 > 17) { t += step; continue; }          // kesikli çizgi: 17 çizgi, 13 boşluk
      x.globalAlpha = 0.55 + rnd() * 0.4;
      const j = size * 0.08;
      x.drawImage(st[(rnd() * 4) | 0], A.x + dx * t / d - size / 2 + (rnd() - 0.5) * j, A.y + dy * t / d - size / 2 + (rnd() - 0.5) * j, size, size);
      t += step;
    }
    acc = d - (t - step);
  }
  x.globalAlpha = 1;
}
// Yuvarlak köşeli dikdörtgen, üst kenarında başlık için boşluk (gap: [x0, x1])
function framePoints(w, h, top, gap) {
  const r = Math.min(18, (h - top) / 2.5, w / 4), x0 = 6, x1 = w - 6, y0 = top, y1 = h - 6, pts = [];
  const arc = (cx, cy, a0, a1) => { for (let i = 0; i <= 8; i++) { const a = a0 + (a1 - a0) * i / 8; pts.push({x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r}); } };
  pts.push({x: Math.min(x1 - r, gap[1]), y: y0});
  arc(x1 - r, y0 + r, -Math.PI / 2, 0);
  arc(x1 - r, y1 - r, 0, Math.PI / 2);
  arc(x0 + r, y1 - r, Math.PI / 2, Math.PI);
  arc(x0 + r, y0 + r, Math.PI, Math.PI * 1.5);
  pts.push({x: Math.max(x0 + r, gap[0]), y: y0});
  // hafif el titremesi
  const rnd = mulberry32(w * 31 + h);
  return pts.map(p => ({x: p.x + (rnd() - 0.5) * 1.2, y: p.y + (rnd() - 0.5) * 1.2}));
}
const frameCache = new Map();
function frameURL(w, h, color, gapW, seed, dash) {
  const k = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const key = [w | 0, h | 0, color, gapW | 0, k, dash ? 1 : 0].join('|');
  if (frameCache.has(key)) return frameCache.get(key);
  const c = canvas(Math.round(w * k), Math.round(h * k)), x = c.getContext('2d');
  x.scale(k, k);
  chalkLine(x, framePoints(w, h, HEAD / 2, [14, 14 + gapW]), color, 5, k, mulberry32(seed), dash);
  const url = c.toDataURL('image/png');
  c.width = c.height = 0;
  if (frameCache.size > 40) frameCache.delete(frameCache.keys().next().value);
  frameCache.set(key, url);
  return url;
}
const chalkColor = it => { const pal = PALETTES[app.bg.theme().light ? 'light' : 'dark'].chalk; return pal[clamp(it.ci | 0, 0, pal.length - 1)]; };
const seedOf = id => [...String(id)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);

/* ---------------- Çerçeve (grup) ve masaüstü alanı ---------------- */
export function deskSize(it) {
  const c = cell(it), cols = Math.max(1, Math.floor((it.w - 40) / c.w)), n = Math.max(1, desk.items.length);
  const auto = HEAD + 8 + Math.ceil(n / cols) * c.h + 12;
  // dh: elle verilen yükseklik; içerik sığmazsa alan kendi içinde kayar
  // Alan hiçbir zaman ekranın altından taşmaz: taşarsa kenarlar görünmez, boyutlandırılamaz, kaydırılamaz
  const minH = HEAD + 8 + c.h + 12, room = Math.max(minH, ((app.S && app.S.world.h) || 900) - it.y - 16);
  return {cols, h: it.folded ? HEAD + 8 : Math.min(room, it.dh ? Math.max(minH, it.dh) : auto), auto};
}
export function frameRect(it) {
  if (it.type === 'desk') return {x: it.x, y: it.y, w: it.w, h: deskSize(it).h};
  return {x: it.x, y: it.y, w: it.w, h: it.folded ? HEAD + 8 : it.h};
}
// Çerçeveyle birlikte taşınacak öğeler: katlıysa kayıtlı üyeler, değilse merkezi çerçevenin içinde olanlar
export function membersOf(g) {
  const S = app.S;
  if (g.folded && Array.isArray(g.members)) { const ids = new Set(g.members); return S.items.filter(i => ids.has(i.id)); }
  const r = frameRect(g), inR = (x, y) => x >= r.x && x <= r.x + r.w && y >= r.y + HEAD / 2 && y <= r.y + r.h;
  return S.items.filter(it => {
    // Çerçeveye yalnız "eşyalar" girer (not, klasör, kısayol, resim...); emoji çıkartmaları ve çizimler girmez
    if (it === g || it.locked || it.type === 'sticker' || app.items.hidden(it.id)) return false;
    const b = app.items.box(it);
    if (FRAME_TYPES.has(it.type)) return inR(b.x, b.y) && inR(b.x + b.w, b.y + b.h);
    return inR(b.x + b.w / 2, b.y + b.h / 2);
  });
}
function titleText(it) { return it.title || (it.type === 'desk' ? T('Masaüstü') : T('Grup')); }
function renderFrame(it) {
  const r = frameRect(it);
  const head = h('div', {class: 'g-head'});
  if (it.type === 'desk') head.append(h('span', {class: 'g-ic', html: ICONS.desktop}));
  const title = h('span', {class: 'g-title', spellcheck: 'false', text: titleText(it)});
  head.append(title);
  if (it.folded) {
    const n = it.type === 'desk' ? desk.items.length : (it.members || []).length;
    head.append(h('span', {class: 'g-count', text: String(n)}));
  }
  head.append(h('button', {class: 'g-fold', title: it.folded ? T('Aç') : T('Katla'), 'aria-label': it.folded ? T('Aç') : T('Katla'), html: it.folded ? ICONS.unfold : ICONS.fold}));
  const img = h('img', {class: 'g-frame', alt: '', draggable: 'false'});
  const body = h('div', {class: 'body', style: {width: r.w + 'px', height: r.h + 'px'}}, img, head);
  if (it.type === 'desk' && !it.folded) { const g = deskGrid(it); body.append(g, deskBar(g), deskNav(g)); }
  if (!it.folded) body.append(h('div', {class: 'g-grip', title: T('Boyutlandır')}),
    ...['n', 's', 'e', 'w', 'ne', 'nw', 'sw'].map(d => h('div', {class: 'rz rz-' + d, 'data-rz': d, 'aria-hidden': 'true'})));
  const el = h('div', {class: 'item frame ' + it.type + (it.folded ? ' folded' : '')}, body);
  // Başlık genişliği ölçülünce çerçeve çizilir (başlığın arkasında çizgi boşluğu kalır)
  requestAnimationFrame(() => paintFrame(el, it));
  return el;
}
function paintFrame(el, it) {
  const img = el.querySelector('.g-frame'), head = el.querySelector('.g-head'); if (!img || !head) return;
  const r = frameRect(it);
  img.src = frameURL(r.w, r.h, chalkColor(it), head.offsetWidth + 12, seedOf(it.id), !!it.dash);
  img.style.width = r.w + 'px'; img.style.height = r.h + 'px';
}
export function themeChanged() {
  if (!app.S) return;
  for (const it of app.S.items) {
    if (FRAME_TYPES.has(it.type) && it.type === 'group') { const el = app.items.el(it.id); if (el) paintFrame(el, it); }
    // zemine göre renk alanlar yeniden çizilir (masaüstü alanının tebeşir klasörleri, saat, tebeşir klasör)
    else if (it.type === 'desk' || it.type === 'clock' || (it.type === 'folder' && it.st === 'chalk')) app.items.rerender(it);
  }
}

// Başlık şeridinden taşıma (içindekiler ve içindeki çizimler birlikte), sağ alttan boyutlandırma, katlama
export function bindFrame(el, it) {
  const head = el.querySelector('.g-head'), grip = el.querySelector('.g-grip'), fold = el.querySelector('.g-fold');
  head.addEventListener('contextmenu', e => { e.preventDefault(); app.items.openCtx(el, it); });
  head.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    if (e.target.closest('[contenteditable="true"],[contenteditable="plaintext-only"]')) return;
    e.preventDefault(); e.stopPropagation();
    if (gesture.interceptStale()) return;
    app.activity && app.activity();
    const hadCtx = app.ui.closeCtx();
    const onFold = !!e.target.closest('.g-fold');
    try { head.setPointerCapture(e.pointerId); } catch (_) {}
    const sx = e.clientX, sy = e.clientY, s = app.view.s, ox = it.x, oy = it.y;
    let moved = false, long = false, done = false, before = null, members = [], start = [], lifted = null, dx = 0, dy = 0;
    const timer = onFold ? 0 : setTimeout(() => { long = true; app.items.openCtx(el, it); }, LONG_PRESS_MS);
    const move = ev => {
      dx = (ev.clientX - sx) / s; dy = (ev.clientY - sy) / s;
      if (!moved) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) <= DRAG_SLOP_PX) return;
        clearTimeout(timer);
        if (it.locked) { done = true; cleanup(); return; }
        moved = true; before = app.history.snap();
        if (long) { app.ui.closeCtx(); long = false; }
        members = membersOf(it); start = members.map(m => [m, m.x, m.y]);
        el.classList.add('dragging');
      }
      if (!raf) raf = requestAnimationFrame(apply);     // kare başına bir kez taşı (kasma olmasın)
    };
    let raf = 0;
    const apply = () => {
      raf = 0; if (done && !moved) return;
      it.x = ox + dx; it.y = oy + dy; app.items.place(it);
      for (const [m, x, y] of start) { m.x = x + dx; m.y = y + dy; app.items.place(m); app.arrows.updateFor(m.id); }
      if (lifted && lifted.move) lifted.move(dx, dy);
      app.arrows.updateFor(it.id);
    };
    const up = ev => {
      if (done) return; done = true; cleanup();
      if (raf) { cancelAnimationFrame(raf); apply(); }
      if (moved) {
        app.history.beginGroup();
        if (lifted && !lifted.empty) lifted.finish(dx, dy);
        app.history.commit(before);
        app.history.endGroup();
        if (it.type === 'desk') app.items.rerender(it);   // yeni yerine göre yükseklik (ekrandan taşmasın)
        app.touch(); return;
      }
      if (long || hadCtx || ev.type !== 'pointerup') return;
      if (onFold) toggleFold(it);
    };
    const cancel = () => {
      if (done) return; done = true; cleanup();
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      if (!moved) return;
      if (lifted && !lifted.empty) lifted.cancel();
      it.x = ox; it.y = oy; app.items.place(it);
      for (const [m, x, y] of start) { m.x = x; m.y = y; app.items.place(m); app.arrows.updateFor(m.id); }
    };
    const cleanup = () => {
      gesture.clearIf('frame'); clearTimeout(timer); el.classList.remove('dragging');
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
    };
    gesture.begin('frame', () => up({type: 'guard'}), cancel);
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  });
  if (fold) fold.addEventListener('click', e => e.preventDefault());
  const startResize = (e, d, handle) => {
    if (e.button !== 0 || it.locked) return;           // sabitlenmiş alan boyutlandırılmaz (notlar gibi)
    e.preventDefault(); e.stopPropagation();
    if (gesture.interceptStale()) return;
    app.ui.closeCtx();
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    const body = el.querySelector('.body'), s = app.view.s, sx = e.clientX, sy = e.clientY;
    const r0 = frameRect(it), x0 = it.x, y0 = it.y, before = app.history.snap();
    const minW = it.type === 'desk' ? cell(it).w + 40 : 180, minH = it.type === 'desk' ? HEAD + 8 + cell(it).h + 12 : 120;
    el.classList.add('resizing');
    const move = ev => {
      const dx = (ev.clientX - sx) / s, dy = (ev.clientY - sy) / s;
      let w = r0.w, hh = r0.h, x = x0, y = y0;
      if (d.includes('e')) w = clamp(r0.w + dx, minW, 6000);
      if (d.includes('w')) { w = clamp(r0.w - dx, minW, 6000); x = x0 + r0.w - w; }
      if (d.includes('s')) hh = clamp(r0.h + dy, minH, 6000);
      if (d.includes('n')) { hh = clamp(r0.h - dy, minH, 6000); y = y0 + r0.h - hh; }
      it.w = Math.round(w); it.x = Math.round(x); it.y = Math.round(y);
      if (d.includes('n') || d.includes('s')) { if (it.type === 'desk') it.dh = Math.round(hh); else it.h = Math.round(hh); }
      app.items.place(it);
      const r = frameRect(it);
      body.style.width = r.w + 'px'; body.style.height = r.h + 'px';
      if (it.type === 'desk') { const g = body.querySelector('.d-grid'); if (g) { g.style.gridTemplateColumns = `repeat(${deskSize(it).cols}, ${cell(it).w}px)`; g.dataset.full = r.h - HEAD - 20; syncBar(g); } }
    };
    const up = () => {
      gesture.clearIf('resize'); el.classList.remove('resizing');
      window.removeEventListener('pointermove', move, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      app.items.rerender(it); app.history.commit(before); app.touch();
    };
    gesture.begin('resize', up, up);
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  };
  if (grip) grip.addEventListener('pointerdown', e => startResize(e, 'se', grip));
  for (const hd of el.querySelectorAll('.rz')) hd.addEventListener('pointerdown', e => startResize(e, hd.dataset.rz, hd));
}
export function toggleFold(it) {
  const before = app.history.snap();
  if (it.folded) { delete it.folded; delete it.members; }
  else { it.members = it.type === 'group' ? membersOf(it).map(m => m.id).slice(0, 600) : []; it.folded = true; }
  app.items.sync(); app.items.rerender(it);
  app.history.commit(before); app.touch();
}

/* ---------------- Canlı masaüstü ---------------- */
// Yardımcı program masaüstündeki dosyaları (kendi masaüstün + ortak masaüstü) listeler; sayfa bunları
// gerçek simgeleriyle gösterir ve birkaç saniyede bir değişiklik olup olmadığına bakar.
const desk = {rev: '', items: [], state: 'idle', icons: new Map()};
let deskTimer = 0;
export function startDesk() { pollDesk(true); }
async function pollDesk(now) {
  clearTimeout(deskTimer);
  const need = app.widgets && app.widgets.hasDesk();
  if (need && (now || (!app.paused && !document.hidden))) {
    const H = app.helper;
    if (!H.ok || !H.paired || H.version < 6) { if (desk.state !== 'nohelper') { desk.state = 'nohelper'; refreshDesk(); } }
    else {
      try {
        const j = await app.store.helperApi.desktop(desk.rev);
        if (j && j.rev && j.rev !== desk.rev) {
          desk.rev = j.rev;
          desk.items = (Array.isArray(j.items) ? j.items : []).filter(d => d && /^[a-f0-9]{16}$/.test(d.id) && typeof d.name === 'string').slice(0, 400)
            .map(d => ({id: d.id, name: d.name.slice(0, 120), kind: ['folder', 'link', 'url', 'app', 'file'].includes(d.kind) ? d.kind : 'file',
                        ext: typeof d.ext === 'string' ? d.ext.slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, '') : '', m: String(d.m || '').slice(0, 24)}));
          desk.state = 'ok'; refreshDesk();
        } else if (desk.state !== 'ok') { desk.state = 'ok'; refreshDesk(); }
      } catch (_) { if (desk.state !== 'error') { desk.state = 'error'; refreshDesk(); } }
    }
  }
  deskTimer = setTimeout(() => pollDesk(false), need ? 4000 : 15000);
}
export function refreshDesk() {
  if (!app.S) return;
  let any = false;
  for (const it of app.S.items) if (it.type === 'desk') { app.items.rerender(it); any = true; }
  if (any && app.store.snapshotSoon) app.store.snapshotSoon();         // kilit ekranı da güncel kalsın
}
function genericIcon(kind, ext) {
  if (kind === 'folder') return h('div', {class: 'gi gi-folder', html: ICONS.folder});
  if (kind === 'link' || kind === 'app' || kind === 'url') return h('div', {class: 'gi gi-app', html: kind === 'url' ? ICONS.open : ICONS.shortcut});
  return h('div', {class: 'gi gi-file'}, h('span', {text: (ext || '').toUpperCase().slice(0, 4)}));
}
function iconImg(path, cacheKey, kind, ext) {
  const wrap = h('div', {class: 'ic'});
  const c = desk.icons.get(cacheKey);
  if (c && c.url) { wrap.append(h('img', {src: c.url, alt: '', draggable: 'false'})); return wrap; }
  wrap.append(genericIcon(kind, ext));
  if (!c || (!c.url && !c.loading && Date.now() - (c.failed || 0) > 60000)) {
    const rec = {loading: true}; desk.icons.set(cacheKey, rec);
    if (desk.icons.size > 600) { const [k0, v0] = desk.icons.entries().next().value; if (v0.url) URL.revokeObjectURL(v0.url); desk.icons.delete(k0); }
    fetch(HELPER + path, {cache: 'no-store', headers: authHeaders()}).then(async r => {
      rec.loading = false;
      const b = r.ok ? await r.blob() : null;
      if (!b || !/^image\/png$/.test(b.type) || b.size > 2e6) { rec.failed = Date.now(); return; }
      rec.url = URL.createObjectURL(b);
      if (wrap.isConnected) { wrap.textContent = ''; wrap.append(h('img', {src: rec.url, alt: '', draggable: 'false'})); }
    }).catch(() => { rec.loading = false; rec.failed = Date.now(); });
  }
  return wrap;
}
function sorted(it) {
  const list = [...desk.items], by = it.sort || 'type', coll = new Intl.Collator(getLang() === 'tr' ? 'tr' : 'en', {numeric: true});
  if (by === 'name') list.sort((a, b) => coll.compare(a.name, b.name));
  else if (by === 'date') list.sort((a, b) => (b.m.length - a.m.length) || (b.m > a.m ? 1 : b.m < a.m ? -1 : 0));
  return list;                                       // 'type': yardımcının sırası (önce klasörler)
}
// Kendi kaydırma çubuğumuz: Lively'de Windows'un çubuğu fareyle tutulamıyor
const deskScroll = new Map();
function syncBar(grid) {
  const bar = grid.parentElement && grid.parentElement.querySelector(':scope > .d-bar'); if (!bar) return;
  const nav = grid.parentElement.querySelector(':scope > .d-nav'), full = +grid.dataset.full || 0;
  // Sığmıyorsa altta ▲ ▼ şeridine yer açılır
  if (full) { const over = grid.scrollHeight > full + 2; grid.style.maxHeight = (over ? full - NAV_H : full) + 'px'; }
  const th = bar.firstChild, need = grid.scrollHeight > grid.clientHeight + 2;
  bar.hidden = !need; if (nav) nav.hidden = !need; if (!need) return;
  if (nav) {
    nav.style.top = grid.offsetTop + grid.clientHeight + 4 + 'px';
    nav.firstChild.classList.toggle('end', grid.scrollTop <= 0);
    nav.lastChild.classList.toggle('end', grid.scrollTop >= grid.scrollHeight - grid.clientHeight - 1);
  }
  bar.style.top = grid.offsetTop + 'px'; bar.style.height = grid.clientHeight + 'px';
  const h = Math.max(28, grid.clientHeight * grid.clientHeight / grid.scrollHeight);
  th.style.height = h + 'px';
  th.style.transform = `translateY(${(grid.clientHeight - h) * grid.scrollTop / (grid.scrollHeight - grid.clientHeight)}px)`;
}
// Tekerlek yerine: Lively fare tekerleğini duvar kâğıdına hiç iletmez (kendi kodunda kapalı). Alanın
// altındaki ▲ ▼ şeridinin üstünde durunca liste kendiliğinden kayar; tıklayınca bir sayfa ilerler.
const NAV_H = 30;
function deskNav(grid) {
  const btn = (dir, icon, label) => {
    let raf = 0, last = 0, t0 = 0, wait = 0;
    const stop = () => { clearTimeout(wait); cancelAnimationFrame(raf); wait = raf = 0; };
    const step = now => {
      if (!grid.isConnected) { stop(); return; }
      const dt = Math.min(50, now - last), v = 260 + Math.min(1, (now - t0) / 1800) * 900; last = now;   // giderek hızlanır
      const before = grid.scrollTop; grid.scrollTop = before + dir * v * dt / 1000;
      if (grid.scrollTop === before && dt > 0) { stop(); return; }                                      // sona geldi
      raf = requestAnimationFrame(step);
    };
    const b = h('button', {class: 'd-nb', title: label, 'aria-label': label, html: icon});
    b.addEventListener('pointerenter', () => { stop(); wait = setTimeout(() => { t0 = last = performance.now(); raf = requestAnimationFrame(step); }, 220); });
    b.addEventListener('pointerleave', stop);
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); stop(); });
    b.addEventListener('click', () => grid.scrollBy({top: dir * grid.clientHeight * 0.85, behavior: 'smooth'}));
    return b;
  };
  return h('div', {class: 'd-nav', hidden: true}, btn(-1, ICONS.unfold, T('Yukarı kaydır')), btn(1, ICONS.fold, T('Aşağı kaydır')));
}
function deskBar(grid) {
  const th = h('div', {class: 'd-thumb'}), bar = h('div', {class: 'd-bar', hidden: true}, th);
  let busy = false;
  bar.addEventListener('pointerdown', e => {
    e.stopPropagation(); e.preventDefault();
    if (busy || e.button !== 0) return;
    const r = bar.getBoundingClientRect();
    const range = () => Math.max(1, bar.clientHeight - th.offsetHeight), maxS = () => grid.scrollHeight - grid.clientHeight;
    if (e.target !== th) grid.scrollTop = (e.clientY - r.top - th.offsetHeight / 2) / range() * maxS();   // çubuğa tıklayınca oraya atla
    const sy = e.clientY, s0 = grid.scrollTop; busy = true; bar.classList.add('on');
    const mv = ev => { grid.scrollTop = s0 + (ev.clientY - sy) / range() * maxS(); };
    const up = () => { busy = false; bar.classList.remove('on');
      window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true); };
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  });
  return bar;
}
function deskGrid(it) {
  const {cols} = deskSize(it), c = cell(it), fst = it.dfs || 'chalk';
  const sz = deskSize(it);
  const grid = h('div', {class: 'd-grid', style: {gridTemplateColumns: `repeat(${cols}, ${c.w}px)`, maxHeight: (sz.h - HEAD - 20) + 'px'}, dataset: {full: sz.h - HEAD - 20},
    vars: {'--cw': c.w + 'px', '--ch': c.h + 'px', '--ic': c.i + 'px'}});
  dragScroll(grid);                                  // fareyle tutup kaydırma (tekerlek de çalışır)
  let row = -1;
  grid.addEventListener('scroll', () => {
    deskScroll.set(it.id, grid.scrollTop); syncBar(grid);
    const v = app.composite.deskWindow(grid), r = v ? v.from : 0;
    if (r !== row) { if (row >= 0 && app.store.snapshotSoon) app.store.snapshotSoon(); row = r; }      // kilit ekranı da aynı satırları göstersin
  }, {passive: true});
  requestAnimationFrame(() => { grid.scrollTop = deskScroll.get(it.id) || 0; syncBar(grid); const v = app.composite.deskWindow(grid); row = v ? v.from : 0; });
  if (desk.state === 'nohelper') { grid.append(h('div', {class: 'd-empty', text: T('Masaüstündeki dosyaları burada görmek için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe')})); return grid; }
  if (desk.state === 'error') { grid.append(h('div', {class: 'd-empty', text: T('Masaüstü okunamadı. Birazdan yeniden denenecek.')})); return grid; }
  if (!desk.items.length) { grid.append(h('div', {class: 'd-empty', text: desk.state === 'ok' ? T('Masaüstün boş.') : T('Masaüstü yükleniyor…')})); return grid; }
  const light = app.bg.theme().light, fcol = chalkColor(it);
  for (const d of sorted(it)) {
    // Klasörler tahtaya uygun simgeyle (Tebeşir / Kâğıt / Kraft); istenirse Windows'un kendi simgesi
    const ic = d.kind === 'folder' && fst !== 'windows'
      ? h('div', {class: 'ic own', html: folderSVG(fst, fst === 'chalk' ? fcol : '#e9c46a', light)})
      : iconImg('/desktop/icon/' + d.id, 'd:' + d.id + ':' + d.m, d.kind, d.ext);
    grid.append(h('button', {class: 'd-ico', 'data-did': d.id, 'data-kind': d.kind, title: d.name}, ic, h('span', {class: 'd-name', text: d.name})));
  }
  // Alanın içindeki her basış alanındır (boşluktan tutup kaydırınca tahtada çizim/seçim başlamasın)
  grid.addEventListener('pointerdown', e => e.stopPropagation());
  grid.addEventListener('click', e => {
    const c = e.target.closest('.d-ico'); if (!c) return;
    if (gesture.active()) return;
    openDesktop(c, c.dataset.did);
  });
  return grid;
}
async function openDesktop(cell, id) {
  cell.animate([{transform: 'scale(1)'}, {transform: 'scale(.9)'}, {transform: 'scale(1)'}], {duration: 200});
  try {
    const r = await app.store.helperApi.openDesktop(id);
    if (!r) app.ui.toast(T('Dosya bulunamadı. Taşınmış ya da silinmiş olabilir.'));
  } catch (_) { app.ui.toast(T('Yardımcı programa ulaşılamadı.')); }
}

/* ---------------- Kısayol ---------------- */
function renderShortcut(it) {
  const s = ICON_W[it.size] || ICON_W.m;
  const lab = h('div', {class: 'label', spellcheck: 'false', text: app.items.displayName(it)});
  const icon = iconImg('/shortcut/icon/' + it.lid, 's:' + it.lid, it.kind || 'file', it.ext || '');
  return h('div', {class: 'item shortcut' + (it.lid ? '' : ' broken')}, h('div', {class: 'body', vars: {'--s': s + 'px'}}, icon, lab));
}
async function openShortcut(el, it) {
  if (!app.helper.ok || app.helper.version < 6) { app.ui.toast(T('Kısayolları açmak için yardımcı programın yeni sürümü gerekli: ChalkboardWallpaper-Setup.exe')); return; }
  el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(.92)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 200});
  try { if (!(await app.store.helperApi.openShortcut(it.lid))) app.ui.toast(T('Dosya bulunamadı. Taşınmış ya da silinmiş olabilir.')); }
  catch (_) { app.ui.toast(T('Yardımcı programa ulaşılamadı.')); }
}

/* ---------------- Resim ---------------- */
const imgURLs = new Map();       // id -> Promise<url|null>
export function imageURL(id) {
  if (!imgURLs.has(id)) imgURLs.set(id, app.store.images.url(id).then(u => { if (!u) imgURLs.delete(id); return u; }));
  return imgURLs.get(id);
}
function renderImage(it) {
  const w = IMAGE_W[it.size] || IMAGE_W.m, ar = clamp(it.ar || 0.75, 0.2, 5);
  const img = h('img', {class: 'ph', alt: '', draggable: 'false', style: {width: w + 'px', height: Math.round(w * ar) + 'px'}});
  imageURL(it.src).then(u => { if (u) img.src = u; else img.classList.add('missing'); });
  const fr = it.fr === 'tape' || it.fr === 'none' ? ' fr-' + it.fr : '';
  return h('div', {class: 'item image' + fr}, h('div', {class: 'body'}, it.fr === 'none' ? null : h('span', {class: 'tape'}), img));
}

/* ---------------- Saat ve takvim ---------------- */
const locale = () => (getLang() === 'tr' ? 'tr-TR' : 'en-GB');
export function clockText(it, now = new Date()) {
  // 12 saatte "ÖÖ/ÖS" (am/pm) rakamların yanında küçük yazılır; saat tek satırda kalır
  const parts = new Intl.DateTimeFormat(locale(), {hour: it.h12 ? 'numeric' : '2-digit', minute: '2-digit', hour12: !!it.h12}).formatToParts(now);
  const time = parts.filter(p => p.type !== 'dayPeriod').map(p => p.value).join('').trim();
  const ap = it.h12 ? (parts.find(p => p.type === 'dayPeriod') || {}).value || '' : '';
  const date = new Intl.DateTimeFormat(locale(), {weekday: 'long', day: 'numeric', month: 'long'}).format(now);
  return {time, ap, date};
}
export function calendarParts(now = new Date()) {
  const L = locale();
  return {month: new Intl.DateTimeFormat(L, {month: 'long'}).format(now), year: String(now.getFullYear()),
          day: String(now.getDate()), wd: new Intl.DateTimeFormat(L, {weekday: 'long'}).format(now), key: now.toDateString()};
}
function renderClock(it) {
  const w = CLOCK_W[it.size] || CLOCK_W.m, t = clockText(it);
  const body = h('div', {class: 'body', vars: {'--w': w + 'px', '--cc': chalkColor(it)}},
    h('div', {class: 'c-row'}, h('span', {class: 'c-time', text: t.time}), t.ap ? h('span', {class: 'c-ap', text: t.ap}) : null),
    it.noDate ? null : h('div', {class: 'c-date', text: t.date}));
  return h('div', {class: 'item clock' + (it.font === 'plain' ? ' plain' : '')}, body);
}
function calPage(p) {
  return h('div', {class: 'cal-page'}, h('div', {class: 'cal-month', text: p.month + ' ' + p.year}),
    h('div', {class: 'cal-day', text: p.day}), h('div', {class: 'cal-wd', text: p.wd}));
}
// Takvim tasarımları: yaprak (varsayılan), ay (kâğıt), tebeşir (tahtaya çizilmiş ay), hafta (şerit)
export const CAL_STYLES = [['', 'Yaprak'], ['month', 'Ay'], ['chalk', 'Tebeşir'], ['week', 'Hafta']];
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
// Pazartesiden başlayan günler; ay görünümünde yalnız gereken haftalar (4-6)
export function calendarDays(kind, now = new Date()) {
  const mon = d => addDays(d, -((d.getDay() + 6) % 7)), first = mon(kind === 'week' ? now : new Date(now.getFullYear(), now.getMonth(), 1));
  const last = kind === 'week' ? addDays(first, 6) : new Date(now.getFullYear(), now.getMonth() + 1, 0), out = [];
  for (let d = first; d <= last || out.length % 7; d = addDays(d, 1))
    out.push({n: d.getDate(), today: d.toDateString() === now.toDateString(), out: kind !== 'week' && d.getMonth() !== now.getMonth(), end: (d.getDay() + 6) % 7 > 4});
  return out;
}
function renderCalendarGrid(it, now = new Date()) {
  const w = CAL_W[it.size] || CAL_W.m, p = calendarParts(now), days = calendarDays(it.cs, now), L = locale();
  const wd = new Intl.DateTimeFormat(L, {weekday: it.cs === 'week' ? 'short' : 'narrow'}), mon = new Date(2024, 0, 1);      // 1 Ocak 2024 pazartesi
  const body = h('div', {class: 'body', vars: {'--w': Math.round(w * (it.cs === 'week' ? 1.9 : 1.4)) + 'px', '--cc': chalkColor(it),
      '--hc': CAL_COLORS[clamp(it.hc | 0, 0, CAL_COLORS.length - 1)]}, dataset: {key: p.key}},
    h('div', {class: 'cg-head'}, h('span', {class: 'cg-month', text: p.month}), h('span', {class: 'cg-year', text: p.year})),
    h('div', {class: 'cg-grid'},
      ...Array.from({length: 7}, (_, i) => h('span', {class: 'cg-wd' + (i > 4 ? ' end' : ''), text: wd.format(addDays(mon, i))})),
      ...days.map(d => h('span', {class: 'cg-d' + (d.today ? ' today' : '') + (d.out ? ' out' : '') + (d.end ? ' end' : ''), text: d.n}))));
  return h('div', {class: 'item calendar cg cg-' + it.cs}, body);
}
function renderCalendar(it) {
  if (it.cs) return renderCalendarGrid(it);
  const w = CAL_W[it.size] || CAL_W.m, p = calendarParts();
  const body = h('div', {class: 'body', vars: {'--w': w + 'px', '--hc': CAL_COLORS[clamp(it.hc | 0, 0, CAL_COLORS.length - 1)]}, dataset: {key: p.key}},
    h('div', {class: 'cal-top'}, h('i'), h('i')), h('div', {class: 'cal-stack'}), calPage(p));
  return h('div', {class: 'item calendar'}, body);
}
// Dakikada bir: saatler güncellenir; gün değişince takvim yaprağı koparılır
let lastDay = '', tickT = 0;
function tick() {
  clearTimeout(tickT);
  const now = new Date();
  tickT = setTimeout(tick, 60000 - (now.getSeconds() * 1000 + now.getMilliseconds()) + 30);
  if (!app.S || document.hidden) return;
  const day = now.toDateString();
  for (const it of app.S.items) {
    const el = app.items.el(it.id); if (!el) continue;
    if (it.type === 'clock') {
      const t = clockText(it, now), a = el.querySelector('.c-time'), b = el.querySelector('.c-date'), ap = el.querySelector('.c-ap');
      if (a && a.textContent !== t.time) a.textContent = t.time;
      if (ap && ap.textContent !== t.ap) ap.textContent = t.ap;
      if (b && b.textContent !== t.date) b.textContent = t.date;
    } else if (it.type === 'calendar') {
      const body = el.querySelector('.body');
      if (body && body.dataset.key !== day) { if (it.cs) app.items.rerender(it); else tearPage(body); }
    }
  }
  if (lastDay && lastDay !== day && app.S.items.some(i => i.type === 'calendar')) app.store.snapshotSoon && app.store.snapshotSoon();
  lastDay = day;
}
function tearPage(body) {
  const old = body.querySelector('.cal-page'), p = calendarParts();
  body.dataset.key = p.key;
  const fresh = calPage(p);
  if (!old) { body.append(fresh); return; }
  body.insertBefore(fresh, old);
  old.classList.add('torn');
  const a = old.animate([{transform: 'rotate(0deg) translateY(0)', opacity: 1}, {transform: 'rotate(-14deg) translate(-30px,-60px)', opacity: 0}],
    {duration: 900, easing: 'cubic-bezier(.4,.1,.6,1)'});
  a.onfinish = () => old.remove();
}

/* ---------------- Ortak giriş noktaları ---------------- */
export function render(it) {
  switch (it.type) {
    case 'group': case 'desk': return renderFrame(it);
    case 'shortcut': return renderShortcut(it);
    case 'image': return renderImage(it);
    case 'clock': return renderClock(it);
    case 'calendar': return renderCalendar(it);
  }
  return null;
}
// Dokunma: işlendi mi
export function tap(el, it) {
  if (it.type === 'shortcut') { openShortcut(el, it); return true; }
  if (it.type === 'calendar' || it.type === 'clock' || it.type === 'image') {
    el.querySelector('.body').animate([{transform: 'rotate(var(--r)) scale(1)'}, {transform: 'rotate(var(--r)) scale(1.05)'}, {transform: 'rotate(var(--r)) scale(1)'}], {duration: 220});
    return true;
  }
  return false;
}
// Uzun basma menüsünün türe özgü kısmı. Dönüş: genel "Boyut" satırı gösterilsin mi
export function menu(it, m, change) {
  const U = app.ui;
  if (FRAME_TYPES.has(it.type)) {
    m.append(U.row(U.textButton(ICONS.edit, T('Başlığı değiştir'), () => { U.closeCtx(); app.items.renameTitle(it); }),
                   U.textButton(it.folded ? ICONS.unfold : ICONS.fold, it.folded ? T('Aç') : T('Katla'), () => { U.closeCtx(); toggleFold(it); })));
    m.append(U.title(T('Çizgi rengi')), U.swatchRow(U.palette('chalk'), chalkColor(it), c => change(it, () => { it.ci = U.palette('chalk').indexOf(c); })));
    m.append(U.title(T('Çizgi stili')), U.seg([['0', T('Kesintisiz')], ['1', T('Kesikli')]], it.dash ? '1' : '0', v => change(it, () => { if (v === '1') it.dash = true; else delete it.dash; })));
    if (it.type === 'desk') {
      m.append(U.title(T('Simge boyutu')), U.seg([['s', T('Küçük')], ['m', T('Orta')], ['l', T('Büyük')]], it.isz || 'm', v => change(it, () => { if (v === 'm') delete it.isz; else it.isz = v; })));
      m.append(U.title(T('Klasör simgesi')), U.seg([['chalk', T('Tebeşir')], ['paper', T('Kâğıt')], ['kraft', T('Kraft')], ['windows', 'Windows']], it.dfs || 'chalk',
        v => change(it, () => { if (v === 'chalk') delete it.dfs; else it.dfs = v; })));
      m.append(U.title(T('Sıralama')), U.seg([['type', T('Tür')], ['name', T('Ad')], ['date', T('Tarih')]], it.sort || 'type', v => change(it, () => { if (v === 'type') delete it.sort; else it.sort = v; })));
    }
    if (it.type === 'group') m.append(U.hint(T('Başlığından tutup taşı: içindeki notlar, simgeler ve çizimler de gelir. Sağ alt köşeden boyutlandır.')));
    else m.append(U.hint(T('Masaüstündeki dosya ve kısayollar burada. Bir simgeye dokununca açılır; masaüstüne yeni dosya kaydedince burada da belirir.')));
    return false;
  }
  if (it.type === 'shortcut') {
    m.append(U.row(U.textButton(ICONS.open, T('Aç'), () => { U.closeCtx(); openShortcut(app.items.el(it.id), it); }),
                   U.textButton(ICONS.edit, T('Adını değiştir'), () => { U.closeCtx(); app.items.renameLabel(it); })));
  }
  if (it.type === 'clock') {
    m.append(U.title(T('Renk')), U.swatchRow(U.palette('chalk'), chalkColor(it), c => change(it, () => { const i = U.palette('chalk').indexOf(c); if (i > 0) it.ci = i; else delete it.ci; })));
    m.append(U.title(T('Yazı')), U.seg([['hand', T('Tebeşir')], ['plain', T('Sade')]], it.font === 'plain' ? 'plain' : 'hand', v => change(it, () => { if (v === 'plain') it.font = 'plain'; else delete it.font; })));
    m.append(U.title(T('Saat biçimi')), U.seg([['0', '24 ' + T('saat')], ['1', '12 ' + T('saat')]], it.h12 ? '1' : '0', v => change(it, () => { if (v === '1') it.h12 = true; else delete it.h12; })));
    m.append(U.title(T('Tarih')), U.seg([['1', T('Göster')], ['0', T('Gizle')]], it.noDate ? '0' : '1', v => change(it, () => { if (v === '0') it.noDate = true; else delete it.noDate; })));
  }
  if (it.type === 'calendar') {
    m.append(U.title(T('Tasarım')), U.seg(CAL_STYLES.map(([v, l]) => [v, T(l)]), it.cs || '', v => change(it, () => { if (v) it.cs = v; else delete it.cs; })));
    if (it.cs === 'chalk') m.append(U.title(T('Renk')), U.swatchRow(U.palette('chalk'), chalkColor(it), c => change(it, () => { const i = U.palette('chalk').indexOf(c); if (i > 0) it.ci = i; else delete it.ci; })));
    else m.append(U.title(T('Renk')), U.swatchRow(CAL_COLORS, CAL_COLORS[clamp(it.hc | 0, 0, CAL_COLORS.length - 1)], c => change(it, () => { const i = CAL_COLORS.indexOf(c); if (i > 0) it.hc = i; else delete it.hc; })));
  }
  if (it.type === 'image') {
    m.append(U.title(T('Çerçeve')), U.seg([['polaroid', T('Fotoğraf')], ['tape', T('Bant')], ['none', T('Yok')]], it.fr || 'polaroid',
      v => change(it, () => { if (v === 'polaroid') delete it.fr; else it.fr = v; })));
  }
  return true;
}
