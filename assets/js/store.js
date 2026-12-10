import { hash, norm, safeUrl, storage } from './util.js';
import { getLang, mlText } from './i18n.js';

export const db = { config: {}, vocab: {}, taxa: { orders: {}, notes: {} }, species: [], byId: new Map(), photos: new Map(), comments: new Map(), commentIds: new Set(), refs: new Map(), links: [], linked: new Map(), errors: [], thumbs: false, generated: null };

async function json(path) {
  const r = await fetch(path, { cache: 'no-cache' });
  if (!r.ok) throw new Error(`${path} (${r.status})`);
  return r.json();
}

export async function load() {
  [db.byId, db.photos, db.comments, db.commentIds, db.refs].forEach((x) => x.clear());
  const [config, vocab, taxa, bundle] = await Promise.all(['data/config.json', 'data/vocabulary.json', 'data/taxa.json', 'data/bundle.json'].map(json));
  Object.assign(db, { config, vocab, taxa, errors: bundle.errors || [], thumbs: !!bundle.thumbs, generated: bundle.generated });
  const first = (r) => (r.id === config.defaultReferential ? 0 : 1);
  for (const r of (bundle.referentials || []).sort((a, b) => first(a) - first(b) || a.name.localeCompare(b.name))) db.refs.set(r.id, r);
  db.species = bundle.species.sort((a, b) => fullName(a).localeCompare(fullName(b), 'en', { numeric: true }));
  for (const sp of db.species) {
    db.byId.set(sp.id, sp);
    sp.referential ||= config.defaultReferential;
    sp.photos = (sp.photos || []).map((p) => {
      const photo = { ...p, sp, key: `${sp.id}~${hash(p.src || p.iiif)}` };
      db.photos.set(photo.key, photo);
      return photo;
    });
  }
  for (const c of bundle.comments || []) {
    const p = db.byId.get(c.species)?.photos.find((x) => (x.src || x.iiif) === c.photo);
    if (!p) continue;
    db.commentIds.add(c.id);
    if (!db.comments.has(p.key)) db.comments.set(p.key, []);
    db.comments.get(p.key).push(c);
  }
  db.links = bundle.links || [];
  indexLinks();
  // Sur GitHub Pages le dépôt se déduit de l'adresse : utile aussi pour les forks.
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/);
  if (m) {
    const first = location.pathname.split('/').filter(Boolean)[0];
    db.config.repo = `${m[1]}/${first && !first.endsWith('.html') ? first : location.hostname}`;
  }
}

// Genre non déterminé : la famille précède « Indet. » (« Lauraceae Indet. sp.F-FG »).
export const isIndet = (g) => /^indet\.?$/i.test(g);
export const fullName = (sp) => `${isIndet(sp.genus) ? `${sp.family} ` : ''}${sp.genus} ${sp.species}`;

// Étiquette traduite d'une valeur de vocabulaire.
export const label = (entry) => (entry ? entry[getLang()] || entry.en || entry.fr : '');
export const organLabel = (o) => label(db.vocab.organ[o]) || o;
export const statusLabel = (st) => label(db.vocab.status[st]) || st;
export const traitValue = (trait, v) => label(db.vocab.traits[trait]?.values[v]) || v;

export function tree(list = db.species) {
  const families = new Map();
  for (const sp of list) {
    if (!families.has(sp.family)) families.set(sp.family, new Map());
    const g = families.get(sp.family);
    if (!g.has(sp.genus)) g.set(sp.genus, []);
    g.get(sp.genus).push(sp);
  }
  const abc = (a, b) => a.name.localeCompare(b.name);
  return [...families].map(([name, genera]) => ({
    rank: 'family', name, key: name,
    children: [...genera].map(([gname, species]) => ({
      rank: 'genus', name: gname, key: `${name}/${gname}`, family: name,
      children: species.map((sp) => ({ rank: 'species', name: sp.species, key: sp.id, sp })),
    })).sort(abc),
  })).sort(abc);
}

// --- Référentiels : chacun a sa propre arborescence. ALL les réunit tous.
export const ALL = 'all';
export const refOf = (sp) => db.refs.get(sp.referential);
export const refName = (id) => db.refs.get(id)?.name || id;
export const multiRef = () => db.refs.size > 1;
export const inRef = (ref) => (ref === ALL ? db.species : db.species.filter((sp) => sp.referential === ref));
export const validRef = (ref) => ref === ALL || db.refs.has(ref);
export const currentRef = () => { const r = storage.get('ref'); return validRef(r) ? r : db.config.defaultReferential; };
export const setRef = (ref) => { if (validRef(ref)) storage.set('ref', ref); };

// --- Correspondances entre référentiels. db.linked : fiche → [{ other, links }]
function indexLinks() {
  db.linked.clear();
  const add = (a, b, l) => {
    const list = db.linked.get(a.id) || db.linked.set(a.id, []).get(a.id);
    const row = list.find((x) => x.other === b);
    if (row) row.links.push(l); else list.push({ other: b, links: [l] });
  };
  for (const l of db.links) {
    const a = db.byId.get(l.a);
    const b = db.byId.get(l.b);
    if (!a || !b || a.referential === b.referential) continue;
    add(a, b, l);
    add(b, a, l);
  }
}
export const linksOf = (sp) => db.linked.get(sp.id) || [];
export const isLinked = (sp) => db.linked.has(sp.id);
export const linkedNames = (sp) => linksOf(sp).map(({ other }) => `${fullName(other)} (${refName(other.referential)})`).join(', ');
export function addLink(l) { db.links.push(l); indexLinks(); }
export function removeLink(l) { db.links = db.links.filter((x) => x.id !== l.id); indexLinks(); }

export const speciesOf = (family, genus, ref = ALL) => inRef(ref).filter((sp) => sp.family === family && (!genus || sp.genus === genus));

// --- Photos
export const thumbUrl = (p) => {
  if (p.iiif) return p.iiif.replace(/\/info\.json$/, '') + '/full/!480,480/0/default.jpg';
  if (p.thumb) return p.thumb;
  return db.thumbs && /^photos\/.*\.(jpe?g|png|webp)$/i.test(p.src) ? `thumbs/${p.src}.webp` : p.src;
};
export const tileSource = (p) => (p.iiif ? p.iiif : { type: 'image', url: safeUrl(p.src) });

const COVER = ['leaf_upper', 'leaf_lower', 'herbarium', 'twig', 'habit', 'flower', 'fruit'];
export function cover(sp) {
  for (const o of COVER) { const p = sp.photos.find((x) => x.organ === o); if (p) return p; }
  return sp.photos[0];
}
export const organOrder = () => Object.keys(db.vocab.organ);

// Échelle : celle de la fiche, ou celle étalonnée par l'utilisateur dans le comparateur.
export const scaleOf = (p) => storage.get('scale', {})[p.key] || p.px_per_cm || null;
export function setScale(p, pxPerCm) {
  const all = storage.get('scale', {});
  if (pxPerCm) all[p.key] = pxPerCm; else delete all[p.key];
  storage.set('scale', all);
}

// --- Sélection de photos à comparer
export const MAX_SELECTION = 12;
let selection = null;
const listeners = new Set();
export const getSelection = () => (selection ??= storage.get('selection', []).filter((k) => db.photos.has(k)));
export function setSelection(keys) {
  selection = [...new Set(keys)].filter((k) => db.photos.has(k)).slice(0, MAX_SELECTION);
  storage.set('selection', selection);
  listeners.forEach((f) => f());
}
export function toggleSelection(key) {
  const cur = getSelection();
  if (cur.includes(key)) { setSelection(cur.filter((k) => k !== key)); return true; }
  if (cur.length >= MAX_SELECTION) return false;
  setSelection([...cur, key]);
  return true;
}
export const onSelection = (f) => { listeners.add(f); return () => listeners.delete(f); };

// --- Recherche
export function searchText(sp) {
  return norm([refName(sp.referential), sp.family, sp.genus, sp.species, sp.authority, sp.codes, sp.synonyms?.map((x) => x.name), sp.vernacular?.map((x) => x.name),
    sp.vouchers?.map((v) => `${v.collector} ${v.number} ${v.barcode || ''}`)].flat(2).filter(Boolean).join(' '));
}
export function search(q) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return db.species.filter((sp) => { const text = searchText(sp); return words.every((w) => text.includes(w)); });
}

// --- Liens GitHub
export function addComment(c) {
  const p = db.byId.get(c.species)?.photos.find((x) => (x.src || x.iiif) === c.photo);
  if (!p || db.commentIds.has(c.id)) return;
  db.commentIds.add(c.id);
  db.comments.set(p.key, [...(db.comments.get(p.key) || []), c]);
}
export function removeComment(c) {
  db.commentIds.delete(c.id);
  for (const [k, list] of db.comments) db.comments.set(k, list.filter((x) => x.id !== c.id));
}
// Titre du site dans la langue affichée ; la citation garde le titre anglais, identique pour tous.
export const siteTitle = () => mlText(db.config.title) || db.config.name;
const citeTitle = () => db.config.title?.en || db.config.name;
export const repoUrl = (path = '') => (db.config.repo ? `https://github.com/${db.config.repo}${path}` : null);
export const LICENSE = 'CC BY 4.0';
export const LICENSE_URL = 'https://creativecommons.org/licenses/by/4.0/';
export const citation = (sp) => {
  const who = (sp.contributors || []).map((c) => c.name).join(', ') || citeTitle();
  const year = (sp.updated || sp.created || db.generated || '').slice(0, 4);
  return `${who} (${year}). ${fullName(sp)} (${sp.family}), ${refName(sp.referential)}. ${citeTitle()}. ${location.href.split(/[?#]/)[0]}#/sp/${sp.id} (${LICENSE})`;
};

