// Éléments d'interface communs à plusieurs pages.
import { h, icon, toast } from './util.js';
import { getLang, language, ml, t } from './i18n.js';
import { MAX_SELECTION, cover, currentRef, fullName, getSelection, isIndet, isLinked, linkedNames, multiRef, refName, onSelection, organLabel, statusLabel, thumbUrl, toggleSelection } from './store.js';

// Nom coloré si l'espèce correspond à celle d'un autre référentiel.
export const linkedTitle = (sp) => (isLinked(sp) ? t('linkedTo', { names: linkedNames(sp) }) : null);
// Code de nomenclature : « Pouteria sp. 38 », « Licania cf. heteromorpha » ; sp., cf., aff., var. et les
// codes de morphoespèce restent en romain, seuls le genre et les épithètes sont en italique.
const QUALIFIER = /^(sp|spp|cf|aff|nov|var|subsp|ssp|f|forma|ined|indet|morpho|gr|agg)$/i;
export const epithet = (text) => String(text || '').split(/(\s+)/).map((w) => (!w.trim() || (/^[a-z][a-z-]+$/.test(w) && !QUALIFIER.test(w)) ? w : h('span', { class: 'rom' }, w)));
// « Indet. » (genre non déterminé) n'est pas un nom latin : en romain.
export const genusName = (g) => (isIndet(g) ? h('span', { class: 'rom' }, g) : g);
export const latin = (sp, tag = 'em') => h(tag, { class: ['latin', isLinked(sp) && 'linked'], title: linkedTitle(sp) }, isIndet(sp.genus) ? h('span', { class: 'rom' }, `${sp.family} ${sp.genus}`) : sp.genus, ' ', epithet(sp.species));
// Nom du référentiel, utile seulement s'il y en a plusieurs.
export const refTag = (sp) => (multiRef() ? h('small', { class: 'ref-tag' }, refName(sp.referential)) : null);
export const linkedKey = () => h('p', { class: 'linked-key' }, h('span', { class: 'linked-dot' }), t('linkKey'));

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

export function speciesCard(sp, showRef = false) {
  const p = cover(sp);
  return h('a', { class: 'card', href: `#/sp/${sp.id}` },
    h('div', { class: 'card-img' }, p ? thumb(p, '') : h('span', { class: 'no-photo' }, t('noPhoto'))),
    h('div', { class: 'card-body' }, showRef ? refTag(sp) : null, latin(sp), h('small', {}, sp.family), isLinked(sp) ? h('small', { class: 'linked' }, '⇄ ', linkedNames(sp)) : null, h('div', { class: 'card-foot' }, status(sp), h('span', {}, t('nPhotos', { n: sp.photos.length })))));
}

export const crumbs = (...items) => h('nav', { class: 'crumbs', 'aria-label': t('breadcrumb') }, items.map(([label, href], i) => [i ? h('span', { 'aria-hidden': 'true' }, '/') : null, href ? h('a', { href }, label) : h('span', {}, label)]));

export const taxonHref = (family, genus, ref = currentRef()) => `#/t/${encodeURIComponent(family)}${genus ? '/' + encodeURIComponent(genus) : ''}?ref=${encodeURIComponent(ref)}`;
