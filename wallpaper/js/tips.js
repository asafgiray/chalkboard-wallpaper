// Özellik ipuçları: bir özellik tahtada İLK KEZ etkin olunca (masaüstü alanı eklenince, ilk not yapışınca,
// ilk ok çekilince...) yanında kısa bir anlatım açılır. Her özellik için bir kez gösterilir; yazmayı ve
// çizmeyi engellemez, odağı almaz. Ayarlar > Gelişmiş'ten kapatılır; "Rehberi yeniden başlat" sıfırlar.
import {app} from './app.js';
import {h, clamp} from './util.js';
import {T} from './i18n.js';
import * as gesture from './gesture.js';

const AUTO_CLOSE = 60000;
const HOLD = 'Basılı tut: renk, boyut, sabitleme ve silme.';
const vis = (el, sel) => { const n = el && el.querySelector(sel); return !!n && !n.hidden; };
// anahtar -> adımlar: [hedef, başlık, açıklama, koşul?]   hedef: '#id' ekrandaki düğme, '.sınıf' öğenin içi, '' öğenin kendisi
const TIPS = {
  desk: [
    ['.d-grid', 'Masaüstü alanı', 'Masaüstündeki dosya ve kısayolların burada, canlı. Birine dokununca açılır; masaüstüne yeni dosya koyunca burada da belirir.'],
    ['.d-nav', 'Dosyalar arasında gez', 'Fareyi ▲ ya da ▼ üstünde beklet: liste kendiliğinden kayar. Sağdaki çubuğu ya da dosyaların arasındaki boşluğu tutup çekebilirsin. Lively, fare tekerleğini duvar kâğıdına iletmiyor.', el => vis(el, '.d-nav')],
    ['.g-head', 'Taşı, boyutlandır, ayarla', 'Başlığından tutup taşı, kenarlarından ya da köşelerinden boyutlandır. Oka dokununca katlanır. Başlığa basılı tut: simge boyutu, sıralama, renk.']],
  group: [
    ['.g-head', 'Çerçeve', 'Başlığını yaz ve Enter\'a bas. Sonra notları, klasörleri ve resimleri içine sürükle.'],
    ['', 'Hepsi birlikte', 'Başlığından tutup taşıyınca içindekiler de gelir. Kenarlarından boyutlandır; oka dokununca katlanır.']],
  note: [
    ['', 'Yapışkan not', 'Başlığı yaz, Enter ile içeriğe geç. Satır başında "- " madde, "# " başlık yapar. Bitince boş bir yere dokun.'],
    ['', 'Notu ayarla', 'Kenarlarından ya da köşelerinden boyutlandır. Basılı tut: renk, yapılacaklar listesi, yazı boyutu, sabitleme ve silme.']],
  list: [
    ['', 'Yapılacaklar listesi', 'Enter yeni madde açar. Kutuya dokununca madde işaretlenir. Basılı tutunca düz nota çevirebilirsin.']],
  sticker: [['', 'Emoji çıkartma', 'Sürükleyerek taşı. Basılı tut: başka bir emoji seç, boyutunu değiştir, sabitle ya da sil.']],
  arrow: [['', 'Mıknatıslı ok', 'Bağlı öğeyi taşıyınca ok da peşinden gelir. Oka dokun: renk, kalınlık, kıvrım, yön ve silme.']],
  shortcut: [['', 'Kısayol', 'Dokununca dosya ya da uygulama açılır. Sürükleyerek taşı. Basılı tut: adını değiştir, boyut, sabitle, sil.']],
  folder: [['', 'Klasör', 'Dokununca Dosya Gezgini\'nde açılır. Basılı tut: adını, simgesini, rengini ya da bağlı klasörü değiştir.']],
  image: [['', 'Resim', 'Sürükleyerek taşı. Basılı tut: boyut, çerçeve biçimi (fotoğraf, bant, çerçevesiz), sabitleme ve silme.']],
  clock: [['', 'Tebeşir saat', 'Kendiliğinden güncellenir. Basılı tut: renk, yazı biçimi, 12/24 saat ve tarihi gizleme.']],
  calendar: [['', 'Takvim yaprağı', 'Gün değişince kendiliğinden yenilenir. Basılı tut: dört tasarımdan birini seç (yaprak, ay, tebeşir, hafta), rengini ve boyutunu değiştir.']],
  pen: [['#fab', 'Çizim', 'Yanlış çizersen menüdeki geri al okuna dokun. Çizmeyi bitirince Esc\'e bas ya da menüde kaleme yeniden dokun; araç bırakılır.']],
  marker: [['#fab', 'Fosforlu kalem', 'Yarı saydam boyar, altındaki yazı okunur kalır. Rengi ve kalınlığı menüden seç; Esc aracı bırakır.']],
  eraser: [['#fab', 'Silgi', 'Yalnız çizimleri siler; notlara ve emojilere dokunmaz. Hepsini birden silmek için menüdeki "Tüm çizimleri sil"i kullan.']],
  shape: [['#fab', 'Şekil', 'Kutu, daire ya da çizgi menüden seçilir. Çizgi yatay, dikey ve 45 dereceye kendiliğinden oturur.']],
  select: [['#selbar', 'Kement', 'Seçimin içinden tutup sürükle: çizimler ve notlar birlikte taşınır. Buradan kopyala, çerçeveye al ya da sil; Esc seçimi bırakır.']],
  boards: [['#board-chip', 'Yeni tahta', 'Her tahtanın kendi çizimi, notları ve arka planı vardır. Geçmek için buraya dokunup tahtanın adını seç. Kilit ekranında açık olan tahta görünür.']],
  focus: [['#eye', 'Odak modu', 'Tahta gizlendi, silinmedi. Aynı göz simgesine dokununca ya da yeni bir şey ekleyince geri gelir.']]
};
export const TIP_KEYS = Object.keys(TIPS);

let cur = null, force = false;
const state = () => app.S.settings.tips;

export function init() {
  app.tips = {show, close, reset, isOpen: () => (cur ? cur.key : null), setOn, force: v => { force = v; }, keys: TIP_KEYS};
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
}
// key: özellik; id: tahtadaki öğenin (ya da okun) kimliği
export function show(key, id = null) {
  if (!app.S || !TIPS[key] || (navigator.webdriver && !force)) return false;
  const st = state();
  if (st.off || st.seen[key] || document.querySelector('#coach')) return false;     // ilk açılış rehberi sürüyor
  close();
  st.seen[key] = true; app.touch(false);
  const card = h('div', {id: 'tip', class: 'glass', role: 'status', 'aria-live': 'polite'});
  // Basınca yazılan notun odağı kaybolmasın, tahtada çizim başlamasın
  card.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); app.activity && app.activity(); });
  card.addEventListener('mousedown', e => e.preventDefault());
  const ring = h('div', {class: 'coach-ring tip-ring'});
  document.body.append(ring, card);
  cur = {key, id, i: 0, card, ring, board: app.S.id, t0: performance.now(), last: '', timer: setInterval(follow, 200)};
  draw();
  return true;
}
export function close() {
  if (!cur) return;
  clearInterval(cur.timer); cur.card.remove(); cur.ring.remove(); cur = null;
}
export function reset() { state().seen = {}; app.touch(false); }
export function setOn(on) { const st = state(); if (on) delete st.off; else { st.off = true; close(); } app.touch(false); }

const itemEl = () => cur.id && (app.items.el(cur.id) || document.querySelector(`#arrows [data-id="${CSS.escape(cur.id)}"],#arrows-live [data-id="${CSS.escape(cur.id)}"]`));
const steps = () => TIPS[cur.key].filter(s => !s[3] || s[3](itemEl()));
function target() {
  const st = steps(), sel = st[Math.min(cur.i, st.length - 1)][0];
  if (sel.startsWith('#')) { const e = document.querySelector(sel); return e && !e.hidden ? e : null; }
  const el = itemEl(); if (!el) return null;
  return sel ? el.querySelector(sel) || el : el.querySelector('.body') || el;
}
function draw() {
  const st = steps(), n = cur.n = st.length, i = cur.i = clamp(cur.i, 0, n - 1), [, t, d] = st[i], c = cur.card;
  const btn = (cls, label, fn) => h('button', {class: 'txt ' + cls, text: label, onclick: fn});
  c.textContent = '';
  c.append(h('div', {class: 'co-step', text: T('İpucu') + (n > 1 ? ` · ${i + 1} / ${n}` : '')}), h('div', {class: 'co-title', text: T(t)}), h('div', {class: 'co-text', text: T(d)}),
    h('div', {class: 'co-btns'},
      btn('tip-off', T('İpuçlarını kapat'), () => { setOn(false); app.ui.toast(T('İpuçları kapatıldı. Ayarlar > Gelişmiş bölümünden yeniden açabilirsin.')); }),
      h('span', {class: 'grow'}),
      i > 0 ? btn('tip-back', T('Geri'), () => { cur.i--; draw(); }) : null,
      btn('primary tip-next', i < n - 1 ? T('İleri') : T('Anladım'), () => { if (cur.i < steps().length - 1) { cur.i++; draw(); } else close(); })));
  cur.last = ''; follow();
}
const area = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
// Hedefin yanında, onu ve açık menüleri örtmeyen en yakın yer
function spot(r, cw, ch) {
  const near = {left: r.left - 15, top: r.top - 15, right: r.right + 15, bottom: r.bottom + 15};      // halkaya değmesin
  const avoid = [[near, r.width * r.height > innerWidth * innerHeight * 0.4 ? 0.2 : 4]];
  for (const s of ['#panel', '#fab', '#ctx', '#fmtbar', '#selbar', '#eye']) {
    const e = document.querySelector(s); if (e && !e.hidden && e.offsetWidth) avoid.push([e.getBoundingClientRect(), 3]);
  }
  for (const e of document.querySelectorAll('#items .item:not(.frame)')) avoid.push([e.getBoundingClientRect(), 0.15]);
  const X = [r.right + 18, r.left - cw - 18, r.left, r.right - cw, r.left + r.width / 2 - cw / 2], Y = [r.bottom + 18, r.top - ch - 18, r.top, r.bottom - ch, r.top + r.height / 2 - ch / 2];
  for (let k = 0; k <= 8; k++) { X.push(12 + (innerWidth - cw - 24) * k / 8); Y.push(12 + (innerHeight - ch - 24) * k / 8); }
  let best = null;
  for (const x0 of X) for (const y0 of Y) {
    const x = clamp(x0, 10, Math.max(10, innerWidth - cw - 10)), y = clamp(y0, 10, Math.max(10, innerHeight - ch - 10)), b = {left: x, top: y, right: x + cw, bottom: y + ch};
    let s = Math.hypot(Math.max(r.left - b.right, 0, b.left - r.right), Math.max(r.top - b.bottom, 0, b.top - r.bottom)) * 12 + Math.abs(y + ch / 2 - (r.top + r.height / 2)) * 0.5;
    for (const [q, w] of avoid) s += area(b, q) * w;
    if (!best || s < best.s) best = {x, y, s};
  }
  return best;
}
// Öğe taşınınca halka ve kart peşinden gelir; öğe silinince ya da tahta değişince ipucu kapanır
function follow() {
  if (!cur) return;
  if (!app.S || app.S.id !== cur.board || performance.now() - cur.t0 > AUTO_CLOSE || document.querySelector('#coach')) { close(); return; }
  if (steps().length !== cur.n) { draw(); return; }          // ör. dosyalar yüklendi, kaydırma adımı eklendi
  const el = target();
  if (!el) { close(); return; }
  const r = el.getBoundingClientRect(), ctx = document.querySelector('#ctx'), dragging = !!gesture.active();
  const key = [r.left, r.top, r.width, r.height, ctx.hidden, dragging].map(v => (typeof v === 'number' ? Math.round(v) : v)).join();
  if (key === cur.last) return;
  cur.last = key;
  const {ring, card} = cur;
  ring.hidden = dragging; card.classList.toggle('away', dragging);
  ring.style.transform = `translate(${Math.round(r.left - 6)}px,${Math.round(r.top - 6)}px)`;
  ring.style.width = r.width + 12 + 'px'; ring.style.height = r.height + 12 + 'px';
  if (dragging) return;
  const p = spot(r, card.offsetWidth, card.offsetHeight);
  card.style.transform = `translate(${Math.round(p.x)}px,${Math.round(p.y)}px)`;
}
