// Petites fonctions partagées. Le texte des fiches passe toujours par des nœuds
// texte (jamais innerHTML) : une fiche contribuée ne peut pas injecter de code.

const SVG_NS = 'http://www.w3.org/2000/svg';

function apply(el, props, children) {
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === 'class') el.setAttribute('class', Array.isArray(v) ? v.filter(Boolean).join(' ') : v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false || c === '') continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export const h = (tag, props, ...children) => apply(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => apply(document.createElementNS(SVG_NS, tag), props, children);

export function replace(el, ...children) {
  el.replaceChildren();
  append(el, children);
}

const ICONS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l4.5 4.5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M5 5l1.7 1.7M17.3 17.3 19 19M5 19l1.7-1.7M17.3 6.7 19 5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
  compare: 'M3 5h7v14H3zM14 5h7v14h-7z',
  plus: 'M12 5v14M5 12h14',
  check: 'M4.5 12.5 10 18 19.5 6.5',
  close: 'M6 6l12 12M18 6 6 18',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  reset: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5',
  rotate: 'M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5',
  flip: 'M12 3v18M9 7 4 17h5zM15 7l5 10h-5z',
  ruler: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  download: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  external: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6',
  eye: 'M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  filter: 'M4 6h16M7 12h10M10 18h4',
  gray: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  comment: 'M4 5h16v11H11l-5 4v-4H4z',
  pin: 'M12 21s-6.500-6.200-6.500-11a6.500 6.500 0 0 1 13 0c0 4.800-6.500 11-6.500 11zM12 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4z',
  upload: 'M12 16V5M7 9l5-5 5 5M4 20h16',
  home: 'M4 4h6v2H6v4H4zM20 4v6h-2V6h-4V4zM4 20v-6h2v4h4v2zM20 20h-6v-2h4v-4h2z',
};
export const icon = (name) => s('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, s('path', { d: ICONS[name] || '' }));

// Seuls http(s) et les chemins relatifs sont acceptés dans les liens des fiches.
export function safeUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url, location.href);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null;
  } catch { return null; }
}

export const norm = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function hash(text) {
  let x = 2166136261;
  for (let i = 0; i < text.length; i++) x = Math.imul(x ^ text.charCodeAt(i), 16777619);
  return (x >>> 0).toString(36);
}

// Identifiant d'un commentaire ou d'une correspondance : date et heure, puis 6 caractères au hasard.
export function newId(now) {
  const rand = crypto.getRandomValues(new Uint8Array(6));
  return `${now.replace(/\D/g, '')}-${[...rand].map((b) => (b % 36).toString(36)).join('')}`;
}

export const slug = (t) => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const storage = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem('morpho.' + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('morpho.' + key, JSON.stringify(value)); } catch { /* stockage désactivé */ } },
};

let toastTimer;
export function toast(text) {
  let el = document.getElementById('toast');
  if (!el) el = h('div', { id: 'toast', role: 'status' });
  // Une boîte de dialogue ouverte recouvre tout le reste : le message doit être dedans.
  (document.querySelector('dialog[open]') || document.body).append(el);
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

export async function copy(text, message) {
  try { await navigator.clipboard.writeText(text); toast(message); return true; } catch {
    const area = h('textarea', { value: text, class: 'sr' });
    (document.querySelector('dialog[open]') || document.body).append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    if (ok) { toast(message); return true; }
    return false;
  }
}

export const iconButton = (name, label, onclick, extra = {}) =>
  h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick, ...extra }, icon(name));
