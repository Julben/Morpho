import { h, icon, replace } from '../util.js';
import { t } from '../i18n.js';
import { ALL, currentRef, db, isLinked, multiRef, refName, speciesOf, validRef, siteTitle } from '../store.js';
import { crumbs, genusName, linkedKey, speciesCard, taxonHref, text } from '../parts.js';
import { refHref } from '../links.js';

export default function taxon(app, ctx, family, genus) {
  let ref = validRef(ctx.query.get('ref')) ? ctx.query.get('ref') : currentRef();
  let list = speciesOf(family, genus, ref);
  if (!list.length) { ref = ALL; list = speciesOf(family, genus); }
  if (!list.length) { replace(app, h('div', { class: 'page narrow' }, h('h1', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('backHome'))))); return null; }
  const name = genus || family;
  document.title = `${name} · ${siteTitle()}`;
  const genera = [...new Set(list.map((sp) => sp.genus))];
  const elsewhere = ref === ALL ? [] : [...db.refs.keys()].filter((r) => r !== ref).map((r) => [r, speciesOf(family, genus, r).length]).filter(([, n]) => n);
  const q = `ref=${encodeURIComponent(ref)}&family=${encodeURIComponent(family)}${genus ? `&genus=${encodeURIComponent(genus)}` : ''}`;
  replace(app, h('div', { class: 'page' },
    crumbs(...[[t('nav.explore'), '#/'], multiRef() ? [ref === ALL ? t('allRefs') : refName(ref), refHref(ref)] : null, genus ? [family, taxonHref(family, null, ref)] : [family], genus ? [genus] : null].filter(Boolean)),
    h('header', { class: 'sp-head' },
      h('div', {}, h('h1', {}, genus ? h('em', { class: 'latin' }, genusName(genus)) : family),
        h('div', { class: 'sp-meta' }, h('span', {}, [t(genus ? 'genus' : 'family'), db.taxa.orders[family], genus ? null : t('nGenera', { n: genera.length }), t('nSpecies', { n: list.length })].filter(Boolean).join(' · '))),
        elsewhere.length ? h('div', { class: 'sp-meta' }, t('alsoIn'), elsewhere.map(([r, n]) => h('a', { href: taxonHref(family, genus, r) }, `${refName(r)} (${t('nSpecies', { n })})`))) : null),
      list.length > 1 ? h('div', { class: 'actions' }, h('a', { class: 'btn primary', href: `#/compare?${q}` }, icon('compare'), t('comparePhotos'))) : null),
    text(db.taxa.notes?.[name]),
    list.some(isLinked) ? linkedKey() : null,
    (genus ? [genus] : genera).map((g) => h('section', { class: 'genus-block' },
      genus ? null : h('h2', {}, h('a', { href: taxonHref(family, g, ref) }, h('em', { class: 'latin' }, genusName(g)))),
      h('div', { class: 'cards' }, list.filter((sp) => sp.genus === g).map((sp) => speciesCard(sp, ref === ALL)))))));
  return null;
}
