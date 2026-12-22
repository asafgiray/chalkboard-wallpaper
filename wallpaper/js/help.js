// Yardım (? düğmesi): aranabilir özellik listesi ve "Göster", ilk açılış rehberi, hata bildirimi.
// Hata bildirimi GitHub'da hazır doldurulmuş bir "issue" sayfası açar; gönderen kullanıcının kendisidir.
// Sayfa internete bağlanmaz: adresi yardımcı program varsayılan tarayıcıda açar.
import {app} from './app.js';
import {h, clamp} from './util.js';
import {ICONS, APP_VERSION} from './config.js';
import {T, getLang} from './i18n.js';
import {attachDedupe} from './dedupe.js';

const REPO = 'https://github.com/asafgiray/chalkboard-wallpaper';

// [simge, başlık, açıklama, nerede]  nerede: 'tool:<ad>' menüdeki araç düğmesi, '#id' bir düğme, null yok
const TOPICS = [
  ['pen', 'Kalem ve tebeşir', 'Çizmek için. Renk ve kalınlık seçilir; istediğin özel rengi de seçebilirsin.', 'tool:pen'],
  ['marker', 'Fosforlu kalem', 'Yarı saydam boyar, altındaki yazı okunur kalır.', 'tool:marker'],
  ['eraser', 'Silgi', 'Çizimleri siler. "Tüm çizimleri sil" de burada; geri alınabilir.', 'tool:eraser'],
  ['shape', 'Şekil', 'Kutu, daire ve düz çizgi. Çizgi yatay, dikey ve 45 dereceye kendiliğinden oturur.', 'tool:shape'],
  ['note', 'Yapışkan not ve yapılacaklar', 'Not aracını seç, tahtaya dokun. Basılı tutunca notu yapılacaklar listesine çevirebilirsin.', 'tool:note'],
  ['text', 'Not biçimleri', 'Yazarken notun üstünde çıkan çubuk: kalın, italik, üstü çizili, vurgu, başlık, madde. Satır başında "- " madde, "# " başlık yapar.', 'tool:note'],
  ['open', 'Bağlantılar', 'Nottaki bir adrese dokununca önce sorulur, onaylarsan tarayıcıda açılır.', 'tool:note'],
  ['emoji', 'Emoji çıkartma', '500\'den fazla emoji; en sık kullandıkların en üstte.', 'tool:emoji'],
  ['arrow', 'Mıknatıslı ok', 'Bir öğeden diğerine sürükle: ok yapışır, öğe taşınınca peşinden gelir.', 'tool:arrow'],
  ['select', 'Kement', 'Bir alanın etrafını çiz: çizimler dahil her şeyi taşı, kopyala, sil ya da çerçeveye al.', 'tool:select'],
  ['desktop', 'Masaüstü alanı', 'Masaüstündeki dosya ve kısayollar gerçek simgeleriyle tahtada; dokununca açılır. Ekle menüsünde.', 'tool:add'],
  ['frame', 'Çerçeve (grup)', 'Öğeleri bir başlık altında topla. Başlığından tutup taşı; sağ alttan boyutlandır; katla.', 'tool:add'],
  ['shortcut', 'Kısayol ve klasör', 'Bir dosyayı, uygulamayı ya da klasörü tahtaya koy; dokununca açılır. Ekle menüsünde.', 'tool:add'],
  ['image', 'Resim', 'Bir fotoğrafı ya da görseli tahtaya iğnele. Ekle menüsünde.', 'tool:add'],
  ['clock', 'Saat ve takvim yaprağı', 'Tebeşir saat ve her gün kendiliğinden kopan takvim. Basılı tutunca renk ve biçim seçilir.', 'tool:add'],
  ['search', 'Arama', 'Tüm tahtalarında not, liste, kısayol ve çerçeve arar.', '#search'],
  ['boards', 'Tahtalar', 'İş, Ev, Ders… 10 tahtaya kadar. Menünün üstündeki tahta adına dokun.', '#board-chip'],
  ['undo', 'Geri al ve yinele', 'Her şey geri alınabilir. Ctrl+Z bilerek yok: Windows masaüstünde son dosya işlemini geri alır.', '#undo'],
  ['pin', 'Basılı tut', 'Her öğenin rengi, boyutu, sabitleme ve silme ayarları, üzerine basılı tutunca açılır.', null],
  ['help', 'Özellik ipuçları', 'Bir özelliği ilk kez kullandığında kısa bir anlatım açılır. "Rehberi yeniden başlat" ipuçlarını da baştan gösterir.', null],
  ['eye', 'Odak modu', 'Göz simgesi tahtayı tek dokunuşla gizler ve geri getirir.', '#eye'],
  ['settings', 'Arka plan', '7 zemin ve saydam GIF katmanı Ayarlar\'da; her tahtanın kendi zemini olur.', 'tool:settings'],
  ['save', 'Yedek ve PNG', 'Tek dosyalık yedek, haftalık otomatik yedek ve PNG olarak kaydetme Ayarlar\'da.', 'tool:settings'],
  ['image', 'Kilit ekranı', 'Win + L\'ye basınca tahtan orada görünür (yardımcı program gerekir).', null],
  ['menu', 'Araç bırakma', 'Esc ya da bir süre dokunmamak seçili aracı bırakır; masaüstünde yanlışlıkla çizilmez.', '#fab']
];
const CATEGORIES = ['Çizim', 'Notlar', 'Masaüstü alanı ve kısayollar', 'Kaydetme ve yedek', 'Kilit ekranı', 'Kurulum ve yardımcı program',
                    'Görünüm ve dil', 'Yavaşlık', 'Diğer'];

const errors = [];
let mode = 'list', query = '';

export function init() {
  // Son hatalar (yalnız mesaj ve dosya adı; tahta içeriği değil) hata bildirimine eklenebilsin
  const keep = m => { errors.push(String(m).replace(/[\r\n]+/g, ' ').slice(0, 160)); if (errors.length > 5) errors.shift(); };
  addEventListener('error', e => keep((e.message || 'error') + (e.filename ? ' @' + e.filename.split('/').pop() + ':' + e.lineno : '')));
  addEventListener('unhandledrejection', e => keep('promise: ' + (e.reason && e.reason.message || e.reason)));
  app.help = {build, startTour, maybeTour, show: pulse, reportUrl, resetMode: () => { mode = 'list'; }};
}

/* ---------------- "Göster": düğmeyi parlat ---------------- */
function targetEl(where) {
  if (!where) return null;
  if (where.startsWith('tool:')) return document.querySelector(`#tools [data-tool="${where.slice(5)}"]`);
  return document.querySelector(where);
}
function ensureMenu(where) {
  const panel = document.querySelector('#panel');
  if (where && where !== '#fab' && where !== '#eye' && panel.hidden) document.querySelector('#fab').click();
}
export function pulse(where) {
  ensureMenu(where);
  const el = targetEl(where); if (!el) return;
  const r = el.getBoundingClientRect(), ring = h('div', {class: 'coach-ring pulse'});
  ring.style.transform = `translate(${Math.round(r.left - 6)}px,${Math.round(r.top - 6)}px)`;
  ring.style.width = r.width + 12 + 'px'; ring.style.height = r.height + 12 + 'px';
  document.body.append(ring);
  setTimeout(() => ring.remove(), 2600);
}

/* ---------------- Yardım paneli ---------------- */
const norm = s => String(s).toLocaleLowerCase(getLang() === 'tr' ? 'tr' : 'en').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
export function build(sub) {
  const U = app.ui;
  sub.classList.add('help');
  if (mode === 'report') { buildReport(sub); return; }
  const inp = h('input', {type: 'search', class: 'search-input', placeholder: T('Bir özelliği ara: kement, yedek, saat…'), value: query, 'aria-label': T('Yardımda ara')});
  attachDedupe(inp);
  const list = h('div', {class: 'help-list'});
  const draw = () => {
    query = inp.value; list.textContent = '';
    const q = norm(query.trim());
    const rows = TOPICS.filter(([, t, d]) => !q || norm(T(t)).includes(q) || norm(T(d)).includes(q));
    if (!rows.length) { list.append(U.hint(T('Bulunamadı.'))); return; }
    for (const [icon, t, d, where] of rows) {
      list.append(h('div', {class: 'help-row'},
        h('span', {class: 'hr-ic', html: ICONS[icon] || ICONS.note}),
        h('span', {class: 'hr-tx'}, h('b', {text: T(t)}), h('span', {text: T(d)})),
        where ? h('button', {class: 'hr-show', text: T('Göster'), onclick: () => { const w = where; app.ui.selectNone(); pulse(w); }}) : null));
    }
  };
  inp.addEventListener('input', draw);
  inp.addEventListener('keydown', e => { e.stopPropagation(); app.activity && app.activity(); if (e.key === 'Escape') { inp.blur(); app.ui.selectNone(); } });
  sub.append(inp, list);
  sub.append(U.row(U.textButton(ICONS.boards, T('Rehberi yeniden başlat'), () => { app.ui.selectNone(true); app.tips.reset(); app.tips.setOn(true); startTour(); }, 'wide help-tour'),
                   U.textButton(ICONS.edit, T('Hata bildir'), () => { mode = 'report'; app.ui.refresh(); }, 'wide help-report')));
  sub.append(h('div', {class: 'hint help-ver', text: 'Chalkboard ' + APP_VERSION + ' · ' + T('Yardımcı program') + ': ' + (app.helper.ok ? T('sürüm {v}', {v: app.helper.version}) : T('bağlı değil'))}));
  draw();
  setTimeout(() => { if (inp.isConnected) inp.focus(); }, 0);
}

/* ---------------- Hata bildirimi ---------------- */
function techInfo() {
  const S = app.S, counts = {};
  for (const it of S.items) counts[it.type] = (counts[it.type] || 0) + 1;
  const ua = navigator.userAgent, win = /Windows NT ([\d.]+)/.exec(ua), chrome = /(?:Edg|Chrome)\/([\d.]+)/.exec(ua);
  return [
    `Chalkboard: ${APP_VERSION}`,
    `Helper: ${app.helper.ok ? 'v' + app.helper.version + (app.helper.enc ? ', encrypted' : '') + (app.helper.lockscreen ? ', lockscreen' : '') : 'not connected'}`,
    `Windows NT: ${win ? win[1] : '?'} · WebView: ${chrome ? chrome[1] : '?'}`,
    `Language: ${getLang()} · Screen: ${screen.width}x${screen.height} @${(devicePixelRatio || 1).toFixed(2)} · Board: ${S.world.w}x${S.world.h} · Theme: ${S.theme}`,
    `Items: ${Object.entries(counts).map(([k, v]) => k + ' ' + v).join(', ') || 'none'} · Arrows: ${S.arrows.length} · Boards: ${app.store.boards.list().length}`,
    errors.length ? 'Recent errors:\n' + errors.map(e => '- ' + e).join('\n') : 'Recent errors: none'
  ].join('\n');
}
export function reportUrl(cat, text, withTech) {
  const desc = String(text || '').trim().slice(0, 1500);
  const title = `[${cat}] ` + (desc ? desc.split('\n')[0].slice(0, 70) : T('Hata bildirimi'));
  const body = `**${T('Kategori')}:** ${cat}\n\n**${T('Açıklama')}:**\n${desc || '-'}\n\n` +
    (withTech ? '<details><summary>' + T('Teknik bilgiler') + '</summary>\n\n```\n' + techInfo() + '\n```\n</details>\n' : '');
  return `${REPO}/issues/new?labels=bug&title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
}
function buildReport(sub) {
  const U = app.ui;
  sub.firstChild.textContent = T('Hata bildir');
  const sel = h('select', {class: 'rep-cat', 'aria-label': T('Kategori')}, CATEGORIES.map(c => h('option', {value: c, text: T(c)})));
  const txt = h('textarea', {class: 'rep-text', rows: '5', maxlength: '1500', placeholder: T('Ne oldu? Ne bekliyordun? (isteğe bağlı)'), 'aria-label': T('Açıklama')});
  attachDedupe(txt);
  for (const e of [sel, txt]) e.addEventListener('keydown', ev => { ev.stopPropagation(); app.activity && app.activity(); });
  const chk = h('input', {type: 'checkbox', checked: true, id: 'rep-tech'});
  const pre = h('pre', {class: 'rep-pre', text: techInfo()});
  const det = h('details', {class: 'rep-det'}, h('summary', {text: T('Neler eklenecek?')}), pre);
  sub.append(U.title(T('Kategori')), sel, U.title(T('Açıklama')), txt,
    h('label', {class: 'rep-chk', for: 'rep-tech'}, chk, h('span', {text: T('Teknik bilgileri ekle (sürüm, Windows, ekran; notların ve dosya adların eklenmez)')})), det,
    U.hint(T('GitHub\'da hazır doldurulmuş bir sayfa açılır; göndermeden önce görebilir ve değiştirebilirsin. Göndermek için GitHub hesabı gerekir.')),
    U.row(U.textButton(ICONS.open, T('GitHub\'da aç'), async () => {
      const cat = sel.value, url = reportUrl(T(cat) === cat ? cat : cat + ' / ' + T(cat), txt.value, chk.checked);
      const H = app.helper;
      if (H.ok && H.paired && H.version >= 6) {
        try { if (await app.store.helperApi.openUrl(url)) { U.toast(T('Tarayıcıda açıldı. Göndermek için GitHub\'da "Submit new issue"a bas.')); mode = 'list'; app.ui.selectNone(true); return; } }
        catch (_) {}
      }
      try { await navigator.clipboard.writeText(url); U.toast(T('Bağlantı kopyalandı: tarayıcının adres çubuğuna yapıştır.'), {ms: 9000}); }
      catch (_) { U.toast(T('Açılamadı. Yardımcı programı güncellemek için ChalkboardWallpaper-Setup.exe dosyasını çalıştır.'), {ms: 9000}); }
    }, 'wide primary rep-send'), U.textButton('', T('Vazgeç'), () => { mode = 'list'; app.ui.refresh(); })));
}
export const resetMode = () => { mode = 'list'; };

/* ---------------- İlk açılış rehberi ---------------- */
const STEPS = [
  [null, 'Hoş geldin! 👋', 'Masaüstün artık bir tahta: yaz, çiz, not yapıştır, masaüstündeki dosyalarını tahtaya al. Kısa bir tur atalım.'],
  ['#fab', 'Menü', 'Her şey bu düğmenin arkasında. Bir araç seçince simgesi burada görünür.'],
  ['tool:pen', 'Çiz', 'Kalem, tebeşir, fosforlu kalem, silgi ve şekiller. Bir araç seç ve tahtaya çiz.'],
  ['tool:note', 'Not ve yapılacaklar', 'Not aracını seç, tahtaya dokun. Yazarken kalın, madde, vurgu gibi biçimler çıkar.'],
  ['tool:add', 'Ekle', 'Masaüstü alanı, çerçeve, kısayol, resim, saat ve takvim buradan eklenir.'],
  ['tool:select', 'Kement', 'Bir alanın etrafını çiz; çizimleri ve notları birlikte taşı, kopyala ya da çerçeveye al.'],
  ['#help', 'Unutursan', 'Bir özelliğin ne işe yaradığını ya da nerede olduğunu bu ? düğmesinde ara. Hata bildirmek de burada.'],
  [null, 'Son ipucu', 'Bir öğeye basılı tut: renk, boyut, sabitleme ve silme. Esc seçili aracı bırakır. İyi çizimler!']
];
let tour = null;
export function maybeTour() {
  if (!app.S || app.S.settings.tour || navigator.webdriver) return;
  setTimeout(() => { if (!app.S.settings.tour && !tour) startTour(); }, 1400);
}
export function startTour() {
  endTour(false);
  app.tips && app.tips.close();
  const card = h('div', {id: 'coach', class: 'glass', role: 'dialog', 'aria-live': 'polite'});
  const ring = h('div', {class: 'coach-ring'});
  card.addEventListener('pointerdown', e => e.stopPropagation());
  document.body.append(ring, card);
  tour = {i: 0, card, ring};
  showStep();
}
function showStep() {
  const {i, card, ring} = tour, [where, t, d] = STEPS[i];
  const panel = document.querySelector('#panel');
  if (where && where.startsWith('tool:') || where === '#help') { if (panel.hidden) document.querySelector('#fab').click(); }
  else if (!panel.hidden && (where === null || where === '#fab')) app.closeMenu();
  card.textContent = '';
  card.append(h('div', {class: 'co-step', text: `${i + 1} / ${STEPS.length}`}), h('div', {class: 'co-title', text: T(t)}), h('div', {class: 'co-text', text: T(d)}),
    h('div', {class: 'co-btns'},
      i < STEPS.length - 1 ? h('button', {class: 'txt co-skip', text: T('Atla'), onclick: () => endTour(true)}) : h('span'),
      h('span', {class: 'grow'}),
      i > 0 ? h('button', {class: 'txt co-back', text: T('Geri'), onclick: () => { tour.i--; showStep(); }}) : null,
      h('button', {class: 'txt primary co-next', text: i < STEPS.length - 1 ? T('İleri') : T('Başla'), onclick: () => { if (tour.i < STEPS.length - 1) { tour.i++; showStep(); } else endTour(true); }})));
  requestAnimationFrame(() => {
    if (!tour) return;
    const el = targetEl(where), cw = card.offsetWidth, ch = card.offsetHeight;
    if (!el) {
      ring.hidden = true;
      const p = freeSpot(cw, ch);                     // hoş geldin notunun ve diğer öğelerin üstüne binmesin
      card.style.transform = `translate(${p.x}px,${p.y}px)`;
      return;
    }
    const r = el.getBoundingClientRect();
    ring.hidden = false;
    ring.style.transform = `translate(${Math.round(r.left - 6)}px,${Math.round(r.top - 6)}px)`;
    ring.style.width = r.width + 12 + 'px'; ring.style.height = r.height + 12 + 'px';
    let x = r.right + 16, y = r.top - 8;
    if (x + cw > innerWidth - 10) { x = clamp(r.left + r.width / 2 - cw / 2, 10, innerWidth - cw - 10); y = r.bottom + 16; }
    if (where && where.startsWith('tool:')) { x = clamp(r.left + r.width / 2 - cw / 2, 10, innerWidth - cw - 10); y = r.bottom + 16; }
    card.style.transform = `translate(${Math.round(x)}px,${Math.round(clamp(y, 10, innerHeight - ch - 10))}px)`;
  });
}
// Kartı tahtadaki öğelerle en az çakışan yere koy (eşitlikte ekranın ortasına en yakın olan)
function freeSpot(cw, ch) {
  const rs = [...document.querySelectorAll('#items .item, #ui:not([hidden])')].map(e => e.getBoundingClientRect()).filter(r => r.width && r.height);
  const cx = (innerWidth - cw) / 2, cy = (innerHeight - ch) / 2.4;
  let best = null;
  for (let fy = 0.08; fy <= 0.9; fy += 0.07) for (let fx = 0.05; fx <= 0.95; fx += 0.06) {
    const x = Math.round(clamp(fx * innerWidth - cw / 2, 10, innerWidth - cw - 10)), y = Math.round(clamp(fy * innerHeight - ch / 2, 10, innerHeight - ch - 10));
    let ov = 0;
    for (const r of rs) ov += Math.max(0, Math.min(x + cw + 12, r.right) - Math.max(x - 12, r.left)) * Math.max(0, Math.min(y + ch + 12, r.bottom) - Math.max(y - 12, r.top));
    const score = ov * 1000 + Math.hypot(x - cx, y - cy);
    if (!best || score < best.s) best = {x, y, s: score};
  }
  return best || {x: Math.round(cx), y: Math.round(cy)};
}
function endTour(done) {
  if (!tour) return;
  tour.card.remove(); tour.ring.remove(); tour = null;
  if (done) { app.S.settings.tour = true; app.touch(false); app.closeMenu(); }
}
