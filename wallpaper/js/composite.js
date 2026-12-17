// Kilit ekranı görüntüsü.
// Windows kilit ekranında tek bir resim gösterir (her ekrana aynısı). Bu yüzden tüm tahta
// (iki ekranın içeriği birlikte) ana ekran boyutundaki tek bir resme sığdırılır: tek ekrana
// inildiğinde ekranda görülen düzenin aynısı.
import {app} from './app.js';
import {canvas, wrapLines} from './util.js';
import {FOLDER_PATHS} from './config.js';

const MAX_W = 3840, MAX_H = 2160;

export function init() { app.composite = {render, renderCanvas}; }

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
  x.save(); x.translate(ox, oy); x.scale(s, s);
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
  x.restore();
  return c;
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
  const t = body.querySelector('.note-title'), b = body.querySelector('.note-text');
  for (const [elm, text, bold] of [[t, n.title, true], [b, n.text, false]]) {
    if (!elm || !text) continue;
    const cs = getComputedStyle(elm), fs = parseFloat(cs.fontSize);
    const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight), pt = parseFloat(cs.paddingTop);
    const ew = elm.offsetWidth, top = elm.offsetTop, lh = parseFloat(cs.lineHeight) || fs * 1.25;
    x.font = `${bold ? '700 ' : ''}${fs}px ${cs.fontFamily}`; x.fillStyle = cs.color; x.textBaseline = 'top';
    const lines = wrapLines(x, text, ew - pl - pr);
    const maxLines = Math.max(1, Math.floor((elm.offsetHeight - pt) / lh) + 1);
    lines.slice(0, maxLines).forEach((ln, i) => x.fillText(ln, -w / 2 + pl, -h / 2 + top + pt + i * lh + (lh - fs) / 2));
  }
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
