// Kayıt ve eşitleme: tarayıcı deposu (IndexedDB) + yardımcı programın disk yedeği.
import {app} from './app.js';
import {HELPER, HELPER_MIN_VERSION} from './config.js';
import {fetchT, debounce} from './util.js';
import {sanitize, serialize, newState} from './state.js';

/* ---------------- IndexedDB ---------------- */
const idb = (() => {
  let dbp = null;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('chalkboard-wallpaper', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => {
    const t = db.transaction('kv', mode), q = fn(t.objectStore('kv'));
    t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); }); };
  return {get: k => tx('readonly', s => s.get(k)), set: (k, v) => tx('readwrite', s => s.put(v, k)), del: k => tx('readwrite', s => s.delete(k))};
})();

/* ---------------- Yardımcı program istemcisi ---------------- */
const H = app.helper;
async function call(path, opts = {}, ms = 4000) {
  const r = await fetchT(HELPER + path, ms, opts);
  if (r.status === 403) {
    // Yardımcı başka bir sayfayla eşleşmiş (ör. duvar kâğıdı yeniden kuruldu): install.cmd eşleşmeyi sıfırlar
    let j = {}; try { j = await r.json(); } catch (_) {}
    if (j.error === 'pair') { H.paired = false; app.ui && app.ui.refreshStatus(); }
    throw new Error('403');
  }
  return r;
}
const post = (path, body, ms) => call(path, {method: 'POST', headers: {'Content-Type': 'text/plain'}, body}, ms);
const postJSON = (path, obj, ms) => post(path, JSON.stringify(obj), ms);

async function ping() {
  const j = await (await call('/ping', {}, 2500)).json();
  H.ok = true; H.paired = true;
  H.version = j.version | 0 || 2;
  H.lockscreen = !!j.lockscreen;
  app.ui && app.ui.refreshStatus();
  return j;
}
function lost() { if (H.ok) { H.ok = false; app.ui && app.ui.refreshStatus(); } }

// Disk yedeğini oku: {meta, ink} (ink: Blob, dataURL ya da null)
async function fetchRemote() {
  await ping();
  const r = await call('/state', {}, 6000);
  if (r.status !== 200) return null;
  const j = await r.json();
  if (!j || !j.updated) return null;
  let ink = null;
  if (typeof j.ink === 'string' && j.ink.startsWith('data:image/png;base64,')) ink = j.ink;   // eski biçim
  else if (H.version >= HELPER_MIN_VERSION) {
    try { const ri = await call('/ink', {}, 15000); if (ri.status === 200) ink = await ri.blob(); } catch (_) {}
  }
  delete j.ink;
  return {meta: j, ink};
}

/* ---------------- Kaydetme ---------------- */
let editedSinceLoad = false, loadedFrom = 'fresh', loadedUpdated = 0, pushedInk = -1;

export function touch(content = true) {
  const S = app.S;
  S.updated = Date.now();
  if (content) editedSinceLoad = true;
  saveLocal();
  pushHelper();
  if (content) sendSnapshot();
}

const saveLocal = debounce(async () => {
  try {
    const ink = await app.ink.getBlob();
    await idb.set('state', {meta: serialize(app.S), ink});
  } catch (err) { console.warn('Kayıt hatası', err); }
}, 1200);

const pushHelper = debounce(async () => {
  if (!H.ok || !H.synced || !H.paired) return;
  try {
    const v = app.ink.versionNow();
    if (H.version >= HELPER_MIN_VERSION) {
      if (v !== pushedInk) {
        const blob = await app.ink.getBlob();
        await post('/ink', blob, 30000);
        pushedInk = v;
      }
      await postJSON('/state', serialize(app.S), 10000);
    } else {
      const blob = await app.ink.getBlob();                         // eski yardımcı: mürekkep JSON içinde
      const ink = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.readAsDataURL(blob); });
      await postJSON('/state', {...serialize(app.S), ink}, 30000);
    }
  } catch (_) { lost(); }
}, 3000);

const sendSnapshot = debounce(async () => {
  if (!H.ok || !H.paired || app.paused) return;
  try {
    const jpg = await app.composite.render();
    await post('/snapshot', jpg, 15000);
  } catch (_) { lost(); }
}, 3000);

export async function flush() {
  saveLocal.flush(); pushHelper.flush();
}

/* ---------------- Yükleme ---------------- */
async function applyState(meta, inkSrc) {
  const keepTool = app.S ? app.S.tool : null;
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const S = sanitize(meta, innerWidth, innerHeight, dpr) || newState(innerWidth, innerHeight, dpr);
  S.tool = keepTool;
  app.S = S;
  S.world.R = app.ink.setup(S.world.w, S.world.h, S.world.R);
  await app.ink.loadFrom(inkSrc);
  app.bg.apply();
  app.layout();
  app.items.renderAll();
  app.arrows.renderAll();
  app.bg.refreshGif();
  app.ui && app.ui.refresh();
}

export async function load() {
  let local = null, remote = null;
  try { local = await idb.get('state'); } catch (_) {}
  try { remote = await fetchRemote(); } catch (_) {}
  const lu = local && local.meta ? local.meta.updated || 0 : 0, ru = remote ? remote.meta.updated || 0 : 0;
  if (remote && ru >= lu) { await applyState(remote.meta, remote.ink); loadedFrom = 'remote'; saveLocal(); }
  else if (local && local.meta) { await applyState(local.meta, local.ink || null); loadedFrom = 'local'; }
  else { await applyState(null, null); app.items.welcome(); loadedFrom = 'fresh'; }
  loadedUpdated = app.S.updated;
  if (H.ok) {
    H.synced = true;
    if (loadedFrom === 'local' && lu > ru) { pushedInk = -1; pushHelper.flush(); }
    sendSnapshot();
  }
  retryLoop();
}

// Kullanıcı yardımcı program açılmadan önce boş tahtaya bir şey eklediyse: yedeği temel al, yenileri üstüne koy
async function mergeRemote(remote) {
  const W = app.S.world.w, Hh = app.S.world.h;
  const keep = document.createElement('canvas');
  const src = app.ink.source(); keep.width = src.width; keep.height = src.height;
  keep.getContext('2d').drawImage(src, 0, 0);
  const items = app.S.items.filter(i => !i.welcome), arrows = app.S.arrows;
  await applyState(remote.meta, remote.ink);
  const S = app.S;
  if (W > S.world.w || Hh > S.world.h) {
    S.world.w = Math.max(W, S.world.w); S.world.h = Math.max(Hh, S.world.h);
    S.world.R = app.ink.resizeWorld(S.world.w, S.world.h); app.layout();
  }
  const c = app.ink.source().getContext('2d');
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(keep, 0, 0, W * S.world.R, Hh * S.world.R); c.restore();
  keep.width = keep.height = 0;
  for (const it of items) { it.z = ++S.zTop; S.items = S.items.filter(o => o.id !== it.id); S.items.push(it); }
  const ids = new Set(S.items.map(i => i.id));
  for (const a of arrows) if ((!a.a.item || ids.has(a.a.item)) && (!a.b.item || ids.has(a.b.item)) && !S.arrows.some(o => o.id === a.id)) S.arrows.push(a);
  app.items.renderAll(); app.arrows.renderAll();
  app.ink.markChanged();
  S.updated = Date.now();
}

let connecting = false;
async function connectHelper() {
  if ((H.ok && H.synced) || connecting) return;
  connecting = true;
  try {
    if (!H.synced) {
      const remote = await fetchRemote();
      H.synced = true;
      if (remote) {
        const remoteNewer = (remote.meta.updated || 0) > loadedUpdated;
        if (loadedFrom === 'fresh' || remoteNewer) {
          if (editedSinceLoad) await mergeRemote(remote);
          else { await applyState(remote.meta, remote.ink); loadedFrom = 'remote'; loadedUpdated = app.S.updated; }
          saveLocal.flush();
        }
      }
    } else await ping();
    if (editedSinceLoad || loadedFrom !== 'fresh') { pushedInk = -1; pushHelper.flush(); }
    sendSnapshot();
    app.bg.refreshGif();
  } catch (_) { lost(); }
  finally { connecting = false; }
}
const bootTime = Date.now();
function retryLoop() {
  connectHelper();
  setTimeout(retryLoop, H.ok ? 60000 : (Date.now() - bootTime < 120000 ? 3000 : 30000));
}
// Bağlıyken dakikada bir yoklama (yardımcı kapandıysa fark et)
setInterval(async () => { if (H.ok) { try { await ping(); } catch (_) { lost(); } } }, 60000);

/* ---------------- GIF (tarayıcı deposu) ---------------- */
export const getGif = () => idb.get('gif').catch(() => null);
export const putGif = b => idb.set('gif', b);
export const delGif = () => idb.del('gif').catch(() => {});

/* ---------------- Klasörler ve dosya seçici (yardımcı program) ---------------- */
export const helperApi = {
  async folders() { return (await call('/folders')).json(); },
  async pickFolder() { const r = await post('/folders/pick', '{}', 5 * 60000); return r.json(); },
  async openFolder(fid) { const r = await postJSON('/folders/open', {id: fid}); return r.ok; },
  async removeFolder(fid) { await postJSON('/folders/remove', {id: fid}); },
  async pickMedia() { const r = await post('/media/pick', '{}', 5 * 60000); return r.json(); }
};

export function init() {
  app.touch = touch;
  app.store = {load, flush, getGif, putGif, delGif, helperApi};
}
