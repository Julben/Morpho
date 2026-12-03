import { copy, h, icon, iconButton, replace, storage, toast } from '../util.js';
import { range, t } from '../i18n.js';
import { ALL, MAX_SELECTION, currentRef, db, fullName, getSelection, inRef, label, multiRef, organLabel, organOrder, refName, scaleOf, setRef, setSelection, statusLabel, toggleSelection, traitValue, tree, validRef, siteTitle } from '../store.js';
import { latin, refTag, status, thumb } from '../parts.js';
import { Pane, SyncGroup, calibration, lightbox, paneTools } from '../viewer.js';
import { commentsOf, onComments, pinsOf } from '../comments.js';

const MODES = ['board', 'sync', 'overlay', 'traits'];
const first = (sp, organ) => sp.photos.find((p) => p.organ === organ);

export default function compare(app, ctx) {
  const q = ctx.query;
  if (q.get('p')) setSelection(q.get('p').split(','));
  const st = {
    ref: validRef(q.get('ref')) ? q.get('ref') : q.get('p') ? ALL : currentRef(),
    mode: MODES.includes(q.get('mode')) ? q.get('mode') : 'board',
    family: q.get('family') || '', genus: q.get('genus') || '',
    off: new Set((q.get('off') || '').split(',').filter(Boolean)),
  };
  if (!q.size) Object.assign(st, storage.get('compareScope', {}), { off: new Set() });
  const checkScope = () => {
    if (st.family && !inRef(st.ref).some((sp) => sp.family === st.family)) st.family = st.genus = '';
    if (st.genus && !inRef(st.ref).some((sp) => sp.genus === st.genus && (!st.family || sp.family === st.family))) st.genus = '';
  };
  checkScope();
  app.className = 'compare';
  document.title = `${t('nav.compare')} · ${siteTitle()}`;

  const bar = h('div', { class: 'cmp-bar' });
  const body = h('div', { class: 'cmp-body' });
  replace(app, bar, body);
  let destroy = null;

  const scopeAll = () => inRef(st.ref).filter((sp) => (!st.family || sp.family === st.family) && (!st.genus || sp.genus === st.genus));
  const scope = () => scopeAll().filter((sp) => !st.off.has(sp.id));

  function url() {
    const p = new URLSearchParams();
    if (multiRef()) p.set('ref', st.ref);
    p.set('mode', st.mode);
    if (st.family) p.set('family', st.family);
    if (st.genus) p.set('genus', st.genus);
    if (st.off.size) p.set('off', [...st.off].join(','));
    if (getSelection().length) p.set('p', getSelection().join(','));
    return `#/compare?${p}`;
  }
  function update(redrawBody = true) {
    history.replaceState(null, '', url());
    storage.set('compareScope', { family: st.family, genus: st.genus, mode: st.mode });
    drawBar();
    if (!redrawBody) return;
    destroy?.();
    destroy = null;
    body.className = 'cmp-body mode-' + st.mode;
    destroy = { board, sync, overlay, traits }[st.mode](body, api) || null;
  }
  const api = { st, scope, update, setMode: (m) => { st.mode = m; update(); } };

  function drawBar() {
    const data = tree(inRef(st.ref));
    const chooseRef = (r) => { st.ref = r; setRef(r); st.off.clear(); checkScope(); update(st.mode === 'board' || st.mode === 'traits'); };
    const fam = data.find((f) => f.name === st.family);
    const n = getSelection().length;
    const opt = (v, text, cur) => h('option', { value: v, selected: v === cur }, text);
    replace(bar,
      h('div', { class: 'cmp-scope' },
        multiRef() ? h('label', {}, h('span', {}, t('referential')), h('select', { onchange: (e) => chooseRef(e.target.value) }, opt(ALL, t('allRefs'), st.ref), [...db.refs.values()].map((r) => opt(r.id, r.name, st.ref)))) : null,
        h('label', {}, h('span', {}, t('family')), h('select', { onchange: (e) => { st.family = e.target.value; st.genus = ''; st.off.clear(); update(st.mode === 'board' || st.mode === 'traits'); } }, opt('', t('all'), st.family), data.map((f) => opt(f.name, `${f.name} (${f.children.reduce((x, g) => x + g.children.length, 0)})`, st.family)))),
        h('label', {}, h('span', {}, t('genus')), h('select', { onchange: (e) => { const [f, g] = e.target.value.split('/'); st.genus = g || ''; if (g) st.family = f; st.off.clear(); update(st.mode === 'board' || st.mode === 'traits'); } }, opt('', t('all'), ''), (fam ? [fam] : data).flatMap((f) => f.children.map((g) => opt(g.key, `${g.name} (${g.children.length})`, `${st.family}/${st.genus}`)))))),
      h('div', { class: 'tabs', role: 'tablist' }, MODES.map((m) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(m === st.mode), onclick: () => api.setMode(m) }, t('mode.' + m), m === 'sync' && n ? h('span', { class: 'badge' }, n) : null))),
      h('div', { class: 'cmp-actions' },
        n ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { setSelection([]); update(); } }, t('clear')) : null,
        h('button', { type: 'button', class: 'btn', onclick: () => copy(location.href, t('copied')) }, icon('link'), t('share'))));
  }

  update();
  return () => destroy?.();
}

function speciesToggles(api) {
  const { st } = api;
  const all = inRef(st.ref).filter((sp) => (!st.family || sp.family === st.family) && (!st.genus || sp.genus === st.genus));
  if (all.length < 2 || all.length > 60) return null;
  return h('div', { class: 'chips' }, all.map((sp) => h('button', { type: 'button', class: 'chip', 'aria-pressed': String(!st.off.has(sp.id)), onclick: () => { st.off.has(sp.id) ? st.off.delete(sp.id) : st.off.add(sp.id); api.update(); } }, latin(sp), st.ref === ALL ? refTag(sp) : null)));
}

// --- 1. Planche : espèces en lignes, organes en colonnes
function board(body, api) {
  const list = api.scope();
  const organs = organOrder().filter((o) => list.some((sp) => first(sp, o)));
  const redraw = () => api.update();
  const pickColumn = (o) => {
    const keys = list.map((sp) => first(sp, o)?.key).filter(Boolean);
    setSelection(keys);
    if (keys.length > MAX_SELECTION) toast(t('maxSelection', { n: MAX_SELECTION }));
    api.setMode('sync');
  };
  const pick = (p) => { if (!toggleSelection(p.key)) toast(t('maxSelection', { n: MAX_SELECTION })); redraw(); };
  const sel = getSelection();
  const y = body.querySelector('.board-wrap');
  const scroll = y ? [y.scrollLeft, y.scrollTop] : null;
  replace(body, speciesToggles(api), list.length && organs.length ? [
    h('p', { class: 'hint' }, t('boardHint')),
    h('div', { class: 'board-wrap' }, h('table', { class: 'board' },
      h('thead', {}, h('tr', {}, h('td', {}), organs.map((o) => h('th', { scope: 'col' }, h('button', { type: 'button', title: t('compareColumn'), onclick: () => pickColumn(o) }, h('span', {}, organLabel(o)), icon('compare')))))),
      h('tbody', {}, list.map((sp) => h('tr', {}, h('th', { scope: 'row' }, h('a', { href: `#/sp/${sp.id}` }, latin(sp)), h('small', {}, sp.family), refTag(sp)),
        organs.map((o) => h('td', {}, h('div', { class: 'cell' }, sp.photos.filter((p) => p.organ === o).map((p) => h('button', { type: 'button', 'aria-pressed': String(sel.includes(p.key)), 'aria-label': `${fullName(sp)}, ${organLabel(o)}`, onclick: () => pick(p) }, thumb(p, ''), h('span', { class: 'tick' }, icon('check'))))))))))),
    ),
    sel.length ? h('div', { class: 'float-cta' }, h('button', { type: 'button', class: 'btn primary', onclick: () => api.setMode('sync') }, icon('compare'), t('compareN', { n: sel.length }))) : null,
  ] : h('p', { class: 'empty' }, t('noMatch')));
  if (scroll) body.querySelector('.board-wrap')?.scrollTo(...scroll);
  return null;
}

const emptySelection = (api) => h('div', { class: 'empty' }, h('p', {}, t('emptySelection')), h('button', { type: 'button', class: 'btn primary', onclick: () => api.setMode('board') }, t('mode.board')));

// --- 2. Zoom synchronisé
function sync(body, api) {
  const photos = getSelection().map((k) => db.photos.get(k));
  if (!photos.length) { replace(body, emptySelection(api)); return null; }
  const group = new SyncGroup();
  const grid = h('div', { class: 'grid' });
  const adjust = { brightness: 100, contrast: 100 };
  let cols = storage.get('cols', 0);
  const layout = () => {
    const n = photos.length;
    const W = grid.clientWidth || 1200;
    const c = cols || (W < 640 ? 1 : n === 1 ? 1 : n <= 2 ? 2 : n === 4 ? (W > 1500 ? 4 : 2) : n <= 6 ? 3 : 4);
    const rows = Math.ceil(n / c);
    grid.style.setProperty('--cols', c);
    grid.style.setProperty('--rows', Math.min(rows, 2));
    grid.classList.toggle('tall', rows > 2);
  };
  const organs = organOrder().filter((o) => photos.some((p) => first(p.sp, o)));
  const swapOrgan = (o) => { setSelection(photos.map((p) => (first(p.sp, o) || p).key)); api.update(); };
  const curOrgan = photos.every((p) => p.organ === photos[0].organ) ? photos[0].organ : '';

  const lock = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'true', onclick: () => { group.locked = !group.locked; lock.setAttribute('aria-pressed', String(group.locked)); } }, icon('link'), t('syncZoom'));
  const measureAll = h('button', { type: 'button', class: 'btn', 'aria-pressed': 'false', onclick: () => {
    const on = measureAll.getAttribute('aria-pressed') !== 'true';
    measureAll.setAttribute('aria-pressed', String(on));
    group.panes.forEach((p) => p.setMeasuring(on));
    if (on) toast(t('measureHint'));
  } }, icon('ruler'), t('measure'));
  const slider = (key) => h('label', { class: 'slider' }, h('span', {}, t(key)), h('input', { type: 'range', min: 40, max: 200, value: 100, oninput: (e) => { adjust[key] = +e.target.value; group.panes.forEach((p) => { p.adjust = adjust; p.applyFilter(); }); } }));
  const pinsBtn = h('button', { type: 'button', class: 'btn', 'aria-pressed': String(storage.get('pins', true)), title: t('pinsHint'), onclick: () => { storage.set('pins', pinsBtn.getAttribute('aria-pressed') !== 'true'); drawPins(); } }, icon('pin'), t('pins'));
  const commentBtns = new Map();
  const drawPins = () => {
    const on = storage.get('pins', true);
    pinsBtn.setAttribute('aria-pressed', String(on));
    for (const pane of group.panes) { pane.pins = on ? pinsOf(pane.photo) : []; pane.draw(); }
    for (const [p, b] of commentBtns) { const n = commentsOf(p).length; replace(b, icon('comment'), n ? h('span', { class: 'n' }, n) : null); }
  };
  const offComments = onComments(drawPins);
  const sliders = [slider('brightness'), slider('contrast')];

  replace(body,
    h('div', { class: 'cmp-tools' },
      organs.length > 1 ? h('label', { class: 'field' }, h('span', {}, t('organ')), h('select', { onchange: (e) => e.target.value && swapOrgan(e.target.value) }, curOrgan ? null : h('option', { value: '', selected: true }, t('mixed')), organs.map((o) => h('option', { value: o, selected: o === curOrgan }, organLabel(o))))) : null,
      lock,
      h('button', { type: 'button', class: 'btn', title: t('sameScaleHint'), onclick: () => { const n = group.sameScale(); if (n < photos.length) toast(t('sameScaleSome', { n, total: photos.length })); } }, icon('ruler'), t('sameScale')),
      measureAll, pinsBtn, sliders,
      h('label', { class: 'field' }, h('span', {}, t('columns')), h('select', { onchange: (e) => { cols = +e.target.value; storage.set('cols', cols); layout(); } }, [0, 1, 2, 3, 4].map((c) => h('option', { value: c, selected: c === cols }, c || 'auto')))),
      h('button', { type: 'button', class: 'btn', onclick: () => { group.home(true); adjust.brightness = adjust.contrast = 100; sliders.forEach((x) => { x.querySelector('input').value = 100; }); group.panes.forEach((p) => p.applyFilter()); } }, icon('reset'), t('resetView'))),
    grid);
  layout();
  for (const p of photos) {
    const stage = h('div', { class: 'pane-stage' });
    const tools = h('div', { class: 'pane-tools' });
    const foot = h('div', { class: 'pane-foot' });
    grid.append(h('figure', { class: 'pane' }, h('figcaption', {}, h('a', { href: `#/sp/${p.sp.id}`, title: fullName(p.sp) }, latin(p.sp)), refTag(p.sp), h('small', {}, organLabel(p.organ)), tools), stage, foot));
    const pane = new Pane(stage, p, { onChange: group.onChange });
    pane.adjust = adjust;
    group.add(pane);
    const others = p.sp.photos.filter((x) => x !== p);
    const openComments = () => lightbox([p], p, { comments: true });
    pane.onPin = openComments;
    const cb = iconButton('comment', t('sec.comments'), openComments);
    commentBtns.set(p, cb);
    replace(tools, cb, paneTools(pane, { measure: false }),
      others.length ? h('select', { class: 'pane-organ', title: t('changePhoto'), 'aria-label': t('changePhoto'), onchange: (e) => { setSelection(getSelection().map((k) => (k === p.key ? e.target.value : k))); api.update(); } }, p.sp.photos.map((x) => h('option', { value: x.key, selected: x === p }, organLabel(x.organ)))) : null,
      iconButton('close', t('remove'), () => { setSelection(getSelection().filter((k) => k !== p.key)); api.update(); }));
    replace(foot, calibration(pane));
  }
  drawPins();
  const ro = new ResizeObserver(layout);
  ro.observe(grid);
  return () => { offComments(); ro.disconnect(); document.querySelector('.lightbox')?.close(); group.destroy(); };
}

// --- 3. Superposition : rideau, transparence, différence, clignotement
function overlay(body, api) {
  const all = getSelection().map((k) => db.photos.get(k));
  if (all.length < 2) { replace(body, h('div', { class: 'empty' }, h('p', {}, t('overlayNeeds2')), h('button', { type: 'button', class: 'btn primary', onclick: () => api.setMode('board') }, t('mode.board')))); return null; }
  let a = all[0];
  let b = all[1];
  let kind = storage.get('overlayKind', 'curtain');
  let pos = 50;
  let group = null;
  let turn = 0;
  let timer = null;
  const stage = h('div', { class: 'ov-stage' });
  const tools = h('div', { class: 'cmp-tools' });

  function open() {
    group?.destroy();
    group = new SyncGroup();
    turn = 0;
    stage.classList.remove('aligning');
    const la = h('div', { class: 'ov-layer' });
    const lb = h('div', { class: 'ov-layer top' });
    const handle = h('div', { class: 'ov-handle', role: 'slider', tabindex: 0, 'aria-label': t('curtain'), 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('span', {}, icon('left'), icon('right')));
    replace(stage, la, lb, handle, h('span', { class: 'ov-tag a' }, 'A · ', latin(a.sp), refTag(a.sp)), h('span', { class: 'ov-tag b' }, 'B · ', latin(b.sp), refTag(b.sp)));
    const pa = new Pane(la, a, { onChange: group.onChange });
    const pb = new Pane(lb, b, { onChange: group.onChange });
    pa.barLeft = true;
    [pa, pb].forEach((p) => group.add(p));
    let drag = false;
    const move = (e) => { const r = stage.getBoundingClientRect(); pos = Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)); apply(); };
    handle.addEventListener('pointerdown', (e) => { drag = true; handle.setPointerCapture(e.pointerId); e.preventDefault(); });
    handle.addEventListener('pointermove', (e) => drag && move(e));
    handle.addEventListener('pointerup', () => { drag = false; });
    handle.addEventListener('keydown', (e) => { const d = { ArrowLeft: -2, ArrowRight: 2 }[e.key]; if (d) { pos = Math.max(0, Math.min(100, pos + d)); apply(); e.preventDefault(); } });
    apply();
    drawTools(pb);
  }

  function apply() {
    clearInterval(timer);
    const top = stage.querySelector('.top');
    const handle = stage.querySelector('.ov-handle');
    stage.dataset.kind = kind;
    handle.style.left = `${pos}%`;
    handle.setAttribute('aria-valuenow', Math.round(pos));
    top.style.clipPath = kind === 'curtain' ? `inset(0 0 0 ${pos}%)` : '';
    top.style.opacity = kind === 'opacity' ? pos / 100 : 1;
    top.style.mixBlendMode = kind === 'difference' ? 'difference' : '';
    if (kind === 'blink') timer = setInterval(() => { top.style.opacity = top.style.opacity === '0' ? '1' : '0'; }, 700);
  }

  function drawTools(pb) {
    const pick = (cur, set, name) => h('label', { class: 'field' }, h('b', { class: 'ab ' + name.toLowerCase() }, name), h('select', { onchange: (e) => { set(db.photos.get(e.target.value)); open(); } }, all.map((p) => h('option', { value: p.key, selected: p === cur }, `${fullName(p.sp)}${multiRef() ? ` (${refName(p.sp.referential)})` : ''} – ${organLabel(p.organ)}`))));
    const lock = h('button', { type: 'button', class: 'btn', 'aria-pressed': String(!group.locked), title: t('alignHint'), onclick: () => {
      group.locked = !group.locked;
      lock.setAttribute('aria-pressed', String(!group.locked));
      stage.classList.toggle('aligning', !group.locked);
      if (!group.locked) toast(t('alignHint'));
    } }, icon('edit'), t('alignB'));
    const rotate = h('label', { class: 'slider' }, h('span', {}, t('rotateB')), h('input', { type: 'range', min: -180, max: 180, step: 1, value: turn, oninput: (e) => { turn = +e.target.value; pb.vp.setRotation(turn, true); pb.draw(); } }));
    const op = h('label', { class: 'slider' }, h('span', {}, t('opacity')), h('input', { type: 'range', min: 0, max: 100, value: pos, oninput: (e) => { pos = +e.target.value; apply(); } }));
    replace(tools, pick(a, (p) => { a = p; }, 'A'), iconButton('compare', t('swap'), () => { [a, b] = [b, a]; open(); }), pick(b, (p) => { b = p; }, 'B'),
      h('div', { class: 'seg', role: 'group' }, ['curtain', 'opacity', 'difference', 'blink'].map((k) => h('button', { type: 'button', 'aria-pressed': String(k === kind), onclick: () => { kind = k; storage.set('overlayKind', k); apply(); drawTools(pb); } }, t(k)))),
      kind === 'opacity' ? op : null, lock, rotate, iconButton('flip', t('flipB'), () => pb.flip()),
      h('button', { type: 'button', class: 'btn', disabled: !(scaleOf(a) && scaleOf(b)), title: t('sameScaleHint'), onclick: () => group.sameScale() }, icon('ruler'), t('sameScale')),
      h('button', { type: 'button', class: 'btn', onclick: () => { turn = 0; group.home(true); drawTools(pb); } }, icon('reset'), t('resetView')));
  }

  replace(body, tools, stage);
  open();
  return () => { clearInterval(timer); group.destroy(); };
}

// --- 4. Tableau des caractères, divergences surlignées
// 0 : identique ou incomparable ; 1 : différent mais chevauchant ; 2 : au moins une paire disjointe.
function divergence(values, numeric) {
  const known = values.filter((v) => v.length);
  let level = 0;
  for (let i = 0; i < known.length; i++) {
    for (let j = i + 1; j < known.length; j++) {
      const [x, y] = [known[i], known[j]];
      const disjoint = numeric ? x.at(-1) < y[0] || y.at(-1) < x[0] : !x.some((v) => y.includes(v));
      if (disjoint) return 2;
      if (x.length !== y.length || x.some((v) => !y.includes(v))) level = 1;
    }
  }
  return level;
}

function traits(body, api) {
  const list = api.scope();
  const only = storage.get('onlyDiff', false);
  const arr = (v) => (v == null ? [] : [].concat(v).filter((x) => x != null));
  const rows = [];
  for (const [g, gl] of Object.entries(db.vocab.group)) {
    const part = [];
    for (const [k, v] of Object.entries(db.vocab.traits)) if (v.group === g) { const vals = list.map((sp) => arr(sp.traits?.[k])); if (vals.some((x) => x.length)) part.push({ name: label(v.label), cells: vals.map((x) => x.map((y) => traitValue(k, y)).join(', ')), level: divergence(vals, false) }); }
    for (const [k, v] of Object.entries(db.vocab.measurements)) if (v.group === g) { const vals = list.map((sp) => arr(sp.measurements?.[k])); if (vals.some((x) => x.length)) part.push({ name: label(v.label) + (v.unit ? ` (${v.unit})` : ''), cells: vals.map((x) => range(x)), level: divergence(vals, true) }); }
    const kept = only ? part.filter((r) => r.level) : part;
    if (kept.length) rows.push({ group: label(gl) }, ...kept);
  }
  const csv = () => {
    const cell = (x) => { const v = String(x ?? '').replace(/ /g, ' '); return `"${(/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""')}"`; };
    const lines = [[t('character'), ...list.map(fullName)], [t('referential'), ...list.map((sp) => refName(sp.referential))], [t('family'), ...list.map((sp) => sp.family)], [t('status'), ...list.map((sp) => statusLabel(sp.status))], ...rows.filter((r) => !r.group).map((r) => [r.name, ...r.cells])];
    const a = h('a', { href: URL.createObjectURL(new Blob(['﻿' + lines.map((l) => l.map(cell).join(';')).join('\r\n')], { type: 'text/csv' })), download: `morpho-${api.st.genus || api.st.family || 'all'}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  replace(body, speciesToggles(api), !list.length ? h('p', { class: 'empty' }, t('noMatch')) : [
    h('div', { class: 'cmp-tools' },
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: only, onchange: (e) => { storage.set('onlyDiff', e.target.checked); api.update(); } }), t('onlyDiff')),
      h('span', { class: 'key lvl2' }, t('level2')), h('span', { class: 'key lvl1' }, t('level1')),
      h('button', { type: 'button', class: 'btn', onclick: csv }, icon('download'), 'CSV')),
    h('div', { class: 'board-wrap' }, h('table', { class: 'traits' },
      h('thead', {}, h('tr', {}, h('td', {}), list.map((sp) => h('th', { scope: 'col' }, h('a', { href: `#/sp/${sp.id}` }, latin(sp)), status(sp, true), multiRef() ? h('div', {}, refTag(sp)) : null)))),
      h('tbody', {}, rows.map((r) => (r.group ? h('tr', { class: 'grp' }, h('th', { colspan: list.length + 1, scope: 'rowgroup' }, h('span', {}, r.group))) : h('tr', { class: 'lvl' + r.level }, h('th', { scope: 'row' }, r.name), r.cells.map((c) => h('td', {}, c || h('span', { class: 'nd' }, '–'))))))))),
  ]);
  return null;
}
