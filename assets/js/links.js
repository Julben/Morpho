// Référentiels et correspondances : barre de choix, création, et boîte « relier ».
// Une correspondance = un fichier data/links/<id>.json désignant deux fiches de référentiels différents.
import { h, hash, icon, iconButton, newId, norm, replace, slug, storage, toast } from './util.js';
import { date, getLang, language, mlText, t } from './i18n.js';
import { ALL, addLink, cover, currentRef, db, fullName, inRef, linksOf, load, organLabel, refName, removeLink, repoUrl, searchText } from './store.js';
import { isPending, linkPath, local, deleteLink, saveLink, saveReferential } from './local.js';
import { latin, thumb } from './parts.js';

// Code « unknown » : la mise à jour vient d’arriver mais l’ancien serveur tourne encore.
const failure = (r) => t(r.code === 'unknown' ? 'restartNeeded' : 'saveError');

// Redessine la page affichée sans changer d'adresse.
const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
export const refHref = (ref) => `#/?ref=${encodeURIComponent(ref)}`;

function dialog(title, cls) {
  const dlg = h('dialog', { class: ['pub', cls], 'aria-label': title });
  const body = h('div', { class: 'pub-body' });
  replace(dlg, h('header', {}, h('h2', {}, title), iconButton('close', t('close'), () => dlg.close())), body);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return { dlg, body };
}
const cancel = (dlg) => h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, t('cancel'));

// --- Barre des référentiels, en tête de l'arborescence
export function refBar(current, choose) {
  const tab = (id, name, n, sub) => h('button', { type: 'button', 'aria-pressed': String(id === current), onclick: () => choose(id) }, h('b', {}, name), h('small', {}, [sub, t('nSpecies', { n })].filter(Boolean).join(' · ')));
  return h('div', { class: 'ref-bar', role: 'group', 'aria-label': t('referentials') },
    [...db.refs.values()].map((r) => tab(r.id, r.name, inRef(r.id).length, mlText(r.region))),
    db.refs.size > 1 ? tab(ALL, t('allRefs'), db.species.length) : null,
    local.on ? h('button', { type: 'button', class: 'ref-new', onclick: () => newReferential(choose) }, icon('plus'), t('newRef')) : null);
}

// --- Nouveau référentiel (mode local)
export function newReferential(done) {
  const { dlg, body } = dialog(t('newRef'));
  const name = h('input', { type: 'text', maxlength: 60, required: true });
  const region = h('input', { type: 'text', maxlength: 80 });
  replace(body, h('form', { onsubmit: async (e) => {
    e.preventDefault();
    const label = name.value.trim();
    const id = slug(label) || `ref-${hash(label)}`;
    if (!label) return;
    if (id === ALL || db.refs.has(id) || [...db.refs.values()].some((r) => norm(r.name) === norm(label))) { toast(t('refExists')); return; }
    const r = await saveReferential({ id, name: label, ...(region.value.trim() && { region: { [getLang()]: region.value.trim() } }) });
    if (!r.ok) { toast(failure(r)); return; }
    await load();
    dlg.close();
    toast(t('refSaved'));
    done(id);
  } },
  h('p', { class: 'hint' }, t('newRefHint')),
  h('label', { class: 'f' }, h('span', {}, `${t('name')} *`), name),
  h('label', { class: 'f' }, h('span', {}, t('refRegion')), region),
  h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn primary' }, icon('check'), t('commentSave')), cancel(dlg))));
  name.focus();
}

// --- Correspondances, sur la fiche
const samePart = (a, b) => { const p = cover(a); const q = p && b.photos.find((x) => x.organ === p.organ); return p && q ? [p, q] : [p, cover(b)].filter(Boolean); };

export function linkSection(sp) {
  const others = db.refs.size > 1;
  const rows = linksOf(sp);
  if (!others && !rows.length) return null;
  return h('div', {},
    rows.length ? h('ul', { class: 'similar links-list' }, rows.map((x) => linkRow(sp, x))) : h('p', { class: 'hint' }, t('noLinks')),
    h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn', onclick: () => linkDialog(sp) }, icon('link'), t('linkBtn'))));
}

function linkRow(sp, { other, links }) {
  const l = links.find((x) => x.certainty === 'confirmed') || links[0];
  const pair = samePart(sp, other);
  const src = repoUrl(`/blob/${db.config.branch}/${linkPath(l)}`);
  const del = h('button', { type: 'button', class: 'link', onclick: async () => {
    if (!del.dataset.sure) { del.dataset.sure = 1; del.textContent = t('linkRemoveSure'); del.classList.add('danger'); return; }
    for (const x of links) { const r = await deleteLink(x); if (!r.ok) { toast(failure(r)); return; } removeLink(x); }
    toast(t('linkRemoved'));
    rerender();
  } }, t('linkRemove'));
  return h('li', {}, cover(other) ? h('a', { href: `#/sp/${other.id}`, tabindex: -1 }, thumb(cover(other))) : h('span', { class: 'thumb' }),
    h('div', {}, h('small', { class: 'ref-tag' }, refName(other.referential)), h('div', {}, h('a', { href: `#/sp/${other.id}` }, latin(other)), h('span', { class: ['cert', l.certainty] }, t(`cert.${l.certainty}`))),
      l.note ? h('p', { class: 'prose', lang: l.lang || null }, l.note, l.lang && l.lang !== getLang() ? h('span', { class: 'lang-tag' }, ' ', language(l.lang)) : null) : null,
      h('p', { class: 'by' }, `${l.author}, ${date(l.date.slice(0, 10))}`, local.on && isPending(linkPath(l)) ? h('em', {}, ' · ', t('commentSaved')) : null, ' · ', local.on ? del : src ? h('a', { href: src, target: '_blank', rel: 'noopener' }, 'GitHub') : null)),
    pair.length === 2 ? h('a', { class: 'btn', href: `#/compare?mode=overlay&p=${encodeURIComponent(pair.map((p) => p.key).join(','))}` }, icon('compare'), t('compareBtn')) : null);
}

// --- Boîte « Relier à une espèce d'un autre référentiel »
const MAX_ROWS = 40;

export function linkDialog(sp) {
  const { dlg, body } = dialog(t('linkTitle'), 'link-dlg');
  const refs = [...db.refs.values()].filter((r) => r.id !== sp.referential && inRef(r.id).length);
  if (!refs.length) { replace(body, h('div', { class: 'pub-msg' }, h('p', {}, t('linkNoOther')), cancel(dlg))); return; }
  const linked = new Set(linksOf(sp).map((x) => x.other.id));
  let ref = refs.some((r) => r.id === currentRef()) ? currentRef() : refs[0].id;
  let picked = null;
  let certainty = 'confirmed';

  const search = h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), oninput: () => draw() });
  const list = h('div', { class: 'link-choices', role: 'listbox', 'aria-label': t('linkPick') });
  const preview = h('div', { class: 'link-preview' });
  const note = h('textarea', { rows: 2, maxlength: 2000 });
  const author = h('input', { type: 'text', maxlength: 120, autocomplete: 'name', value: storage.get('author', '') });
  const submit = h('button', { type: 'submit', class: 'btn primary', disabled: true }, icon(local.on ? 'check' : repoUrl() ? 'external' : 'download'), t(local.on ? 'commentSave' : repoUrl() ? 'commentPublish' : 'commentDownload'));

  // Même genre d'abord, puis même famille, puis le reste.
  const rank = (o) => (o.genus === sp.genus ? 0 : o.family === sp.family ? 1 : 2);
  function draw() {
    const words = norm(search.value).split(/\s+/).filter(Boolean);
    const found = inRef(ref).filter((o) => !linked.has(o.id) && words.every((w) => searchText(o).includes(w))).sort((a, b) => rank(a) - rank(b));
    replace(list, found.length ? found.slice(0, MAX_ROWS).map((o) => h('button', { type: 'button', role: 'option', 'aria-selected': String(o === picked), onclick: () => { picked = o; draw(); } },
      cover(o) ? thumb(cover(o)) : h('span', { class: 'thumb' }), h('span', {}, latin(o), h('small', {}, [o.family, ...(o.codes || [])].join(' · ')))))
      : h('p', { class: 'hint' }, t('noResult')),
    found.length > MAX_ROWS ? h('p', { class: 'hint' }, t('linkMore', { n: found.length - MAX_ROWS })) : null);
    submit.disabled = !picked;
    const pair = picked ? samePart(sp, picked) : [];
    replace(preview, picked ? [sp, picked].map((o, i) => {
      const p = pair.length === 2 ? pair[i] : cover(o);
      return h('figure', {}, p ? thumb(p, '') : h('span', { class: 'no-photo' }, t('noPhoto')), h('figcaption', {}, h('small', { class: 'ref-tag' }, refName(o.referential)), latin(o), p ? h('small', {}, organLabel(p.organ)) : null));
    }) : null);
  }

  const cert = h('div', { class: 'seg', role: 'group', 'aria-label': t('linkCertainty') }, ['confirmed', 'probable'].map((c) => h('button', { type: 'button', 'aria-pressed': String(c === certainty), onclick: (e) => {
    certainty = c;
    for (const b of e.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === e.currentTarget));
  } }, t(`cert.${c}`))));

  async function save() {
    const name = author.value.trim();
    if (!picked) return;
    if (!name) { author.focus(); toast(t('errRequired', { field: t('commentAuthor') })); return; }
    storage.set('author', name);
    const now = `${new Date().toISOString().slice(0, 19)}Z`;
    const l = { id: newId(now), a: sp.id, b: picked.id, certainty, author: name, date: now };
    if (note.value.trim()) Object.assign(l, { lang: getLang(), note: note.value.trim() });
    if (!local.on) { toPublic(l); dlg.close(); return; }
    submit.disabled = true;
    const r = await saveLink(l);
    if (!r.ok) { toast(failure(r)); submit.disabled = false; return; }
    addLink(l);
    dlg.close();
    toast(t('linkSaved'));
    rerender();
  }

  replace(body, h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
    h('p', {}, latin(sp), ' ', h('small', { class: 'ref-tag' }, refName(sp.referential))),
    h('div', { class: 'link-pick' },
      refs.length > 1 ? h('select', { 'aria-label': t('referential'), onchange: (e) => { ref = e.target.value; picked = null; draw(); } }, refs.map((r) => h('option', { value: r.id, selected: r.id === ref }, r.name))) : h('b', {}, refName(ref)),
      search),
    list, preview,
    h('div', { class: 'f' }, h('span', {}, t('linkCertainty')), cert),
    h('label', { class: 'f' }, h('span', {}, t('linkNote')), note),
    h('label', { class: 'f' }, h('span', {}, t('commentAuthor')), author),
    h('p', { class: 'hint' }, t(local.on ? 'linkHowLocal' : repoUrl() ? 'linkHow' : 'commentHowLocal')),
    h('div', { class: 'actions' }, submit, cancel(dlg))));
  draw();
  search.focus();
}

// Depuis le site public : GitHub s'ouvre avec le fichier déjà rempli.
function toPublic(l) {
  const text = `${JSON.stringify(l, null, 2)}\n`;
  const url = repoUrl(`/new/${db.config.branch}?filename=${encodeURIComponent(linkPath(l))}&value=${encodeURIComponent(text)}`);
  if (url && url.length <= 7500) { window.open(url, '_blank', 'noopener'); return; }
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: `${l.id}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(t('commentPlace', { path: 'data/links/' }));
}
