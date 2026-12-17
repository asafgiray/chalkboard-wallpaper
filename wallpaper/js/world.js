// Dünya modeli (çift ekran desteği)
//
// Tahta, kullanıldığı en büyük ekran alanı kadar büyük bir "dünya"dır. Lively'de "Ekranlara yay"
// (Span) seçildiğinde duvar kâğıdı iki ekranı birden kaplar ve dünya o boyuta büyür.
// Tek ekrana inildiğinde hiçbir şey taşınmaz ya da kesilmez: tüm dünya ekrana sığacak şekilde
// küçültülür (ayarlardan kapatılabilir). İki ekrana dönünce her şey 1:1 eski yerinde olur.
import {app} from './app.js';
import {$} from './util.js';

let stage, svg, live;

export function init() {
  stage = $('#stage'); svg = $('#arrows'); live = $('#arrows-live');
  app.toWorld = (cx, cy) => ({x: (cx - app.view.ox) / app.view.s, y: (cy - app.view.oy) / app.view.s});
  app.toScreen = (x, y) => ({x: x * app.view.s + app.view.ox, y: y * app.view.s + app.view.oy});
  app.layout = layout;
  app.world = {visibleCenter};
}

export function layout() {
  const S = app.S, vw = window.innerWidth, vh = window.innerHeight;
  if (!vw || !vh) return;
  // Ekran dünyadan büyükse dünya büyür (içerik yerinde kalır)
  if (vw > S.world.w || vh > S.world.h) {
    const W = Math.max(S.world.w, vw), H = Math.max(S.world.h, vh);
    S.world.R = app.ink.resizeWorld(W, H);
    S.world.w = W; S.world.h = H;
    app.touch(false);
  }
  const W = S.world.w, H = S.world.h;
  let s = 1, ox = 0, oy = 0;
  if (S.settings.fit && (W > vw || H > vh)) {
    s = Math.min(vw / W, vh / H);
    ox = Math.round((vw - W * s) / 2); oy = Math.round((vh - H * s) / 2);
  }
  app.view = {s, ox, oy, vw, vh};
  stage.style.width = W + 'px'; stage.style.height = H + 'px';
  stage.style.transform = `translate(${ox}px,${oy}px) scale(${s})`;
  for (const s of [svg, live]) { s.setAttribute('viewBox', `0 0 ${W} ${H}`); s.setAttribute('width', W); s.setAttribute('height', H); }
  document.body.classList.toggle('scaled', s < 1);
}

// Görünen alanın ortası (yeni öğeler için)
export function visibleCenter() {
  const v = app.view;
  return app.toWorld(v.vw / 2, v.vh / 2);
}
