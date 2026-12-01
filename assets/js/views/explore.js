import { h, icon, norm, replace, s, storage } from '../util.js';
import { t } from '../i18n.js';
import { ALL, cover, currentRef, db, fullName, inRef, isLinked, label, linksOf, multiRef, refName, searchText, setRef, statusLabel, thumbUrl, traitValue, tree, validRef } from '../store.js';
import { linkedKey, linkedTitle, speciesCard, taxonHref } from '../parts.js';
import { refBar, refHref } from '../links.js';

const VIEWS = ['tree', 'circle', 'gallery'];
const FACETS = ['leaf_type', 'leaf_arrangement', 'exudate', 'bark_texture', 'slash_color', 'trunk_base', 'stipules', 'leaf_apex', 'leaf_indumentum', 'fruit_type', 'odor', 'growth_form'];

export default function explore(app, ctx) {
  let view = VIEWS.includes(ctx.query.get('view')) ? ctx.query.get('view') : storage.get('view', 'tree');
  const filters = storage.get('filters', {});
  const collapsed = new Set(storage.get('collapsed', []));
  let text = '';
  if (validRef(ctx.query.get('ref'))) setRef(ctx.query.get('ref'));
  let ref = currentRef();
  const scope = () => inRef(ref);
  if (multiRef()) document.title = `${ref === ALL ? t('allRefs') : refName(ref)} · ${db.config.name}`;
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
  let redraw = null;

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
    const input = head.querySelector('input');
    const focused = input && document.activeElement === input;
    replace(head,
      h('p', { class: 'totals' }, h('b', {}, t('nFamilies', { n: data.length })), h('b', {}, t('nGenera', { n: genera })), h('b', {}, t('nSpecies', { n: list.length }))),
      h('div', { class: 'stage-tools' },
        view !== 'gallery' ? h('div', { class: 'seg' },
          h('button', { type: 'button', onclick: () => { collapsed.clear(); save(); draw(); } }, t('expandAll')),
          h('button', { type: 'button', onclick: () => { data.forEach((f) => collapsed.add(f.key)); save(); draw(); } }, t('collapseAll'))) : null,
        h('div', { class: 'seg', role: 'group', 'aria-label': t('view') }, VIEWS.map((v) => h('button', { type: 'button', 'aria-pressed': String(v === view), onclick: () => { view = v; storage.set('view', v); draw(); } }, t('view.' + v)))),
        h('button', { type: 'button', class: 'btn filters-toggle', onclick: () => app.classList.toggle('show-filters') }, icon('filter'), t('filters'))),
    );
    if (focused) head.querySelector('input')?.focus();
    redraw = null;
    stage.className = 'stage view-' + view;
    if (!list.length) return replace(stage, h('p', { class: 'empty' }, t(scope().length ? 'noMatch' : 'noData')));
    const key = list.some(isLinked) ? linkedKey() : null;
    if (view === 'gallery') return replace(stage, key, h('div', { class: 'cards' }, list.map((sp) => speciesCard(sp, ref === ALL))));
    if (view === 'circle') return drawCircle(stage, data, collapsed, toggle);
    redraw = () => { drawTree(stage, data, collapsed, toggle, ref === ALL); if (key) stage.prepend(key); };
    redraw();
  }
  const save = () => storage.set('collapsed', [...collapsed]);
  function toggle(key) { collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key); save(); draw(); }

  function choose(next) {
    ref = next;
    setRef(next);
    // Une famille absente du nouveau référentiel ne doit pas laisser une page vide.
    const families = new Set(scope().map((sp) => sp.family));
    if (filters.family) { filters.family = filters.family.filter((f) => families.has(f)); if (!filters.family.length) delete filters.family; storage.set('filters', filters); }
    history.replaceState(null, '', refHref(next));
    document.title = `${next === ALL ? t('allRefs') : refName(next)} · ${db.config.name}`;
    drawPanel(); draw();
  }

  replace(app, panel, h('section', { class: 'explore-main' }, bar, head, stage));
  drawPanel();
  draw();
  let width = stage.clientWidth;
  const ro = new ResizeObserver(() => { if (redraw && Math.abs(stage.clientWidth - width) > 8) { width = stage.clientWidth; redraw(); } });
  ro.observe(stage);
  return () => ro.disconnect();
}

// Feuilles de l'arbre = espèces, ou nœuds repliés.
const isOpen = (n, collapsed) => n.children && !collapsed.has(n.key);
const tips = (n) => (n.children ? n.children.reduce((x, c) => x + tips(c), 0) : 1);
const href = (n) => (n.rank === 'species' ? `#/sp/${n.sp.id}` : n.rank === 'genus' ? taxonHref(n.family, n.name) : taxonHref(n.name));

function nodeToggle(n, collapsed, toggle, attrs) {
  const open = isOpen(n, collapsed);
  const act = () => toggle(n.key);
  return s('g', { class: 'node', role: 'button', tabindex: 0, 'aria-expanded': String(!!open), 'aria-label': `${n.name} : ${t(open ? 'collapse' : 'expand')}`, ...attrs,
    onclick: act, onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } } },
  s('circle', { r: 15, class: 'hit' }), s('circle', { r: 5.5, class: open ? 'dot' : 'dot closed' }));
}

const linkMark = (sp) => (isLinked(sp) ? s('tspan', { class: 'linked' }, '  ⇄ ', [...new Set(linksOf(sp).map((x) => refName(x.other.referential)))].join(', ')) : null);

// --- Dendrogramme horizontal
function drawTree(stage, data, collapsed, toggle, showRef) {
  const W = Math.max(stage.clientWidth - 2, 720);
  const x = [14, Math.min(96, W * 0.06), W * 0.34, W * 0.6];
  const links = s('g', { class: 'links' });
  const nodes = s('g', {});
  let y = 34;
  const ROW = 44;

  function place(n, depth) {
    if (!isOpen(n, collapsed)) { n.y = y + ROW / 2; y += ROW; } else {
      n.children.forEach((c) => place(c, depth + 1));
      n.y = (n.children[0].y + n.children.at(-1).y) / 2;
    }
  }
  data.forEach((f, i) => { if (i) y += 12; place(f, 1); });
  const root = { y: (data[0].y + data.at(-1).y) / 2 };

  const elbow = (x0, y0, x1, y1) => {
    const r = Math.min(7, Math.abs(y1 - y0) / 2, (x1 - x0) / 2);
    const d = Math.sign(y1 - y0);
    links.append(s('path', { d: Math.abs(y1 - y0) < 1 ? `M${x0} ${y0}H${x1}` : `M${x0} ${y0}V${y1 - d * r}Q${x0} ${y1} ${x0 + r} ${y1}H${x1}` }));
  };

  function paint(n, depth, parent) {
    const nx = x[depth];
    elbow(x[depth - 1], parent.y, nx, n.y);
    if (n.rank === 'species') {
      const p = cover(n.sp);
      const imgs = n.sp.photos.length;
      nodes.append(s('a', { href: href(n), class: 'tip' },
        s('rect', { x: nx - 4, y: n.y - ROW / 2 + 1, width: W - nx, height: ROW - 2, rx: 6, class: 'tip-bg' }),
        s('circle', { cx: nx + 8, cy: n.y, r: 5, class: 'st-' + n.sp.status }, s('title', {}, statusLabel(n.sp.status))),
        p ? s('image', { href: thumbUrl(p), x: nx + 24, y: n.y - 18, width: 48, height: 36, preserveAspectRatio: 'xMidYMid slice' }) : s('rect', { x: nx + 24, y: n.y - 18, width: 48, height: 36, class: 'ph' }),
        s('text', { x: nx + 84, y: n.y - 2, class: isLinked(n.sp) ? 'latin linked' : 'latin' }, isLinked(n.sp) ? s('title', {}, linkedTitle(n.sp)) : null, fullName(n.sp)),
        s('text', { x: nx + 84, y: n.y + 14, class: 'sub' }, [showRef ? refName(n.sp.referential) : null, ...(n.sp.codes || []).slice(0, 1), t('nPhotos', { n: imgs })].filter(Boolean).join('  ·  '), linkMark(n.sp))));
      return;
    }
    const open = isOpen(n, collapsed);
    const count = tips(n);
    const tx = nx + 13;
    const order = n.rank === 'family' ? db.taxa.orders[n.name] : null;
    nodes.append(s('a', { href: href(n), class: 'taxon ' + n.rank },
      s('text', { x: tx, y: n.y - 7 }, n.name),
      s('text', { x: tx, y: n.y + 17, class: 'sub' }, [order, t('nSpecies', { n: count })].filter(Boolean).join('  ·  '))));
    if (open) { n.children.forEach((c) => paint(c, depth + 1, n)); links.append(s('path', { d: `M${nx} ${n.y}H${nx}` })); }
    nodes.append(nodeToggle(n, collapsed, toggle, { transform: `translate(${nx} ${n.y})` }));
  }
  data.forEach((f) => paint(f, 1, root));

  const heads = [[x[1], 'family'], [x[2], 'genus'], [x[3], 'species']].map(([hx, k]) => s('text', { x: hx, y: 16, class: 'colhead' }, t(k)));
  replace(stage, s('svg', { class: 'dendro', width: W, height: y + 20, viewBox: `0 0 ${W} ${y + 20}`, role: 'group', 'aria-label': t('view.tree') }, links, heads, nodes));
}

// --- Arbre circulaire, avec zoom et déplacement
function drawCircle(stage, data, collapsed, toggle) {
  const count = (n) => (isOpen(n, collapsed) ? n.children.reduce((x, c) => x + count(c), 0) : 1);
  const total = data.reduce((x, f) => x + count(f), 0);
  const gap = data.length > 1 ? Math.min(0.06, 1.2 / data.length) : 0;
  const step = (Math.PI * 2 - gap * data.length) / Math.max(total, 3);
  const R3 = Math.max(340, (total * 24) / (Math.PI * 2));
  const R = [0, R3 * 0.48, R3 * 0.78, R3];
  const links = s('g', { class: 'links' });
  const nodes = s('g', {});
  let a = -Math.PI / 2;
  const place = (n) => {
    if (!isOpen(n, collapsed)) { n.a = a + step / 2; a += step; } else { n.children.forEach(place); n.a = (n.children[0].a + n.children.at(-1).a) / 2; }
  };
  data.forEach((f) => { place(f); a += gap; });
  const pt = (r, ang) => `${(r * Math.cos(ang)).toFixed(1)} ${(r * Math.sin(ang)).toFixed(1)}`;

  function paint(n, depth, parent) {
    const r0 = R[depth - 1];
    const r1 = R[depth];
    if (depth === 1) links.append(s('path', { d: `M0 0L${pt(r1, n.a)}` }));
    else links.append(s('path', { d: `M${pt(r0, parent.a)}A${r0} ${r0} 0 0 ${n.a > parent.a ? 1 : 0} ${pt(r0, n.a)}L${pt(r1, n.a)}` }));
    const deg = (n.a * 180) / Math.PI;
    const flip = Math.cos(n.a) < 0;
    const tip = n.rank === 'species';
    const leaf = tip || !isOpen(n, collapsed);
    const off = leaf ? 13 : 11;
    const txt = tip ? fullName(n.sp) : n.name;
    nodes.append(s('a', { href: href(n), class: tip ? 'tip' : 'taxon ' + n.rank, transform: `translate(${pt(r1, n.a)}) rotate(${flip ? deg + 180 : deg})` },
      s('text', { x: (leaf ? 1 : -1) * (flip ? -1 : 1) * off, dy: leaf ? '0.35em' : '-0.5em', 'text-anchor': (leaf ? flip : !flip) ? 'end' : 'start', class: tip ? (isLinked(n.sp) ? 'latin linked' : 'latin') : '' }, tip && isLinked(n.sp) ? s('title', {}, linkedTitle(n.sp)) : null, txt, leaf && !tip ? `  (${tips(n)})` : '')));
    if (tip) nodes.append(s('circle', { cx: r1 * Math.cos(n.a), cy: r1 * Math.sin(n.a), r: 5, class: 'st-' + n.sp.status }, s('title', {}, statusLabel(n.sp.status))));
    else {
      if (isOpen(n, collapsed)) n.children.forEach((c) => paint(c, depth + 1, n));
      nodes.append(nodeToggle(n, collapsed, toggle, { transform: `translate(${pt(r1, n.a)})` }));
    }
  }
  data.forEach((f) => paint(f, 1, null));
  nodes.append(s('circle', { r: 4, class: 'dot closed' }));

  const half = R3 + 175;
  const vb = { x: -half, y: -half, w: half * 2, h: half * 2 };
  const svg = s('svg', { class: 'dendro circle', role: 'group', 'aria-label': t('view.circle') }, links, nodes);
  const set = () => svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
  const zoom = (k, fx = 0.5, fy = 0.5) => {
    const w = Math.max(half * 0.25, Math.min(half * 4, vb.w * k));
    vb.x += (vb.w - w) * fx; vb.y += (vb.h - w) * fy; vb.w = vb.h = w; set();
  };
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    const b = svg.getBoundingClientRect();
    const side = Math.min(b.width, b.height);
    zoom(e.deltaY > 0 ? 1.12 : 1 / 1.12, 0.5 + (e.clientX - b.left - b.width / 2) / side, 0.5 + (e.clientY - b.top - b.height / 2) / side);
  }, { passive: false });
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) { drag.moved = true; svg.setPointerCapture(drag.id); }
    const b = svg.getBoundingClientRect();
    const k = vb.w / Math.min(b.width, b.height);
    vb.x -= dx * k; vb.y -= dy * k; drag.x = e.clientX; drag.y = e.clientY; set();
  });
  const end = () => { if (drag?.moved) svg.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); }, { capture: true, once: true }); setTimeout(() => { drag = null; }); };
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', () => { drag = null; });
  svg.addEventListener('dragstart', (e) => e.preventDefault());
  set();
  replace(stage, svg, h('div', { class: 'zoom-tools' },
    h('button', { type: 'button', 'aria-label': t('zoomIn'), onclick: () => zoom(1 / 1.3) }, '+'),
    h('button', { type: 'button', 'aria-label': t('zoomOut'), onclick: () => zoom(1.3) }, '−')),
  h('ul', { class: 'legend' }, Object.keys(db.vocab.status).filter((st) => db.species.some((sp) => sp.status === st)).map((st) => h('li', {}, h('span', { class: 'status compact st-' + st }), statusLabel(st))),
    data.some((f) => f.children.some((g) => g.children.some((x) => isLinked(x.sp)))) ? h('li', {}, linkedKey()) : null));
}
