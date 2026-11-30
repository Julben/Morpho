// Commentaires de photos. Un commentaire = un fichier data/comments/<espèce>/<id>.json,
// proposé sur GitHub par son auteur. En attendant sa publication, une copie reste dans
// le navigateur de l'auteur, signalée « en attente » ; personne d'autre ne la voit.
import { copy, h, icon, replace, storage, toast } from './util.js';
import { date, getLang, language, t } from './i18n.js';
import { addComment, db, removeComment, repoUrl } from './store.js';
import { deleteComment, isUnpublished, local, onLocal, saveComment } from './local.js';

const MAX_TEXT = 2000;
const MAX_URL = 7500; // GitHub refuse les adresses plus longues

const photoRef = (p) => p.src || p.iiif;
const drafts = () => storage.get('comments', []).filter((c) => !db.commentIds.has(c.id));
const setDrafts = (list) => storage.set('comments', list);
export const isDraft = (c) => !db.commentIds.has(c.id);

export const commentsOf = (p) => [...(db.comments.get(p.key) || []), ...drafts().filter((c) => c.species === p.sp.id && c.photo === photoRef(p))]
  .sort((a, b) => a.date.localeCompare(b.date));
export const hasPin = (c) => Number.isFinite(c.x) && Number.isFinite(c.y);

// Repères numérotés dans l'ordre chronologique.
export const pinsOf = (p) => commentsOf(p).filter(hasPin).map((c, i) => ({ c, x: c.x, y: c.y, n: i + 1 }));

const listeners = new Set();
export const onComments = (f) => { listeners.add(f); return () => listeners.delete(f); };
const changed = () => listeners.forEach((f) => f());
onLocal(changed);

// Commentaires écrits auparavant sur le site et restés dans ce navigateur : enregistrés eux aussi.
export async function adoptDrafts() {
  for (const c of drafts()) {
    if (!db.byId.has(c.species)) continue;
    const r = await saveComment(c);
    if (r.ok) { addComment(c); setDrafts(storage.get('comments', []).filter((x) => x.id !== c.id)); }
  }
  changed();
}


export function countBadge(p) {
  const el = h('span', { class: 'cbadge' });
  const draw = () => {
    const n = commentsOf(p).length;
    el.hidden = !n;
    el.title = t('nComments', { n });
    replace(el, icon('comment'), n);
  };
  draw();
  const off = onComments(() => (el.isConnected ? draw() : off()));
  return el;
}

const filePath = (c) => `data/comments/${c.species}/${c.id}.json`;
const fileText = (c) => JSON.stringify(c, null, 2) + '\n';

// Ouvre la page « nouveau fichier » de GitHub, déjà remplie.
function publish(c) {
  const base = repoUrl(`/new/${db.config.branch}?filename=${encodeURIComponent(filePath(c))}`);
  if (!base) { download(c); return; }
  const full = `${base}&value=${encodeURIComponent(fileText(c))}`;
  if (full.length <= MAX_URL) { window.open(full, '_blank', 'noopener'); return; }
  // Trop long pour l'adresse : presse-papiers, ou fichier à déposer si la copie est refusée.
  copy(fileText(c), t('commentPaste')).then((ok) => { if (!ok) download(c); });
  window.open(base, '_blank', 'noopener');
}

function download(c) {
  const a = h('a', { href: URL.createObjectURL(new Blob([fileText(c)], { type: 'application/json' })), download: `${c.id}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  toast(t('commentPlace', { path: `data/comments/${c.species}/` }));
}

function newId(now) {
  const rand = crypto.getRandomValues(new Uint8Array(6));
  return `${now.replace(/\D/g, '')}-${[...rand].map((b) => (b % 36).toString(36)).join('')}`;
}

// Panneau de la visionneuse : liste et formulaire. Le texte en cours de saisie est
// conservé quand la liste est redessinée.
export function commentPanel(pane) {
  const p = pane.photo;
  const list = h('div', { class: 'c-list' });
  const formBox = h('div', { class: 'c-form' });
  let replyTo = null;
  let pin = null;

  function refresh() {
    pane.pins = [...pinsOf(p), ...(pin ? [{ ...pin, n: '+', fresh: true }] : [])];
    pane.draw();
  }
  pane.onPin = (c) => {
    const el = list.querySelector(`[data-id="${CSS.escape(c.id)}"]`);
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    list.querySelectorAll('.hot').forEach((x) => x.classList.remove('hot'));
    el?.classList.add('hot');
  };

  function item(c, numbers, reply) {
    const n = numbers.get(c.id);
    const src = repoUrl(`/blob/${db.config.branch}/${filePath(c)}`);
    const draft = isDraft(c);
    const mine = !draft && local.on && isUnpublished(c);
    return h('article', { class: ['c-item', reply && 'reply', (draft || mine) && 'draft'], 'data-id': c.id },
      h('header', {}, n ? h('button', { type: 'button', class: 'c-num', title: t('pinShow'), 'aria-label': t('pinShow'), onclick: () => pane.focusPin(c) }, n) : null,
        h('b', {}, c.author), h('time', { datetime: c.date }, date(c.date.slice(0, 10)))),
      h('p', { lang: c.lang || null }, c.text, c.lang && c.lang !== getLang() ? h('span', { class: 'lang-tag' }, ' ', language(c.lang)) : null),
      draft ? h('p', { class: 'c-pending' }, t('commentPending')) : mine ? h('p', { class: 'c-pending ok' }, t('commentSaved')) : null,
      h('footer', {},
        reply ? null : h('button', { type: 'button', class: 'link', onclick: () => { replyTo = c; drawForm(); formBox.querySelector('textarea').focus(); } }, t('reply')),
        draft ? [h('button', { type: 'button', class: 'link', onclick: () => publish(c) }, t(repoUrl() ? 'commentResume' : 'commentDownload')),
          h('button', { type: 'button', class: 'link', onclick: () => { setDrafts(drafts().filter((x) => x.id !== c.id)); changed(); } }, t('commentDiscard'))]
          : mine ? h('button', { type: 'button', class: 'link', onclick: async () => { const r = await deleteComment(c); if (r.ok) { removeComment(c); changed(); } else toast(t('saveError')); } }, t('commentDiscard'))
          : src ? h('a', { href: src, target: '_blank', rel: 'noopener' }, 'GitHub') : null));
  }

  function drawList() {
    const all = commentsOf(p);
    const ids = new Set(all.map((c) => c.id));
    const numbers = new Map(pinsOf(p).map((x) => [x.c.id, x.n]));
    const roots = all.filter((c) => !c.reply_to || !ids.has(c.reply_to));
    replace(list, all.length ? roots.map((c) => [item(c, numbers), all.filter((r) => r.reply_to === c.id).map((r) => item(r, numbers, true))]) : h('p', { class: 'c-empty' }, t('noComments')));
    refresh();
  }

  const author = h('input', { type: 'text', maxlength: 120, autocomplete: 'name', value: storage.get('author', '') });
  const body = h('textarea', { rows: 4, maxlength: MAX_TEXT });
  function drawForm() {
    const place = () => { toast(t('pinHint')); pane.pickPoint((pt) => { pin = pt; drawForm(); refresh(); }); };
    replace(formBox, h('form', { onsubmit: (e) => { e.preventDefault(); send(); } },
      replyTo ? h('p', { class: 'c-reply' }, t('replyTo', { name: replyTo.author }), ' ', h('button', { type: 'button', class: 'link', onclick: () => { replyTo = null; drawForm(); } }, t('cancel'))) : null,
      h('label', {}, h('span', {}, t('commentText')), body),
      h('label', {}, h('span', {}, t('commentAuthor')), author),
      h('div', { class: 'c-actions' },
        h('button', { type: 'button', class: 'btn', onclick: place }, icon('pin'), t(pin ? 'pinMove' : 'pinAdd')),
        pin ? h('button', { type: 'button', class: 'btn ghost', onclick: () => { pin = null; drawForm(); refresh(); } }, t('pinRemove')) : null),
      h('button', { type: 'submit', class: 'btn primary' }, icon(local.on ? 'check' : repoUrl() ? 'external' : 'download'), t(local.on ? 'commentSave' : repoUrl() ? 'commentPublish' : 'commentDownload')),
      h('p', { class: 'c-note' }, t(local.on ? 'commentHowSave' : repoUrl() ? 'commentHow' : 'commentHowLocal'), ' ', t('commentConsent'))));

  }

  async function send() {
    const text = body.value.trim();
    const name = author.value.trim();
    if (!text) { body.focus(); toast(t('errRequired', { field: t('commentText') })); return; }
    if (!name) { author.focus(); toast(t('errRequired', { field: t('commentAuthor') })); return; }
    const now = `${new Date().toISOString().slice(0, 19)}Z`;
    const c = { id: newId(now), species: p.sp.id, photo: photoRef(p) };
    if (pin) { c.x = pin.x; c.y = pin.y; }
    Object.assign(c, { author: name, date: now, lang: getLang(), text });
    if (replyTo) c.reply_to = replyTo.id;
    storage.set('author', name);
    if (local.on) {
      const r = await saveComment(c);
      if (!r.ok) { toast(t('saveError')); return; }
      addComment(c);
      toast(t('commentSaved'));
    } else setDrafts([...drafts(), c]);

    body.value = '';
    pin = null;
    replyTo = null;
    drawForm();
    changed();
    if (!local.on) publish(c);
  }

  drawForm();
  drawList();
  const off = onComments(drawList);
  const el = h('aside', { class: 'lb-comments', 'aria-label': t('sec.comments') }, list, formBox);
  el.dispose = off;
  return el;
}

// Section de la fiche : tous les commentaires de l'espèce, avec la photo concernée.
export function speciesComments(sp, thumb, open) {
  const box = h('div', { class: 'sp-comments' });
  const draw = () => {
    const rows = sp.photos.flatMap((p) => commentsOf(p).map((c) => ({ p, c }))).sort((a, b) => b.c.date.localeCompare(a.c.date));
    replace(box, rows.length ? rows.map(({ p, c }) => h('button', { type: 'button', class: 'sp-comment', onclick: () => open(p) }, thumb(p),
      h('span', {}, h('span', { class: 'who' }, h('b', {}, c.author), ' ', date(c.date.slice(0, 10)), isDraft(c) ? h('em', {}, ' · ', t('commentPending')) : local.on && isUnpublished(c) ? h('em', {}, ' · ', t('commentSaved')) : null), h('span', { class: 'what', lang: c.lang || null }, c.text))))
      : h('p', { class: 'hint' }, t('noComments')),
    h('p', { class: 'hint' }, t('commentWhere')));
  };
  draw();
  const off = onComments(() => (box.isConnected ? draw() : off()));
  return box;
}
