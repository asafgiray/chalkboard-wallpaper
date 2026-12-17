// Dil: Türkçe / English.
// Kaynak metin Türkçedir; T('Türkçe metin', {değişken}) İngilizcede sözlükten çevrilir.
// Otomatik seçim: Windows'un dili Türkçe ise Türkçe, diğer tüm dillerde İngilizce.
// (Yardımcı program açıksa Windows arayüz dilini o bildirir; yoksa tarayıcının dili kullanılır.)
import {EN} from './i18n-en.js';

let lang = 'tr';
let systemLang = detectBrowser();

function detectBrowser() {
  const list = (navigator.languages && navigator.languages.length) ? navigator.languages : [navigator.language || 'en'];
  return /^tr(-|$)/i.test(String(list[0] || '')) ? 'tr' : 'en';
}

// setting: 'auto' | 'tr' | 'en'
export function setLang(setting) {
  const next = setting === 'tr' || setting === 'en' ? setting : systemLang;
  const changed = next !== lang;
  lang = next;
  document.documentElement.lang = lang;
  return changed;
}
// Yardımcı programın bildirdiği Windows arayüz dili ('tr', 'en', 'de'...)
export function setSystemLang(code) {
  systemLang = /^tr$/i.test(String(code || '')) ? 'tr' : 'en';
}
export const getLang = () => lang;
export const getSystemLang = () => systemLang;

export function T(text, vars) {
  let s = lang === 'en' ? (EN[text] ?? text) : text;
  if (vars) s = s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return s;
}
