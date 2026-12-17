// Kilit ekranı görüntüsü.
// Windows kilit ekranında tek bir resim gösterir (her ekrana aynısı). Bu yüzden tüm tahta
// (iki ekranın içeriği birlikte) ana ekran boyutundaki tek bir resme sığdırılır: tek ekrana
// inildiğinde ekranda görülen düzenin aynısı.
import {app} from './app.js';
import {canvas, wrapLines} from './util.js';
import {FOLDER_PATHS} from './config.js';

const MAX_W = 3840, MAX_H = 2160;

export function init() { app.composite = {render, renderCanvas, exportPNG}; }

// Tahtanın içeriği (mürekkep, oklar, öğeler) dünya koordinatında
function drawContent(x) {
  const W = app.S.world.w, H = app.S.world.h;
  x.drawImage(app.ink.source(), 0, 0, W, H);
  app.arrows.drawTo(x);
  const items = [...app.S.items].sort((a, b) => (a.z || 0) - (b.z || 0));
  for (const it of items) {
    const el = app.items.el(it.id); if (!el) continue;
    const body = el.querySelector('.body'); if (!body) continue;
    const w = body.offsetWidth, h = body.offsetHeight;
    x.save();
    x.translate(it.x + w / 2, it.y + h / 2); x.rotate((it.rot || 0) * Math.PI / 180);
    if (it.type === 'note') drawNote(x, body, it, w, h);
    else if (it.type === 'sticker') x.drawImage(body, -w / 2, -h / 2, w, h);
    else drawFolder(x, body, it, w, h);
    x.restore();
  }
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
  if (!app.S.settings.focus) { x.save(); x.translate(ox, oy); x.scale(s, s); drawContent(x); x.restore(); }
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
  const band = w * 0.15;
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
  } else textBox(x, body.querySelector('.note-text'), n.text, false, body, w, h);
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
  const lines = wrapLines(x, text, ew - pl - pr);
  const maxLines = Math.max(1, Math.floor((elm.offsetHeight - pt) / lh) + 1);
  const out = lines.slice(0, maxLines);
  out.forEach((ln, i) => x.fillText(ln, -w / 2 + o.x + pl, -h / 2 + o.y + pt + i * lh + (lh - fs) / 2));
  return out;
}

const paths = {};
function drawFolder(x, body, f, w, h) {
  const icon = body.querySelector('.icon'), iw = icon.offsetWidth, ih = icon.offsetHeight, s = iw / 100;
  for (const k in FOLDER_PATHS) paths[k] = paths[k] || new Path2D(FOLDER_PATHS[k]);
  x.save();
  x.translate(-w / 2 + icon.offsetLeft, -h / 2 + icon.offsetTop); x.scale(s, ih / 80);
  x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
  x.fillStyle = f.color; x.filter = 'brightness(.82)'; x.fill(paths.back); x.filter = 'none';
  x.shadowColor = 'transparent';
  x.fillStyle = '#fbfaf6'; x.fill(paths.paper);
  x.fillStyle = f.color; x.fill(paths.front);
  x.restore();
  const lab = body.querySelector('.label');
  if (lab && f.name) {
    const cs = getComputedStyle(lab), fs = parseFloat(cs.fontSize);
    x.font = `${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textAlign = 'center'; x.textBaseline = 'top';
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 4;
    const lines = wrapLines(x, f.name, lab.offsetWidth).slice(0, 2);
    lines.forEach((ln, i) => x.fillText(ln, 0, -h / 2 + lab.offsetTop + i * fs * 1.2));
  }
}
