// Tahtaya uygun klasör simgeleri: Kâğıt (renkli dosya), Tebeşir (tahtaya çizilmiş), Kraft (etiketli kahverengi dosya).
// Aynı çizim hem ekranda (SVG) hem kilit ekranı/PNG görüntüsünde (tuval, Path2D) kullanılır.
// Görünüm kutusu 0 0 100 80. Renkler doğrulanmış #rrggbb değerleridir (state.js), SVG'ye güvenle yazılır.
import {FOLDER_PATHS} from './config.js';
import {shade} from './util.js';

export const FOLDER_STYLES = ['paper', 'chalk', 'kraft'];
const LABEL = 'M30 41 h40 a3 3 0 0 1 3 3 v11 a3 3 0 0 1 -3 3 h-40 a3 3 0 0 1 -3 -3 v-11 a3 3 0 0 1 3 -3 Z';
const LABEL_LINES = 'M35 47.5 h24 M35 52.5 h16';
const KRAFT = {back: '#9c7446', front: '#c49a66', paper: '#efe6d2'};
const ok = c => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#e9c46a');
// Tebeşir çizgisinin rengi: koyu zeminde renk kendisi, açık zeminde koyulaştırılmış hâli
export const chalkStroke = (color, light) => (light ? shade(ok(color), 0.45) : ok(color));

export function folderSVG(style, color, light) {
  const p = FOLDER_PATHS, c = ok(color);
  if (style === 'chalk') {
    const s = chalkStroke(c, light);
    return `<svg viewBox="0 0 100 80" aria-hidden="true" class="fold-chalk">
      <path d="${p.back}" fill="none" stroke="${s}" stroke-width="4.2" stroke-linejoin="round" opacity=".9"/>
      <path d="${p.back}" fill="none" stroke="${s}" stroke-width="1.6" stroke-dasharray="3 5" stroke-linejoin="round" opacity=".55" transform="translate(1.2 1)"/>
      <path d="${p.front}" fill="${s}" fill-opacity=".08" stroke="${s}" stroke-width="4.6" stroke-linejoin="round"/>
      <path d="${p.front}" fill="none" stroke="${s}" stroke-width="1.4" stroke-dasharray="2 6" opacity=".5" transform="translate(-1 1.2)"/>
      <path d="M14 38 h72" stroke="${s}" stroke-width="2" stroke-dasharray="5 7" stroke-linecap="round" opacity=".45"/>
    </svg>`;
  }
  if (style === 'kraft') {
    return `<svg viewBox="0 0 100 80" aria-hidden="true">
      <path d="${p.back}" fill="${KRAFT.back}"/>
      <path d="${p.paper}" fill="${KRAFT.paper}"/>
      <path d="${p.front}" fill="${KRAFT.front}"/>
      <path d="${LABEL}" fill="#fbf8f0"/>
      <path d="M27 44 v11" stroke="${c}" stroke-width="5"/>
      <path d="${LABEL_LINES}" stroke="#b9ad97" stroke-width="2" stroke-linecap="round"/>
      <path d="${p.shine}" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-linecap="round" fill="none"/>
    </svg>`;
  }
  return `<svg viewBox="0 0 100 80" aria-hidden="true">
    <path d="${p.back}" fill="${shade(c)}"/>
    <path d="${p.paper}" fill="#fbfaf6"/>
    <path d="${p.front}" fill="${c}"/>
    <path d="${p.shine}" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-linecap="round" fill="none"/>
  </svg>`;
}

// Tuvale çiz: (x, y) sol üst, w × h kutusu
const P = {};
const path = d => P[d] || (P[d] = new Path2D(d));
export function drawFolderIcon(x, style, color, X, Y, w, h, light) {
  const p = FOLDER_PATHS, c = ok(color);
  x.save();
  x.translate(X, Y); x.scale(w / 100, h / 80);
  if (style === 'chalk') {
    const s = chalkStroke(c, light);
    x.strokeStyle = s; x.lineJoin = 'round'; x.lineCap = 'round';
    x.globalAlpha = 0.9; x.lineWidth = 4.2; x.stroke(path(p.back));
    x.globalAlpha = 0.08; x.fillStyle = s; x.fill(path(p.front));
    x.globalAlpha = 1; x.lineWidth = 4.6; x.stroke(path(p.front));
  } else {
    x.shadowColor = 'rgba(0,0,0,.45)'; x.shadowBlur = 10; x.shadowOffsetY = 4;
    x.fillStyle = style === 'kraft' ? KRAFT.back : shade(c); x.fill(path(p.back));
    x.shadowColor = 'transparent';
    x.fillStyle = style === 'kraft' ? KRAFT.paper : '#fbfaf6'; x.fill(path(p.paper));
    x.fillStyle = style === 'kraft' ? KRAFT.front : c; x.fill(path(p.front));
    if (style === 'kraft') {
      x.fillStyle = '#fbf8f0'; x.fill(path(LABEL));
      x.strokeStyle = c; x.lineWidth = 5; x.stroke(path('M27 44 v11'));
      x.strokeStyle = '#b9ad97'; x.lineWidth = 2; x.lineCap = 'round'; x.stroke(path(LABEL_LINES));
    }
  }
  x.restore();
}
