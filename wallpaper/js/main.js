// Başlangıç: modülleri kur, durumu yükle, Lively kancalarını bağla.
import {app} from './app.js';
import * as world from './world.js';
import * as ink from './ink.js';
import * as bg from './background.js';
import * as items from './items.js';
import * as arrows from './arrows.js';
import * as ui from './ui.js';
import * as storage from './storage.js';
import * as composite from './composite.js';
import * as history from './history.js';
import * as select from './select.js';
import * as widgets from './widgets.js';
import * as help from './help.js';
import * as tips from './tips.js';
import {debounce} from './util.js';
import {setLang} from './i18n.js';

setLang('auto');                     // kayıtlı dil ayarı yüklenince yeniden uygulanır
history.init(); world.init(); ink.init(); bg.init(); items.init(); arrows.init(); storage.init(); ui.init(); composite.init(); select.init(); widgets.init(); help.init(); tips.init();

// Ekran boyutu değişti (ör. ikinci ekran takıldı/çıkarıldı, Lively "Span" düzeni)
addEventListener('resize', debounce(() => { if (app.S) app.layout(); }, 150));

// Lively: duraklatma bildirimi (LivelyInfo.json: --pause-event)
window.livelyWallpaperPlaybackChanged = data => {
  try { app.paused = !!JSON.parse(data).IsPaused; } catch (_) { app.paused = false; }
  app.styleGif && app.styleGif();
};
// Lively: Özelleştir panelindeki ayarlar (LivelyProperties.json)
window.livelyPropertyListener = (name, val) => {
  if (!app.S) return;
  if (name === 'gif') {
    const v = String(val || '').replace(/\\/g, '/');
    // Yalnız wallpaper/media klasöründeki bir resim dosyası (.., sürücü yolu, şema reddedilir)
    if (!/^media\/[^/\\:*?"<>|]+\.(gif|webp|png)$/i.test(v) || v.includes('..')) { if (app.S.settings.gif.src.startsWith('lively:')) app.bg.setGif(''); return; }
    app.bg.setGif('lively:' + v);
  }
};

document.addEventListener('visibilitychange', () => {
  app.styleGif && app.styleGif();
  if (document.hidden) app.store.flush();
});
addEventListener('pagehide', () => app.store.flush());

(document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve())
  .then(() => app.store.load())
  .catch(err => console.error('Yükleme hatası', err));

window.__chalkboard = app;   // test ve hata ayıklama
