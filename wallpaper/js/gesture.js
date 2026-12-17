// Sürmekte olan tek bir hareket (çizim, sürükleme, ok çekme).
// Lively fare bırakmayı yalnız masaüstü öndeyken iletir; çizerken başka bir pencere
// öne gelirse bırakma kaybolur ve sonraki hareketler istenmeden devam eder.
// Hareket sürerken yeni bir basış gelmesi bunun tek işaretidir: o zaman yarım kalan
// hareket tamamen geri alınır ve bu tıklama yalnızca bunu yapar.
let g = null;

export function begin(kind, finish, cancel) {
  if (g) end();
  g = {kind, finish, cancel};
}
export function end() { const x = g; g = null; if (x) x.finish(); }
export function clearIf(kind) { if (g && g.kind === kind) g = null; }
export function active() { return g; }

// Yeni bir basış geldiğinde çağrılır. true: basış yarım kalan hareketi iptal etmek için tüketildi.
export function interceptStale() {
  if (!g) return false;
  const x = g; g = null;
  (x.cancel || x.finish)();
  return true;
}
