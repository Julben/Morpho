import { h, replace } from '../util.js';
import { date, mlText, t } from '../i18n.js';
import { refHref } from '../links.js';
import { linkedKey } from '../parts.js';
import { LICENSE, LICENSE_URL, db, inRef, isLinked, statusLabel, tree, siteTitle } from '../store.js';

// Mention discrète de l'auteur du site, d'après data/config.json (credit).
function credit() {
  const c = db.config.credit;
  if (!c?.name) return null;
  const [before, after] = t('credit', { name: c.name, org: '\u0000' }).split('\u0000');
  return h('p', { class: 'credit' }, before, c.org ? (c.url ? h('a', { href: c.url, target: '_blank', rel: 'noopener' }, c.org) : c.org) : null, after);
}

export default function about(app) {
  document.title = `${t('nav.about')} · ${siteTitle()}`;
  const data = tree();
  const stats = [[db.refs.size, 'referentialsPl'], [data.length, 'families'], [data.reduce((n, f) => n + f.children.length, 0), 'genera'], [db.species.length, 'speciesPl'], [db.photos.size, 'photos']];
  replace(app, h('div', { class: 'page narrow about' },
    h('h1', {}, t('aboutTitle')),
    h('p', { class: 'lead' }, t('aboutLead')),
    h('dl', { class: 'stats' }, stats.map(([n, k]) => h('div', {}, h('dd', {}, n), h('dt', {}, t(k))))),
    h('h2', {}, t('referentials')), h('p', {}, t('aboutRefs')),
    h('ul', {}, [...db.refs.values()].map((r) => h('li', {}, h('a', { href: refHref(r.id) }, r.name), ` · ${[mlText(r.region), t('nSpecies', { n: inRef(r.id).length }), t('nLinked', { n: inRef(r.id).filter(isLinked).length })].filter(Boolean).join(' · ')}`))),
    linkedKey(),
    h('h2', {}, t('status')),
    h('ul', { class: 'legend' }, Object.keys(db.vocab.status).map((st) => h('li', {}, h('span', { class: 'status compact st-' + st }), statusLabel(st), h('span', { class: 'count' }, db.species.filter((sp) => sp.status === st).length)))),
    h('h2', {}, t('aboutCompareTitle')), h('p', {}, t('aboutCompare')),
    h('h2', {}, t('aboutDataTitle')), h('p', {}, t('aboutData')),
    h('h2', {}, t('sec.comments')), h('p', {}, t('aboutComments')),
    h('h2', {}, t('license')), h('p', {}, t('aboutLicense'), ' ', h('a', { href: LICENSE_URL, target: '_blank', rel: 'noopener license' }, LICENSE)),
    h('h2', {}, t('aboutTech')),
    h('ul', {}, [['OpenSeadragon 6.1.1', 'https://openseadragon.github.io/', 'BSD-3-Clause'], ['Leaflet 1.9.4', 'https://leafletjs.com/', 'BSD-2-Clause'], ['OpenStreetMap', 'https://www.openstreetmap.org/copyright', 'ODbL'], ['IBM Plex, Spectral', 'https://fontsource.org/', 'OFL 1.1']]
      .map(([n, u, l]) => h('li', {}, h('a', { href: u, target: '_blank', rel: 'noopener' }, n), ` · ${l}`))),
    credit(),
    db.generated ? h('p', { class: 'hint' }, t('generated', { date: date(db.generated.slice(0, 10)) })) : null,
    db.errors.length ? [h('h2', {}, t('dataErrors', { n: db.errors.length })), h('ul', { class: 'problems' }, db.errors.map((e) => h('li', {}, e)))] : null,
  ));
  return null;
}
