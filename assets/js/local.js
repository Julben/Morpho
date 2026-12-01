// Mode local (lancer.bat) : tout s'enregistre directement dans le dossier du projet,
// et un seul bouton publie l'ensemble. Sur le site public, local.on reste à false.
export const local = { on: false, token: '', git: false, remote: false, repo: '', branch: 'main', changes: [], ahead: 0, busy: false };

const listeners = new Set();
export const onLocal = (f) => { listeners.add(f); return () => listeners.delete(f); };
const emit = () => listeners.forEach((f) => f());

export async function refreshLocal() {
  if (location.hostname !== 'localhost') return;
  try {
    const r = await fetch('api/status', { cache: 'no-store' });
    const s = r.ok ? await r.json() : null;
    if (!s?.local) return;
    Object.assign(local, s, { on: true, changes: [].concat(s.changes || []) });
  } catch { /* serveur arrêté, ou simple serveur de fichiers */ }
  emit();
}

async function post(action, params = {}, body = '') {
  try {
    const r = await fetch(`api/${action}?${new URLSearchParams(params)}`.replace(/\+/g, '%20'), { method: 'POST', headers: { 'X-Morpho-Token': local.token }, body });
    return await r.json();
  } catch { return { ok: false, code: 'server' }; }
}
async function write(...args) { const r = await post(...args); await refreshLocal(); return r; }

const text = (o) => `${JSON.stringify(o, null, 2)}\n`;
export const commentPath = (c) => `data/comments/${c.species}/${c.id}.json`;
export const saveComment = (c) => write('comment', { species: c.species, id: c.id }, text(c));
export const deleteComment = (c) => write('comment-delete', { species: c.species, id: c.id });
export const linkPath = (l) => `data/links/${l.id}.json`;
export const saveLink = (l) => write('link', { id: l.id }, text(l));
export const deleteLink = (l) => write('link-delete', { id: l.id });
export const saveReferential = (r) => write('referential', { id: r.id }, text(r));
export const connectRepo = (url) => write('connect', {}, url);

export async function saveSpecies(record, photos) {
  for (const p of photos) {
    const r = await post('photo', { species: record.id, name: p.path.split('/').pop() }, p.data);
    if (!r.ok) return r;
  }
  return write('species', { id: record.id }, text(record));
}

export async function publishAll(name) {
  local.busy = true;
  emit();
  const r = await post('publish', {}, name);
  local.busy = false;
  await refreshLocal();
  return r;
}

export const unpublished = () => local.changes.length + (local.changes.length ? 0 : local.ahead);
export const isPending = (path) => local.changes.includes(path);
export const isUnpublished = (c) => isPending(commentPath(c));
