import { storage } from './util.js';
import fr from './lang/fr.js';
import pt from './lang/pt.js';
import es from './lang/es.js';
import en from './lang/en.js';

export const dict = { fr, pt, es, en };
export const LANGS = ['fr', 'pt', 'es', 'en'];
export const LANG_NAMES = { fr: 'Français', pt: 'Português', es: 'Español', en: 'English' };
export const LOCALES = { fr: 'fr-FR', pt: 'pt-BR', es: 'es', en: 'en-GB' };

let lang = null;

export function initLang(fallback) {
  const fromUrl = new URLSearchParams(location.search).get('lang');
  lang = [fromUrl, storage.get('lang'), (navigator.language || '').slice(0, 2), fallback, 'fr'].find((l) => LANGS.includes(l));
  document.documentElement.lang = lang;
}
export const getLang = () => lang;
export function setLang(l) {
  lang = l;
  storage.set('lang', l);
  document.documentElement.lang = l;
  const u = new URL(location.href);
  if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(null, '', u); }
}

// t('clé', { n: 3 }) ; pluriel : la clé peut valoir [singulier, pluriel].
export function t(key, vars = {}) {
  let v = dict[lang][key] ?? dict.en[key] ?? key;
  if (Array.isArray(v)) v = vars.n === 1 || (lang === 'fr' && vars.n === 0) ? v[0] : v[1];
  return v.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
}

// Texte d'une fiche : chaîne simple, ou { fr, pt, es, en }.
// Renvoie { text, lang } ; lang est renseigné si le texte n'existe pas dans la langue affichée.
export function ml(value) {
  if (!value) return null;
  if (typeof value === 'string') return { text: value, lang: null };
  if (value[lang]) return { text: value[lang], lang: null };
  for (const l of ['en', 'fr', 'pt', 'es']) if (value[l]) return { text: value[l], lang: l };
  return null;
}
export const mlText = (value) => ml(value)?.text ?? '';

export const num = (n) => new Intl.NumberFormat(LOCALES[lang], { maximumFractionDigits: 2 }).format(n);

export function range(v, unit) {
  const a = (Array.isArray(v) ? v : [v]).filter((x) => x != null);
  if (!a.length) return '';
  const text = a.length > 1 && a[0] !== a[1] ? `${num(a[0])}–${num(a[1])}` : num(a[0]);
  return unit ? `${text} ${unit}` : text;
}

export function date(v) {
  if (!v) return '';
  const parts = String(v).split('-').map(Number);
  if (parts.some(Number.isNaN)) return String(v);
  const opts = { year: 'numeric', ...(parts[1] && { month: 'long' }), ...(parts[2] && { day: 'numeric' }) };
  return new Intl.DateTimeFormat(LOCALES[lang], opts).format(new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1));
}

export function month(m, style = 'short') {
  return new Intl.DateTimeFormat(LOCALES[lang], { month: style }).format(new Date(2024, m - 1, 1)).replace('.', '');
}

export function country(code) {
  try { return new Intl.DisplayNames([LOCALES[lang]], { type: 'region' }).of(code); } catch { return code; }
}
export function language(code) {
  if (!code) return '';
  try { return new Intl.DisplayNames([LOCALES[lang]], { type: 'language' }).of(code); } catch { return code; }
}
