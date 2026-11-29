const MAX_ZOOMED_TOKEN_SIZE = 128; // CSS pixels

// Presentation only: SVG coordinates and game state stay unchanged.
export class BoardCamera {
  constructor({ board, surface, tokenSize, canPan = () => true, canZoom = () => true, onPan = () => {} }) {
    Object.assign(this, { board, surface, tokenSize, canPan, canZoom, onPan });
    this.doc = board.ownerDocument; this.win = this.doc.defaultView;
    this.listeners = [];
    const listen = (target, type, fn, options) => {
      target.addEventListener(type, fn, options);
      this.listeners.push(() => target.removeEventListener(type, fn, options));
    };
    listen(surface, 'wheel', event => this.wheel(event), { passive: false });
    listen(this.doc, 'pointerdown', event => this.down(event), true);
    listen(this.win, 'pointermove', event => this.move(event), { passive: false });
    listen(this.win, 'pointerup', event => { if (event.pointerId === this.gesture?.id) this.cancel(); });
    listen(this.win, 'pointercancel', event => { if (event.pointerId === this.gesture?.id) this.cancel(); });
    listen(board, 'lostpointercapture', event => { if (event.pointerId === this.gesture?.id) this.cancel(); });
    for (const type of ['blur', 'pagehide']) listen(this.win, type, () => this.cancel());
    listen(this.win, 'resize', () => this.resize());
    if (this.win.ResizeObserver) {
      this.sizeObserver = new this.win.ResizeObserver(() => this.resize());
      this.sizeObserver.observe(board);
    }
    listen(this.doc, 'visibilitychange', () => { if (this.doc.hidden) this.cancel(); });
    listen(this.doc, 'keydown', event => { if (event.key === 'Escape') this.cancel(); }, true);
    listen(this.doc, 'click', event => {
      if (this.suppressClick && event.detail > 0) {
        this.suppressClick = false; event.preventDefault(); event.stopImmediatePropagation();
      }
    }, true);
  }
  get active() { return Boolean(this.gesture?.moved); }
  get zoomed() { return Boolean(this.base && this.view.width < this.base.width - .001); }
  setBounds(bounds) {
    if (!this.base || Object.keys(bounds).some(key => bounds[key] !== this.base[key])) {
      this.cancel(); this.base = { ...bounds }; this.view = { ...bounds };
    }
    this.paint();
  }
  paint() {
    if (!this.view) return;
    const { base, view } = this;
    view.x = Math.max(base.x, Math.min(base.x + base.width - view.width, view.x));
    view.y = Math.max(base.y, Math.min(base.y + base.height - view.height, view.y));
    this.board.setAttribute('viewBox', `${view.x} ${view.y} ${view.width} ${view.height}`);
    this.surface.classList.toggle('camera-zoomed', this.zoomed);
  }
  location(x, y, matrix = this.board.getScreenCTM()?.inverse()) {
    if (!matrix) return null;
    const point = this.board.createSVGPoint(); point.x = x; point.y = y;
    return point.matrixTransform(matrix);
  }
  maxZoom(matrix) {
    const tokenPixels = this.tokenSize * Math.hypot(matrix.a, matrix.b);
    return Math.max(1, this.base.width / this.view.width * MAX_ZOOMED_TOKEN_SIZE / tokenPixels);
  }
  resize() {
    this.cancel();
    if (!this.zoomed) return;
    const matrix = this.board.getScreenCTM();
    if (!matrix) return;
    const zoom = this.base.width / this.view.width, limit = this.maxZoom(matrix);
    if (zoom - limit < .000001) return;
    const { x, y, width, height } = this.view;
    this.zoomAt(limit, { x: x + width / 2, y: y + height / 2 });
  }
  wheel(event) {
    if (!this.base || this.gesture || !this.canZoom() || !event.deltaY) return;
    const matrix = this.board.getScreenCTM();
    if (!matrix) return;
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.surface.clientHeight : 1);
    const currentZoom = this.base.width / this.view.width;
    const zoom = Math.max(1, Math.min(this.maxZoom(matrix), currentZoom * Math.exp(-Math.max(-500, Math.min(500, delta)) * .002)));
    if (Math.abs(currentZoom - zoom) < .000001) return;
    const anchor = this.location(event.clientX, event.clientY, matrix.inverse());
    if (!anchor) return;
    event.preventDefault();
    this.zoomAt(zoom, anchor);
  }
  zoomAt(zoom, anchor) {
    const ratio = this.base.width / zoom / this.view.width;
    this.view = { x: anchor.x - (anchor.x - this.view.x) * ratio,
      y: anchor.y - (anchor.y - this.view.y) * ratio,
      width: this.base.width / zoom, height: this.base.height / zoom };
    this.paint();
  }
  frame(points) {
    if (!this.zoomed || !points.length) return;
    const { base, view } = this;
    const padding = this.tokenSize * .6;
    const left = Math.max(base.x, Math.min(...points.map(p => p.x)) - padding);
    const right = Math.min(base.x + base.width, Math.max(...points.map(p => p.x)) + padding);
    const top = Math.max(base.y, Math.min(...points.map(p => p.y)) - padding);
    const bottom = Math.min(base.y + base.height, Math.max(...points.map(p => p.y)) + padding);
    if (left >= view.x && right <= view.x + view.width && top >= view.y && bottom <= view.y + view.height) return;

    const scale = Math.max(1, (right - left) / view.width, (bottom - top) / view.height);
    const width = Math.min(base.width, view.width * scale), height = Math.min(base.height, view.height * scale);
    this.cancel();
    this.view = { x: (left + right - width) / 2, y: (top + bottom - height) / 2, width, height };
    this.paint();
  }
  down(event) {
    if (this.gesture) return;
    this.suppressClick = false;
    if (!this.zoomed || event.button !== 0 || event.pointerType !== 'mouse' || event.isPrimary === false
      || event.defaultPrevented || !this.surface.contains(event.target) || !this.canPan(event)) return;
    const matrix = this.board.getScreenCTM()?.inverse();
    const point = this.location(event.clientX, event.clientY, matrix);
    if (point) this.gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, point, matrix, view: { ...this.view }, moved: false };
  }
  move(event) {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.id) return;
    if (!gesture.moved && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
    event.preventDefault();
    if (!gesture.moved) {
      gesture.moved = true; this.suppressClick = true;
      this.surface.classList.add('camera-panning'); this.board.setPointerCapture?.(gesture.id);
      this.onPan();
    }
    const point = this.location(event.clientX, event.clientY, gesture.matrix);
    this.view = { ...gesture.view, x: gesture.view.x + gesture.point.x - point.x,
      y: gesture.view.y + gesture.point.y - point.y };
    this.paint();
  }
  cancel() {
    const gesture = this.gesture; this.gesture = null;
    this.surface.classList.remove('camera-panning');
    if (gesture && this.board.hasPointerCapture?.(gesture.id)) this.board.releasePointerCapture(gesture.id);
  }
  destroy() { this.cancel(); this.sizeObserver?.disconnect(); this.listeners.forEach(remove => remove()); }
}
