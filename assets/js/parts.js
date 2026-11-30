// Éléments d'interface communs à plusieurs pages.
import { h, icon, toast } from './util.js';
import { getLang, language, ml, t } from './i18n.js';
import { MAX_SELECTION, cover, fullName, getSelection, onSelection, organLabel, statusLabel, thumbUrl, toggleSelection } from './store.js';

export const latin = (sp, tag = 'em') => h(tag, { class: 'latin' }, sp.genus, ' ', sp.species);

export const status = (sp, compact) => h('span', { class: ['status', 'st-' + sp.status, compact && 'compact'], title: statusLabel(sp.status) }, compact ? null : statusLabel(sp.status));

export function thumb(p, cls = 'thumb') {
  const img = h('img', { class: cls, src: thumbUrl(p), alt: `${fullName(p.sp)}, ${organLabel(p.organ)}`, loading: 'lazy', decoding: 'async' });
  // Vignette absente : on retombe sur la photo d'origine, une seule fois.
  img.addEventListener('error', () => { if (p.src && !img.dataset.retry) { img.dataset.retry = 1; img.src = p.src; } });
  return img;
}

// Texte de fiche, avec mention de la langue s'il n'est pas traduit.
export function text(value, tag = 'p') {
  const v = ml(value);
  if (!v) return null;
  return h(tag, { class: 'prose', lang: v.lang || getLang() }, v.text, v.lang ? h('span', { class: 'lang-tag', title: t('notTranslated') }, ' ', language(v.lang)) : null);
}

export function selectButton(p, labelled) {
  const btn = h('button', { type: 'button', class: labelled ? 'btn' : 'select-btn', onclick: (e) => {
    e.preventDefault(); e.stopPropagation();
    if (!toggleSelection(p.key)) toast(t('maxSelection', { n: MAX_SELECTION }));
    draw();
  } });
  const draw = () => {
    const on = getSelection().includes(p.key);
    const label = t(on ? 'removeFromCompare' : 'addToCompare');
    btn.setAttribute('aria-pressed', String(on));
    btn.title = label;
    if (!labelled) btn.setAttribute('aria-label', label);
    btn.replaceChildren(icon(on ? 'check' : 'plus'), ...(labelled ? [label] : []));
  };
  draw();
  const off = onSelection(() => (btn.isConnected ? draw() : off()));
  return btn;
}

export function speciesCard(sp) {
  const p = cover(sp);
  return h('a', { class: 'card', href: `#/sp/${sp.id}` },
    h('div', { class: 'card-img' }, p ? thumb(p, '') : h('span', { class: 'no-photo' }, t('noPhoto'))),
    h('div', { class: 'card-body' }, latin(sp), h('small', {}, sp.family), h('div', { class: 'card-foot' }, status(sp), h('span', {}, t('nPhotos', { n: sp.photos.length })))));
}

export const crumbs = (...items) => h('nav', { class: 'crumbs', 'aria-label': t('breadcrumb') }, items.map(([label, href], i) => [i ? h('span', { 'aria-hidden': 'true' }, '/') : null, href ? h('a', { href }, label) : h('span', {}, label)]));

export const taxonHref = (family, genus) => `#/t/${encodeURIComponent(family)}${genus ? '/' + encodeURIComponent(genus) : ''}`;
