// Geri al / yinele: tahtadaki her işlem (çizim, şekil, not, emoji, ok, taşıma, silme, renk...).
//
// İki tür kayıt vardır:
// - "doc": öğe ve okların önceki/sonraki kopyası (küçük JSON; en fazla 600 öğe)
// - "ink": mürekkebin değişen dikdörtgeninin önceki/sonraki pikselleri (ya da sıkıştırılmış PNG)
// Bellek sınırı aşılınca en eski kayıtlar bırakılır. Geçmiş tahtaya özeldir: tahta değişince sıfırlanır.
import {app} from './app.js';
import {LIMITS} from './config.js';

const undoStack = [], redoStack = [];
let bytes = 0;
let batch = null;                // beginGroup/endGroup arası kayıtlar tek adımda birleşir
const listeners = new Set();

const size = e => e.bytes || 0;
function trim() {
  while ((bytes > LIMITS.undoBytes || undoStack.length > LIMITS.undoSteps) && undoStack.length) bytes -= size(undoStack.shift());
}
function changed() { for (const f of listeners) f(); }

export function push(entry) {
  if (batch) { batch.push(entry); return; }
  undoStack.push(entry); bytes += size(entry);
  for (const e of redoStack) bytes -= size(e);
  redoStack.length = 0;
  trim(); changed();
}
export async function undo() {
  const e = undoStack.pop(); if (!e) return false;
  await e.undo();
  redoStack.push(e); changed();
  return true;
}
export async function redo() {
  const e = redoStack.pop(); if (!e) return false;
  await e.redo();
  undoStack.push(e); changed();
  return true;
}
// Birden fazla değişiklik (ör. tema + çizim renkleri + oklar) tek "Geri al" adımı olsun
export function beginGroup() { if (!batch) batch = []; }
export function endGroup() {
  const list = batch; batch = null;
  if (!list || !list.length) return;
  if (list.length === 1) { push(list[0]); return; }
  const entry = {kind: 'group', get bytes() { return list.reduce((n, e) => n + size(e), 0); },
    undo: async () => { for (let i = list.length - 1; i >= 0; i--) await list[i].undo(); },
    redo: async () => { for (const e of list) await e.redo(); }};
  push(entry);
}
export function clear() { undoStack.length = 0; redoStack.length = 0; bytes = 0; changed(); }
export const canUndo = () => undoStack.length > 0;
export const canRedo = () => redoStack.length > 0;
export const onChange = f => listeners.add(f);
export const stats = () => ({undo: undoStack.length, redo: redoStack.length, bytes});

/* ---------------- Öğe ve ok kayıtları ---------------- */
// Kullanım:  const b = snap();  ...değiştir...;  commit(b)
export function snap() {
  return JSON.stringify({items: app.S.items, arrows: app.S.arrows, zTop: app.S.zTop});
}
export function commit(before) {
  const after = snap();
  if (after === before) return false;
  const apply = json => {
    const d = JSON.parse(json);
    // Aynı kimlikli öğelerin nesnesi korunur (ekrandaki öğenin olay işleyicileri o nesneyi tutar)
    const cur = new Map(app.S.items.map(i => [i.id, i]));
    app.S.items = d.items.map(n => {
      const o = cur.get(n.id); if (!o) return n;
      for (const k of Object.keys(o)) if (!(k in n)) delete o[k];
      return Object.assign(o, n);
    });
    app.S.arrows = d.arrows; app.S.zTop = Math.max(app.S.zTop, d.zTop);
    app.items.sync(); app.arrows.renderAll();
    app.touch();
  };
  push({kind: 'doc', bytes: (before.length + after.length) * 2, undo: () => apply(before), redo: () => apply(after)});
  return true;
}

export function init() {
  app.history = {push, undo, redo, clear, canUndo, canRedo, onChange, snap, commit, stats, beginGroup, endGroup};
}
