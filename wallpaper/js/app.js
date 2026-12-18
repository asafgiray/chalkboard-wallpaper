// Modüller arasında paylaşılan tek nesne. Her modül kendi işlevlerini buraya ekler.
// (Döngüsel import karmaşasını önler; akış main.js'te kurulur.)
export const app = {
  S: null,                 // tahta durumu (state.js)
  view: {s: 1, ox: 0, oy: 0, vw: 0, vh: 0},   // dünya -> ekran dönüşümü (world.js)
  helper: {ok: false, version: 0, synced: false, paired: true, lockscreen: false, enc: false},
  paused: false            // Lively duvar kâğıdını duraklattı mı
};
