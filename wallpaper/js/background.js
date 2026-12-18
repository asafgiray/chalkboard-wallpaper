// Arka plan temaları ve saydam GIF katmanı.
// Bellek: tam ekran resim yerine küçük, tekrarlanan bir döşeme (tile) + CSS katmanları kullanılır.
import {app} from './app.js';
import {$, canvas, mulberry32} from './util.js';
import {THEMES, HELPER} from './config.js';
import {authHeaders} from './storage.js';

let bg, gifEl, tiles = new Map(), gifURL = '', gifImg = null;

export function init() {
  bg = $('#bg'); gifEl = $('#gif');
  app.bg = {apply, theme: () => THEMES.find(t => t.id === app.S.theme) || THEMES[0], drawTo, setGif, refreshGif, ensureGif};
}

/* ---------------- Temalar ---------------- */
const SPEC = {
  'chalk-black': {base: '#18191b', tile: 512, kind: 'chalk', vignette: 0.5},
  'chalk-green': {base: '#1e3a2c', tile: 512, kind: 'chalk', vignette: 0.45},
  'grid-dark':   {base: '#16181b', tile: 256, kind: 'grid', step: 32, line: 'rgba(255,255,255,0.075)', vignette: 0.45, grain: 10},
  'grid':        {base: '#fbfaf4', tile: 240, kind: 'grid', step: 24, line: '#cddff0', vignette: 0.08, grain: 6},
  'lined':       {base: '#fdfcf7', tile: 256, kind: 'lined', step: 32, line: '#bcd3ec', margin: '#f0a2a2', vignette: 0.08, grain: 6},
  'dots':        {base: '#fbfaf4', tile: 240, kind: 'dots', step: 24, line: '#b5c2d4', vignette: 0.08, grain: 6},
  'cork':        {base: '#c49a6c', tile: 384, kind: 'cork', vignette: 0.3}
};

function makeTile(id) {
  const k = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
  const key = id + '@' + k;
  if (tiles.has(key)) return tiles.get(key);
  const sp = SPEC[id], T = sp.tile, P = Math.round(T * k);
  const c = canvas(P, P), x = c.getContext('2d'), r = mulberry32(7);
  x.scale(k, k);
  x.fillStyle = sp.base; x.fillRect(0, 0, T, T);
  if (sp.kind === 'chalk') {
    // eski silinmiş tebeşir lekeleri (kenarlardan taşanlar karşı kenarda devam eder: dikişsiz)
    for (let i = 0; i < 14; i++) {
      const rad = (0.12 + r() * 0.3) * T, cx = r() * T, cy = r() * T, a = 0.012 + r() * 0.02;
      for (const ox of [-T, 0, T]) for (const oy of [-T, 0, T]) {
        const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, rad);
        g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(cx + ox - rad, cy + oy - rad, rad * 2, rad * 2);
      }
    }
  }
  if (sp.kind === 'cork') {
    for (let i = 0; i < 2600; i++) {
      const dark = r() < 0.6;
      x.fillStyle = dark ? `rgba(90,55,25,${0.15 + r() * 0.35})` : `rgba(255,235,200,${0.1 + r() * 0.3})`;
      const s = 0.6 + r() * 2.4; x.fillRect(r() * T, r() * T, s, s * (0.5 + r()));
    }
  }
  // gren
  const img = x.getImageData(0, 0, P, P), d = img.data, gAmt = sp.grain || 14;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * gAmt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(img, 0, 0);
  if (sp.kind === 'grid' || sp.kind === 'lined' || sp.kind === 'dots') {
    x.strokeStyle = sp.line; x.fillStyle = sp.line; x.lineWidth = 1;
    for (let p = sp.step; p <= T; p += sp.step) {
      const q = p - 0.5;
      if (sp.kind === 'grid') { x.beginPath(); x.moveTo(q, 0); x.lineTo(q, T); x.moveTo(0, q); x.lineTo(T, q); x.stroke(); }
      if (sp.kind === 'lined') { x.beginPath(); x.moveTo(0, q); x.lineTo(T, q); x.stroke(); }
      if (sp.kind === 'dots') for (let qx = sp.step; qx <= T; qx += sp.step) { x.beginPath(); x.arc(qx - sp.step / 2, p - sp.step / 2, 1.3, 0, 7); x.fill(); }
    }
  }
  const out = {canvas: c, size: T, url: ''};
  c.toBlob(b => { out.url = URL.createObjectURL(b); if (app.S && app.S.theme === id) apply(); });
  if (tiles.size > 3) { for (const [kk, v] of tiles) { if (v.url) URL.revokeObjectURL(v.url); tiles.delete(kk); break; } }
  tiles.set(key, out);
  return out;
}

export function apply() {
  const id = app.S.theme, sp = SPEC[id] || SPEC['chalk-black'], t = makeTile(id);
  const layers = [], sizes = [], repeats = [];
  if (sp.kind === 'lined') {
    layers.push(`linear-gradient(90deg,transparent 72px,${sp.margin} 72px,${sp.margin} 74px,transparent 74px)`);
    sizes.push('100% 100%'); repeats.push('no-repeat');
  }
  layers.push(`radial-gradient(ellipse at center,rgba(0,0,0,0) 45%,rgba(0,0,0,${sp.vignette}) 100%)`);
  sizes.push('100% 100%'); repeats.push('no-repeat');
  if (t.url) { layers.push(`url(${t.url})`); sizes.push(`${t.size}px ${t.size}px`); repeats.push('repeat'); }
  bg.style.backgroundColor = sp.base;
  bg.style.backgroundImage = layers.join(',');
  bg.style.backgroundSize = sizes.join(',');
  bg.style.backgroundRepeat = repeats.join(',');
  const theme = THEMES.find(x => x.id === id) || THEMES[0];
  document.body.classList.toggle('light', theme.light);
}

// Kilit ekranı görüntüsü için: aynı arka planı bir tuvale çiz
export function drawTo(x, W, H) {
  const id = app.S.theme, sp = SPEC[id] || SPEC['chalk-black'], t = makeTile(id);
  x.save();
  x.fillStyle = sp.base; x.fillRect(0, 0, W, H);
  const pat = x.createPattern(t.canvas, 'repeat');
  const k = t.canvas.width / t.size;
  pat.setTransform(new DOMMatrix().scale(1 / k));
  x.fillStyle = pat; x.fillRect(0, 0, W, H);
  if (sp.kind === 'lined') { x.fillStyle = sp.margin; x.fillRect(72, 0, 2, H); }
  const v = x.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.hypot(W, H) / 2);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${sp.vignette})`);
  x.fillStyle = v; x.fillRect(0, 0, W, H);
  if (gifImg && gifImg.complete && gifImg.naturalWidth && !gifEl.hidden) {
    x.globalAlpha = app.S.settings.gif.opacity;
    const fit = app.S.settings.gif.fit, iw = gifImg.naturalWidth, ih = gifImg.naturalHeight;
    if (fit === 'tile') { x.fillStyle = x.createPattern(gifImg, 'repeat'); x.fillRect(0, 0, W, H); }
    else {
      const s = fit === 'cover' ? Math.max(W / iw, H / ih) : Math.min(W / iw, H / ih);
      x.drawImage(gifImg, (W - iw * s) / 2, (H - ih * s) / 2, iw * s, ih * s);
    }
  }
  x.restore();
}

/* ---------------- Saydam GIF katmanı ---------------- */
// Kaynaklar: "lively:media/x.gif" (Lively > Özelleştir ile eklenen dosya),
// "helper:<id>" (yardımcı programın dosya seçicisi), "idb" (tarayıcı deposu)
export async function setGif(src) {
  app.S.settings.gif.src = src;
  await refreshGif();
  app.touch(false);
}
// Yalnız kaynak değiştiyse yeniden yükle (tahta değiştirirken GIF yeniden indirilmesin)
let loadedSrc = null;
export async function ensureGif() {
  if (app.S.settings.gif.src !== loadedSrc || (app.S.settings.gif.src.startsWith('helper:') && !gifURL)) await refreshGif();
  else styleGif();
}
export async function refreshGif() {
  const g = app.S.settings.gif;
  loadedSrc = g.src;
  if (gifURL.startsWith('blob:')) URL.revokeObjectURL(gifURL);
  gifURL = ''; gifImg = null;
  if (g.src.startsWith('lively:')) gifURL = g.src.slice(7).split('/').map(encodeURIComponent).join('/');
  else if (g.src.startsWith('helper:') && app.helper.ok) {
    try {
      const r = await fetch(`${HELPER}/media/${g.src.slice(7)}`, {cache: 'no-store', headers: authHeaders()});
      if (r.ok) gifURL = URL.createObjectURL(await r.blob());
    } catch (_) {}
  } else if (g.src === 'idb') {
    const b = await app.store.getGif();
    if (b) gifURL = URL.createObjectURL(b);
  }
  if (gifURL) { gifImg = new Image(); gifImg.src = gifURL; }
  styleGif();
}
export function styleGif() {
  const g = app.S.settings.gif;
  gifEl.style.backgroundImage = gifURL ? `url("${gifURL}")` : 'none';
  gifEl.style.opacity = g.opacity;
  gifEl.style.backgroundSize = g.fit === 'tile' ? 'auto' : g.fit;
  gifEl.style.backgroundRepeat = g.fit === 'tile' ? 'repeat' : 'no-repeat';
  // Duraklatılınca (Lively, tam ekran uygulama vb.) GIF tamamen gizlenir: kod çözme durur, işlemci boşa çalışmaz
  gifEl.hidden = !gifURL || app.paused || document.hidden;
}
app.styleGif = styleGif;
