// Biçimli not metni: kalın, italik, üstü çizili, fosforlu vurgu; başlık ve madde satırları; tıklanabilir bağlantılar.
//
// Model (JSON, doğrulanır):  [{k:'p'|'h'|'li', r:[{x:'metin', f:<bayraklar>}]}]
//   f: 1 kalın, 2 italik, 4 üstü çizili, 8 fosforlu (0 ise yazılmaz)
// Ekrana her zaman textContent ile yazılır (HTML yok). Tarayıcının biçim komutları (execCommand) kullanılmaz:
// biçim, modelde uygulanır ve alan modelden yeniden çizilir. Bu yüzden yapıştırılan HTML ya da
// tarayıcının eklediği etiketler nota sızamaz.
import {h} from './util.js';

export const F = {b: 1, i: 2, s: 4, m: 8};
const KINDS = ['p', 'h', 'li'];
const MAX_BLOCKS = 200, MAX_RUNS = 200;

/* ---------------- Model ---------------- */
export function blockText(b) { return b.r.map(r => r.x).join(''); }
export function toText(blocks) {
  return blocks.map(b => (b.k === 'li' ? '• ' : '') + blockText(b)).join('\n');
}
export function fromText(text) {
  return String(text || '').split('\n').map(line => ({k: 'p', r: line ? [{x: line}] : []}));
}
export function isPlain(blocks) {
  return blocks.every(b => b.k === 'p' && b.r.every(r => !r.f));
}
// Yüklenen (güvenilmeyen) veriyi temizle. maxLen: toplam karakter
export function clean(raw, maxLen) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  let left = maxLen;
  for (const b of raw.slice(0, MAX_BLOCKS)) {
    if (!b || typeof b !== 'object' || left < 0) continue;
    const k = KINDS.includes(b.k) ? b.k : 'p', r = [];
    for (const run of (Array.isArray(b.r) ? b.r : []).slice(0, MAX_RUNS)) {
      if (!run || typeof run.x !== 'string' || !run.x || left <= 0) continue;
      const x = run.x.replace(/[\r\n]+/g, ' ').slice(0, left);
      left -= x.length;
      const f = Number.isInteger(run.f) ? run.f & 15 : 0;
      r.push(f ? {x, f} : {x});
    }
    out.push({k, r: merge(r)});
    left -= 1;                                    // satır sonu
  }
  return out.length ? out : null;
}
function merge(runs) {
  const out = [];
  for (const r of runs) {
    if (!r.x) continue;
    const last = out[out.length - 1];
    if (last && (last.f || 0) === (r.f || 0)) last.x += r.x;
    else out.push(r.f ? {x: r.x, f: r.f} : {x: r.x});
  }
  return out;
}
const copy = blocks => blocks.map(b => ({k: b.k, r: b.r.map(r => ({...r}))}));

// Konum: {b: satır, o: satır içindeki karakter}
function cmp(a, b) { return a.b - b.b || a.o - b.o; }
// Bir satırı o konumdan ikiye böl: [önce, sonra]
function splitRuns(runs, o) {
  const a = [], c = [];
  let n = 0;
  for (const r of runs) {
    const L = r.x.length;
    if (n + L <= o) a.push({...r});
    else if (n >= o) c.push({...r});
    else { a.push({...r, x: r.x.slice(0, o - n)}); c.push({...r, x: r.x.slice(o - n)}); }
    n += L;
  }
  return [a, c];
}
// Seçili aralığı sil; dönüş: yeni model ve imleç
export function deleteRange(blocks, s, e) {
  if (cmp(s, e) > 0) [s, e] = [e, s];
  const B = copy(blocks);
  const [left] = splitRuns(B[s.b].r, s.o), [, right] = splitRuns(B[e.b].r, e.o);
  B.splice(s.b, e.b - s.b + 1, {k: B[s.b].k, r: merge([...left, ...right])});
  return {blocks: B, pos: {b: s.b, o: s.o}};
}
// Düz metin ekle (satırlar yeni satır olur)
export function insertText(blocks, pos, text, flags = 0) {
  const B = copy(blocks), lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const cur = B[pos.b], [left, right] = splitRuns(cur.r, pos.o);
  const run = t => (t ? [flags ? {x: t, f: flags} : {x: t}] : []);
  if (lines.length === 1) {
    cur.r = merge([...left, ...run(lines[0]), ...right]);
    return {blocks: B, pos: {b: pos.b, o: pos.o + lines[0].length}};
  }
  const kind = cur.k === 'h' ? 'p' : cur.k;
  const made = [{k: cur.k, r: merge([...left, ...run(lines[0])])}];
  for (let i = 1; i < lines.length - 1; i++) made.push({k: kind, r: run(lines[i])});
  const last = lines[lines.length - 1];
  made.push({k: kind, r: merge([...run(last), ...right])});
  B.splice(pos.b, 1, ...made);
  return {blocks: B, pos: {b: pos.b + lines.length - 1, o: last.length}};
}
// Enter: satırı böl. Boş madde satırında Enter maddeyi bitirir.
export function splitBlock(blocks, pos) {
  const B = copy(blocks), cur = B[pos.b];
  if (cur.k === 'li' && !blockText(cur)) { cur.k = 'p'; return {blocks: B, pos}; }
  const [a, c] = splitRuns(cur.r, pos.o);
  cur.r = merge(a);
  B.splice(pos.b + 1, 0, {k: cur.k === 'li' ? 'li' : 'p', r: merge(c)});
  return {blocks: B, pos: {b: pos.b + 1, o: 0}};
}
// Satır başında geri silme: başlık/madde önce düz satıra döner, sonra üstteki satırla birleşir
export function backspaceAtStart(blocks, pos) {
  const B = copy(blocks), cur = B[pos.b];
  if (cur.k !== 'p') { cur.k = 'p'; return {blocks: B, pos}; }
  if (pos.b === 0) return null;
  const prev = B[pos.b - 1], at = blockText(prev).length;
  prev.r = merge([...prev.r, ...cur.r]);
  B.splice(pos.b, 1);
  return {blocks: B, pos: {b: pos.b - 1, o: at}};
}
export function deleteAtEnd(blocks, pos) {
  if (pos.b >= blocks.length - 1) return null;
  const B = copy(blocks), cur = B[pos.b], next = B[pos.b + 1];
  cur.r = merge([...cur.r, ...next.r]);
  B.splice(pos.b + 1, 1);
  return {blocks: B, pos};
}
// Aralıktaki her karakterde bayrak var mı
export function hasFlag(blocks, s, e, flag) {
  if (cmp(s, e) > 0) [s, e] = [e, s];
  let any = false;
  for (let b = s.b; b <= e.b; b++) {
    const o0 = b === s.b ? s.o : 0, o1 = b === e.b ? e.o : blockText(blocks[b]).length;
    let n = 0;
    for (const r of blocks[b].r) {
      const a = Math.max(o0, n), z = Math.min(o1, n + r.x.length);
      if (z > a) { any = true; if (!((r.f || 0) & flag)) return false; }
      n += r.x.length;
    }
  }
  return any;
}
// Bayrağı aralıkta aç/kapat (hepsinde varsa kaldırılır)
export function toggleFlag(blocks, s, e, flag) {
  if (cmp(s, e) > 0) [s, e] = [e, s];
  const on = !hasFlag(blocks, s, e, flag), B = copy(blocks);
  for (let b = s.b; b <= e.b; b++) {
    const o0 = b === s.b ? s.o : 0, o1 = b === e.b ? e.o : blockText(B[b]).length;
    const [a, rest] = splitRuns(B[b].r, o0), [mid, z] = splitRuns(rest, o1 - o0);
    for (const r of mid) { const f = on ? (r.f || 0) | flag : (r.f || 0) & ~flag; if (f) r.f = f; else delete r.f; }
    B[b].r = merge([...a, ...mid, ...z]);
  }
  return B;
}
// Satır türünü aç/kapat (seçimdeki tüm satırlar)
export function toggleKind(blocks, s, e, kind) {
  if (cmp(s, e) > 0) [s, e] = [e, s];
  const B = copy(blocks);
  // boş satırlar madde/başlık olmaz (seçimdeki aralıklar düz kalır)
  const full = B.slice(s.b, e.b + 1).filter(b => blockText(b).trim() || s.b === e.b);
  const all = full.length > 0 && full.every(b => b.k === kind);
  for (let b = s.b; b <= e.b; b++) {
    if (!all && !blockText(B[b]).trim() && s.b !== e.b) continue;
    B[b].k = all ? 'p' : kind;
  }
  return B;
}
// "- " / "* " / "• " ile başlayan satır madde, "# " ile başlayan başlık olur
export function shortcut(blocks, pos) {
  const b = blocks[pos.b]; if (!b || b.k !== 'p') return null;
  const t = blockText(b), m = /^([-*•]|#)\s/.exec(t);
  if (!m || pos.o < 2) return null;
  const B = copy(blocks);
  const [, rest] = splitRuns(B[pos.b].r, 2);
  B[pos.b] = {k: m[1] === '#' ? 'h' : 'li', r: merge(rest)};
  return {blocks: B, pos: {b: pos.b, o: pos.o - 2}};
}

/* ---------------- Bağlantılar ---------------- */
const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"'`]{2,}/gi;
export function findLinks(text) {
  const out = [];
  for (const m of String(text).matchAll(URL_RE)) {
    let u = m[0];
    while (/[.,;:!?)\]}'"»]$/.test(u)) u = u.slice(0, -1);
    if (u.length < 5) continue;
    out.push({i: m.index, n: u.length, url: u});
  }
  return out;
}
// Açılabilir adres: yalnız http(s), boşluksuz, makul uzunlukta
export function safeUrl(u) {
  let s = String(u || '').trim();
  if (/^www\./i.test(s)) s = 'https://' + s;
  if (!/^https?:\/\/[^\s"<>`\\]{1,7000}$/i.test(s)) return null;
  try { const p = new URL(s); if (p.protocol !== 'http:' && p.protocol !== 'https:') return null; if (p.username || p.password) return null; return p.href; }
  catch (_) { return null; }
}

/* ---------------- Çizim (DOM) ---------------- */
const flagClass = f => ['r', f & 1 && 'f-b', f & 2 && 'f-i', f & 4 && 'f-s', f & 8 && 'f-m'].filter(Boolean).join(' ');
export function render(el, blocks, {edit = false} = {}) {
  el.textContent = '';
  for (const b of blocks) {
    const div = h('div', {class: 'blk k-' + b.k});
    if (!b.r.length) div.append(h('br'));
    for (const r of b.r) {
      const f = r.f || 0;
      if (edit) { div.append(h('span', {class: flagClass(f), text: r.x})); continue; }
      let i = 0;
      for (const L of findLinks(r.x)) {
        if (L.i > i) div.append(h('span', {class: flagClass(f), text: r.x.slice(i, L.i)}));
        div.append(h('span', {class: flagClass(f) + ' lnk', text: r.x.slice(L.i, L.i + L.n), dataset: {url: L.url}}));
        i = L.i + L.n;
      }
      if (i < r.x.length) div.append(h('span', {class: flagClass(f), text: r.x.slice(i)}));
    }
    el.append(div);
  }
}
// Düzenlenen alanın DOM'undan modeli oku (tarayıcının eklediği her etiket yalnız metin olarak alınır)
export function parse(el) {
  const blocks = [];
  let cur = null;
  const open = k => { cur = {k, r: []}; blocks.push(cur); };
  const flagsOf = (node, stop) => {
    let f = 0;
    for (let e = node.parentElement; e && e !== stop; e = e.parentElement) {
      const c = e.classList, t = e.tagName;
      if (c.contains('f-b') || t === 'B' || t === 'STRONG') f |= 1;
      if (c.contains('f-i') || t === 'I' || t === 'EM') f |= 2;
      if (c.contains('f-s') || t === 'S' || t === 'STRIKE' || t === 'DEL') f |= 4;
      if (c.contains('f-m') || t === 'MARK') f |= 8;
    }
    return f;
  };
  const walk = (node, blockEl) => {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) { if (n.data) { if (!cur) open('p'); cur.r.push({x: n.data.replace(/[\r\n]+/g, ' '), f: flagsOf(n, blockEl)}); } }
      else if (n.nodeType === 1) {
        if (n.tagName === 'BR') continue;
        if (n.tagName === 'DIV' || n.tagName === 'P') {         // satır içine eklenmiş yeni satır
          open(n.classList.contains('k-h') ? 'h' : n.classList.contains('k-li') ? 'li' : (cur ? cur.k === 'h' ? 'p' : cur.k : 'p'));
          walk(n, n);
        } else walk(n, blockEl);
      }
    }
  };
  for (const n of el.childNodes) {
    if (n.nodeType === 1 && n.classList.contains('blk')) {
      open(n.classList.contains('k-h') ? 'h' : n.classList.contains('k-li') ? 'li' : 'p');
      walk(n, n);
      cur = null;
    } else if (n.nodeType === 1 && n.tagName === 'BR') { if (!blocks.length) open('p'); }
    else if (n.nodeType === 1) { if (!cur) open('p'); walk(n, n); }
    else if (n.nodeType === 3 && n.data) { if (!cur) open('p'); cur.r.push({x: n.data.replace(/[\r\n]+/g, ' '), f: 0}); }
  }
  for (const b of blocks) b.r = merge(b.r.map(r => (r.f ? r : {x: r.x})));
  return blocks.length ? blocks : [{k: 'p', r: []}];
}

/* ---------------- İmleç ---------------- */
function blockEls(el) { return [...el.children].filter(e => e.classList.contains('blk')); }
function pointToPos(el, node, off) {
  const bl = blockEls(el);
  if (node === el) {
    if (off >= bl.length) { const b = Math.max(0, bl.length - 1); return {b, o: bl[b] ? bl[b].textContent.length : 0}; }
    return {b: Math.max(0, off), o: 0};
  }
  let blk = node.nodeType === 1 ? node : node.parentElement;
  while (blk && blk.parentElement !== el) blk = blk.parentElement;
  const b = Math.max(0, bl.indexOf(blk));
  if (!blk || !bl[b]) return {b: 0, o: 0};
  const r = document.createRange(); r.selectNodeContents(bl[b]);
  try { r.setEnd(node, off); } catch (_) { return {b, o: 0}; }
  return {b, o: r.toString().length};
}
export function getSel(el) {
  const sel = getSelection(); if (!sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  if (!el.contains(r.startContainer) || !el.contains(r.endContainer)) return null;
  const s = pointToPos(el, r.startContainer, r.startOffset), e = pointToPos(el, r.endContainer, r.endOffset);
  return {s, e, collapsed: r.collapsed};
}
function locate(el, pos) {
  const bl = blockEls(el), blk = bl[Math.min(pos.b, bl.length - 1)];
  if (!blk) return [el, 0];
  let left = pos.o;
  const tw = document.createTreeWalker(blk, NodeFilter.SHOW_TEXT);
  let last = null;
  for (let n = tw.nextNode(); n; n = tw.nextNode()) {
    if (left <= n.data.length) return [n, left];
    left -= n.data.length; last = n;
  }
  return last ? [last, last.data.length] : [blk, 0];
}
export function setSel(el, s, e = s) {
  const r = document.createRange();
  const [n0, o0] = locate(el, s), [n1, o1] = locate(el, e);
  r.setStart(n0, o0); r.setEnd(n1, o1);
  const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
}
export const endPos = blocks => ({b: blocks.length - 1, o: blockText(blocks[blocks.length - 1]).length});
