// Coop — contexto de cada petición (dominio, ruta base e idioma) y traducciones del servidor.
import fs from 'node:fs';
import { AsyncLocalStorage } from 'node:async_hooks';

export const IDIOMAS = {
  es: ['Español', 'es-ES'], en: ['English', 'en-US'], pt: ['Português', 'pt-BR'], fr: ['Français', 'fr-FR'], de: ['Deutsch', 'de-DE'],
  it: ['Italiano', 'it-IT'], nl: ['Nederlands', 'nl-NL'], pl: ['Polski', 'pl-PL'], sv: ['Svenska', 'sv-SE'], da: ['Dansk', 'da-DK'],
  nb: ['Norsk', 'nb-NO'], fi: ['Suomi', 'fi-FI'], cs: ['Čeština', 'cs-CZ'], ro: ['Română', 'ro-RO'], hu: ['Magyar', 'hu-HU'],
  el: ['Ελληνικά', 'el-GR'], tr: ['Türkçe', 'tr-TR'], ru: ['Русский', 'ru-RU'], uk: ['Українська', 'uk-UA'], ar: ['العربية', 'ar'],
  hi: ['हिन्दी', 'hi-IN'], ja: ['日本語', 'ja-JP'], ko: ['한국어', 'ko-KR'], zh: ['中文', 'zh-CN'], id: ['Bahasa Indonesia', 'id-ID'],
  vi: ['Tiếng Việt', 'vi-VN'], th: ['ไทย', 'th-TH'],
};
export const CODIGOS = Object.keys(IDIOMAS);
export const RTL = new Set(['ar']);
export const DOMINIO = 'coopwork.ai';

// Diccionarios: web/i18n/<código>.json (español = origen; lo que falte cae al inglés y luego al español).
const DIR = new URL('./web/i18n/', import.meta.url);
const dics = {};
export function diccionario(l) {
  if (!dics[l]) {
    const leer = (c) => { try { return JSON.parse(fs.readFileSync(new URL(c + '.json', DIR), 'utf8')); } catch { return {}; } };
    dics[l] = { ...leer('es'), ...(l !== 'es' ? leer('en') : {}), ...(l !== 'en' && l !== 'es' ? leer(l) : {}) };
  }
  return dics[l];
}
export function olvidarDiccionarios() { for (const k of Object.keys(dics)) delete dics[k]; }
export function traducir(l, k, v) {
  let s = diccionario(l)[k] ?? k;
  if (s && typeof s === 'object') s = s[new Intl.PluralRules(IDIOMAS[l]?.[1] || l).select(Number(v?.n) || 0)] ?? s.other;
  else if (typeof s === 'string' && s.includes('|') && v && 'n' in v) { const [uno, otros] = s.split('|'); s = new Intl.PluralRules(IDIOMAS[l]?.[1] || l).select(Number(v.n)) === 'one' ? uno : otros; }
  return v ? String(s).replace(/\{!?(\w+)\}/g, (m, n) => (n in v ? String(v[n]) : m)) : s;
}

// ---------- contexto de la petición ----------
export const peticion = new AsyncLocalStorage();
const ctx = () => peticion.getStore() || {};
export const base = () => ctx().base ?? '';
export const sitio = () => ctx().sitio || process.env.COOP_URL || process.env.SITIO || 'http://localhost:8080';
export const urlMcp = () => `${sitio()}/mcp`;
export const idioma = () => ctx().idioma || 'es';
export const _ = (k, v) => traducir(idioma(), k, v);
export const conIdioma = (l, fn) => peticion.run({ ...ctx(), idioma: CODIGOS.includes(l) ? l : 'es' }, fn);

export function elegirIdioma(req, preferido) {
  if (preferido && CODIGOS.includes(preferido)) return preferido;
  const c = /(?:^|;\s*)coop_lang=([a-z]{2})/.exec(req.headers.cookie || '')?.[1];
  if (c && CODIGOS.includes(c)) return c;
  // Sin elección propia, la web sale en inglés (el idioma del navegador ya no cuenta).
  return 'en';
}
