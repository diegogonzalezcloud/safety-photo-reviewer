// Idiomas. El texto en español es la clave: T`Crear ${n} Issues` busca «Crear {0} Issues» en js/i18n/<idioma>.js.
// Si falta una traducción se ve el español; tools/check-i18n.mjs avisa de las que falten.
import en from './i18n/en.js';
import it from './i18n/it.js';

const DICT = { en, it };
const LOCALE = { es: 'es-ES', en: 'en-GB', it: 'it-IT' };
export const LANGS = { es: 'Español', en: 'English', it: 'Italiano' };

// En Node no hay navegador: español.
function detect() {
  if (typeof document === 'undefined') return 'es';
  const saved = localStorage.getItem('spr_lang');
  if (LANGS[saved]) return saved;
  for (const l of navigator.languages || [navigator.language]) { const k = String(l).slice(0, 2).toLowerCase(); if (LANGS[k]) return k; }
  return 'en';
}
export const lang = detect();
export const locale = LOCALE[lang];
export const saveLang = l => localStorage.setItem('spr_lang', l);

export function T(text, ...values) {
  const key = typeof text === 'string' ? text : text.reduce((a, s, i) => `${a}{${i - 1}}${s}`);
  return (DICT[lang]?.[key] ?? key).replace(/\{(\d+)\}/g, (m, i) => i in values ? values[i] : m);
}

// Traduce los textos fijos de index.html, incluidos los <template>.
export function translatePage(root = document) {
  if (root === document) { document.documentElement.lang = lang; document.title = T(document.title); }
  const walker = document.createTreeWalker(root === document ? document.body : root, NodeFilter.SHOW_TEXT);
  for (let n; (n = walker.nextNode());) {
    const key = n.data.trim().replace(/\s+/g, ' ');
    if (key && !/^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) { const v = T(key); if (v !== key) n.data = n.data.replace(n.data.trim(), () => v); }
  }
  for (const e of root.querySelectorAll('[placeholder], [alt], [aria-label], [title]')) {
    for (const a of ['placeholder', 'alt', 'aria-label', 'title']) if (e.getAttribute(a)) e.setAttribute(a, T(e.getAttribute(a)));
  }
  for (const tpl of root.querySelectorAll('template')) translatePage(tpl.content);
}
