// Kilit ekranı görüntüsü.
// Windows kilit ekranında tek bir resim gösterir (her ekrana aynısı). Bu yüzden tüm tahta
// (iki ekranın içeriği birlikte) ana ekran boyutundaki tek bir resme sığdırılır: tek ekrana
// inildiğinde ekranda görülen düzenin aynısı.
import {app} from './app.js';
import {canvas, wrapLines, shade} from './util.js';
import {FOLDER_PATHS, PALETTES} from './config.js';
import * as rich from './rich.js';
import {drawFolderIcon} from './folders.js';

const MAX_W = 3840, MAX_H = 2160;

export function init() { app.composite = {render, renderCanvas, exportPNG, deskWindow}; }

// Tahtanın içeriği (mürekkep, oklar, öğeler) dünya koordinatında.
// lock: kilit ekranı (saat gösterilmez: resim sabittir, saat eskir; Windows kendi saatini zaten gösterir)
function drawContent(x, lock = false) {
  const W = app.S.world.w, H = app.S.world.h;
  const items = [...app.S.items].filter(it => !app.items.hidden(it.id)).sort((a, b) => (a.z || 0) - (b.z || 0));
  // Çerçeveler çizimlerin altında kalır (ekrandaki gibi)
  for (const it of items) if (it.type === 'group' || it.type === 'desk') drawItem(x, it, lock);
  x.drawImage(app.ink.source(), 0, 0, W, H);
  app.arrows.drawTo(x);
  for (const it of items) if (it.type !== 'group' && it.type !== 'desk') drawItem(x, it, lock);
}
function drawItem(x, it, lock) {
  if (lock && it.type === 'clock') return;
  const el = app.items.el(it.id); if (!el) return;
  const body = el.querySelector('.body'); if (!body) return;
  const w = body.offsetWidth, h = body.offsetHeight;
  x.save();
  x.translate(it.x + w / 2, it.y + h / 2); x.rotate((it.rot || 0) * Math.PI / 180);
  try {
    if (it.type === 'note') drawNote(x, body, app.items.welcomeView(it), w, h);
    else if (it.type === 'sticker') x.drawImage(body, -w / 2, -h / 2, w, h);
    else if (it.type === 'folder') drawFolder(x, body, it, w, h);
    else if (it.type === 'group' || it.type === 'desk') drawFrame(x, body, it, w, h);
    else if (it.type === 'shortcut') drawShortcut(x, body, it, w, h);
    else if (it.type === 'image') drawImage(x, body, w, h, it);
    else if (it.type === 'clock') drawClock(x, body, w, h);
    else if (it.type === 'calendar') drawCalendar(x, body, w, h);
  } catch (err) { console.warn('Görüntüye çizilemedi', it.type, err); }
  x.restore();
}

// Kilit ekranı: tüm tahta ekran boyutunda tek resme sığdırılır. Odak modunda yalnız arka plan.
export function renderCanvas() {
  const k = Math.max(1, window.devicePixelRatio || 1);
  let Tw = Math.round((screen.width || innerWidth) * k), Th = Math.round((screen.height || innerHeight) * k);
  const lim = Math.min(1, MAX_W / Tw, MAX_H / Th); Tw = Math.round(Tw * lim); Th = Math.round(Th * lim);
  const c = canvas(Tw, Th), x = c.getContext('2d');
  const sc = Tw / (screen.width || innerWidth);                // CSS px -> çıktı px
  const Wv = Tw / sc, Hv = Th / sc;
  x.scale(sc, sc);
  app.bg.drawTo(x, Wv, Hv);
  const W = app.S.world.w, H = app.S.world.h;
  const s = Math.min(Wv / W, Hv / H, 1), ox = (Wv - W * s) / 2, oy = (Hv - H * s) / 2;
  if (!app.S.settings.focus) { x.save(); x.translate(ox, oy); x.scale(s, s); drawContent(x, true); x.restore(); }
  return c;
}

// PNG olarak dışa aktarma: tüm tahta, 1:1 (en fazla ~16 milyon piksel)
export async function exportPNG() {
  const W = app.S.world.w, H = app.S.world.h;
  const k = Math.max(0.5, Math.min(2, app.S.world.R || 1, Math.sqrt(16e6 / (W * H))));
  const c = canvas(Math.round(W * k), Math.round(H * k)), x = c.getContext('2d');
  x.scale(k, k);
  app.bg.drawTo(x, W, H);
  drawContent(x);
  const b = await new Promise(res => c.toBlob(res, 'image/png'));
  c.width = c.height = 0;
  return b;
}

export async function render() {
  const c = renderCanvas();
  const b = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.9));
  c.width = c.height = 0;
  return b;
}

function drawNote(x, body, n, w, h) {
  x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 18; x.shadowOffsetY = 9;
  x.fillStyle = n.color; x.fillRect(-w / 2, -h / 2, w, h); x.restore();
  const tEl = body.querySelector('.note-title'), band = (tEl && tEl.offsetHeight) || w * 0.15;      // elle boyutlanan notta başlık şeridi yazı boyutuna bağlı
  x.fillStyle = 'rgba(0,0,0,.07)'; x.fillRect(-w / 2, -h / 2, w, band);
  const g = x.createLinearGradient(0, -h / 2, 0, h / 2);
  g.addColorStop(0, 'rgba(255,255,255,.14)'); g.addColorStop(1, 'rgba(0,0,0,.08)');
  x.fillStyle = g; x.fillRect(-w / 2, -h / 2 + band, w, h - band);
  const t = body.querySelector('.note-title');
  textBox(x, t, n.title, true, body, w, h);
  if (n.kind === 'list') {
    body.querySelectorAll('.li').forEach((li, i) => {
      const r = n.list[i]; if (!r) return;
      const chk = li.querySelector('.chk'), tx = li.querySelector('.li-text');
      const o = offsetIn(chk, body), cs = getComputedStyle(chk), sz = chk.offsetWidth;
      x.save(); x.strokeStyle = cs.borderTopColor || '#2a2722'; x.lineWidth = parseFloat(cs.borderTopWidth) || 1.5;
      const bx = -w / 2 + o.x, by = -h / 2 + o.y;
      x.beginPath(); x.roundRect ? x.roundRect(bx, by, sz, sz, sz * 0.22) : x.rect(bx, by, sz, sz); x.stroke();
      if (r.d) {
        x.lineWidth = sz * 0.16; x.lineCap = 'round'; x.lineJoin = 'round';
        x.beginPath(); x.moveTo(bx + sz * 0.22, by + sz * 0.52); x.lineTo(bx + sz * 0.43, by + sz * 0.74); x.lineTo(bx + sz * 0.8, by + sz * 0.28); x.stroke();
      }
      x.restore();
      if (r.d) x.globalAlpha = 0.5;
      const lines = textBox(x, tx, r.t, false, body, w, h);
      if (r.d && lines) {
        const to = offsetIn(tx, body), cs2 = getComputedStyle(tx), fs = parseFloat(cs2.fontSize), lh = parseFloat(cs2.lineHeight) || fs * 1.25;
        x.strokeStyle = cs2.color; x.lineWidth = Math.max(1, fs * 0.08);
        lines.forEach((ln, k) => { const yy = -h / 2 + to.y + parseFloat(cs2.paddingTop) + k * lh + lh / 2, xx = -w / 2 + to.x + parseFloat(cs2.paddingLeft);
          x.beginPath(); x.moveTo(xx, yy); x.lineTo(xx + x.measureText(ln).width, yy); x.stroke(); });
      }
      x.globalAlpha = 1;
    });
  } else if (n.rich && n.rich.length) drawRich(x, body.querySelector('.note-text'), n.rich, body, w, h);
  else textBox(x, body.querySelector('.note-text'), n.text, false, body, w, h);
}
// Biçimli not metni: satır satır, kelime kelime (kalın/italik/üstü çizili/vurgu, başlık, madde)
function drawRich(x, box, blocks, body, w, h) {
  if (!box) return;
  const els = [...box.children].filter(e => e.classList.contains('blk'));
  const bottom = -h / 2 + h - 4, hlAlt = body.classList.contains('hl-alt');
  x.textBaseline = 'top';
  blocks.forEach((b, i) => {
    const be = els[i]; if (!be) return;
    const cs = getComputedStyle(be), fs = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) || fs * 1.25, fam = cs.fontFamily;
    const o = offsetIn(be, body), pl = parseFloat(cs.paddingLeft) || 0, x0 = -w / 2 + o.x, maxW = be.clientWidth - pl;
    let y = -h / 2 + o.y, cx = 0;
    const baseW = b.k === 'h' ? 700 : parseInt(cs.fontWeight, 10) || 400;
    if (b.k === 'li') { x.font = `${baseW} ${fs}px ${fam}`; x.fillStyle = cs.color; x.fillText('•', x0 + fs * 0.18, y + (lh - fs) / 2); }
    const toks = [];
    for (const r of b.r) for (const t of r.x.split(/(\s+)/)) if (t) toks.push({t, f: r.f || 0});
    for (const tk of toks) {
      x.font = `${tk.f & 2 ? 'italic ' : ''}${tk.f & 1 ? 700 : baseW} ${fs}px ${fam}`;
      const tw = x.measureText(tk.t).width, space = /^\s+$/.test(tk.t);
      if (cx + tw > maxW && cx > 0 && !space) { y += lh; cx = 0; }
      if (space && cx === 0) continue;
      if (y + lh > bottom + 2) return;
      const tx = x0 + pl + cx, ty = y + (lh - fs) / 2;
      if (tk.f & 8) { x.fillStyle = hlAlt ? 'rgba(255,110,160,.5)' : 'rgba(255,212,0,.82)'; x.fillRect(tx, y + lh * 0.46, tw, lh * 0.44); }
      const link = /^(https?:\/\/|www\.)/i.test(tk.t);
      x.fillStyle = link ? '#1d4fc4' : cs.color; x.fillText(tk.t, tx, ty);
      if ((tk.f & 4) || link) {
        x.strokeStyle = x.fillStyle; x.lineWidth = Math.max(1, fs * 0.07);
        const ly = (tk.f & 4) ? ty + fs * 0.55 : ty + fs * 1.02;
        x.beginPath(); x.moveTo(tx, ly); x.lineTo(tx + tw, ly); x.stroke();
      }
      cx += tw;
    }
  });
}

/* ---------------- 4.2 öğeleri ---------------- */
// Ekranda "…" ile kısaltılan tek satırlık başlıklar resimde de kısalır (taşmaz)
function fit(x, text, max) {
  if (x.measureText(text).width <= max + 0.5) return text;
  const ch = [...text]; while (ch.length && x.measureText(ch.join('').trimEnd() + '…').width > max) ch.pop();
  return ch.join('').trimEnd() + '…';
}
function textAt(x, elm, body, w, h, text, align = 'left') {
  if (!elm || !text) return;
  const cs = getComputedStyle(elm), fs = parseFloat(cs.fontSize), o = offsetIn(elm, body);
  x.font = `${cs.fontStyle === 'italic' ? 'italic ' : ''}${cs.fontWeight} ${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textBaseline = 'middle';
  x.textAlign = align;
  const ax = align === 'center' ? o.x + elm.offsetWidth / 2 : o.x;
  if (cs.textTransform === 'uppercase') text = text.toLocaleUpperCase(document.documentElement.lang === 'tr' ? 'tr' : 'en');
  if (cs.letterSpacing && cs.letterSpacing !== 'normal') try { x.letterSpacing = cs.letterSpacing; } catch (_) {}
  if (cs.textOverflow === 'ellipsis') text = fit(x, text, elm.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight));
  x.fillText(text, -w / 2 + ax, -h / 2 + o.y + elm.offsetHeight / 2);
  try { x.letterSpacing = '0px'; } catch (_) {}
  x.textAlign = 'left';
}
// Kaydırılan masaüstü alanında resme girecek satırlar: ekranda görünen yerden başlayan, yalnız tam sığan satırlar
export function deskWindow(grid) {
  const ic = grid && grid.querySelector('.d-ico'); if (!ic) return null;
  const ch = ic.offsetHeight + (parseFloat(getComputedStyle(grid).rowGap) || 0), rows = Math.round(grid.scrollHeight / ch);
  const vis = Math.max(1, Math.floor((grid.clientHeight + 2) / ch));
  return {ch, vis, from: Math.max(0, Math.min(rows - vis, Math.round(grid.scrollTop / ch)))};
}
function drawFrame(x, body, it, w, h) {
  const img = body.querySelector('.g-frame');
  if (img && img.complete && img.naturalWidth) x.drawImage(img, -w / 2, -h / 2, w, h);
  const t = body.querySelector('.g-title'); if (t) textAt(x, t, body, w, h, t.textContent);
  const grid = body.querySelector('.d-grid'), win = deskWindow(grid), top = grid ? offsetIn(grid, body).y : 0;
  for (const c of body.querySelectorAll('.d-ico')) {
    const o = offsetIn(c, body), ic = c.querySelector('.ic'), im = c.querySelector('img'), io = offsetIn(ic, body);
    let up = 0;
    if (win) {
      const row = Math.round((o.y - top) / win.ch);
      if (row < win.from || row >= win.from + win.vis) continue;           // ekranda kaydırılıp gizlenmiş dosya
      up = win.from * win.ch;
    }
    o.y -= up; io.y -= up;
    const ix = -w / 2 + io.x, iy = -h / 2 + io.y, iw = ic.offsetWidth, ih = ic.offsetHeight, light = app.bg.theme().light;
    if (ic.classList.contains('own')) {
      const st = it.dfs || 'chalk', pal = PALETTES[light ? 'light' : 'dark'].chalk;
      drawFolderIcon(x, st, st === 'chalk' ? pal[Math.min(pal.length - 1, it.ci | 0)] : '#e9c46a', ix, iy + ih * 0.1, iw, ih * 0.8, light);
    } else if (im && im.complete && im.naturalWidth) x.drawImage(im, ix, iy, iw, ih);
    else {
      const gf = ic.querySelector('.gi-file'), gi = ic.querySelector('.gi');
      if (gf) {
        const gw = gf.offsetWidth, gh = gf.offsetHeight, gx = ix + (iw - gw) / 2, gy = iy + (ih - gh) / 2;
        x.save(); x.shadowColor = 'rgba(0,0,0,.35)'; x.shadowBlur = 4; x.shadowOffsetY = 2; x.fillStyle = '#f4f1ea';
        x.beginPath(); x.roundRect ? x.roundRect(gx, gy, gw, gh, [4, 12, 4, 4]) : x.rect(gx, gy, gw, gh); x.fill(); x.restore();
        x.font = '700 9px "Segoe UI",sans-serif'; x.fillStyle = '#555'; x.textAlign = 'center'; x.textBaseline = 'bottom';
        x.fillText(gf.textContent, gx + gw / 2, gy + gh - 6); x.textAlign = 'left';
      } else if (gi) { x.fillStyle = 'rgba(255,255,255,.14)'; x.beginPath(); x.roundRect ? x.roundRect(ix + 1, iy + 1, iw - 2, ih - 2, 10) : x.rect(ix, iy, iw, ih); x.fill(); }
    }
    const nm = c.querySelector('.d-name');
    if (nm) {
      const cs = getComputedStyle(nm), fs = parseFloat(cs.fontSize), no = offsetIn(nm, body); no.y -= up;
      x.font = `${cs.fontWeight} ${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textAlign = 'center'; x.textBaseline = 'top';
      x.shadowColor = 'rgba(0,0,0,.7)'; x.shadowBlur = 3;
      wrapLines(x, nm.textContent, c.offsetWidth - 8).slice(0, 2).forEach((ln, i) => x.fillText(ln, -w / 2 + o.x + c.offsetWidth / 2, -h / 2 + no.y + i * fs * 1.25));
      x.shadowBlur = 0; x.textAlign = 'left';
    }
  }
}
function drawShortcut(x, body, it, w, h) {
  const ic = body.querySelector('.ic'), im = ic && ic.querySelector('img');
  if (im && im.complete && im.naturalWidth) { const o = offsetIn(ic, body); x.save(); x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.drawImage(im, -w / 2 + o.x, -h / 2 + o.y, ic.offsetWidth, ic.offsetHeight); x.restore(); }
  const lab = body.querySelector('.label');
  if (lab && it.name) {
    const cs = getComputedStyle(lab), fs = parseFloat(cs.fontSize);
    x.font = `${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textAlign = 'center'; x.textBaseline = 'top';
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 4;
    wrapLines(x, lab.textContent, lab.offsetWidth).slice(0, 2).forEach((ln, i) => x.fillText(ln, 0, -h / 2 + lab.offsetTop + i * fs * 1.2));
    x.shadowBlur = 0; x.textAlign = 'left';
  }
}
function drawImage(x, body, w, h, it) {
  const polaroid = !it.fr;
  if (polaroid) { x.save(); x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 20; x.shadowOffsetY = 10; x.fillStyle = '#fbfaf6'; x.fillRect(-w / 2, -h / 2, w, h); x.restore(); }
  const im = body.querySelector('.ph');
  if (im && im.complete && im.naturalWidth) {
    const o = offsetIn(im, body), dw = im.offsetWidth, dh = im.offsetHeight, s = Math.max(dw / im.naturalWidth, dh / im.naturalHeight);
    const sw = dw / s, sh = dh / s, dx = -w / 2 + o.x, dy = -h / 2 + o.y;
    x.save();
    if (!polaroid) { x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 20; x.shadowOffsetY = 10; }
    if (it.fr === 'none') { x.beginPath(); x.roundRect ? x.roundRect(dx, dy, dw, dh, 10) : x.rect(dx, dy, dw, dh); x.fillStyle = '#000'; x.fill(); x.shadowColor = 'transparent'; x.clip(); }
    x.drawImage(im, (im.naturalWidth - sw) / 2, (im.naturalHeight - sh) / 2, sw, sh, dx, dy, dw, dh);
    x.restore();
  }
  const tp = body.querySelector('.tape');
  if (tp) { x.save(); x.translate(0, -h / 2 + 1); x.rotate(-3 * Math.PI / 180); x.fillStyle = 'rgba(245,236,200,.75)'; x.fillRect(-tp.offsetWidth / 2, -12, tp.offsetWidth, tp.offsetHeight); x.restore(); }
}
function drawClock(x, body, w, h) {
  for (const sel of ['.c-time', '.c-ap', '.c-date']) { const e = body.querySelector(sel); if (e) textAt(x, e, body, w, h, e.textContent, 'center'); }
}
// Ay / tebeşir / hafta tasarımı: kutular ve yazılar ekrandaki biçimleriyle
function drawCalendarGrid(x, body, w, h) {
  const box = (e, shadow) => {
    const cs = getComputedStyle(e), o = e === body ? {x: 0, y: 0} : offsetIn(e, body), bw = parseFloat(cs.borderTopWidth) || 0;
    const fill = cs.backgroundColor, has = fill && fill !== 'transparent' && !/, 0\)$/.test(fill); if (!has && !bw) return;
    const W = e.offsetWidth, H = e.offsetHeight, r = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map(k => { const v = cs['border' + k + 'Radius']; return Math.min(W / 2, H / 2, v.endsWith('%') ? parseFloat(v) / 100 * W : parseFloat(v) || 0); });
    x.save(); x.beginPath(); x.roundRect(-w / 2 + o.x + bw / 2, -h / 2 + o.y + bw / 2, W - bw, H - bw, r);
    if (shadow) { x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 16; x.shadowOffsetY = 8; }
    if (has) { x.fillStyle = fill; x.fill(); }
    x.shadowColor = 'transparent';
    if (bw) { x.lineWidth = bw; x.strokeStyle = cs.borderTopColor; x.stroke(); }
    x.restore();
  };
  box(body, true); box(body.querySelector('.cg-head'));
  for (const e of body.querySelectorAll('.cg-d.today')) box(e);
  for (const e of body.querySelectorAll('.cg-month,.cg-year,.cg-wd,.cg-d')) { x.globalAlpha = parseFloat(getComputedStyle(e).opacity); textAt(x, e, body, w, h, e.textContent, 'center'); }
  x.globalAlpha = 1;
}
function drawCalendar(x, body, w, h) {
  if (body.querySelector('.cg-grid')) { drawCalendarGrid(x, body, w, h); return; }
  const top = body.querySelector('.cal-top'), page = body.querySelector('.cal-page:not(.torn)');
  if (page) {
    const o = offsetIn(page, body);
    x.save(); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 16; x.shadowOffsetY = 8;
    x.fillStyle = '#fbfaf6'; x.fillRect(-w / 2 + o.x, -h / 2 + o.y, page.offsetWidth, page.offsetHeight); x.restore();
    for (const sel of ['.cal-month', '.cal-day', '.cal-wd']) { const e = page.querySelector(sel); if (e) textAt(x, e, body, w, h, e.textContent, 'center'); }
  }
  if (top) {
    const th = top.offsetHeight, r = w * 0.05;
    x.fillStyle = getComputedStyle(top).backgroundColor || '#c4312d'; x.beginPath(); x.roundRect ? x.roundRect(-w / 2, -h / 2, w, th, [r, r, 0, 0]) : x.rect(-w / 2, -h / 2, w, th); x.fill();
    x.fillStyle = '#2b1513';
    for (const f of [0.27, 0.73]) { x.beginPath(); x.arc(-w / 2 + w * f, -h / 2 + th / 2, w * 0.035, 0, 7); x.fill(); }
  }
}
// Öğenin gövdesine göre konum (gövde, öğe kutusunun sol üst köşesindedir)
function offsetIn(elm, body) {
  let x = 0, y = 0, e = elm;
  while (e && e !== body && e !== body.parentElement) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; }
  return {x, y};
}
// Bir metin alanını, ekrandaki yazı tipi ve boşluklarıyla tuvale yaz; yazılan satırları döndürür
function textBox(x, elm, text, bold, body, w, h) {
  if (!elm || !text) return null;
  const cs = getComputedStyle(elm), fs = parseFloat(cs.fontSize);
  const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight), pt = parseFloat(cs.paddingTop);
  const o = offsetIn(elm, body), ew = elm.offsetWidth, lh = parseFloat(cs.lineHeight) || fs * 1.25;
  x.font = `${bold ? '700 ' : ''}${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textBaseline = 'top';
  const lines = cs.textOverflow === 'ellipsis' ? [fit(x, text, ew - pl - pr)] : wrapLines(x, text, ew - pl - pr);
  const maxLines = Math.max(1, Math.floor((elm.offsetHeight - pt) / lh) + 1);
  const out = lines.slice(0, maxLines);
  out.forEach((ln, i) => x.fillText(ln, -w / 2 + o.x + pl, -h / 2 + o.y + pt + i * lh + (lh - fs) / 2));
  return out;
}

const paths = {};
function drawFolder(x, body, f, w, h) {
  const icon = body.querySelector('.icon');
  drawFolderIcon(x, f.st || 'paper', f.color, -w / 2 + icon.offsetLeft, -h / 2 + icon.offsetTop, icon.offsetWidth, icon.offsetHeight, app.bg.theme().light);
  const lab = body.querySelector('.label');
  if (lab && f.name) {
    const cs = getComputedStyle(lab), fs = parseFloat(cs.fontSize);
    x.font = `${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textAlign = 'center'; x.textBaseline = 'top';
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 4;
    const lines = wrapLines(x, lab.textContent, lab.offsetWidth).slice(0, 2);
    lines.forEach((ln, i) => x.fillText(ln, 0, -h / 2 + lab.offsetTop + i * fs * 1.2));
  }
}
