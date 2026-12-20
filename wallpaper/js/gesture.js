// Sürmekte olan tek bir hareket (çizim, sürükleme, ok çekme).
// Lively fare bırakmayı yalnız masaüstü öndeyken iletir; çizerken başka bir pencere
// öne gelirse bırakma kaybolur ve sonraki hareketler istenmeden devam eder.
// Hareket sürerken yeni bir basış gelmesi bunun tek işaretidir: o zaman yarım kalan
// hareket tamamen geri alınır ve bu tıklama yalnızca bunu yapar.
let g = null;

export function begin(kind, finish, cancel) {
  if (g) end();
  set({kind, finish, cancel});
}
export function end() { const x = g; set(null); if (x) x.finish(); }
export function clearIf(kind) { if (g && g.kind === kind) set(null); }
export function active() { return g; }

// Lively bazen sürükleme sırasında, düğme hâlâ basılıyken ikinci bir "basış" da iletiyor (fare bir
// notun ya da emojinin üstünden geçerken). Bu, yarım kalmış bir hareket değildir: düğme basılı
// olduğu sürece hareket sürer ve bu sahte basış yok sayılır. (Eskiden sürükleme iptal olup öğe eski
// yerine dönüyordu.)
let lastButtons = 0, lastMoveT = 0;
const track = e => { lastButtons = e.buttons; lastMoveT = performance.now(); };
// yalnız bir hareket sürerken dinlenir (boşta fare hareketleri hiçbir iş yaptırmasın)
function set(v) {
  if (v && !g) { lastButtons = 1; lastMoveT = performance.now(); addEventListener('pointermove', track, {capture: true, passive: true}); }
  else if (!v && g) removeEventListener('pointermove', track, {capture: true});
  g = v;
}

// Yeni bir basış geldiğinde çağrılır. true: basış tüketildi (yarım kalan hareket iptal edildi ya da
// basış sahteydi ve yok sayıldı).
export function interceptStale() {
  if (!g) return false;
  if ((lastButtons & 1) && performance.now() - lastMoveT < 400) return true;
  const x = g; set(null);
  (x.cancel || x.finish)();
  return true;
}
