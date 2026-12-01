// Bouton « Publier » et sa fenêtre, en mode local.
import { h, icon, iconButton, replace, storage } from './util.js';
import { t } from './i18n.js';
import { connectRepo, local, onLocal, publishAll, refreshLocal, unpublished } from './local.js';

export function publishButton(afterPublish) {
  const el = h('button', { type: 'button', class: 'btn publish-btn', onclick: () => openDialog(afterPublish) });
  const draw = () => {
    const n = unpublished();
    el.hidden = !local.on;
    el.classList.toggle('primary', n > 0);
    replace(el, icon(n ? 'upload' : 'check'), n ? t('publish') : t('allPublished'), n && local.changes.length ? h('span', { class: 'badge' }, local.changes.length) : null);
    if (!local.remote) replace(el, icon('upload'), t('publish'));
  };
  draw();
  const off = onLocal(() => (el.isConnected ? draw() : off()));
  return el;
}

const count = (prefix) => local.changes.filter((c) => c.startsWith(prefix)).length;

function openDialog(afterPublish) {
  const dlg = h('dialog', { class: 'pub', 'aria-label': t('publish') });
  const body = h('div', { class: 'pub-body' });
  replace(dlg, h('header', {}, h('h2', {}, t('publishTitle')), iconButton('close', t('close'), () => dlg.close())), body);
  dlg.addEventListener('cancel', (e) => { if (local.busy) e.preventDefault(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  const close = () => h('button', { type: 'button', class: 'btn', onclick: () => dlg.close() }, t('close'));
  const message = (kind, title, ...rest) => replace(body, h('div', { class: ['pub-msg', kind] }, h('b', {}, title), rest));

  function failed(r) {
    const known = ['nogit', 'offline', 'auth', 'norepo', 'invalid', 'busy', 'timeout', 'unrelated', 'badurl', 'server'].includes(r.code);
    message('bad', t(`pub.${known ? r.code : 'other'}`), h('p', {}, t('pubSafe')),
      r.detail ? h('details', {}, h('summary', {}, t('pubDetail')), h('pre', { class: 'json' }, r.detail)) : null,
      h('div', { class: 'actions' }, h('button', { type: 'button', class: 'btn primary', onclick: start }, t('retry')), close()));
  }

  function ask() {
    if (!unpublished()) { message('good', t('allPublished'), h('p', {}, t('nothingToPublish')), close()); return; }
    const name = h('input', { type: 'text', value: storage.get('author', ''), maxlength: 80, autocomplete: 'name', required: true });
    const parts = [['data/species/', 'nRecords'], ['data/comments/', 'nComments'], ['photos/', 'nPhotos'], ['data/links/', 'nLinks'], ['data/referentials/', 'nRefs']].map(([p, k]) => [count(p), k]).filter(([n]) => n);
    replace(body, h('form', { onsubmit: async (e) => {
      e.preventDefault();
      storage.set('author', name.value.trim());
      message('wait', t('publishing'), h('p', {}, t('publishingHint')));
      const r = await publishAll(name.value.trim());
      if (!r.ok) { failed(r); return; }
      // Recharger d'abord : sinon la page se redessinerait sous les yeux de l'utilisateur.
      await afterPublish?.();
      if (r.code === 'review') message('warn', t('pub.review'), h('p', {}, t('pub.reviewHint')), h('div', { class: 'actions' }, close()));
      else message('good', t('pub.done'), h('p', {}, t('pub.doneHint')), h('div', { class: 'actions' }, close()));
    } },
    parts.length ? h('ul', { class: 'pub-list' }, parts.map(([n, k]) => h('li', {}, t(k, { n })))) : h('p', {}, t('pubPending')),
    h('label', { class: 'f' }, h('span', {}, t('commentAuthor')), name),
    h('p', { class: 'hint' }, t('publishHint')),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn primary' }, icon('upload'), t('publish')), close())));
    name.focus();
  }

  function connect() {
    const url = h('input', { type: 'url', placeholder: 'https://github.com/compte/depot', required: true });
    replace(body, h('form', { onsubmit: async (e) => { e.preventDefault(); const r = await connectRepo(url.value.trim()); if (r.ok) ask(); else failed(r); } },
      h('p', {}, t('connectHint')), h('label', { class: 'f' }, h('span', {}, t('connectUrl')), url),
      h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn primary' }, t('connect')), close())));
  }

  async function start() {
    await refreshLocal();
    if (!local.git) message('bad', t('pub.nogit'), h('p', {}, t('pubSafe')), h('div', { class: 'actions' }, close()));
    else if (!local.remote) connect();
    else ask();
  }
  start();
}

// Rappel si l'on ferme l'onglet sans avoir publié. Les données sont déjà sur l'ordinateur.
window.addEventListener('beforeunload', (e) => { if (local.on && local.remote && unpublished()) { e.preventDefault(); e.returnValue = ''; } });
