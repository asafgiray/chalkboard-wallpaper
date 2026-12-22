// Kayıt ve eşitleme: tarayıcı deposu (IndexedDB) + yardımcı programın disk kopyası.
//
// Tahtalar (en fazla 10) ayrı ayrı saklanır; bellekte yalnız etkin tahta durur.
//   IndexedDB:  'index' -> dizin + genel ayarlar,  'board:<id>' -> {meta, ink(PNG Blob)}
//   Yardımcı:   /index, /board/<id>, /board/<id>/ink   (%LOCALAPPDATA%\ChalkboardWallpaper\data\boards)
// Lively, tarayıcı deposunu her açılışta sıfırlayabildiği için asıl kalıcı kopya yardımcı programdadır.
// Her tahtada "updated" zamanı vardır; iki kopya ayrışınca yenisi kazanır.
import {app} from './app.js';
import {HELPER, HELPER_MIN_VERSION, LIMITS, APP_VERSION} from './config.js';
import {fetchT, debounce, uid, canvas} from './util.js';
import {sanitizeBoard, serializeBoard, sanitizeIndex, serializeIndex, cleanSettings, newBoard, newBoardId,
        parseBackup, pngFromBase64} from './state.js';
import {pngSize, pngSafe} from './util.js';
import {T, setSystemLang} from './i18n.js';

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
  // Blob'lar ham bayt olarak saklanır: bazı gömülü tarayıcılar (Lively) IndexedDB'ye Blob yazamıyor
  const pack = async v => {
    if (v instanceof Blob) return {__blob: await v.arrayBuffer(), type: v.type};
    if (v && typeof v === 'object' && v.ink instanceof Blob) return {...v, ink: await pack(v.ink)};
    return v;
  };
  const unpack = v => {
    if (v && v.__blob instanceof ArrayBuffer) return new Blob([v.__blob], {type: v.type || ''});
    if (v && typeof v === 'object' && v.ink && v.ink.__blob instanceof ArrayBuffer) return {...v, ink: unpack(v.ink)};
    return v;
  };
  return {get: async k => unpack(await tx('readonly', s => s.get(k))),
          set: async (k, v) => { const p = await pack(v); return tx('readwrite', s => s.put(p, k)); },
          del: k => tx('readwrite', s => s.delete(k))};
})();
// Bu oturumda açılmış her tahtanın son hâli: diske yazılamasa bile tahtalar arasında geçişte içerik kaybolmaz
const mem = new Map();
let localFailed = false, warnedLocal = false;
const idbGet = k => idb.get(k).catch(() => null);

/* ---------------- Yardımcı program istemcisi ---------------- */
const H = app.helper;
// Oturum anahtarı: yardımcı (sürüm 5+) her açılışta yenisini üretir; yalnız eşleşmiş bu sayfaya verir.
let token = '';
export const authHeaders = () => token ? {'X-Chalkboard-Token': token} : {};
async function pair() {
  const r = await fetchT(HELPER + '/pair', 2500, {method: 'POST'});
  if (r.status !== 200) { token = ''; return false; }
  const j = await r.json();
  token = typeof j.token === 'string' && /^[a-f0-9]{64}$/.test(j.token) ? j.token : '';
  return !!token;
}
async function call(path, opts = {}, ms = 4000, retried = false) {
  const r = await fetchT(HELPER + path, ms, {...opts, headers: {...(opts.headers || {}), ...authHeaders()}});
  if (r.status === 401 && !retried) {
    // Yardımcı yeniden başlamış: yeni anahtarı al, isteği bir kez tekrarla
    if (await pair().catch(() => false)) return call(path, opts, ms, true);
  }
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
const v4 = () => H.ok && H.paired && H.version >= HELPER_MIN_VERSION;
const v6 = () => H.ok && H.paired && H.version >= 6;

async function ping() {
  const j = await (await call('/ping', {}, 2500)).json();
  H.ok = true; H.paired = true;
  H.version = j.version | 0 || 2;
  H.lockscreen = !!j.lockscreen;
  H.enc = j.enc === 'dpapi' || j.enc === 'test';
  if (H.version >= 5 && !token) await pair().catch(() => false);
  if (typeof j.lang === 'string' && /^[a-z]{2,3}$/i.test(j.lang) && j.lang !== H.lang) {
    H.lang = j.lang; setSystemLang(j.lang); app.onSystemLang && app.onSystemLang();
  }
  app.ui && app.ui.refreshStatus();
  return j;
}
function lost() {
  if (H.ok) { H.ok = false; app.ui && app.ui.refreshStatus(); }
  retrySoon();
}

async function getJSON(path, ms = 6000) {
  const r = await call(path, {}, ms);
  if (r.status !== 200) return null;
  try { return await r.json(); } catch (_) { return null; }
}
async function getBlob(path, ms = 20000) {
  const r = await call(path, {}, ms);
  return r.status === 200 ? r.blob() : null;
}
async function readRemoteBoard(id) {
  if (!v4()) return null;
  const meta = await getJSON(`/board/${id}`);
  if (!meta) return null;
  let ink = null; try { ink = await getBlob(`/board/${id}/ink`); } catch (_) {}
  return {meta, ink};
}
async function pushBoard(meta, ink) {
  if (ink) await post(`/board/${meta.id}/ink`, ink, 60000);
  await postJSON(`/board/${meta.id}`, meta, 15000);
}
// Sürüm 1-3 yardımcısının tek tahtalık kopyası (taşıma için)
async function readLegacyRemote() {
  const j = await getJSON('/state');
  if (!j || !j.updated) return null;
  let ink = null;
  if (typeof j.ink === 'string' && j.ink.startsWith('data:image/png;base64,')) ink = j.ink;
  else { try { ink = await getBlob('/ink'); } catch (_) {} }
  delete j.ink;
  return {meta: j, ink};
}

/* ---------------- Dizin ---------------- */
let IX = null;                         // {v, updated, active, boards, settings}
export const index = () => IX;
const boardName = n => T('Tahta {n}', {n});
function freshIndex(boardId) {
  return {v: 4, updated: 0, active: boardId, boards: [{id: boardId, name: boardName(1), updated: 0}], settings: cleanSettings(null)};
}
// Eski (tek tahtalı) veriden dizin + tahta
function fromLegacy(rec) {
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const id = newBoardId();
  const meta = sanitizeBoard({...rec.meta, id}, innerWidth, innerHeight, dpr);
  if (!meta) return null;
  meta.name = boardName(1);
  const ix = {v: 4, updated: meta.updated, active: id, boards: [{id, name: meta.name, updated: meta.updated}],
              settings: cleanSettings(rec.meta.settings)};
  return {ix, rec: {meta, ink: rec.ink}};
}
function entry(id) { return IX.boards.find(b => b.id === id); }

/* ---------------- Kaydetme ---------------- */
let editedSinceLoad = false, loadedFrom = 'fresh', loadedIxUpdated = 0;
const pushedInk = new Map();          // tahta id -> gönderilen mürekkep sürümü

export function touch(content = true) {
  const S = app.S; if (!S || !IX) return;
  const now = Date.now();
  S.updated = now; IX.updated = now;
  const e = entry(S.id); if (e) { e.updated = now; e.name = S.name; }
  if (content) editedSinceLoad = true;
  // odak modunda bir şey çizilir/eklenirse tahta yeniden görünür
  if (content && S.settings && S.settings.focus && app.ui && app.ui.setFocus) app.ui.setFocus(false, true);
  saveLocal(); pushHelper();
  sendSnapshot();
}
// Yalnız dizin/ayar değişti (tahta içeriği değil)
function touchIndex() {
  IX.updated = Date.now();
  saveLocal(); pushHelper();
}

async function saveLocalNow() {
  const S = app.S; if (!S || !IX) return;
  let ink = null, rec = null;
  try { ink = await app.ink.getBlob(); } catch (_) {}
  if (app.S !== S) return;
  rec = {meta: serializeBoard(S), ink};
  mem.set(S.id, rec);
  let ok = true;
  try { await idb.set('board:' + S.id, rec); } catch (err) { ok = false; console.warn('Kayıt hatası', err); }
  try { await idb.set('index', serializeIndex(IX)); } catch (err) { ok = false; console.warn('Kayıt hatası', err); }
  localFailed = !ok;
  if (!ok && !H.synced && !warnedLocal) {
    warnedLocal = true;
    app.ui && app.ui.toast(T('Tahtalar bu bilgisayara kaydedilemiyor. Yardımcı programı çalıştırın (? > Yardım).'), {ms: 8000});
  }
}
const saveLocal = debounce(saveLocalNow, 1200);

async function pushHelperNow() {
  if (!v4() || !H.synced) return;
  const S = app.S; if (!S || !IX) return;
  try {
    const v = app.ink.versionNow();
    if (pushedInk.get(S.id) !== v) {
      const blob = await app.ink.getBlob();
      if (app.S !== S) return;
      await post(`/board/${S.id}/ink`, blob, 60000);
      pushedInk.set(S.id, v);
    }
    await postJSON(`/board/${S.id}`, serializeBoard(S), 15000);
    await postJSON('/index', serializeIndex(IX), 8000);
  } catch (_) { lost(); }
}
const pushHelper = debounce(pushHelperNow, 3000);

const sendSnapshot = debounce(async () => {
  if (!H.ok || !H.paired) return;                    // duraklatılmışken de gönderilir: tahtayı değiştirip hemen pencere açınca kilit ekranı eski kalmasın
  try {
    const jpg = await app.composite.render();
    await post('/snapshot', jpg, 15000);
  } catch (_) { lost(); }
}, 3000);

const snapshotNow = () => { sendSnapshot(); return sendSnapshot.flush(); };   // tahta değişti: bekleme yok

export async function flush() {
  await Promise.all([saveLocal.flush(), pushHelper.flush()]);
}

/* ---------------- Tahtayı belleğe alma ---------------- */
async function applyBoard(meta, inkSrc, id) {
  const keepTool = app.S ? app.S.tool : null;
  const wasLight = app.S ? app.bg.theme().light : null;
  app.select && app.select.clear();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const S = (meta && sanitizeBoard({...meta, id}, innerWidth, innerHeight, dpr)) || newBoard(innerWidth, innerHeight, dpr, '', id);
  const e = entry(id);
  S.name = (e && e.name) || S.name || boardName(1);
  S.tool = keepTool;
  S.settings = IX.settings;
  app.S = S;
  if (wasLight !== null && app.remapPalette) app.remapPalette(wasLight, app.bg.theme().light);
  S.world.R = app.ink.setup(S.world.w, S.world.h, S.world.R);
  await app.ink.loadFrom(inkSrc);
  app.bg.apply();
  app.layout();
  app.items.renderAll();
  app.arrows.renderAll();
  app.history && app.history.clear();
  app.bg.ensureGif();
  app.ui && app.ui.refresh();
}
// Bu bilgisayardaki en yeni kopya: tarayıcı deposu ya da (depoya yazılamıyorsa) bellek
async function readLocal(id) {
  const l = await idbGet('board:' + id), m = mem.get(id);
  return m && (!l || !l.meta || (m.meta.updated || 0) >= (l.meta.updated || 0)) ? m : l;
}
// Bir tahtanın en yeni kopyası (yerel ya da yardımcı)
async function readBest(id) {
  const local = await idbGet('board:' + id), m = mem.get(id);
  let remote = null;
  try { remote = await readRemoteBoard(id); } catch (_) {}
  const lu = local && local.meta ? local.meta.updated || 0 : -1, ru = remote ? remote.meta.updated || 0 : -1, mu = m ? m.meta.updated || 0 : -1;
  if (remote && ru >= lu && ru >= mu) return {...remote, from: 'remote'};
  if (m && mu >= lu) return {...m, from: 'memory'};
  if (local && local.meta) return {...local, from: 'local'};
  return null;
}
async function loadActive() {
  const id = IX.active;
  const rec = await readBest(id);
  await applyBoard(rec && rec.meta, rec && rec.ink, id);
  if (rec && rec.from === 'remote') pushedInk.set(id, app.ink.versionNow());
  else pushedInk.delete(id);
  return rec;
}

/* ---------------- Açılış ---------------- */
export async function load() {
  let localIx = sanitizeIndex(await idbGet('index'));
  let remoteIx = null, legacyRemote = null;
  try {
    await ping();
    if (v4()) remoteIx = sanitizeIndex(await getJSON('/index'));
    // eski (sürüm 1-3) yardımcı ya da henüz taşınmamış veri: eski tek tahtayı göster
    if (!remoteIx && H.ok && H.paired) legacyRemote = await readLegacyRemote();
  } catch (_) {}
  // eski sürümün yerel kaydı
  if (!localIx) {
    const old = await idbGet('state');
    if (old && old.meta) {
      const m = fromLegacy(old);
      if (m) { localIx = m.ix; await idb.set('board:' + m.rec.meta.id, m.rec).catch(() => {}); await idb.set('index', serializeIndex(localIx)).catch(() => {}); }
    }
  }
  if (remoteIx && (!localIx || remoteIx.updated >= localIx.updated)) { IX = mergeIndex(remoteIx, localIx); loadedFrom = 'remote'; }
  else if (localIx) { IX = localIx; loadedFrom = 'local'; }
  else if (legacyRemote) {
    const m = fromLegacy(legacyRemote);
    if (m) { IX = m.ix; await idb.set('board:' + m.rec.meta.id, m.rec).catch(() => {}); loadedFrom = 'local'; }
  }
  if (!IX) { IX = freshIndex(newBoardId()); loadedFrom = 'fresh'; }
  app.applySettings && app.applySettings();
  const rec = await loadActive();
  if (!rec && loadedFrom === 'fresh') app.items.welcome();
  if (!rec) { app.S.updated = 0; }
  loadedIxUpdated = IX.updated;
  warnOldHelper();
  app.help && app.help.maybeTour();
  if (H.ok && v4()) {
    H.synced = true;
    await pushAll();
    afterConnect();
  }
  retryLoop();
}

// Birincil dizin + diğerinde olup birincilde olmayan tahtalar (en fazla 10)
function mergeIndex(primary, secondary) {
  if (!secondary) return primary;
  for (const b of secondary.boards) {
    if (primary.boards.length >= LIMITS.boards) break;
    if (!primary.boards.some(x => x.id === b.id)) primary.boards.push({...b});
  }
  return primary;
}

// Yardımcıda olmayan ya da yerelde daha yeni olan tahtaları gönder
async function pushAll() {
  if (!v4()) return;
  let remote = null; try { remote = sanitizeIndex(await getJSON('/index')); } catch (_) {}
  for (const b of IX.boards) {
    const r = remote && remote.boards.find(x => x.id === b.id);
    if (b.id === app.S.id) continue;                 // etkin tahta aşağıda gönderilir
    if (r && r.updated >= b.updated) continue;
    const rec = await readLocal(b.id);
    if (rec && rec.meta) { try { await pushBoard(rec.meta, rec.ink instanceof Blob ? rec.ink : null); } catch (_) { lost(); return; } }
  }
  await pushHelperNow();
}

// Kullanıcı, yardımcı açılmadan önce boş tahtaya bir şey eklediyse: yedeği temel al, yenileri üstüne koy
async function mergeFreshInto(remoteRec) {
  const W = app.S.world.w, Hh = app.S.world.h;
  const keep = document.createElement('canvas');
  const src = app.ink.source(); keep.width = src.width; keep.height = src.height;
  keep.getContext('2d').drawImage(src, 0, 0);
  const items = app.S.items.filter(i => !i.welcome), arrows = app.S.arrows;
  await applyBoard(remoteRec.meta, remoteRec.ink, IX.active);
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
  if ((H.ok && H.synced) || connecting || !IX || !app.S) return;
  connecting = true;
  try {
    await ping();
    if (!v4()) { warnOldHelper(); return; }              // eski yardımcı: güncellenmesi gerekiyor
    if (!H.synced) {
      const remoteIx = sanitizeIndex(await getJSON('/index'));
      if (remoteIx && (loadedFrom === 'fresh' || remoteIx.updated > loadedIxUpdated)) {
        const freshEdits = loadedFrom === 'fresh' && editedSinceLoad;
        const localIx = IX;
        IX = mergeIndex(remoteIx, loadedFrom === 'fresh' ? null : localIx);
        app.applySettings && app.applySettings();
        const rec = await readBest(IX.active);
        if (freshEdits && rec) await mergeFreshInto(rec);
        else await applyBoard(rec && rec.meta, rec && rec.ink, IX.active);
        if (rec && rec.from === 'remote' && !freshEdits) pushedInk.set(IX.active, app.ink.versionNow());
        loadedFrom = 'remote'; loadedIxUpdated = IX.updated;
        H.synced = true;
        if (freshEdits) { IX.updated = Date.now(); await pushHelperNow(); }
        saveLocal.flush();
      } else if (!remoteIx) {
        const legacy = await readLegacyRemote();
        if (legacy && loadedFrom === 'fresh') {
          const m = fromLegacy(legacy);
          if (m) {
            const fresh = editedSinceLoad;
            m.ix.settings = cleanSettings(legacy.meta.settings);
            IX = m.ix; app.applySettings && app.applySettings();
            if (fresh) await mergeFreshInto(m.rec); else await applyBoard(m.rec.meta, m.rec.ink, IX.active);
            loadedFrom = 'local';
          }
        }
        H.synced = true;
        await pushAll();
      } else { H.synced = true; await pushAll(); }
    } else await pushHelperNow();
    afterConnect();
    app.bg.refreshGif();
  } catch (_) { lost(); }
  finally { connecting = false; }
}
let warnedOld = false;
function warnOldHelper() {
  if (warnedOld || !H.ok || !H.paired || H.version >= HELPER_MIN_VERSION) return;
  warnedOld = true;
  app.ui && app.ui.toast(T('Yardımcı programı güncelle: ChalkboardWallpaper-Setup.exe dosyasını yeniden çalıştır.'), {ms: 9000});
}
function afterConnect() {
  sendSnapshot();
  postJSON('/backup/config', {auto: !!IX.settings.autoBackup}).catch(() => {});
  app.ui && app.ui.refresh();
}
const bootTime = Date.now();
let retryT = 0, misses = 0;
function retryLoop() {
  clearTimeout(retryT);
  connectHelper().then(() => { if (H.ok) misses = 0; });
  // eski sürüm yardımcı çalışıyorsa sık dene: install.cmd ile güncellenince hemen bağlansın
  const old = H.ok && H.paired && H.version < HELPER_MIN_VERSION;
  const wait = H.ok && !old ? 60000 : (old || Date.now() - bootTime < 120000 ? 4000 : Math.min(30000, 4000 * 2 ** Math.min(3, misses++)));
  retryT = setTimeout(retryLoop, wait);
}
// Bağlantı koptu (yardımcı yeniden başlatıldı/çöktü): beklemeden yeniden dene, giderek seyrelt
function retrySoon() {
  if (!IX) return;
  clearTimeout(retryT);
  retryT = setTimeout(retryLoop, Math.min(30000, 3000 * 2 ** Math.min(3, misses)));
}
// Bağlıyken dakikada bir yoklama (yardımcı kapandıysa fark et)
setInterval(async () => { if (H.ok) { try { await ping(); } catch (_) { lost(); } } }, 60000);

/* ---------------- Tahtalar ---------------- */
let busy = false, wantBoard = null;
async function exclusive(fn) {
  if (busy) return {error: 'busy'};
  busy = true;
  try { return await fn(); }
  finally {
    busy = false;
    // başka bir işlem sürerken istenen tahta geçişi şimdi yapılır
    if (wantBoard && wantBoard !== (app.S && app.S.id)) setTimeout(() => wantBoard && boards.switchTo(wantBoard), 0);
    else wantBoard = null;
  }
}
async function writeBoard(meta, ink) {
  mem.set(meta.id, {meta, ink});
  await idb.set('board:' + meta.id, {meta, ink}).catch(() => {});
  if (v4() && H.synced) { try { await pushBoard(meta, ink); } catch (_) { lost(); } }
}

export const boards = {
  list: () => IX.boards,
  activeId: () => app.S.id,
  limit: LIMITS.boards,
  // Art arda tıklamada son istenen tahta kazanır (aradakiler atlanır)
  async switchTo(id) {
    if (!entry(id)) return {ok: false};
    wantBoard = id;
    if (busy) return {ok: true, queued: true};
    if (id === app.S.id) return {ok: true};
    return exclusive(async () => {
      while (wantBoard && entry(wantBoard) && wantBoard !== app.S.id) {
        const target = wantBoard;
        await flush();
        IX.active = target;
        await loadActive();
        touchIndex();
      }
      wantBoard = null;
      await saveLocal.flush();                 // etkin tahta hemen kaydedilsin (yeniden açılışta doğru tahta gelsin)
      snapshotNow();                           // kilit ekranı da hemen yeni tahtayı göstersin (3 sn beklemeden)
      app.ui && app.ui.refresh();
      return {ok: true};
    });
  },
  async create(name) {
    if (IX.boards.length >= LIMITS.boards) return {error: 'limit'};
    return exclusive(async () => {
      await flush();
      const id = newBoardId(), now = Date.now();
      let n = IX.boards.length + 1;
      while (IX.boards.some(b => b.name === boardName(n))) n++;
      const nm = (name || '').trim().slice(0, LIMITS.boardName) || boardName(n);
      IX.boards.push({id, name: nm, updated: now});
      IX.active = id;
      const cur = app.S.world;
      await applyBoard({...newBoard(cur.w, cur.h, cur.R, nm, id), updated: now}, null, id);
      pushedInk.delete(id);
      touch(false);
      await saveLocal.flush();
      snapshotNow();
      return {ok: true, id};
    });
  },
  rename(id, name) {
    const e = entry(id); if (!e) return;
    const nm = String(name || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.boardName);
    if (!nm) return;
    e.name = nm;
    if (app.S.id === id) { app.S.name = nm; touch(false); } else touchIndex();
  },
  // Silinen tahta geri getirilebilsin diye kopyası döner
  async remove(id) {
    if (!entry(id)) return {error: 'missing'};
    if (IX.boards.length <= 1) return {error: 'last'};
    return exclusive(async () => {
      await flush();
      const pos = IX.boards.findIndex(b => b.id === id), e = {...IX.boards[pos]};
      let copy;
      if (app.S.id === id) copy = {meta: serializeBoard(app.S), ink: await app.ink.getBlob()};
      else copy = await readBest(id);
      IX.boards.splice(pos, 1);
      mem.delete(id);
      await idb.del('board:' + id).catch(() => {});
      if (v4() && H.synced) { try { await postJSON(`/board/${id}/delete`, {}); } catch (_) { lost(); } }
      if (app.S.id === id) { IX.active = IX.boards[Math.max(0, pos - 1)].id; await loadActive(); snapshotNow(); }
      touchIndex();
      return {ok: true, undo: () => boards.restore(e, copy, pos)};
    });
  },
  async restore(e, copy, pos) {
    if (IX.boards.length >= LIMITS.boards) return {error: 'limit'};
    return exclusive(async () => {
      await flush();
      const meta = copy && copy.meta ? JSON.parse(JSON.stringify(copy.meta)) : newBoard(app.S.world.w, app.S.world.h, app.S.world.R, e.name, e.id);
      meta.id = e.id; meta.updated = Date.now();
      IX.boards.splice(Math.min(pos, IX.boards.length), 0, {id: e.id, name: e.name, updated: meta.updated});
      await writeBoard(meta, copy && copy.ink instanceof Blob ? copy.ink : null);
      IX.active = e.id;
      await loadActive();
      touchIndex();
      snapshotNow();
      return {ok: true};
    });
  }
};

/* ---------------- Yedek, geri yükleme, PNG ---------------- */
const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`; };
function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
const toBase64 = blob => new Promise((res, rej) => {
  const fr = new FileReader();
  fr.onload = () => res(String(fr.result).replace(/^data:[^,]*,/, '')); fr.onerror = () => rej(fr.error);
  fr.readAsDataURL(blob);
});
// Yardımcı olmadan: yedeği sayfa kendisi hazırlar (tarayıcı deposundaki tahtalardan)
async function buildBackupLocally() {
  await flush();
  const out = {format: 'chalkboard-backup', version: 1, app: APP_VERSION, created: new Date().toISOString(), index: serializeIndex(IX), boards: []};
  const imgIds = new Set();
  for (const b of IX.boards) {
    let rec = b.id === app.S.id ? {meta: serializeBoard(app.S), ink: await app.ink.getBlob()} : await readLocal(b.id);
    if (!rec || !rec.meta) continue;
    for (const it of (rec.meta.items || [])) if (it && it.type === 'image' && /^[a-f0-9]{16}$/.test(it.src || '')) imgIds.add(it.src);
    out.boards.push({id: b.id, state: rec.meta, ink: rec.ink instanceof Blob ? await toBase64(rec.ink) : ''});
  }
  out.images = {};
  for (const id of imgIds) { const bl = await imageBlob(id); if (bl) out.images[id] = await toBase64(bl); }
  return new Blob([JSON.stringify(out)], {type: 'application/json'});
}

export const backup = {
  async create() {
    await flush();
    if (v4() && H.synced) {
      try {
        const r = await postJSON('/backup/create', {}, 120000);
        const j = await r.json();
        if (j && j.name) return {ok: true, where: 'docs', name: j.name};
      } catch (_) {}
    }
    const blob = await buildBackupLocally();
    const name = `Chalkboard-${stamp()}.chalkboard`;
    download(blob, name);
    return {ok: true, where: 'download', name};
  },
  // Yedek dosyasını Windows seçme penceresiyle aç (yardımcı). Dönüş: metin | {cancel} | {error}
  async pick() {
    if (!v4()) return {error: 'helper'};
    const r = await post('/backup/pick', '{}', 10 * 60000);
    if (r.status !== 200) return {error: 'read'};
    const text = await r.text();
    if (text.startsWith('{"cancel"')) return {cancel: true};
    if (text.startsWith('{"error"')) { try { return JSON.parse(text); } catch (_) { return {error: 'read'}; } }
    return {text};
  },
  parse: text => parseBackup(text),
  // Tüm tahtaları yedektekilerle değiştir (önce güvenlik yedeği alınır)
  async restore(parsed) {
    return exclusive(async () => {
      await flush();
      let safety = '';
      if (v4() && H.synced) {
        try { const j = await (await postJSON('/backup/create', {tag: 'before-restore'}, 120000)).json(); safety = j.name || ''; } catch (_) {}
      }
      const newIds = new Set(parsed.index.boards.map(b => b.id));
      for (const b of IX.boards) if (!newIds.has(b.id)) {
        await idb.del('board:' + b.id).catch(() => {});
        if (v4() && H.synced) { try { await postJSON(`/board/${b.id}/delete`, {}); } catch (_) {} }
      }
      const now = Date.now();
      for (const b of parsed.index.boards) {
        const {state, ink} = parsed.boards.get(b.id);
        let blob = pngFromBase64(ink);
        if (blob) { try { const bm = await createImageBitmap(blob); bm.close(); } catch (_) { blob = null; } }
        state.updated = now; b.updated = now;
        await writeBoard(serializeBoard({...state, name: b.name}), blob);
        pushedInk.delete(b.id);
      }
      for (const [id, b64] of Object.entries(parsed.images || {})) {
        const blob = imageFromBase64(b64); if (!blob) continue;
        await idb.set('img:' + id, blob).catch(() => {});
        if (v6()) { try { await post('/image/' + id, blob, 30000); } catch (_) {} }
      }
      IX = parsed.index; IX.updated = now;
      app.applySettings && app.applySettings();
      await loadActive();
      pushedInk.set(IX.active, app.ink.versionNow());
      touchIndex();
      await flush();
      return {ok: true, safety};
    });
  },
  async exportPNG() {
    const blob = await app.composite.exportPNG();
    const base = (app.S.name || 'Chalkboard').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '').trim() || 'Chalkboard';
    if (v4()) {
      try {
        const r = await post('/export/png?name=' + encodeURIComponent(base), blob, 60000);
        const j = await r.json();
        if (j && j.name) return {ok: true, where: 'docs', name: j.name};
      } catch (_) {}
    }
    const name = `${base}-${stamp()}.png`;
    download(blob, name);
    return {ok: true, where: 'download', name};
  },
  async openFolder() {
    if (!v4()) return false;
    try { return (await postJSON('/docs/open', {})).ok; } catch (_) { return false; }
  },
  async info() {
    if (!v4()) return null;
    try { return await getJSON('/backup/list'); } catch (_) { return null; }
  },
  async setAuto(on) {
    IX.settings.autoBackup = !!on;
    touchIndex();
    if (v4()) { try { await postJSON('/backup/config', {auto: !!on}); } catch (_) {} }
  }
};

/* ---------------- GIF (tarayıcı deposu) ---------------- */
export const getGif = () => idb.get('gif').catch(() => null);
export const putGif = b => idb.set('gif', b);
export const delGif = () => idb.del('gif').catch(() => {});

/* ---------------- Klasörler, kısayollar, masaüstü, bağlantılar (yardımcı program) ---------------- */
export const helperApi = {
  async folders() { return (await call('/folders')).json(); },
  async pickFolder() { const r = await post('/folders/pick', '{}', 5 * 60000); return r.json(); },
  async openFolder(fid) { const r = await postJSON('/folders/open', {id: fid}); return r.ok; },
  async pickMedia() { const r = await post('/media/pick', '{}', 5 * 60000); return r.json(); },
  async pickShortcut() { const r = await post('/shortcut/pick', '{}', 5 * 60000); return r.json(); },
  async openShortcut(id) { const r = await postJSON('/shortcut/open', {id}); return r.ok; },
  async desktop(rev) { return getJSON('/desktop' + (rev ? '?rev=' + encodeURIComponent(rev) : ''), 8000); },
  async openDesktop(id) { const r = await postJSON('/desktop/open', {id}); return r.ok; },
  async openUrl(url) { const r = await postJSON('/link/open', {url}); return r.ok; },
  // Seçilen resmin baytları (sayfa küçültüp kaydeder). Dönüş: {bytes} | {cancel} | {error}
  async pickImage() {
    const r = await post('/image/pick', '{}', 5 * 60000);
    if (r.status !== 200) return {error: 'read'};
    const ct = r.headers.get('content-type') || '';
    if (ct.startsWith('application/json')) return r.json();
    return {bytes: new Uint8Array(await r.arrayBuffer())};
  }
};

/* ---------------- Resimler ---------------- */
// Tahtadaki resimler küçültülür (uzun kenar en fazla 1600 px) ve hem tarayıcı deposunda hem
// yardımcı programda (diskte şifreli) saklanır. Yedek dosyasına da eklenir.
function sniff(u8) {
  if (u8.length < 12) return null;
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'image/png';
  if (u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'image/jpeg';
  if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46) return 'image/gif';
  if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
  return null;
}
function imageFromBase64(b64) {
  if (typeof b64 !== 'string' || b64.length > 40e6 || !/^[A-Za-z0-9+/=]+$/.test(b64.slice(0, 64))) return null;
  try {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const t = sniff(u8);
    if (t !== 'image/png' && t !== 'image/jpeg') return null;
    if (t === 'image/png' && !pngSafe(pngSize(u8))) return null;
    return new Blob([u8], {type: t});
  } catch (_) { return null; }
}
async function imageBlob(id) {
  const b = await idbGet('img:' + id);
  if (b instanceof Blob) return b;
  if (!v6()) return null;
  try {
    const r = await call('/image/' + id, {}, 20000);
    if (r.status !== 200) return null;
    const bl = await r.blob();
    const head = new Uint8Array(await bl.slice(0, 12).arrayBuffer()), t = sniff(head);
    if (t !== 'image/png' && t !== 'image/jpeg') return null;
    const typed = new Blob([bl], {type: t});
    idb.set('img:' + id, typed).catch(() => {});
    return typed;
  } catch (_) { return null; }
}
export const images = {
  async add(bytes) {
    const type = sniff(bytes); if (!type) return {error: 'type'};
    let bmp;
    try { bmp = await createImageBitmap(new Blob([bytes], {type})); } catch (_) { return {error: 'type'}; }
    const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height)), w = Math.max(1, Math.round(bmp.width * k)), hh = Math.max(1, Math.round(bmp.height * k));
    const c = canvas(w, hh), x = c.getContext('2d');
    x.drawImage(bmp, 0, 0, w, hh); bmp.close();
    let alpha = false;
    if (type !== 'image/jpeg') {
      const d = x.getImageData(0, 0, w, hh).data;
      for (let i = 3; i < d.length; i += 16) if (d[i] < 250) { alpha = true; break; }
    }
    const out = await new Promise(res => c.toBlob(res, alpha ? 'image/png' : 'image/jpeg', 0.88));
    c.width = c.height = 0;
    if (!out) return {error: 'encode'};
    const id = uid();
    await idb.set('img:' + id, out).catch(() => {});
    if (v6()) { try { await post('/image/' + id, out, 30000); } catch (_) {} }
    return {id, ar: hh / w};
  },
  async url(id) {
    if (!/^[a-f0-9]{16}$/.test(id || '')) return null;
    const b = await imageBlob(id);
    return b ? URL.createObjectURL(b) : null;
  }
};

/* ---------------- Tahtalarda arama ---------------- */
const norm = s => String(s || '').toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
function itemTexts(it) {
  if (!it || typeof it !== 'object') return [];
  const t = [];
  if (it.type === 'note') { t.push(it.title, it.text); if (Array.isArray(it.list)) for (const r of it.list) t.push(r && r.t); }
  else if (it.type === 'folder' || it.type === 'shortcut') t.push(it.name);
  else if (it.type === 'group' || it.type === 'desk') t.push(it.title);
  return t.filter(x => typeof x === 'string' && x);
}
export async function search(q) {
  const nq = norm(q).trim(); if (nq.length < 2) return [];
  const out = [];
  for (const b of IX.boards) {
    let items;
    if (b.id === app.S.id) items = app.S.items;
    else {
      const rec = await readBest(b.id).catch(() => null);
      const meta = rec && rec.meta && sanitizeBoard({...rec.meta, id: b.id}, innerWidth, innerHeight, 1);
      items = meta ? meta.items : [];
    }
    for (const it of items) for (const t of itemTexts(it)) {
      const line = t.replace(/\s+/g, ' '), i = norm(line).indexOf(nq);
      if (i >= 0) { out.push({board: b.id, boardName: b.name, id: it.id, type: it.type, text: line, at: i, len: nq.length}); break; }
    }
    if (out.length >= 60) break;
  }
  return out.slice(0, 60);
}

export function init() {
  app.touch = touch;
  app.touchIndex = () => touchIndex();
  app.store = {load, flush, index, boards, backup, getGif, putGif, delGif, helperApi, connected: v4, images, search,
               snapshotSoon: () => sendSnapshot()};
}
