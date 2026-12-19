// Çift gelen tuş düzeltmesi ("bbeenn" sorunu)
//
// Lively'nin bilinen bir sorunu: klavye girişi açıkken duvar kâğıdı odaklıysa her tuş iki kez gelir
// (biri gerçek, biri Lively'nin ilettiği kopya). Kopyalar arasında gecikme değişebildiği için
// sabit bir süre yetmez. Burada metne eklenmek üzere olan her giriş (harf, silme, satır) izlenir:
// - Aynı giriş, bir öncekinin hemen ardından geliyorsa ve önceki de "kopya" değilse şüphelidir.
// - Son girişlerin büyük kısmı böyle çiftler hâlinde geliyorsa "çift mod" açılır; o andan itibaren
//   her çiftin ikincisi atılır. Gerçek çift harfler ("saat", "hakkında") dört giriş olarak gelir
//   (a a a a) ve doğru şekilde iki harfe iner.
// - Normal yazımda (çift mod kapalı) yalnız 28 ms içindeki aynı giriş atılır: insan aynı tuşa bu kadar
//   hızlı iki kez basamaz (en hızlı yazanlarda bile ~70 ms+).
import {app} from './app.js';

const HINT_KEY = 'chalkboard-dupmode';
const st = {sig: '', t: 0, dropped: false, recent: [], dup: false};
try { st.dup = localStorage.getItem(HINT_KEY) === '1'; } catch (_) {}

// Zaman, girişin işlendiği an değil tuşa basıldığı andır (KeyboardEvent.timeStamp): bilgisayar
// meşgulken biriken tuşlar art arda işlense bile gerçek çift harfler ("00", "saat") silinmez.
let lastKeyTs = -1e9;
export function attachDedupe(el) {
  el.addEventListener('keydown', e => { lastKeyTs = e.timeStamp; }, true);
  el.addEventListener('beforeinput', onBeforeInput);
}

function setDup(v) {
  if (st.dup === v) return;
  st.dup = v;
  try { localStorage.setItem(HINT_KEY, v ? '1' : '0'); } catch (_) {}
}

// Test ve ayarlar için dışa açık
export function decide(inputType, data, now, mode) {
  if (mode === 'off') return false;
  const sig = inputType + '|' + (data == null ? '' : data);
  const quick = sig === st.sig && now - st.t < 280;
  if (mode === 'auto') {
    st.recent.push(quick && !st.dropped);
    if (st.recent.length > 12) st.recent.shift();
    const n = st.recent.filter(Boolean).length;
    if (!st.dup && st.recent.length >= 8 && n >= 5) setDup(true);
    else if (st.dup && st.recent.length >= 12 && n <= 1) setDup(false);
  }
  const win = (mode === 'on' || st.dup) ? 280 : 28;
  if (sig === st.sig && !st.dropped && now - st.t < win) {
    st.dropped = true; st.t = now;
    return true;                         // at
  }
  st.sig = sig; st.t = now; st.dropped = false;
  return false;
}
export const state = () => ({dup: st.dup});
// Sayfanın keydown'da kendisi işlediği tuşlar (Enter, geri silme) için: beforeinput hiç gelmediğinden
// çift gelen kopya burada ayıklanır. true dönerse tuş yok sayılmalı.
export function dropKey(e, inputType) {
  if (e.isComposing) return false;
  const mode = app.S ? app.S.settings.dupFix : 'auto';
  return decide(inputType, null, e.timeStamp || performance.now(), mode);
}
export function reset() { st.sig = ''; st.t = 0; st.dropped = false; st.recent = []; setDup(false); }

function onBeforeInput(e) {
  if (e.isComposing) return;
  const mode = app.S ? app.S.settings.dupFix : 'auto';
  const now = performance.now();
  const ts = now - lastKeyTs < 1500 ? lastKeyTs : now;
  if (decide(e.inputType, e.data, ts, mode)) e.preventDefault();
}
