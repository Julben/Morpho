import { h, icon, replace } from '../util.js';
import { t } from '../i18n.js';
import { db, speciesOf } from '../store.js';
import { crumbs, speciesCard, taxonHref, text } from '../parts.js';

export default function taxon(app, ctx, family, genus) {
  const list = speciesOf(family, genus);
  if (!list.length) { replace(app, h('div', { class: 'page narrow' }, h('h1', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('backHome'))))); return null; }
  const name = genus || family;
  document.title = `${name} · ${db.config.name}`;
  const genera = [...new Set(list.map((sp) => sp.genus))];
  const q = `family=${encodeURIComponent(family)}${genus ? `&genus=${encodeURIComponent(genus)}` : ''}`;
  replace(app, h('div', { class: 'page' },
    crumbs(...[[t('nav.explore'), '#/'], genus ? [family, taxonHref(family)] : [family], genus ? [genus] : null].filter(Boolean)),
    h('header', { class: 'sp-head' },
      h('div', {}, h('h1', {}, genus ? h('em', { class: 'latin' }, genus) : family),
        h('div', { class: 'sp-meta' }, h('span', {}, [t(genus ? 'genus' : 'family'), db.taxa.orders[family], genus ? null : t('nGenera', { n: genera.length }), t('nSpecies', { n: list.length })].filter(Boolean).join(' · ')))),
      list.length > 1 ? h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: `#/compare?${q}` }, icon('compare'), t('comparePhotos'))) : null),
    text(db.taxa.notes?.[name]),
    (genus ? [genus] : genera).map((g) => h('section', { class: 'genus-block' },
      genus ? null : h('h2', {}, h('a', { href: taxonHref(family, g) }, h('em', { class: 'latin' }, g))),
      h('div', { class: 'cards' }, list.filter((sp) => sp.genus === g).map(speciesCard))))));
  return null;
}
