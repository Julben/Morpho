import { h, icon, iconButton, replace, storage } from './util.js';
import { LANGS, LANG_NAMES, getLang, initLang, setLang, t } from './i18n.js';
import { db, fullName, siteTitle, getSelection, multiRef, refName, LICENSE, LICENSE_URL, load, onSelection, repoUrl, search, setSelection, thumbUrl } from './store.js';
import { latin, status, thumb } from './parts.js';
import { local, onLocal, refreshLocal } from './local.js';
import { publishButton } from './publish.js';
import { adoptDrafts } from './comments.js';
import explore from './views/explore.js';
import species from './views/species.js';
import taxon from './views/taxon.js';
import compare from './views/compare.js';
import contribute from './views/contribute.js';
import about from './views/about.js';

const app = document.getElementById('app');
let cleanup = null;
let lastPath = null;

const routes = [
  [/^\/?$/, explore, 'explore'],
  [/^\/t\/([^/]+)(?:\/([^/]+))?$/, taxon, 'explore'],
  [/^\/sp\/([^/]+)$/, species, 'explore'],
  [/^\/compare$/, compare, 'compare'],
  [/^\/contribute(?:\/([^/]+))?$/, contribute, 'contribute'],
  [/^\/about$/, about, 'about'],
];

export function go(path) { location.hash = path; }

function render() {
  const [path, query] = (location.hash.slice(1) || '/').split('?');
  cleanup?.();
  cleanup = null;
  app.className = '';
  const found = routes.map(([re, view, id]) => ({ m: path.match(re), view, id })).find((r) => r.m);
  const ctx = { query: new URLSearchParams(query || ''), path };
  document.title = siteTitle();
  topbar(found?.id);
  if (found) cleanup = found.view(app, ctx, ...found.m.slice(1).map((x) => x && decodeURIComponent(x))) || null;
  else replace(app, h('div', { class: 'page narrow' }, h('h1', {}, t('notFound')), h('p', {}, h('a', { href: '#/' }, t('backHome')))));
  footer();
  tray(found?.id);
  if (path !== lastPath) { window.scrollTo(0, 0); }
  lastPath = path;
}

// --- Barre supérieure
function topbar(active) {
  const links = [['explore', '#/'], ['compare', '#/compare'], ['contribute', '#/contribute'], ['about', '#/about']];
  const dark = isDark();
  replace(document.getElementById('topbar'),
    h('a', { class: 'brand', href: '#/' }, h('img', { src: 'assets/icon.svg', alt: '', width: 28, height: 28 }), h('span', {}, siteTitle())),
    h('nav', { 'aria-label': t('mainNav') }, links.map(([id, href]) => h('a', { href, 'aria-current': id === active ? 'page' : null }, t('nav.' + id)))),
    searchBox(),
    local.on ? publishButton(async () => { await load(); render(); }) : null,
    h('div', { class: 'langs', role: 'group', 'aria-label': t('language') }, LANGS.map((l) => h('button', {
      type: 'button', lang: l, title: LANG_NAMES[l], 'aria-pressed': String(l === getLang()),
      onclick: () => { setLang(l); render(); },
    }, l.toUpperCase()))),
    iconButton(dark ? 'sun' : 'moon', t(dark ? 'themeLight' : 'themeDark'), () => {
      const next = isDark() ? 'light' : 'dark';
      document.documentElement.dataset.theme = next;
      storage.set('theme', next);
      topbar(active);
    }),
  );
}

const isDark = () => (document.documentElement.dataset.theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')) === 'dark';

function searchBox() {
  const list = h('ul', { class: 'search-results', role: 'listbox', id: 'search-results', hidden: true });
  const input = h('input', { type: 'search', placeholder: t('search'), 'aria-label': t('search'), autocomplete: 'off', role: 'combobox', 'aria-expanded': 'false', 'aria-controls': 'search-results' });
  let results = [];
  let cursor = 0;
  const close = () => { list.hidden = true; input.setAttribute('aria-expanded', 'false'); };
  const open = (sp) => { close(); input.value = ''; go(`/sp/${sp.id}`); };
  const draw = () => {
    if (!input.value.trim()) return close();
    results = search(input.value).slice(0, 8);
    cursor = Math.max(0, Math.min(cursor, results.length - 1));
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
    replace(list, results.length ? results.map((sp, i) => h('li', { role: 'option', 'aria-selected': String(i === cursor), onmousedown: (e) => { e.preventDefault(); open(sp); } },
      sp.photos[0] ? thumb(sp.photos.find((p) => p.organ === 'leaf_upper') || sp.photos[0]) : h('span', { class: 'thumb' }),
      h('span', {}, latin(sp), h('small', {}, [multiRef() ? refName(sp.referential) : null, sp.family, ...(sp.codes || [])].filter(Boolean).join(' · '))), status(sp, true)))
      : h('li', { class: 'empty' }, t('noResult')));
  };
  input.addEventListener('input', () => { cursor = 0; draw(); });
  input.addEventListener('focus', draw);
  input.addEventListener('blur', close);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { cursor++; draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { cursor--; draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && results[cursor] && !list.hidden) open(results[cursor]);
    else if (e.key === 'Escape') { input.value = ''; close(); }
  });
  return h('div', { class: 'search' }, icon('search'), input, list);
}

// --- Plateau de comparaison, visible hors du comparateur
function tray(active) {
  const el = document.getElementById('tray');
  const keys = getSelection();
  el.hidden = active === 'compare' || active === 'contribute' || !keys.length;
  if (el.hidden) { replace(el); document.body.classList.remove('has-tray'); return; }
  document.body.classList.add('has-tray');
  replace(el,
    h('div', { class: 'tray-thumbs' }, keys.map((k) => {
      const p = db.photos.get(k);
      return h('button', { type: 'button', title: `${fullName(p.sp)} – ${t('remove')}`, 'aria-label': `${t('remove')} ${fullName(p.sp)}`, onclick: () => setSelection(keys.filter((x) => x !== k)) },
        h('img', { src: thumbUrl(p), alt: '', loading: 'lazy' }), icon('close'));
    })),
    h('span', { class: 'tray-count' }, t('nPhotos', { n: keys.length })),
    h('button', { type: 'button', class: 'btn ghost', onclick: () => setSelection([]) }, t('clear')),
    h('a', { class: 'btn primary', href: '#/compare' }, icon('compare'), t('compareBtn')),
  );
}

function footer() {
  const repo = repoUrl();
  replace(document.getElementById('footer'),
    h('span', {}, t('footer')),
    h('span', {}, t('licenseFooter'), ' ', h('a', { href: LICENSE_URL, target: '_blank', rel: 'noopener license' }, LICENSE)),
    db.errors.length ? h('span', { class: 'warn' }, t('dataErrors', { n: db.errors.length })) : null,
    repo ? h('a', { href: repo, target: '_blank', rel: 'noopener' }, 'GitHub', icon('external')) : null,
  );
}

async function start() {
  initLang('fr');
  try { await Promise.all([load(), refreshLocal()]); if (local.on && local.repo) db.config.repo = local.repo; } catch (e) {
    replace(app, h('div', { class: 'page narrow' }, h('h1', {}, t('loadError')), h('p', {}, t('loadErrorHelp')), h('pre', {}, String(e.message))));
    return;
  }
  initLang(db.config.defaultLang);
  window.addEventListener('hashchange', render);
  onSelection(() => tray(routes.find(([re]) => re.test((location.hash.slice(1) || '/').split('?')[0]))?.[2]));
  render();
  if (local.on) {
    onLocal(() => { if (local.repo) db.config.repo = local.repo; });
    adoptDrafts();
  }
}
start();
