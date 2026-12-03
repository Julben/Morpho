import { copy, h, icon, replace, s, safeUrl } from '../util.js';
import { country, date, getLang, language, mlText, month, range, t } from '../i18n.js';
import { citation, cover, db, fullName, label, linksOf, multiRef, organLabel, organOrder, refName, repoUrl, speciesOf, statusLabel, traitValue, siteTitle } from '../store.js';
import { crumbs, latin, selectButton, status, taxonHref, text, thumb } from '../parts.js';
import { linkSection, refHref } from '../links.js';
import { lightbox } from '../viewer.js';
import { countBadge, speciesComments } from '../comments.js';

export default function species(app, ctx, id) {
  const sp = db.byId.get(id);
  if (!sp) { replace(app, h('div', { class: 'page narrow' }, h('h1', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('backHome'))))); return null; }
  document.title = `${fullName(sp)} · ${siteTitle()}`;
  const siblings = speciesOf(sp.family, sp.genus, sp.referential);
  const i = siblings.indexOf(sp);
  const sibling = (d) => siblings[i + d];
  let map = null;

  const sections = [
    ['diagnosis', diagnosis(sp)],
    ['links', linkSection(sp)],
    ['characters', characters(sp)],
    ['description', description(sp)],
    ['similar', similar(sp)],
    ['comments', sp.photos.length ? speciesComments(sp, (p) => thumb(p), (p) => lightbox(sortedPhotos(sp), p, { comments: true })) : null],
    ['ecology', ecology(sp)],
    ['distribution', distribution(sp, (m) => { map = m; })],
    ['names', names(sp)],
    ['vouchers', vouchers(sp)],
    ['genetics', genetics(sp)],
    ['references', references(sp)],
    ['record', record(sp)],
  ].filter(([, el]) => el);

  replace(app, h('article', { class: 'page species' },
    h('div', { class: 'crumb-row' }, crumbs(...[[t('nav.explore'), '#/'], multiRef() ? [refName(sp.referential), refHref(sp.referential)] : null, [sp.family, taxonHref(sp.family, null, sp.referential)], [sp.genus, taxonHref(sp.family, sp.genus, sp.referential)], [sp.species]].filter(Boolean)),
      h('div', { class: 'siblings' }, [[-1, 'left'], [1, 'right']].map(([d, ic]) => {
        const o = sibling(d);
        return o ? h('a', { href: `#/sp/${o.id}`, class: 'icon-btn', title: fullName(o), 'aria-label': fullName(o) }, icon(ic)) : h('span', { class: 'icon-btn off' }, icon(ic));
      }))),
    sp.demo ? h('p', { class: 'notice' }, t('demoRecord')) : null,
    h('header', { class: 'sp-head' },
      h('div', {}, h('h1', {}, latin(sp), sp.authority ? h('span', { class: 'authority' }, ' ', sp.authority) : null),
        h('div', { class: 'sp-meta' }, status(sp), (sp.codes || []).map((c) => h('code', {}, c)),
          h('span', {}, [db.taxa.orders[sp.family], sp.family].filter(Boolean).join(' › '))),
        linksOf(sp).length ? h('p', { class: 'sp-linked linked' }, icon('link'), linksOf(sp).map(({ other }, i) => [i ? ', ' : '', h('a', { href: `#/sp/${other.id}` }, refName(other.referential), ' : ', latin(other))])) : null),
      h('div', { class: 'actions' },
        siblings.length > 1 ? h('a', { class: 'btn primary', href: `#/compare?ref=${encodeURIComponent(sp.referential)}&genus=${encodeURIComponent(sp.genus)}&family=${encodeURIComponent(sp.family)}` }, icon('compare'), t('compareGenus', { genus: sp.genus })) : null,
        h('a', { class: 'btn', href: `#/contribute/${sp.id}` }, icon('edit'), t('editRecord')))),
    gallery(sp),
    h('div', { class: 'sp-body' },
      h('nav', { class: 'toc', 'aria-label': t('contents') }, sections.map(([k]) => h('a', { href: '#' + k, onclick: (e) => { e.preventDefault(); document.getElementById('s-' + k).scrollIntoView({ behavior: 'smooth' }); } }, t('sec.' + k)))),
      h('div', { class: 'sections' }, sections.map(([k, el]) => h('section', { id: 's-' + k }, h('h2', {}, t('sec.' + k)), el)))),
  ));
  map?.();
  return () => document.querySelector('.lightbox')?.close();
}

function sortedPhotos(sp) {
  const order = organOrder();
  return [...sp.photos].sort((a, b) => order.indexOf(a.organ) - order.indexOf(b.organ));
}

function gallery(sp) {
  if (!sp.photos.length) return h('p', { class: 'empty' }, t('noPhoto'));
  const photos = sortedPhotos(sp);
  let current = cover(sp);
  const main = h('div', { class: 'gal-main' });
  const strip = h('div', { class: 'gal-strip' });
  const show = (p) => {
    current = p;
    replace(main, h('button', { type: 'button', class: 'gal-open', title: t('openViewer'), 'aria-label': t('openViewer'), onclick: () => lightbox(photos, current) },
      h('img', { src: p.src || thumb(p).src, alt: `${fullName(sp)}, ${organLabel(p.organ)}` })),
    h('div', { class: 'gal-cap' }, h('div', {}, h('b', {}, organLabel(p.organ)), p.caption ? h('span', {}, ' ', mlText(p.caption)) : null, h('small', {}, credit(p))), h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => lightbox(photos, p, { comments: true }) }, icon('comment'), t('commentBtn')), selectButton(p, true))));
    for (const b of strip.querySelectorAll('[data-key]')) b.setAttribute('aria-current', String(b.dataset.key === p.key));
  };
  replace(strip, photos.map((p) => h('div', { class: 'gal-item' }, h('button', { type: 'button', 'data-key': p.key, onclick: () => show(p) }, thumb(p, ''), h('span', {}, organLabel(p.organ))), countBadge(p), selectButton(p))));
  show(current);
  return h('div', { class: 'gallery' }, main, strip);
}
export const credit = (p) => [p.author, p.license, p.specimen, date(p.date)].filter(Boolean).join(' · ');

function diagnosis(sp) {
  return sp.diagnosis ? h('div', { class: 'diagnosis' }, text(sp.diagnosis)) : null;
}

function characters(sp) {
  const blocks = Object.entries(db.vocab.group).map(([g, gl]) => {
    const rows = [
      ...Object.entries(db.vocab.traits).filter(([k, v]) => v.group === g && sp.traits?.[k]?.length).map(([k, v]) => [label(v.label), [].concat(sp.traits[k]).map((x) => traitValue(k, x)).join(', ')]),
      ...Object.entries(db.vocab.measurements).filter(([k, v]) => v.group === g && sp.measurements?.[k] != null).map(([k, v]) => [label(v.label), range(sp.measurements[k], v.unit)]),
    ].filter((r) => r[1]);
    return rows.length ? h('div', { class: 'char-group' }, h('h3', {}, label(gl)), h('dl', {}, rows.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b))))) : null;
  }).filter(Boolean);
  return blocks.length ? h('div', { class: 'char-grid' }, blocks) : null;
}

function description(sp) {
  const rows = Object.entries(db.vocab.description).filter(([k]) => mlText(sp.description?.[k]));
  return rows.length ? h('div', {}, rows.map(([k, l]) => h('div', { class: 'desc' }, h('h3', {}, label(l)), text(sp.description[k])))) : null;
}

function similar(sp) {
  const rows = (sp.similar || []).filter((x) => x.id || x.name);
  if (!rows.length) return null;
  return h('ul', { class: 'similar' }, rows.map((x) => {
    const o = x.id && db.byId.get(x.id);
    const a = cover(sp);
    const b = o && o.photos.find((p) => p.organ === a?.organ);
    return h('li', {}, o && cover(o) ? h('a', { href: `#/sp/${o.id}`, tabindex: -1 }, thumb(cover(o))) : h('span', { class: 'thumb' }),
      h('div', {}, o ? h('a', { href: `#/sp/${o.id}` }, latin(o)) : h('em', { class: 'latin' }, x.name || x.id), text(x.difference)),
      a && b ? h('a', { class: 'btn', href: `#/compare?mode=overlay&p=${encodeURIComponent([a.key, b.key].join(','))}` }, icon('compare'), t('compareBtn')) : null);
  }));
}

function ecology(sp) {
  const e = sp.ecology || {};
  const ph = sp.phenology || {};
  const rows = [];
  if (e.habitat?.length) rows.push([t('habitat'), e.habitat.map((x) => label(db.vocab.habitat[x]) || x).join(', ')]);
  if (e.altitude_m) rows.push([t('altitude'), range(e.altitude_m, 'm')]);
  const note = text(e.notes);
  const pheno = ph.flowering?.length || ph.fruiting?.length ? phenology(ph) : null;
  const iucn = sp.conservation?.iucn;
  if (iucn) rows.push([t('iucn'), h('span', {}, h('b', { class: 'iucn iucn-' + iucn }, iucn), ' ', label(db.vocab.iucn[iucn]))]);
  if (!rows.length && !note && !pheno) return null;
  return h('div', {}, rows.length ? h('dl', { class: 'rows' }, rows.map(([a, b]) => h('div', {}, h('dt', {}, a), h('dd', {}, b)))) : null, note, pheno, text(sp.conservation?.notes), text(ph.notes));
}

function phenology(ph) {
  const row = (k) => h('tr', {}, h('th', { scope: 'row' }, t(k)), Array.from({ length: 12 }, (_, m) => {
    const on = (ph[k] || []).includes(m + 1);
    return h('td', { class: on ? 'on ' + k : '' }, on ? h('span', { class: 'sr' }, t('yes')) : null);
  }));
  return h('div', { class: 'table-wrap' }, h('table', { class: 'pheno' }, h('caption', { class: 'sr' }, t('phenology')), h('thead', {}, h('tr', {}, h('td', {}), Array.from({ length: 12 }, (_, m) => h('th', { scope: 'col', title: month(m + 1, 'long') }, month(m + 1))))), h('tbody', {}, row('flowering'), row('fruiting'))));
}

function distribution(sp, later) {
  const d = sp.distribution || {};
  const occ = (d.occurrences || []).filter((o) => Number.isFinite(o.lat) && Number.isFinite(o.lon));
  if (!d.countries?.length && !occ.length && !d.notes) return null;
  let el = null;
  if (occ.length && window.L) {
    el = h('div', { class: 'map', role: 'img', 'aria-label': t('map') });
    later(() => {
      const L = window.L;
      const map = L.map(el, { scrollWheelZoom: false });
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 17, attribution: '© OpenStreetMap' }).addTo(map);
      const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
      const layers = occ.map((o) => {
        const c = o.precision_m >= 500 ? L.circle([o.lat, o.lon], { radius: o.precision_m, color, weight: 1, fillOpacity: 0.18 }) : L.circleMarker([o.lat, o.lon], { radius: 6, color: '#fff', weight: 1.5, fillColor: color, fillOpacity: 1 });
        const box = document.createElement('div');
        box.textContent = [o.locality, o.voucher, o.precision_m ? `± ${range(o.precision_m, 'm')}` : ''].filter(Boolean).join(' · ') || `${o.lat}, ${o.lon}`;
        return c.bindPopup(box).addTo(map);
      });
      map.fitBounds(L.latLngBounds(occ.map((o) => [o.lat, o.lon])).pad(0.4), { maxZoom: 9 });
      return layers;
    });
  }
  return h('div', {}, d.countries?.length ? h('p', {}, d.countries.map(country).join(', ')) : null, text(d.notes), el);
}

function names(sp) {
  const rows = [
    ...(sp.vernacular || []).map((v) => [v.name, language(v.language) || v.language, v.source, t('vernacular')]),
    ...(sp.synonyms || []).map((v) => [h('em', { class: 'latin' }, v.name), '', v.source, t('synonym')]),
  ];
  if (!rows.length) return null;
  return table([t('name'), t('language'), t('source'), t('type')], rows);
}

const table = (head, rows) => h('div', { class: 'table-wrap' }, h('table', { class: 'data' }, h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))), h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));
const ext = (url, label) => (safeUrl(url) ? h('a', { href: safeUrl(url), target: '_blank', rel: 'noopener' }, label, icon('external')) : label);

function vouchers(sp) {
  if (!sp.vouchers?.length) return null;
  return table([t('collector'), t('number'), t('date'), t('herbarium'), t('locality'), t('type')], sp.vouchers.map((v) => [v.collector, h('code', {}, v.number), date(v.date), h('span', {}, v.herbarium, ' ', v.url ? ext(v.url, v.barcode || t('view')) : v.barcode), v.locality, v.type]));
}

function genetics(sp) {
  if (!sp.genetics?.length) return null;
  return table([t('marker'), t('accession'), t('source')], sp.genetics.map((g) => [g.marker, h('code', {}, g.accession), g.url ? ext(g.url, t('view')) : g.source]));
}

function references(sp) {
  const refs = sp.references || [];
  const links = Object.entries(sp.links || {}).filter(([, u]) => safeUrl(u));
  if (!refs.length && !links.length) return null;
  return h('div', {}, refs.length ? h('ol', { class: 'refs' }, refs.map((r) => h('li', {}, r.citation, ' ', r.doi ? ext(`https://doi.org/${r.doi}`, r.doi) : r.url ? ext(r.url, t('view')) : null))) : null,
    links.length ? h('p', { class: 'ext-links' }, links.map(([k, u]) => ext(u, k))) : null);
}

function record(sp) {
  const src = repoUrl(`/blob/${db.config.branch}/data/species/${sp.id}.json`);
  return h('div', {},
    h('dl', { class: 'rows' },
      sp.contributors?.length ? h('div', {}, h('dt', {}, t('contributors')), h('dd', {}, sp.contributors.map((c, i) => [i ? ', ' : '', c.orcid ? ext(`https://orcid.org/${c.orcid}`, c.name) : c.name]))) : null,
      sp.created ? h('div', {}, h('dt', {}, t('created')), h('dd', {}, date(sp.created))) : null,
      sp.updated ? h('div', {}, h('dt', {}, t('updated')), h('dd', {}, date(sp.updated))) : null,
      h('div', {}, h('dt', {}, t('referential')), h('dd', {}, refName(sp.referential))),
      h('div', {}, h('dt', {}, t('identifier')), h('dd', {}, h('code', {}, sp.id))),
      h('div', {}, h('dt', {}, t('status')), h('dd', {}, statusLabel(sp.status)))),
    h('p', { class: 'cite' }, citation(sp)),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => copy(citation(sp), t('copied')) }, icon('link'), t('copyCitation')),
      h('a', { class: 'btn', href: `data/species/${sp.id}.json`, download: `${sp.id}.json` }, icon('download'), 'JSON'),
      src ? h('a', { class: 'btn', href: src, target: '_blank', rel: 'noopener' }, icon('external'), 'GitHub') : null,
      sp.demo ? null : repoUrl() ? h('a', { class: 'btn', href: repoUrl(`/issues/new?title=${encodeURIComponent(fullName(sp) + ' : ')}&body=${encodeURIComponent(`data/species/${sp.id}.json\n\n`)}`), target: '_blank', rel: 'noopener' }, t('reportIssue')) : null));
}
