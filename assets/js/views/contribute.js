import { copy, h, hash, icon, iconButton, replace, slug, toast } from '../util.js';
import { LANGS, LANG_NAMES, getLang, month, t } from '../i18n.js';
import { ALL, LICENSE, currentRef, db, fullName, label, multiRef, refName, repoUrl, setRef, thumbUrl, siteTitle } from '../store.js';
import { load } from '../store.js';
import { zip } from '../zip.js';
import { local, saveSpecies } from '../local.js';
import { newReferential } from '../links.js';
import { latin } from '../parts.js';
import { installerText } from '../installer.js';

const MAX_PX = 2400;
let draft = null; // conservé pendant la session, y compris en changeant de langue
let offDrop = null; // écouteurs du glisser-déposer, retirés en quittant la page
const IMAGE = /^image\/(jpeg|png|webp)$/;

export default function contribute(app, ctx, editId) {
  const original = editId ? db.byId.get(editId) : null;
  if (!draft || draft.editId !== (original?.id || null)) draft = fresh(original);
  const { rec } = draft;
  app.className = '';
  document.title = `${t('nav.contribute')} · ${siteTitle()}`;
  let textLang = getLang();
  let addPhotos = null;

  const preview = h('pre', { class: 'json', tabindex: 0, 'aria-label': 'JSON' });
  const problems = h('ul', { class: 'problems' });
  const idField = h('code', {});
  const steps = h('div', {});
  const changed = () => {
    const { out, errors } = build(draft);
    preview.textContent = JSON.stringify(out, null, 2);
    idField.textContent = out.id || '–';
    replace(problems, errors.map((e) => h('li', {}, e)));
    problems.hidden = !errors.length;
    drawSteps(out, errors);
  };

  function drawSteps(out, errors) {
    const repo = repoUrl();
    const ok = !errors.length;
    if (local.on) {
      replace(steps, h('p', {}, t('saveHint')), h('button', { type: 'button', class: 'btn primary save-btn', disabled: !ok, onclick: (e) => save(e.currentTarget) }, icon('check'), t('saveRecord')), h('p', { class: 'hint consent' }, t('contribLicense')));
      return;
    }

    replace(steps, h('ol', { class: 'steps' },
      h('li', {}, h('b', {}, t('step1')), h('p', {}, t('step1Text')), h('button', { type: 'button', class: 'btn primary', disabled: !ok, onclick: (e) => download(e.currentTarget) }, icon('download'), `${out.id || 'morpho'}.zip`)),
      h('li', {}, h('b', {}, t('step2')), h('p', {}, t('step2Text')), repo ? h('a', { class: 'btn', href: repoUrl(`/upload/${db.config.branch}`), target: '_blank', rel: 'noopener' }, icon('external'), t('openGithub')) : h('p', { class: 'notice' }, t('noRepo'))),
      h('li', {}, h('b', {}, t('step3')), h('p', {}, t('step3Text')))),
    h('p', { class: 'hint consent' }, t('contribLicense')),
    h('button', { type: 'button', class: 'btn', onclick: () => copy(preview.textContent, t('copied')) }, icon('link'), t('copyJson')));
  }

  async function save(btn) {
    const { out, files } = build(draft);
    btn.disabled = true;
    replace(btn, t('saving'));
    try {
      const photos = [];
      for (const f of files) photos.push({ path: f.path, data: await shrink(f.file) });
      const r = await saveSpecies(out, photos);
      if (!r.ok) throw new Error(r.detail || r.code);
      draft = null;
      await load();
      if (currentRef() !== ALL) setRef(out.referential);
      toast(t('recordSaved'));
      location.hash = `#/sp/${out.id}`;
      return;
    } catch (e) { toast(`${t('saveError')} ${e.message}`); }
    replace(btn, icon('check'), t('saveRecord'));
    btn.disabled = false;
  }

  function installer() {
    const text = !local.on && db.config.repo ? installerText(db.config.repo, db.config.branch) : null;
    if (!text) return null;
    return h('div', { class: 'install' }, h('h2', {}, t('installTitle')), h('p', {}, t('installText')),
      h('a', { class: 'btn primary', href: URL.createObjectURL(new Blob([text], { type: 'application/octet-stream' })), download: 'Installer-Morpho.bat' }, icon('download'), t('installBtn')), h('p', { class: 'hint' }, t('installNote')));
  }

  async function download(btn) {

    const { out, files } = build(draft);
    btn.disabled = true;
    try {
      const entries = [];
      for (const f of files) entries.push({ name: f.path, data: await shrink(f.file) });
      entries.unshift({ name: `data/species/${out.id}.json`, data: new TextEncoder().encode(JSON.stringify(out, null, 2) + '\n') });
      const a = h('a', { href: URL.createObjectURL(zip(entries)), download: `${out.id}.zip` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) { toast(`${t('imageError')} ${e.message}`); }
    btn.disabled = false;
  }

  // --- Champs
  const field = (lbl, input, hint) => h('label', { class: 'f' }, h('span', {}, lbl), input, hint ? h('small', {}, hint) : null);
  const bind = (obj, key, props = {}) => h('input', { type: 'text', value: obj[key] ?? '', ...props, oninput: (e) => { obj[key] = e.target.value; changed(); } });
  const list = (id, values) => h('datalist', { id }, values.map((v) => h('option', { value: v })));
  const select = (obj, key, values, name) => h('select', { onchange: (e) => { obj[key] = e.target.value; changed(); } }, h('option', { value: '' }, '–'), values.map((v) => h('option', { value: v, selected: obj[key] === v }, name(v))));
  const chips = (obj, key, values, name) => h('div', { class: 'chips' }, values.map((v) => {
    const b = h('button', { type: 'button', class: 'chip', 'aria-pressed': String((obj[key] || []).includes(v)), onclick: () => {
      const cur = obj[key] || [];
      obj[key] = cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v];
      b.setAttribute('aria-pressed', String(obj[key].includes(v)));
      changed();
    } }, name(v));
    return b;
  }));
  const area = (obj, key) => {
    const cur = obj[key];
    const value = typeof cur === 'string' ? cur : cur?.[textLang] || '';
    return h('textarea', { rows: 3, value, lang: textLang, oninput: (e) => {
      if (typeof obj[key] !== 'object' || !obj[key]) obj[key] = {};
      obj[key][textLang] = e.target.value;
      changed();
    } });
  };
  const pair = (key) => {
    const cur = [].concat(rec.measurements[key] ?? []);
    const set = (i, v) => { const a = [].concat(rec.measurements[key] ?? []); while (a.length < 2) a.push(a[0] ?? null); a[i] = v === '' ? null : parseFloat(v); rec.measurements[key] = a; changed(); };
    return h('div', { class: 'pair' }, [0, 1].map((i) => h('input', { type: 'number', step: 'any', placeholder: i ? 'max' : 'min', 'aria-label': i ? 'max' : 'min', value: cur[i] ?? '', oninput: (e) => set(i, e.target.value) })), h('span', {}, db.vocab.measurements[key].unit));
  };
  function rows(key, fields, make = () => ({}), parent = rec) {
    parent[key] ||= [];
    const box = h('div', { class: 'rows-edit' });
    const draw = () => {
      replace(box, parent[key].map((r, i) => h('div', { class: 'row-edit' }, fields.map(([k, lbl, kind]) => field(lbl,
        kind === 'number' ? h('input', { type: 'number', step: 'any', value: r[k] ?? '', oninput: (e) => { r[k] = e.target.value === '' ? null : parseFloat(e.target.value); changed(); } })
          : kind === 'area' ? area(r, k)
            : Array.isArray(kind) ? select(r, k, kind[0], kind[1])
              : bind(r, k, kind === 'date' ? { placeholder: '2026-11-30' } : {}))),
      iconButton('trash', t('remove'), () => { parent[key].splice(i, 1); draw(); changed(); }))),
      h('button', { type: 'button', class: 'btn small', onclick: () => { parent[key].push(make()); draw(); changed(); } }, icon('plus'), t('add')));
    };
    draw();
    return box;
  }

  function photos() {
    const box = h('div', { class: 'rows-edit' });
    const organs = Object.keys(db.vocab.organ);
    const draw = () => {
      replace(box, rec.photos.map((p, i) => h('div', { class: 'row-edit photo-edit' },
        h('img', { src: p._url || thumbUrl(p), alt: '' }),
        field(t('organ'), select(p, 'organ', organs, (o) => label(db.vocab.organ[o]))),
        field(t('author'), bind(p, 'author')), field(t('license'), select(p, 'license', [...new Set([LICENSE, 'CC0 1.0', p.license])].filter(Boolean), (x) => x)), field(t('date'), bind(p, 'date', { placeholder: '2026-11-30' })),
        field(t('specimen'), bind(p, 'specimen')),
        field('px / cm', h('input', { type: 'number', step: 'any', value: p.px_per_cm ?? '', oninput: (e) => { p.px_per_cm = e.target.value === '' ? null : parseFloat(e.target.value); changed(); } }), t('pxPerCmHint')),
        field(t('caption'), area(p, 'caption')),
        iconButton('trash', t('remove'), () => { rec.photos.splice(i, 1); draw(); changed(); }))),
      // Zone de dépôt : glisser des photos (ici ou n'importe où sur la page) ou cliquer pour les choisir.
      h('label', { class: 'drop' }, h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, class: 'sr', onchange: async (e) => { await addPhotos([...e.target.files]); e.target.value = ''; } }),
        icon('upload'), h('b', {}, t('dropPhotos')), h('small', {}, t('dropOr'))),
      h('p', { class: 'hint' }, t('photoHint')));
    };
    addPhotos = async (files) => {
      const prev = rec.photos.at(-1);
      let n = 0;
      for (const file of files) {
        try {
          if (!IMAGE.test(file.type)) throw new Error(file.type);
          const bmp = await createImageBitmap(file);
          rec.photos.push({ _file: file, _url: URL.createObjectURL(file), _k: Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height)), organ: '', author: prev?.author || '', license: prev?.license || LICENSE });
          bmp.close();
          n++;
        } catch { toast(`${t('imageError')} ${file.name}`); }
      }
      if (!n) return;
      draw(); changed();
      toast(t('photosAdded', { n }));
    };
    draw();
    return box;
  }

  const months = Array.from({ length: 12 }, (_, i) => i + 1);
  const sec = (id, title, ...content) => h('details', { class: 'form-sec', open: id === 'id' || id === 'photos' }, h('summary', {}, title), content);
  const form = h('form', { class: 'contrib-form', onsubmit: (e) => e.preventDefault() },
    sec('id', t('sec.identity'),
      h('div', { class: 'form-grid' },
        field(`${t('referential')} *`, select(rec, 'referential', [...db.refs.keys()], refName)),
        local.on ? h('div', { class: 'f' }, h('span', {}, ' '), h('button', { type: 'button', class: 'btn', onclick: () => newReferential((id) => { rec.referential = id; contribute(app, ctx, editId); }) }, icon('plus'), t('newRef'))) : null),
      h('div', { class: 'form-grid' },
        field(`${t('family')} *`, bind(rec, 'family', { list: 'dl-fam' })), field(`${t('genus')} *`, bind(rec, 'genus', { list: 'dl-gen' })),
        field(`${t('epithet')} *`, bind(rec, 'species', { placeholder: 'sp. A / sp. nov. 1 / cf. guianensis' })), field(t('authority'), bind(rec, 'authority')),
        field(`${t('status')} *`, select(rec, 'status', Object.keys(db.vocab.status), (v) => label(db.vocab.status[v]))), field(t('codes'), bind(rec, '_codes'), t('commaHint'))),
      h('p', { class: 'hint' }, t('identifier'), ' : ', idField),
      list('dl-fam', Object.keys(db.taxa.orders)), list('dl-gen', [...new Set(db.species.map((sp) => sp.genus))])),
    sec('photos', t('photos')[0].toUpperCase() + t('photos').slice(1), photos()),
    sec('traits', t('sec.characters'), Object.entries(db.vocab.group).map(([g, gl]) => h('fieldset', {}, h('legend', {}, label(gl)),
      Object.entries(db.vocab.traits).filter(([, v]) => v.group === g).map(([k, v]) => h('div', { class: 'f' }, h('span', {}, label(v.label)), chips(rec.traits, k, Object.keys(v.values), (x) => label(v.values[x])))),
      h('div', { class: 'form-grid' }, Object.entries(db.vocab.measurements).filter(([, v]) => v.group === g).map(([k, v]) => h('div', { class: 'f' }, h('span', {}, label(v.label)), pair(k))))))),
    sec('texts', `${t('sec.diagnosis')} · ${t('sec.description')}`,
      h('div', { class: 'seg', role: 'group', 'aria-label': t('textLang') }, LANGS.map((l) => h('button', { type: 'button', 'aria-pressed': String(l === textLang), onclick: (e) => { textLang = l; const open = e.target.closest('details'); drawTexts(); open.querySelectorAll('.seg button').forEach((b, i) => b.setAttribute('aria-pressed', String(LANGS[i] === l))); } }, LANG_NAMES[l]))),
      h('p', { class: 'hint' }, t('textLangHint')), h('div', { class: 'texts' })),
    sec('similar', t('sec.similar'), rows('similar', [['id', t('identifier'), [db.species.filter((x) => x.id !== original?.id).map((x) => x.id), (id) => `${fullName(db.byId.get(id))}${multiRef() ? ` (${refName(db.byId.get(id).referential)})` : ''}`]], ['name', t('orName')], ['difference', t('difference'), 'area']])),
    sec('eco', t('sec.ecology'),
      h('div', { class: 'f' }, h('span', {}, t('habitat')), chips(rec.ecology, 'habitat', Object.keys(db.vocab.habitat), (x) => label(db.vocab.habitat[x]))),
      h('div', { class: 'f' }, h('span', {}, t('flowering')), chips(rec.phenology, 'flowering', months, (m) => month(m))),
      h('div', { class: 'f' }, h('span', {}, t('fruiting')), chips(rec.phenology, 'fruiting', months, (m) => month(m))),
      field(t('iucn'), select(rec.conservation, 'iucn', Object.keys(db.vocab.iucn), (x) => `${x} – ${label(db.vocab.iucn[x])}`))),
    sec('dist', t('sec.distribution'), field(t('countries'), bind(rec, '_countries', { placeholder: 'GF, SR, BR' }), t('countriesHint')),
      h('p', { class: 'notice' }, t('sensitiveHint')),
      rows('occurrences', [['lat', t('latitude'), 'number'], ['lon', t('longitude'), 'number'], ['locality', t('locality')], ['precision_m', t('precision'), 'number'], ['voucher', t('specimen')]], undefined, rec.distribution)),
    sec('names', t('sec.names'), h('h3', {}, t('vernacular')), rows('vernacular', [['name', t('name')], ['language', t('language')], ['source', t('source')]]), h('h3', {}, t('synonym')), rows('synonyms', [['name', t('name')], ['source', t('source')]])),
    sec('vouchers', t('sec.vouchers'), rows('vouchers', [['collector', t('collector')], ['number', t('number')], ['date', t('date'), 'date'], ['herbarium', t('herbarium')], ['barcode', t('barcode')], ['locality', t('locality')], ['type', t('type')], ['url', 'URL']])),
    sec('gen', t('sec.genetics'), rows('genetics', [['marker', t('marker')], ['accession', t('accession')], ['url', 'URL']])),
    sec('refs', t('sec.references'), rows('references', [['citation', t('reference')], ['doi', 'DOI'], ['url', 'URL']])),
    sec('who', t('contributors'), rows('contributors', [['name', t('name')], ['orcid', 'ORCID']])));

  function drawTexts() {
    replace(form.querySelector('.texts'), field(t('sec.diagnosis'), area(rec, 'diagnosis')), Object.entries(db.vocab.description).map(([k, l]) => field(label(l), area(rec.description, k))), field(`${t('sec.ecology')} – ${t('notes')}`, area(rec.ecology, 'notes')), field(`${t('sec.distribution')} – ${t('notes')}`, area(rec.distribution, 'notes')));
  }
  drawTexts();

  replace(app, h('div', { class: 'page contribute' },
    h('h1', {}, original ? [t('editRecord'), ' ', latin(original)] : t('contribTitle')),
    h('p', { class: 'lead' }, t(local.on ? 'contribLeadLocal' : 'contribLead')),
    installer(),
    h('div', { class: 'contrib' }, form, h('aside', { class: 'contrib-side' }, problems, steps,
      h('details', {}, h('summary', {}, 'JSON'), preview),
      h('button', { type: 'button', class: 'link', onclick: () => { draft = null; contribute(app, ctx, editId); } }, t('resetForm'))))));
  changed();

  // Des photos lâchées n'importe où sur la page sont ajoutées à la fiche (le navigateur ne quitte pas le formulaire).
  offDrop?.();
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  const over = (e) => { if (!hasFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; document.body.classList.add('dragging'); };
  const leave = (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); };
  const drop = (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    document.body.classList.remove('dragging');
    const sec = form.querySelector('.drop').closest('details');
    sec.open = true;
    addPhotos([...e.dataTransfer.files]).then(() => sec.querySelector('.drop')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  };
  window.addEventListener('dragover', over);
  window.addEventListener('dragleave', leave);
  window.addEventListener('drop', drop);
  offDrop = () => {
    window.removeEventListener('dragover', over);
    window.removeEventListener('dragleave', leave);
    window.removeEventListener('drop', drop);
    document.body.classList.remove('dragging');
    offDrop = null;
  };
  return offDrop;
}

function fresh(original) {
  const src = original ? structuredClone({ ...original, photos: original.photos.map(({ sp, key, ...p }) => p) }) : {};
  const rec = { referential: currentRef() === ALL ? db.config.defaultReferential : currentRef(), family: '', genus: '', species: '', authority: '', status: 'morphospecies', photos: [], ...src };
  for (const k of ['traits', 'measurements', 'description', 'ecology', 'phenology', 'distribution', 'conservation']) rec[k] ||= {};
  rec._codes = (src.codes || []).join(', ');
  rec._countries = (rec.distribution.countries || []).join(', ');
  return { editId: original?.id || null, rec, original };
}

// Retire les champs vides et les champs internes (préfixés par _).
function clean(v) {
  if (Array.isArray(v)) { const a = v.map(clean).filter((x) => x !== undefined); return a.length ? a : undefined; }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, x] of Object.entries(v)) { if (k.startsWith('_')) continue; const c = clean(x); if (c !== undefined) o[k] = c; }
    return Object.keys(o).length ? o : undefined;
  }
  if (typeof v === 'string') return v.trim() || undefined;
  return v == null || Number.isNaN(v) ? undefined : v;
}

function build({ rec, editId }) {
  const id = editId || slug(`${rec.referential} ${rec.genus} ${rec.species}`);
  const split = (x) => String(x || '').split(/[,;]/).map((y) => y.trim()).filter(Boolean);
  const files = [];
  const taken = new Set(rec.photos.filter((p) => !p._file && p.src).map((p) => p.src));
  const photos = rec.photos.map((p) => {
    if (!p._file) return p;
    let n = 0;
    let src;
    const tag = hash(`${p._file.name}|${p._file.size}|${p._file.lastModified}`);
    do src = `photos/${id}/${(p.organ || 'photo').replace(/_/g, '-')}-${tag}${n++ ? `-${n}` : ''}.jpg`; while (taken.has(src));
    taken.add(src);
    files.push({ path: src, file: p._file });
    return { src, ...p, px_per_cm: p.px_per_cm ? Math.round(p.px_per_cm * p._k * 100) / 100 : null };
  });
  const measurements = {};
  for (const [k, v] of Object.entries(rec.measurements)) { const a = [].concat(v).filter((x) => x != null && !Number.isNaN(x)); if (a.length) measurements[k] = a; }
  const today = new Date().toISOString().slice(0, 10);
  const head = { id, referential: rec.referential, family: rec.family, genus: rec.genus, species: rec.species, authority: rec.authority, status: rec.status, codes: split(rec._codes) };
  const demo = rec.demo;
  const out = clean({ ...head, ...rec, ...head, demo, photos, measurements,
    phenology: { ...rec.phenology, flowering: [...(rec.phenology.flowering || [])].sort((a, b) => a - b), fruiting: [...(rec.phenology.fruiting || [])].sort((a, b) => a - b) },
    distribution: { ...rec.distribution, countries: split(rec._countries).map((c) => c.toUpperCase()) },
    created: rec.created || today, updated: today }) || {};

  const errors = [];
  for (const [k, l] of [['referential', 'referential'], ['family', 'family'], ['genus', 'genus'], ['species', 'epithet'], ['status', 'status']]) if (!out[k]) errors.push(t('errRequired', { field: t(l) }));
  if (out.genus && !/^[A-Z]/.test(out.genus)) errors.push(t('errGenusCase'));
  if (!editId && out.id && db.byId.has(out.id)) errors.push(t('errDuplicate', { id: out.id }));
  const twin = db.species.find((x) => x.id !== out.id && x.referential === out.referential && x.family === out.family && x.genus === out.genus && x.species === out.species);
  if (twin) errors.push(t('errDuplicate', { id: twin.id }));
  if (photos.some((p) => !p.organ)) errors.push(t('errOrgan'));
  for (const [k, v] of Object.entries(measurements)) if (v.length === 2 && v[0] > v[1]) errors.push(t('errMinMax', { field: label(db.vocab.measurements[k].label) }));
  if ((out.distribution?.occurrences || []).some((o) => !(Math.abs(o.lat) <= 90) || !(Math.abs(o.lon) <= 180))) errors.push(t('errCoords'));
  return { out, errors, files };
}

// Réduit à 2400 px et réenregistre en JPEG : retire aussi les coordonnées GPS des métadonnées.
async function shrink(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, MAX_PX / Math.max(bmp.width, bmp.height));
  const c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  const blob = await new Promise((r) => { c.toBlob(r, 'image/jpeg', 0.88); });
  return new Uint8Array(await blob.arrayBuffer());
}
