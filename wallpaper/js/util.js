// Küçük yardımcılar

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];

// Güvenli öğe oluşturucu: metin her zaman textContent ile verilir (HTML enjeksiyonu yok)
export function h(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v;          // yalnız sabit simge SVG'leri için kullanılır
    else if (k === 'style') Object.assign(e.style, v);
    else if (k === 'vars') for (const [n, val] of Object.entries(v)) e.style.setProperty(n, val);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null) e.append(c);
  return e;
}

export const uid = () => {
  const a = new Uint8Array(8); crypto.getRandomValues(a);
  return [...a].map(b => b.toString(16).padStart(2, '0')).join('');
};
export const rand = (a, b) => a + Math.random() * (b - a);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const num = (v, d, a = -1e7, b = 1e7) => (typeof v === 'number' && Number.isFinite(v)) ? clamp(v, a, b) : d;
export const str = (v, max, d = '') => (typeof v === 'string' ? v.slice(0, max) : d);
export const isColor = c => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c);
export const color = (c, d) => (isColor(c) ? c : d);
export const oneOf = (v, list, d) => (list.includes(v) ? v : d);

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function debounce(fn, ms) {
  let t = 0;
  const d = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
  d.cancel = () => clearTimeout(t);
  d.flush = (...a) => { clearTimeout(t); return fn(...a); };
  return d;
}

// Kare başına en fazla bir kez çalıştır
export function perFrame(fn) {
  let queued = false;
  return () => {
    if (queued) return; queued = true;
    requestAnimationFrame(() => { queued = false; fn(); });
  };
}

export async function fetchT(url, ms, opts = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try { return await fetch(url, {...opts, signal: ac.signal, cache: 'no-store'}); }
  finally { clearTimeout(t); }
}

// PNG başlığındaki boyut (açılmadan önce): sıkıştırma bombalarına karşı
export function pngSize(u8) {
  if (!u8 || u8.length < 24 || u8[0] !== 0x89 || u8[1] !== 0x50 || u8[2] !== 0x4E || u8[3] !== 0x47) return null;
  const dv = new DataView(u8.buffer, u8.byteOffset, 24);
  return {w: dv.getUint32(16), h: dv.getUint32(20)};
}
export const pngSafe = s => !!s && s.w > 0 && s.h > 0 && s.w <= 16384 && s.h <= 16384 && s.w * s.h <= 40e6;

export const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));

export function canvas(w, h) {
  const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c;
}

// Metni verilen genişliğe sar (tuval çizimi için). Sonuç önbelleğe alınır: kilit ekranı resmi her
// değişiklikte yeniden çizilir, ama notların çoğu değişmemiştir.
const wrapCache = new Map();
export function wrapLines(x, text, maxW) {
  const key = x.font + '|' + Math.round(maxW) + '|' + text;
  const hit = wrapCache.get(key);
  if (hit) { wrapCache.delete(key); wrapCache.set(key, hit); return hit; }
  const out = wrapNow(x, text, maxW);
  wrapCache.set(key, out);
  if (wrapCache.size > 1500) wrapCache.delete(wrapCache.keys().next().value);
  return out;
}
function wrapNow(x, text, maxW) {
  const out = [];
  String(text || '').split('\n').forEach(par => {
    let line = '';
    for (const word of par.split(/(\s+)/)) {
      const test = line + word;
      if (x.measureText(test).width <= maxW) { line = test; continue; }
      if (line.trim()) { out.push(line.trimEnd()); line = word.trimStart(); }
      else line = word;
      while (x.measureText(line).width > maxW && line.length > 1) {   // tek başına çok uzun kelime
        let i = line.length;
        while (i > 1 && x.measureText(line.slice(0, i)).width > maxW) i--;
        out.push(line.slice(0, i)); line = line.slice(i);
      }
    }
    out.push(line.trimEnd());
  });
  return out;
}

// Rengi koyulaştır (CSS filter: brightness(k) karşılığı). Satır içi stil gerektirmez (katı CSP).
export function shade(hex, k = 0.82) {
  const m = /^#([0-9a-f]{6})$/i.exec(String(hex));
  if (!m) return hex;
  const n = parseInt(m[1], 16), c = v => Math.round(Math.min(255, v * k)).toString(16).padStart(2, '0');
  return '#' + c(n >> 16) + c((n >> 8) & 255) + c(n & 255);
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
export function dragScroll(root) {
  let busy = false;                                   // sürükleme sürerken gelen ikinci "basış" yok sayılır
  root.addEventListener('pointerdown', e => {
    if (e.button !== 0 && e.button !== 1) return;
    if (busy) { e.stopPropagation(); e.preventDefault(); return; }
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
      busy = false;
      window.removeEventListener('pointermove', mv, true); window.removeEventListener('pointerup', up, true); window.removeEventListener('pointercancel', up, true);
      sc.classList.remove('drag-scrolling');
      if (moved) {                                    // kaydırma bir tıklama sayılmasın (emoji eklenmesin)
        const kill = c => { c.stopPropagation(); c.preventDefault(); window.removeEventListener('click', kill, true); };
        window.addEventListener('click', kill, true);
        setTimeout(() => window.removeEventListener('click', kill, true), 0);
      }
    };
    busy = true;
    window.addEventListener('pointermove', mv, true); window.addEventListener('pointerup', up, true); window.addEventListener('pointercancel', up, true);
  }, true);
}

