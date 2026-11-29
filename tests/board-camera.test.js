import test from 'node:test';
import assert from 'node:assert/strict';
import { BoardCamera } from '../dist/board-camera.js';

function setup({ frameWidth = 2000 } = {}) {
  const emitter = () => ({ handlers: new Map(),
    addEventListener(type, fn) { this.handlers.set(type, [...this.handlers.get(type) || [], fn]); },
    removeEventListener(type, fn) { this.handlers.set(type, this.handlers.get(type).filter(value => value !== fn)); },
    emit(type, values = {}) {
      const event = { type, button: 0, isPrimary: true, pointerId: 1, pointerType: 'mouse', clientX: 500, clientY: 400, deltaY: -350, deltaMode: 0, detail: 1,
        preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; }, ...values };
      for (const fn of this.handlers.get(type) || []) { fn(event); if (event.stopped) break; }
      return event;
    } });
  const node = () => { const classes = new Set(); return { ...emitter(), classes, classList: {
    add: value => classes.add(value), remove: value => classes.delete(value),
    toggle(value, yes) { yes ? classes.add(value) : classes.delete(value); }
  } }; };
  const win = emitter(), doc = emitter(), surface = node(), board = node(), empty = {}, piece = {};
  let view = { x: 0, y: 0, width: 1000, height: 800 }, captured = false, blocked = false, pans = 0;
  doc.defaultView = win; board.ownerDocument = doc; surface.clientHeight = 800;
  surface.contains = target => [empty, piece, board].includes(target);
  board.setAttribute = (name, value) => {
    assert.equal(name, 'viewBox'); const [x, y, width, height] = value.split(' ').map(Number); view = { x, y, width, height };
  };
  // The viewport keeps the SVG aspect ratio and a 100px left and 80px top offset.
  board.getScreenCTM = () => {
    const scale = frameWidth / view.width, current = { ...view, scale };
    return { a: scale, b: 0, inverse: () => current };
  };
  board.createSVGPoint = () => ({ matrixTransform(matrix) {
    return { x: matrix.x + (this.x - 100) / matrix.scale, y: matrix.y + (this.y - 80) / matrix.scale };
  } });
  board.setPointerCapture = () => { captured = true; }; board.hasPointerCapture = () => captured;
  board.releasePointerCapture = () => { captured = false; };
  const tokenSize = 16;
  const camera = new BoardCamera({ board, surface, tokenSize, canZoom: () => !blocked, canPan: event => !blocked && event.target !== piece, onPan: () => pans++ });
  const bounds = { x: 0, y: 0, width: 1000, height: 800 }; camera.setBounds(bounds);
  return { camera, bounds, board, doc, win, surface, empty, piece, view: () => view, captured: () => captured, pans: () => pans,
    tokenPixels: () => tokenSize * board.getScreenCTM().a,
    resize: width => { frameWidth = width; win.emit('resize'); },
    block: () => { blocked = true; }, wheel: values => surface.emit('wheel', values),
    down: values => doc.emit('pointerdown', { target: empty, ...values }),
    move: values => win.emit('pointermove', { clientX: 700, ...values }),
    up: values => win.emit('pointerup', values) };
}
const near = (a, b) => assert.ok(Math.abs(a - b) < .00001, `${a} != ${b}`);

test('wheel anchors to the cursor, preserves aspect and stops at 128 screen pixels per token', () => {
  const ui = setup(); assert.equal(ui.wheel().defaultPrevented, true);
  let view = ui.view(); near(view.x + .2 * view.width, 200); near(view.y + .2 * view.height, 160);
  near(view.width / view.height, 1.25); assert.ok(ui.camera.zoomed);
  for (let i = 0; i < 20; i++) ui.wheel();
  near(ui.tokenPixels(), 128);
  assert.equal(ui.wheel().defaultPrevented, undefined);
  for (let i = 0; i < 20; i++) ui.wheel({ deltaY: 500 });
  assert.deepEqual(ui.view(), ui.bounds); assert.equal(ui.camera.zoomed, false);
});
test('different fit scales reach the same token size and resize respects the cap', () => {
  for (const frameWidth of [1200, 2000, 3000]) {
    const ui = setup({ frameWidth });
    for (let i = 0; i < 10; i++) ui.wheel();
    near(ui.tokenPixels(), 128);
  }
  const ui = setup();
  for (let i = 0; i < 4; i++) ui.wheel();
  ui.resize(3000); near(ui.tokenPixels(), 128);
  ui.resize(9000);
  assert.deepEqual(ui.view(), ui.bounds);
  assert.equal(ui.wheel().defaultPrevented, undefined);
});
test('wheel line/page units work and unavailable gestures leave browser input untouched', () => {
  for (const deltaMode of [0, 1, 2]) { const ui = setup(); ui.wheel({ deltaMode }); assert.ok(ui.camera.zoomed); }
  const ui = setup(); ui.block(); assert.equal(ui.wheel().defaultPrevented, undefined); assert.deepEqual(ui.view(), ui.bounds);
});
test('renders retain zoom; changing board bounds fits the new board', () => {
  const ui = setup(); ui.wheel(); const view = { ...ui.view() };
  ui.camera.setBounds({ ...ui.bounds }); assert.deepEqual(ui.view(), view);
  const wide = { x: -100, y: -80, width: 1200, height: 960 };
  ui.camera.setBounds(wide); assert.deepEqual(ui.view(), wide); assert.equal(ui.camera.zoomed, false);
});
test('framing pans at the current zoom only when a target is outside the view', () => {
  const ui = setup();
  ui.camera.frame([{ x: 970, y: 740 }]);
  assert.deepEqual(ui.view(), ui.bounds);
  for (let i = 0; i < 4; i++) ui.wheel();
  const before = ui.view();
  ui.camera.frame([{ x: before.x + before.width / 2, y: before.y + before.height / 2 }]);
  assert.deepEqual(ui.view(), before);
  ui.camera.frame([{ x: 940, y: 730 }, { x: 975, y: 765 }]);
  const view = ui.view();
  near(view.width, before.width);
  near(view.height, before.height);
  near(view.x + view.width, ui.bounds.width);
  near(view.y + view.height, ui.bounds.height);
});
test('framing a wide route or a group of deaths zooms out just enough to fit', () => {
  const ui = setup();
  for (let i = 0; i < 4; i++) ui.wheel();
  ui.camera.frame([{ x: 400, y: 200 }, { x: 500, y: 400 }, { x: 600, y: 600 }]);
  const view = ui.view();
  near(view.y, 190.4);
  near(view.height, 419.2);
  near(view.width / view.height, ui.bounds.width / ui.bounds.height);
  ui.camera.frame([{ x: 12, y: 8 }, { x: 990, y: 792 }]);
  for (const key of Object.keys(ui.bounds)) near(ui.view()[key], ui.bounds[key]);
  assert.equal(ui.camera.zoomed, false);
});
test('panning uses captured screen coordinates, keeps field in bounds and consumes only the drag click', () => {
  const ui = setup(); ui.wheel(); const before = { ...ui.view() }; ui.down();
  ui.move({ clientX: 503 }); assert.equal(ui.camera.active, false);
  ui.move({ clientX: 550 }); assert.equal(ui.camera.active, true); assert.ok(ui.captured()); assert.equal(ui.pans(), 1);
  near(ui.view().x, before.x - 50 * before.width / 2000);
  ui.move({ clientX: 99999, clientY: 99999 }); assert.equal(ui.view().x, 0); assert.equal(ui.view().y, 0);
  ui.move({ clientX: -99999, clientY: -99999 }); near(ui.view().x + ui.view().width, 1000); near(ui.view().y + ui.view().height, 800);
  ui.up(); assert.equal(ui.camera.active, false); assert.equal(ui.captured(), false);
  assert.equal(ui.doc.emit('click', { detail: 0 }).defaultPrevented, undefined);
  assert.equal(ui.doc.emit('click').defaultPrevented, true); assert.equal(ui.doc.emit('click').defaultPrevented, undefined);
});
test('clicks, own piece drags, touch, outside input and unzoomed drags remain available to the game', () => {
  for (const values of [null, { target: 'outside' }, { pointerType: 'touch' }, { target: 'piece' }, { button: 2 }, { isPrimary: false }]) {
    const ui = setup(); if (values) ui.wheel();
    ui.down({ ...values, target: values?.target === 'piece' ? ui.piece : values?.target === 'outside' ? {} : ui.empty });
    ui.move(); ui.up(); assert.equal(ui.pans(), 0); assert.equal(ui.doc.emit('click').defaultPrevented, undefined);
  }
  const ui = setup(); ui.wheel(); ui.down(); ui.move({ clientX: 503 }); ui.up(); assert.equal(ui.doc.emit('click').defaultPrevented, undefined);
});
test('second pointer and wheel cannot hijack a pan; new press clears a cancelled click', () => {
  const ui = setup(); ui.wheel(); ui.down(); ui.move(); const view = { ...ui.view() };
  ui.down({ pointerId: 2 }); ui.move({ pointerId: 2, clientX: 900 }); ui.up({ pointerId: 2 });
  assert.equal(ui.wheel().defaultPrevented, undefined); assert.deepEqual(ui.view(), view); assert.equal(ui.camera.active, true);
  ui.camera.cancel(); ui.down(); ui.up(); assert.equal(ui.doc.emit('click').defaultPrevented, undefined);
});
for (const interruption of ['pointercancel', 'lostpointercapture', 'blur', 'resize', 'pagehide', 'visibilitychange', 'Escape']) {
  test(`${interruption} releases capture and allows the next pan`, () => {
    const ui = setup(); ui.wheel(); ui.down(); ui.move();
    if (interruption === 'Escape') ui.doc.emit('keydown', { key: 'Escape' });
    else if (interruption === 'visibilitychange') { ui.doc.hidden = true; ui.doc.emit(interruption); }
    else (interruption === 'lostpointercapture' ? ui.board : ui.win).emit(interruption);
    assert.equal(ui.camera.active, false); assert.equal(ui.captured(), false);
    ui.down(); ui.move(); assert.equal(ui.camera.active, true);
  });
}
test('destroy removes input listeners', () => {
  const ui = setup(); ui.camera.destroy(); ui.wheel(); ui.down(); ui.move(); assert.deepEqual(ui.view(), ui.bounds);
});
