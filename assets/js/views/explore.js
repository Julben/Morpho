import { h, icon, norm, replace, s, storage } from '../util.js';
import { range, t } from '../i18n.js';
import { ALL, cover, currentRef, db, inRef, isLinked, label, linksOf, multiRef, refName, searchText, setRef, siteTitle, statusLabel, thumbUrl, traitValue, tree, validRef } from '../store.js';
import { genusName, latin, linkedKey, linkedTitle, speciesCard, taxonHref } from '../parts.js';
import { refBar, refHref } from '../links.js';

const VIEWS = ['tree', 'gallery', 'map'];
const FACETS = ['leaf_type', 'leaf_arrangement', 'exudate', 'bark_texture', 'slash_color', 'trunk_base', 'stipules', 'leaf_apex', 'leaf_indumentum', 'fruit_type', 'odor', 'growth_form'];

export default function explore(app, ctx) {
  let view = [ctx.query.get('view'), storage.get('view')].find((v) => VIEWS.includes(v)) || 'tree';
  const filters = storage.get('filters', {});
  const collapsed = new Set(storage.get('collapsed', []));
  let text = '';
  let map = null;
  if (validRef(ctx.query.get('ref'))) setRef(ctx.query.get('ref'));
  let ref = currentRef();
  const scope = () => inRef(ref);
  if (multiRef()) document.title = `${ref === ALL ? t('allRefs') : refName(ref)} · ${siteTitle()}`;
  app.className = 'explore';

  const matches = (sp, skip) => Object.entries(filters).every(([k, vals]) => {
    if (k === skip || !vals.length) return true;
    if (k === 'linked') return vals.includes(String(isLinked(sp)));
    if (k === 'status' || k === 'family') return vals.includes(sp[k]);
    return vals.some((v) => (sp.traits?.[k] || []).includes(v));
  }) && norm(text).split(/\s+/).every((w) => searchText(sp).includes(w));

  const panel = h('aside', { class: 'filters', 'aria-label': t('filters') });
  const stage = h('div', { class: 'stage' });
  const head = h('div', { class: 'stage-head' });
  const bar = h('div', {});

  function toggleFilter(k, v) {
    const cur = filters[k] || [];
    filters[k] = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
    if (!filters[k].length) delete filters[k];
    storage.set('filters', filters);
    drawPanel(); draw();
  }

  function facet(key, title, values, name, get) {
    const rows = values.map((v) => ({ v, n: scope().filter((sp) => matches(sp, key) && get(sp).includes(v)).length, on: (filters[key] || []).includes(v) }))
      .filter((r) => r.on || scope().some((sp) => get(sp).includes(r.v)));
    if (rows.length < 2 && !rows.some((r) => r.on)) return null;
    return h('details', { open: key === 'status' || key === 'linked' || key === 'family' || rows.some((r) => r.on) || openFacets.has(key), ontoggle: (e) => { openFacets[e.target.open ? 'add' : 'delete'](key); } },
      h('summary', {}, title), rows.map((r) => h('label', { class: ['facet', !r.n && !r.on && 'off'] },
        h('input', { type: 'checkbox', checked: r.on, onchange: () => toggleFilter(key, r.v) }), h('span', {}, name(r.v)), h('span', { class: 'count' }, r.n))));
  }
  const openFacets = new Set();

  function drawPanel() {
    const families = [...new Set(scope().map((sp) => sp.family))].sort();
    const active = Object.keys(filters).length;
    replace(panel,
      h('div', { class: 'filters-head' }, h('h2', {}, t('filters')), active ? h('button', { type: 'button', class: 'link', onclick: () => { for (const k in filters) delete filters[k]; storage.set('filters', filters); drawPanel(); draw(); } }, t('clear')) : null),
      facet('status', t('status'), Object.keys(db.vocab.status), statusLabel, (sp) => [sp.status]),
      multiRef() ? facet('linked', t('facetLinked'), ['true', 'false'], (v) => t(v === 'true' ? 'linkedYes' : 'linkedNo'), (sp) => [String(isLinked(sp))]) : null,
      facet('family', t('family'), families, (f) => f, (sp) => [sp.family]),
      FACETS.map((k) => facet(k, label(db.vocab.traits[k].label), Object.keys(db.vocab.traits[k].values), (v) => traitValue(k, v), (sp) => sp.traits?.[k] || [])),
    );
  }

  function draw() {
    const list = scope().filter((sp) => matches(sp));
    replace(bar, refBar(ref, choose));
    const data = tree(list);
    const genera = data.reduce((n, f) => n + f.children.length, 0);
    const root = buildTree(data, ref);
    const input = head.querySelector('input');
    const focused = input && document.activeElement === input;
    replace(head,
      h('p', { class: 'totals' }, h('b', {}, t('nOrders', { n: root.children.length })), h('b', {}, t('nFamilies', { n: data.length })), h('b', {}, t('nGenera', { n: genera })), h('b', {}, t('nSpecies', { n: list.length }))),
      h('div', { class: 'stage-tools' },
        view === 'tree' ? h('div', { class: 'seg' },
          h('button', { type: 'button', onclick: () => { collapsed.clear(); save(); draw(); } }, t('expandAll')),
          h('button', { type: 'button', onclick: () => { branchKeys(root).forEach((k) => k !== root.key && collapsed.add(k)); save(); draw(); } }, t('collapseAll'))) : null,
        h('div', { class: 'seg', role: 'group', 'aria-label': t('view') }, VIEWS.map((v) => h('button', { type: 'button', 'aria-pressed': String(v === view), onclick: () => { view = v; storage.set('view', v); draw(); } }, t('view.' + v)))),
        h('button', { type: 'button', class: 'btn filters-toggle', onclick: () => app.classList.toggle('show-filters') }, icon('filter'), t('filters'))),
    );
    if (focused) head.querySelector('input')?.focus();
    stage.className = 'stage view-' + view;
    map?.remove();
    map = null;
    if (!list.length) return replace(stage, h('p', { class: 'empty' }, t(scope().length ? 'noMatch' : 'noData')));
    const key = list.some(isLinked) ? linkedKey() : null;
    if (view === 'map') { map = drawMap(stage, list, ref, key); return; }
    if (view === 'gallery') return replace(stage, key, h('div', { class: 'cards' }, list.map((sp) => speciesCard(sp, ref === ALL))));
    drawFolders(stage, root, collapsed, save, ref);
    if (key) stage.append(key);
  }
  const save = () => storage.set('collapsed', [...collapsed]);

  function choose(next) {
    ref = next;
    setRef(next);
    // Une famille absente du nouveau référentiel ne doit pas laisser une page vide.
    const families = new Set(scope().map((sp) => sp.family));
    if (filters.family) { filters.family = filters.family.filter((f) => families.has(f)); if (!filters.family.length) delete filters.family; storage.set('filters', filters); }
    history.replaceState(null, '', refHref(next));
    document.title = `${next === ALL ? t('allRefs') : refName(next)} · ${siteTitle()}`;
    drawPanel(); draw();
  }

  replace(app, panel, h('section', { class: 'explore-main' }, bar, head, stage));
  drawPanel();
  draw();
  return () => map?.remove();
}

// --- Arborescence dépliable : référentiel › ordre › famille › genre › espèce.
// Ordres d'après l'APG IV (data/taxa.json). Les branches repliées restent dans la page,
// masquées : déplier ne redessine rien et le clavier garde sa place.
const UNKNOWN = '~';

function buildTree(families, ref) {
  const orders = new Map();
  for (const f of families) {
    const o = db.taxa.orders[f.name] || UNKNOWN;
    if (!orders.has(o)) orders.set(o, []);
    orders.get(o).push(f);
  }
  const count = (n) => (n.sp ? 1 : n.children.reduce((x, c) => x + count(c), 0));
  const children = [...orders].sort(([a], [b]) => (a === UNKNOWN) - (b === UNKNOWN) || a.localeCompare(b))
    .map(([name, fams]) => ({ rank: 'order', name, key: `o:${name}`, children: fams }));
  const root = { rank: 'root', name: ref === ALL ? t('allRefs') : refName(ref), key: `r:${ref}`, children };
  (function walk(n) { n.count = count(n); n.children?.forEach(walk); })(root);
  return root;
}

const branchKeys = (n) => (n.children ? [n.key, ...n.children.flatMap(branchKeys)] : []);

function drawFolders(stage, root, collapsed, save, ref) {
  const showRef = ref === ALL;
  const folder = (open) => s('svg', { viewBox: '0 0 20 16', class: 'fold', 'aria-hidden': 'true' },
    s('path', { d: open ? 'M1 3.5V14h15.5l2.5-7H5L2.5 14M1 3.5V2h6l1.5 1.5H16V7' : 'M1 2h6l1.5 1.5H19V14H1z' }));
  const rankTag = (n) => h('small', { class: 'rank' }, [t(`rank.${n.rank}`), n.rank === 'genus' && n.count === 1 ? null : t('nSpecies', { n: n.count })].filter(Boolean).join(' · '));
  const label = (n) => {
    if (n.rank === 'root') return h('span', { class: 'name root' }, n.name);
    if (n.rank === 'order') return h('span', { class: 'name' }, n.name === UNKNOWN ? t('orderUnknown') : n.name);
    if (n.rank === 'family') return h('a', { class: 'name', href: taxonHref(n.name, null, ref), tabindex: -1 }, n.name);
    return h('a', { class: 'name', href: taxonHref(n.family, n.name, ref), tabindex: -1 }, h('em', { class: 'latin' }, genusName(n.name)));
  };

  function item(n, level) {
    if (n.rank === 'species') {
      const sp = n.sp;
      const p = cover(sp);
      const other = [...new Set(linksOf(sp).map((x) => refName(x.other.referential)))];
      return h('li', { role: 'treeitem', 'aria-level': level, tabindex: -1, class: 'leaf', 'data-href': `#/sp/${sp.id}` },
        h('div', { class: 'row' }, h('span', { class: 'tw' }),
          h('span', { class: `dot st-${sp.status}`, title: statusLabel(sp.status) }),
          p ? h('img', { class: 'mini', src: thumbUrl(p), alt: '', loading: 'lazy', decoding: 'async' }) : h('span', { class: 'mini' }),
          h('span', { class: 'txt' }, h('a', { class: 'name', href: `#/sp/${sp.id}`, tabindex: -1 }, latin(sp), sp.authority ? h('span', { class: 'authority' }, ' ', sp.authority) : null),
            h('small', { class: 'rank' }, [showRef ? refName(sp.referential) : null, ...(sp.codes || []).slice(0, 2), t('nPhotos', { n: sp.photos.length })].filter(Boolean).join(' · ')),
            other.length ? h('small', { class: 'linked', title: linkedTitle(sp) }, '⇄ ', other.join(', ')) : null)));
    }
    const open = !collapsed.has(n.key);
    const group = h('ul', { role: 'group', hidden: !open }, n.children.map((c) => item(c, level + 1)));
    const li = h('li', { role: 'treeitem', 'aria-level': level, 'aria-expanded': String(open), tabindex: -1, class: n.rank, 'data-key': n.key, 'data-href': n.rank === 'family' ? taxonHref(n.name, null, ref) : n.rank === 'genus' ? taxonHref(n.family, n.name, ref) : null },
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'tw', tabindex: -1, 'aria-hidden': 'true', onclick: (e) => { e.stopPropagation(); toggle(e.currentTarget.closest('li')); } }),
        h('span', { class: 'fold-btn', onclick: (e) => toggle(e.currentTarget.closest('li')) }, folder(open)),
        h('span', { class: 'txt' }, label(n), n.rank === 'root' ? h('small', { class: 'rank' }, t('nSpecies', { n: n.count })) : rankTag(n))),
      group);
    return li;
  }

  function toggle(li, want) {
    const open = want ?? li.getAttribute('aria-expanded') !== 'true';
    li.setAttribute('aria-expanded', String(open));
    li.querySelector(':scope > ul').hidden = !open;
    li.querySelector(':scope > .row .fold').replaceWith(folder(open));
    const k = li.dataset.key;
    if (open) collapsed.delete(k); else collapsed.add(k);
    save();
  }

  const tree = h('ul', { class: 'ftree', role: 'tree', 'aria-label': t('view.tree') }, item(root, 1));
  // Clavier : flèches haut/bas pour se déplacer, droite/gauche pour déplier/replier, Entrée pour ouvrir.
  const visible = () => [...tree.querySelectorAll('[role=treeitem]')].filter((x) => x.offsetParent !== null);
  const focus = (li) => { if (!li) return; tree.querySelectorAll('[tabindex="0"]').forEach((x) => x.setAttribute('tabindex', -1)); li.setAttribute('tabindex', 0); li.focus(); };
  tree.addEventListener('click', (e) => { const li = e.target.closest('[role=treeitem]'); if (li) focus(li); });
  tree.addEventListener('keydown', (e) => {
    const li = e.target.closest('[role=treeitem]');
    if (!li) return;
    const all = visible();
    const i = all.indexOf(li);
    const branch = li.hasAttribute('aria-expanded');
    const open = li.getAttribute('aria-expanded') === 'true';
    const go = {
      ArrowDown: () => focus(all[i + 1]), ArrowUp: () => focus(all[i - 1]), Home: () => focus(all[0]), End: () => focus(all.at(-1)),
      ArrowRight: () => (branch && !open ? toggle(li, true) : branch ? focus(all[i + 1]) : null),
      ArrowLeft: () => (branch && open ? toggle(li, false) : focus(li.parentElement.closest('[role=treeitem]'))),
      Enter: () => (li.dataset.href ? (location.hash = li.dataset.href) : branch && toggle(li)),
      ' ': () => (branch ? toggle(li) : li.dataset.href && (location.hash = li.dataset.href)),
    }[e.key];
    if (go) { e.preventDefault(); go(); }
  });
  tree.querySelector('[role=treeitem]').setAttribute('tabindex', 0);
  const present = new Set([...tree.querySelectorAll('.leaf .dot')].map((d) => d.className.match(/st-(\S+)/)[1]));
  const legend = h('ul', { class: 'legend tree-legend' }, Object.keys(db.vocab.status).filter((st) => present.has(st)).map((st) => h('li', {}, h('span', { class: 'status compact st-' + st }), statusLabel(st))));
  replace(stage, tree, legend);
  return { keys: branchKeys(root).filter((k) => k !== root.key) };
}

// --- Carte : un point par arbre dont la position est connue (distribution.occurrences de chaque fiche),
// dans la couleur de son statut ; contour de la couleur des correspondances si l'espèce est reliée.
const located = (sp) => (sp.distribution?.occurrences || []).filter((o) => Number.isFinite(o.lat) && Number.isFinite(o.lon));

function drawMap(stage, list, ref, key) {
  const trees = list.flatMap((sp) => located(sp).map((o) => ({ sp, o })));
  const missing = list.filter((sp) => !located(sp).length).length;
  if (!trees.length || !window.L) { replace(stage, h('p', { class: 'empty' }, t('mapNone'))); return null; }
  const present = new Set(trees.map(({ sp }) => sp.status));
  const el = h('div', { class: 'map trees-map', role: 'region', 'aria-label': t('view.map') });
  replace(stage, key, el, h('div', { class: 'map-foot' },
    h('p', {}, [t('mapTrees', { n: trees.length }), missing ? t('mapMissing', { n: missing }) : null].filter(Boolean).join(' · ')),
    h('ul', { class: 'legend' }, Object.keys(db.vocab.status).filter((st) => present.has(st)).map((st) => h('li', {}, h('span', { class: 'status compact st-' + st }), statusLabel(st))))));
  const L = window.L;
  const m = L.map(el, { scrollWheelZoom: false, preferCanvas: true });
  // La molette zoome seulement après un clic sur la carte : la page reste facile à faire défiler.
  m.once('focus click', () => m.scrollWheelZoom.enable());
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(m);
  const css = getComputedStyle(document.documentElement);
  const color = (st) => css.getPropertyValue(`--st-${st}`).trim() || css.getPropertyValue('--accent').trim();
  const linked = css.getPropertyValue('--linked').trim();
  for (const { sp, o } of trees) {
    const ring = isLinked(sp);
    L.circleMarker([o.lat, o.lon], { radius: 7, color: ring ? linked : '#fff', weight: ring ? 3 : 1.5, fillColor: color(sp.status), fillOpacity: 0.95 })
      .bindTooltip(`${sp.genus} ${sp.species}`).bindPopup(() => popup(sp, o, ref === ALL), { minWidth: 220 }).addTo(m);
  }
  m.fitBounds(L.latLngBounds(trees.map(({ o }) => [o.lat, o.lon])).pad(0.15), { maxZoom: 12 });
  return m;
}

function popup(sp, o, showRef) {
  const p = cover(sp);
  return h('div', { class: 'map-pop' },
    p ? h('a', { href: `#/sp/${sp.id}`, tabindex: -1 }, h('img', { src: thumbUrl(p), alt: '' })) : null,
    h('div', {},
      h('a', { href: `#/sp/${sp.id}` }, latin(sp)),
      h('small', {}, [sp.family, showRef ? refName(sp.referential) : null, statusLabel(sp.status)].filter(Boolean).join(' · ')),
      h('small', {}, [o.locality, o.voucher, o.precision_m ? `± ${range(o.precision_m, 'm')}` : null].filter(Boolean).join(' · ') || null),
      h('small', { class: 'coords' }, `${o.lat}, ${o.lon}`)));
}
