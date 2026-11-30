// Visionneuse (OpenSeadragon) : zoom profond, rotation, mesure, échelle, synchronisation.
import { h, icon, iconButton, replace, s, storage, toast } from './util.js';
import { mlText, num, t } from './i18n.js';
import { organLabel, scaleOf, setScale, tileSource } from './store.js';
import { latin, selectButton } from './parts.js';
import { commentPanel, commentsOf, hasPin, onComments } from './comments.js';

const NICE_MM = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000];
export const fmtMm = (mm) => (mm >= 10 ? `${num(Math.round(mm) / 10)} cm` : `${num(Math.round(mm * 100) / 100)} mm`);

export class Pane {
  constructor(el, photo, { onChange, onMeasure } = {}) {
    Object.assign(this, { el, photo, onMeasure, measures: [], measuring: false, pins: [], picker: null, gray: false, ready: false, last: null });
    this.adjust = { brightness: 100, contrast: 100 };
    this.viewer = window.OpenSeadragon({
      element: el, tileSources: tileSource(photo), drawer: 'canvas', showNavigationControl: false, showNavigator: false,
      visibilityRatio: 0.05, constrainDuringPan: false, minZoomImageRatio: 0.2, maxZoomPixelRatio: 8, animationTime: 0.45,
      preserveImageSizeOnResize: false, autoResize: true, keyboardNavEnabled: false, crossOriginPolicy: false,
      gestureSettingsMouse: { clickToZoom: false, dblClickToZoom: true, flickEnabled: false },
      gestureSettingsTouch: { pinchRotate: false, flickEnabled: false },
    });
    this.svg = s('svg', { class: 'measure-layer' });
    this.viewer.canvas.append(this.svg);
    this.viewer.addHandler('open', () => { this.ready = true; this.last = this.state(); this.draw(); onChange?.(this, 'open'); });
    this.viewer.addHandler('open-failed', () => { el.append(h('p', { class: 'pane-error' }, t('imageError'))); });
    this.viewer.addHandler('viewport-change', () => { if (this.ready) { onChange?.(this, 'move'); this.draw(); } });
    this.viewer.addHandler('resize', () => requestAnimationFrame(() => this.draw()));
    this.bindMeasure();
  }

  get vp() { return this.viewer.viewport; }
  get flipped() { return this.vp.getFlip(); }
  get size() { return { w: this.viewer.container.clientWidth, h: this.viewer.container.clientHeight }; }
  get imageZoom() { return this.vp.viewportToImageZoom(this.vp.getZoom(true)); }
  state() { const c = this.vp.getCenter(true); return { x: c.x, y: c.y, z: this.vp.getZoom(true) }; }
  jump(x, y, z) { this.vp.zoomTo(z, null, true); this.vp.panTo(new window.OpenSeadragon.Point(x, y), true); this.last = { x, y, z }; }
  home() { this.vp.goHome(true); this.last = this.state(); this.draw(); }
  rotate(d) { this.vp.setRotation((this.vp.getRotation() + d + 360) % 360, true); this.draw(); }
  flip() { this.vp.toggleFlip(); requestAnimationFrame(() => this.draw()); }
  setGray(on) { this.gray = on; this.applyFilter(); }
  applyFilter() {
    const { brightness, contrast } = this.adjust;
    this.viewer.drawer.canvas.style.filter = brightness === 100 && contrast === 100 && !this.gray ? '' : `brightness(${brightness}%) contrast(${contrast}%) grayscale(${this.gray ? 1 : 0})`;
  }
  zoomBy(k) { this.vp.zoomBy(k); this.vp.applyConstraints(); }

  // Écran -> image et image -> écran, rotation et miroir compris.
  toImage(ev) {
    const b = this.viewer.container.getBoundingClientRect();
    const x = ev.clientX - b.left;
    return this.vp.viewerElementToImageCoordinates(new window.OpenSeadragon.Point(this.flipped ? b.width - x : x, ev.clientY - b.top));
  }
  toScreen(p) {
    const q = this.vp.imageToViewerElementCoordinates(p);
    return this.flipped ? { x: this.size.w - q.x, y: q.y } : q;
  }

  setMeasuring(on) { this.measuring = on; this.svg.classList.toggle('active', on); }
  clearMeasures() { this.measures = []; this.draw(); this.onMeasure?.(this); }
  lengthPx(m) { return Math.hypot(m.a.x - m.b.x, m.a.y - m.b.y); }
  lengthText(m) { const k = scaleOf(this.photo); return k ? fmtMm((this.lengthPx(m) / k) * 10) : `${num(Math.round(this.lengthPx(m)))} px`; }

  // Repères des commentaires : coordonnées relatives à l'image (0 à 1).
  get imageSize() { return this.viewer.world.getItemAt(0).getContentSize(); }
  pickPoint(done) { this.picker = done; this.svg.classList.add('active'); }
  stopPicking() { this.picker = null; this.svg.classList.toggle('active', this.measuring); }
  focusPin(c) {
    if (!this.ready || !hasPin(c)) return;
    const { x, y } = this.imageSize;
    this.vp.panTo(this.vp.imageToViewportCoordinates(c.x * x, c.y * y));
    if (this.vp.getZoom() < this.vp.getHomeZoom() * 2) this.vp.zoomTo(this.vp.getHomeZoom() * 2);
    this.hotPin = c.id;
    this.draw();
  }

  bindMeasure() {
    let cur = null;
    this.svg.addEventListener('pointerdown', (e) => {
      if (this.picker && !e.button) {
        e.preventDefault(); e.stopPropagation();
        const p = this.toImage(e);
        const size = this.imageSize;
        const x = p.x / size.x;
        const y = p.y / size.y;
        if (x < 0 || x > 1 || y < 0 || y > 1) return;
        const done = this.picker;
        this.stopPicking();
        done({ x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4 });
        return;
      }
      if (!this.measuring || e.button) return;
      e.preventDefault(); e.stopPropagation();
      this.svg.setPointerCapture(e.pointerId);
      const p = this.toImage(e);
      cur = { a: p, b: p };
      this.measures.push(cur);
    });
    this.svg.addEventListener('pointermove', (e) => { if (cur) { e.stopPropagation(); cur.b = this.toImage(e); this.draw(); } });
    const end = (e) => {
      if (!cur) return;
      e.stopPropagation();
      if (this.lengthPx(cur) * this.imageZoom < 6) this.measures.pop();
      cur = null;
      this.draw();
      this.onMeasure?.(this);
    };
    this.svg.addEventListener('pointerup', end);
    this.svg.addEventListener('pointercancel', end);
  }

  draw() {
    if (!this.ready || !this.viewer?.viewport) return;
    const { w, h: H } = this.size;
    const items = this.measures.map((m) => {
      const a = this.toScreen(m.a);
      const b = this.toScreen(m.b);
      return s('g', { class: 'measure' }, s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'halo' }), s('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }),
        [a, b].map((p) => s('circle', { cx: p.x, cy: p.y, r: 4 })), s('text', { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 9, 'text-anchor': 'middle' }, this.lengthText(m)));
    });
    if (this.pins.length) {
      const size = this.imageSize;
      for (const pin of this.pins) {
        const q = this.toScreen(new window.OpenSeadragon.Point(pin.x * size.x, pin.y * size.y));
        const cls = ['pin', pin.fresh && 'fresh', pin.c && pin.c.id === this.hotPin && 'hot'];
        items.push(s('g', { class: cls, transform: `translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})`,
          onpointerdown: (e) => { if (!pin.c) return; e.stopPropagation(); this.hotPin = pin.c.id; this.onPin?.(pin.c); setTimeout(() => this.draw()); } },
        s('path', { d: 'M0 0C-3 -7 -11 -10 -11 -20a11 11 0 0 1 22 0C11 -10 3 -7 0 0z' }), s('text', { y: -15, 'text-anchor': 'middle' }, pin.n), pin.c ? s('title', {}, `${pin.c.author} : ${pin.c.text.slice(0, 160)}`) : null));
      }
    }
    const k = scaleOf(this.photo);
    if (k) {
      const pxMm = (this.imageZoom * k) / 10;
      const mm = NICE_MM.filter((x) => x * pxMm <= Math.min(150, w * 0.4)).at(-1);
      if (mm) {
        const len = mm * pxMm;
        const y = H - 16;
        const x = this.barLeft ? 16 : w - len - 16;
        items.push(s('g', { class: 'scalebar' }, s('rect', { x: x - 8, y: y - 22, width: len + 16, height: 32, rx: 4 }), s('path', { d: `M${x} ${y - 4}v7h${len}v-7` }), s('text', { x: x + len / 2, y: y - 4, 'text-anchor': 'middle' }, fmtMm(mm))));
      }
    }
    replace(this.svg, items);
  }

  destroy() { this.viewer.destroy(); this.el.replaceChildren(); this.ready = false; }
}

// Synchronise des vues de même taille : un déplacement ou un zoom du volet actif est
// reporté aux autres relativement à leur position, ce qui conserve un décalage voulu.
export class SyncGroup {
  constructor() { this.panes = []; this.locked = true; this.leader = null; }
  add(pane) {
    this.panes.push(pane);
    for (const ev of ['pointerenter', 'pointerdown', 'wheel']) pane.el.addEventListener(ev, () => { if (!this.held) this.leader = pane; }, { capture: true, passive: true });
    pane.el.addEventListener('pointerdown', () => { this.held = true; }, true);
    const free = () => { this.held = false; };
    window.addEventListener('pointerup', free, true);
    window.addEventListener('pointercancel', free, true);
    this.off = [...(this.off || []), () => { window.removeEventListener('pointerup', free, true); window.removeEventListener('pointercancel', free, true); }];
  }
  remove(pane) { this.panes = this.panes.filter((p) => p !== pane); if (this.leader === pane) this.leader = null; }
  onChange = (pane) => {
    const cur = pane.state();
    const prev = pane.last;
    pane.last = cur;
    if (!this.locked || this.leader !== pane || !prev) return;
    const k = cur.z / prev.z;
    const d = toScreenVec(pane, { x: cur.x - prev.x, y: cur.y - prev.y });
    if (Math.abs(k - 1) < 1e-9 && Math.hypot(d.x, d.y) < 1e-9) return;
    for (const o of this.panes) {
      if (o === pane || !o.ready || !o.last) continue;
      const v = fromScreenVec(o, { x: (d.x * prev.z) / o.last.z, y: (d.y * prev.z) / o.last.z });
      o.jump(o.last.x + v.x, o.last.y + v.y, o.last.z * k);
    }
  };
  all(fn) { for (const p of this.panes) if (p.ready) { fn(p); p.last = p.state(); p.draw(); } }
  home(full) { this.leader = null; this.all((p) => { if (full) { p.vp.setRotation(0, true); p.vp.setFlip(false); } p.home(); }); }
  sameScale() {
    this.leader = null;
    const known = this.panes.filter((p) => p.ready && scaleOf(p.photo));
    if (!known.length) return 0;
    known.forEach((p) => p.home());
    const target = Math.min(...known.map((p) => p.imageZoom * scaleOf(p.photo)));
    for (const p of known) { p.vp.zoomTo(p.vp.imageToViewportZoom(target / scaleOf(p.photo)), null, true); p.last = p.state(); p.draw(); }
    return known.length;
  }
  destroy() { (this.off || []).forEach((f) => f()); this.panes.forEach((p) => p.destroy()); this.panes = []; }
}
const rot = (v, deg) => { const a = (deg * Math.PI) / 180; return { x: v.x * Math.cos(a) - v.y * Math.sin(a), y: v.x * Math.sin(a) + v.y * Math.cos(a) }; };
const toScreenVec = (p, v) => { const r = rot(v, p.vp.getRotation()); return p.flipped ? { x: -r.x, y: r.y } : r; };
const fromScreenVec = (p, v) => rot(p.flipped ? { x: -v.x, y: v.y } : v, -p.vp.getRotation());

// Boutons d'un volet : rotation, miroir, gris, mesure.
export function paneTools(pane, { measure = true } = {}) {
  const gray = iconButton('gray', t('grayscale'), () => { pane.setGray(!pane.gray); gray.setAttribute('aria-pressed', String(pane.gray)); }, { 'aria-pressed': 'false' });
  const ruler = iconButton('ruler', t('measure'), () => { pane.setMeasuring(!pane.measuring); ruler.setAttribute('aria-pressed', String(pane.measuring)); if (pane.measuring) toast(t('measureHint')); }, { 'aria-pressed': 'false' });
  return [iconButton('rotate', t('rotate'), () => pane.rotate(90)), iconButton('flip', t('flip'), () => pane.flip()), gray, measure ? ruler : null];
}

// Étalonnage : la dernière mesure tracée correspond à une longueur réelle connue.
export function calibration(pane, onDone) {
  const box = h('form', { class: 'calib', hidden: true });
  const update = () => {
    const m = pane.measures.at(-1);
    box.hidden = !m;
    if (!m) return;
    const input = h('input', { type: 'number', min: 0, step: 'any', 'aria-label': t('realLength'), placeholder: '10' });
    box.onsubmit = (e) => {
      e.preventDefault();
      const cm = parseFloat(input.value);
      if (!(cm > 0)) return;
      setScale(pane.photo, pane.lengthPx(pane.measures.at(-1)) / cm);
      pane.draw(); update(); onDone?.();
      toast(t('calibrated'));
    };
    replace(box, h('b', {}, pane.lengthText(m)), h('label', {}, t('calibrate'), ' ', input, ' cm'), h('button', { type: 'submit', class: 'btn small' }, 'OK'), iconButton('trash', t('clearMeasures'), () => pane.clearMeasures()));
  };
  pane.onMeasure = update;
  return box;
}

export function lightbox(photos, start, { comments } = {}) {
  const dlg = h('dialog', { class: 'lightbox', 'aria-label': t('viewer') });
  let i = Math.max(0, photos.indexOf(start));
  let pane = null;
  let panel = null;
  let open = comments ?? (window.innerWidth > 860 && storage.get('lbComments', true));
  const show = (d) => {
    i = (i + d + photos.length) % photos.length;
    const p = photos[i];
    panel?.dispose();
    pane?.destroy();
    const stage = h('div', { class: 'lb-stage' });
    const bar = h('div', { class: 'lb-tools' });
    const foot = h('div', { class: 'lb-foot' });
    replace(dlg, h('div', { class: 'lb-head' }, h('div', {}, latin(p.sp), h('span', {}, organLabel(p.organ))), bar), h('div', { class: 'lb-body' }, stage), foot);
    pane = new Pane(stage, p);
    panel = commentPanel(pane);
    panel.hidden = !open;
    dlg.querySelector('.lb-body').append(panel);
    const toggle = h('button', { type: 'button', class: 'btn lb-comments-btn', 'aria-pressed': String(open), onclick: () => { open = !open; storage.set('lbComments', open); panel.hidden = !open; toggle.setAttribute('aria-pressed', String(open)); } }, icon('comment'), t('sec.comments'), h('span', { class: 'count' }));
    const count = () => replace(toggle.lastChild, commentsOf(p).length || null);
    count();
    const offCount = onComments(count);
    const disposePanel = panel.dispose;
    panel.dispose = () => { offCount(); disposePanel(); };
    replace(bar, toggle, h('i', { class: 'sep' }), photos.length > 1 ? [iconButton('left', t('previous'), () => show(-1)), h('span', { class: 'count' }, `${i + 1} / ${photos.length}`), iconButton('right', t('next'), () => show(1)), h('i', { class: 'sep' })] : null,
      paneTools(pane), iconButton('home', t('resetView'), () => pane.home()), h('i', { class: 'sep' }), iconButton('close', t('close'), () => dlg.close()));
    replace(foot, h('span', {}, [mlText(p.caption), p.author, p.license, p.specimen].filter(Boolean).join(' · ')), calibration(pane), selectButton(p, true));
  };
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pane?.picker) { e.preventDefault(); pane.stopPicking(); return; }
    if (e.target.matches('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') show(-1);
    else if (e.key === 'ArrowRight') show(1);
  });
  dlg.addEventListener('close', () => { panel?.dispose(); pane?.destroy(); dlg.remove(); });
  document.body.append(dlg);
  dlg.showModal();
  show(0);
  return dlg;
}


