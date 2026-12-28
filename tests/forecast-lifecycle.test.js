import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DEFAULT_CONFIG, TEAM_NAMES, LABELS } from '../dist/rules.js';
import { analyze, inspectCell, cells, key, reachable, movementArea, shieldCanRetreat, archerHasEdgeBonus } from '../dist/engine.js';
import { renderDamageArrows, inspectionDamageArrows, damageArrowMarkers } from '../dist/board-presentation.js';

const app = fs.readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
function declaration(name) {
  const start = app.indexOf(`function ${name}(`), lineEnd = app.indexOf('\n', start);
  return app.slice(start, app.slice(start, lineEnd).endsWith('}') ? lineEnd : app.indexOf('\n}', lineEnd) + 2);
}
function setup() {
  const config = structuredClone(DEFAULT_CONFIG);
  const state = { pieces: [{ id: 'mover', type: 'archer', team: 0, q: 0, r: 1 }, { id: 'enemy', type: 'archer', team: 1, q: 2, r: 1 }], turn: 1, ply: 1, winner: null };
  const cell = { dataset: { cell: '0,1' }, hasAttribute: () => true, closest: () => cell };
  const nodes = new Map();
  const node = selector => {
    if (!nodes.has(selector)) nodes.set(selector, { innerHTML: '', setAttribute() {}, contains: () => true,
      focus() { context.document.activeElement = cell; context.hoverCell({ target: cell }); } });
    return nodes.get(selector);
  };
  const context = vm.createContext({ tableRattle: null, boardDrag: null, boardCamera: null, config, state, report: analyze(state, config), selected: null, hover: null, inspection: null,
    boardFocus: '0,1', restoringBoardFocus: false, fieldView: null, movement: null, combat: null, currentDeaths: [],
    available: [], editor: false, playMode: 'local', humanTeam: 0, gamePhase: 'playing', reviewingTurn: false,
    TEAM_NAMES, LABELS, cells, key, reachable, movementArea, shieldCanRetreat, archerHasEdgeBonus, inspectCell, renderDamageArrows, inspectionDamageArrows, damageArrowMarkers, ICON_PATHS: {},
    $: node, gameAudio: { hover() {}, click() {} }, document: { activeElement: cell, querySelectorAll: () => [] },
    visibleState: () => state, battleIntro: null, roomMovePreview: null, reviewLoading: false, paintAuras() {}, paintAttackReach() {}, renderInspector() {},
    point: p => ({ x: p.q * 57, y: p.r * 49.5 }), polygon: () => '',
    boardMaterialPaths: points => ({ tilePolygons: points.map(() => '') }), boardMaterialMarkup: () => '',
    unitAppearance: () => ({}), renderTokenBody: () => '', unitBadges: () => '', renderDeathEffects: () => '', hintTrace: () => '', lastMoveTrace: () => '', movingTokenMarkup: () => '' });
  for (const name of ['inspectionContext', 'highlightSources', 'boardMarkup', 'hoverCell', 'clearHover', 'humanCanMove', 'isBotTurn', 'onCell', 'activateBoardCell', 'clearSelection']) vm.runInContext(declaration(name), context);
  return { context, layer: node('#attack-lines'), cell, node };
}

test('cursor teams follow the player in bot and online games and the turn in local games', () => {
  const { context, node } = setup();
  for (const [mode, team, turn, own] of [
    ['bot', 0, 1, 0], ['bot', 1, 0, 1], ['online', 0, 1, 0], ['online', 1, 0, 1],
    ['local', 0, 1, 1], ['local', 1, 0, 0], ['online', null, 0, null], ['editor', 0, 0, null]
  ]) {
    context.playMode = mode === 'editor' ? 'local' : mode;
    context.editor = mode === 'editor';
    context.humanTeam = team; context.roomView = { selfSeat: team }; context.state.turn = turn;
    context.boardMarkup();
    const marked = [...node('#board').innerHTML.matchAll(/class="cell (ally|enemy)\b[^"]*" data-cell="([^"]+)"/g)];
    const roles = Object.fromEntries(marked.map(([, role, cell]) => [cell, role]));
    assert.deepEqual(roles, own == null ? {} : own === 0
      ? { '0,1': 'ally', '2,1': 'enemy' } : { '0,1': 'enemy', '2,1': 'ally' });
  }
});

test('enemy shading covers occupied cells but only empty landings are labelled as possible moves', () => {
  for (const [mode, team, turn] of [['local', 1, 0], ['local', 0, 1], ['bot', 0, 0], ['online', 1, 0]]) {
    const { context, node } = setup();
    context.playMode = mode; context.humanTeam = team; context.state.turn = turn;
    context.roomView = { selfSeat: team, canMove: team === turn };
    const enemy = context.state.pieces.find(p => p.team !== (mode === 'local' ? turn : team));
    const neighbour = { ...enemy, id: 'neighbour', r: 0 };
    context.state.pieces.push(neighbour);
    context.report = analyze(context.state, context.config);
    const initial = structuredClone(context.state);
    const moves = reachable(enemy, context.state, context.config);
    assert.ok(moves.length);
    context.render = context.boardMarkup;
    context.activateBoardCell(enemy.q, enemy.r);
    const html = node('#board').innerHTML;
    const marked = [...html.matchAll(/class="cell enemy-reachable" data-cell="([^"]+)"/g)].map(match => match[1]);
    assert.deepEqual(marked.sort(), moves.map(c => key(c.q, c.r)).sort());
    const occupied = [...html.matchAll(/class="cell (?:ally|enemy) enemy-range[^"]*" data-cell="([^"]+)"/g)].map(match => match[1]);
    assert.ok(occupied.includes(key(neighbour.q, neighbour.r)));
    const area = movementArea(enemy, context.state, context.config);
    assert.deepEqual([...marked, ...occupied].sort(), area.map(c => key(c.q, c.r)).sort());
    assert.equal(html.match(/возможный ход соперника/g).length, moves.length);
    assert.doesNotMatch(html, /class="cell reachable"/);
    assert.equal(context.available.length, 0);
    const [to] = moves;
    context.hoverCell({ target: { closest: () => ({ dataset: { cell: key(to.q, to.r) } }) } });
    assert.equal(context.inspection.isPreview, false);
    context.activateBoardCell(to.q, to.r);
    assert.equal(context.selected, null);
    assert.doesNotMatch(node('#board').innerHTML, /enemy-reachable|enemy-range/);
    assert.deepEqual(context.state, initial);
  }
});

test('a mobile tap switches from ally to enemy and cannot queue an enemy destination', () => {
  const { context, node } = setup();
  const mobile = fs.readFileSync(new URL('../docs/mobile.html', import.meta.url), 'utf8');
  vm.runInContext(mobile.slice(mobile.indexOf('function mobileTap('), mobile.indexOf('const mobileFlag =')), context);
  context.playMode = 'bot'; context.humanTeam = context.state.turn;
  const [enemy, ally] = context.state.pieces;
  context.hint = null; context.mobileTarget = null;
  context.render = () => {
    context.available = context.selected === ally.id ? reachable(ally, context.state, context.config) : [];
    context.boardMarkup();
  };
  context.mobileTap(ally.q, ally.r);
  assert.match(node('#board').innerHTML, /class="cell reachable"/);
  context.mobileTap(enemy.q, enemy.r);
  assert.equal(context.selected, enemy.id);
  assert.match(node('#board').innerHTML, /class="cell enemy-reachable"/);
  assert.doesNotMatch(node('#board').innerHTML, /class="cell reachable"/);
  const [to] = reachable(enemy, context.state, context.config);
  context.mobileTap(to.q, to.r);
  assert.equal(context.mobileTarget, null);
  assert.equal(context.selected, null);
});

test('restoring board focus after a turn clears forecast arrows without reopening inspection', () => {
  const { context, layer } = setup();
  context.hoverCell({ target: context.document.activeElement });
  assert.match(layer.innerHTML, /class="attack-ray"/);
  // render() clears the old inspection before replacing the board's cells.
  context.hover = null; context.inspection = null;
  context.boardMarkup(); context.highlightSources();
  assert.equal(context.inspection, null);
  assert.equal(layer.innerHTML, '');
  assert.equal(context.document.activeElement.dataset.cell, '0,1');
  assert.equal(context.restoringBoardFocus, false);
});

test('intentional focus and pointer inspection still show arrows after the turn', () => {
  for (const type of ['focusin', 'pointermove']) {
    const { context, layer, cell } = setup();
    context.boardMarkup(); context.highlightSources();
    context.hoverCell({ type, target: cell });
    assert.match(layer.innerHTML, /class="attack-ray"/);
    context.clearHover();
    assert.equal(layer.innerHTML, '');
  }
});
test('clearing visual inspection on focusout does not reset the audio pointer cell', () => {
  const {context,cell}=setup(),audioEvents=[];
  context.gameAudio.hover=key=>audioEvents.push(key);
  context.hoverCell({type:'pointermove',target:cell});
  context.clearHover(); // Focus can leave the old SVG node during selection/render.
  context.boardMarkup();
  context.hoverCell({type:'pointermove',target:cell});
  assert.deepEqual(audioEvents,['board:0,1','board:0,1']);
  assert.ok(!audioEvents.includes(null),'only a physical pointer leave may reset the audio cell');
});

test('the focus restoration guard is released if the browser rejects focus', () => {
  const { context, node } = setup();
  node('#board [tabindex="0"]').focus = () => { throw new Error('focus interrupted'); };
  assert.throws(() => context.boardMarkup(), /focus interrupted/);
  assert.equal(context.restoringBoardFocus, false);
});

test('forecast highlights the destination and clearing it restores the selected origin', () => {
  const { context } = setup();
  context.state.turn = 0;
  context.selected = 'mover';
  const origin = { dataset: { cell: '0,1' }, classes: new Set(['selected']) };
  const destination = { dataset: { cell: '0,0' }, classes: new Set() };
  for (const cell of [origin, destination]) cell.classList = {
    toggle(name, active) { active ? cell.classes.add(name) : cell.classes.delete(name); }
  };
  context.document.querySelectorAll = selector => selector.endsWith('[data-cell]') ? [origin, destination] : [];
  context.inspection = inspectCell(context.state, context.config, { q: 0, r: 0 }, 'mover', context.report);
  assert.equal(context.inspection.isPreview, true);
  context.highlightSources();
  assert.equal(origin.classes.has('selected'), false);
  assert.equal(destination.classes.has('selected'), true);
  assert.equal(origin.classes.has('move-destination'), false);
  assert.equal(destination.classes.has('move-destination'), true);
  context.clearHover();
  assert.equal(origin.classes.has('selected'), true);
  assert.equal(destination.classes.has('selected'), false);
  assert.equal(destination.classes.has('move-destination'), false);
  assert.deepEqual([context.state.pieces[0].q, context.state.pieces[0].r], [0, 1]);
});

test('opponent turns and opponent animations do not highlight selected or moving cells', () => {
  for (const mode of ['bot', 'online']) {
    const { context, node } = setup();
    context.playMode = mode; context.humanTeam = 0; context.roomView = { selfSeat: 0 };
    context.selected = 'mover'; context.state.turn = 1;
    context.boardMarkup();
    assert.doesNotMatch(node('#board').innerHTML, /class="cell[^\"]*\b(selected|move-destination|movement-range)\b/);
    const cell = { dataset: { cell: '0,1' }, classes: new Set(['selected']) };
    cell.classList = { toggle(name, active) { active ? cell.classes.add(name) : cell.classes.delete(name); } };
    context.document.querySelectorAll = selector => selector.endsWith('[data-cell]') ? [cell] : [];
    context.highlightSources();
    assert.equal(cell.classes.has('selected'), false);
    context.movement = { piece: context.state.pieces[1], action: { to: { q: 2, r: 0 } } };
    context.boardMarkup();
    assert.doesNotMatch(node('#board').innerHTML, /class="cell[^\"]*\b(selected|move-destination|movement-range)\b/);
    assert.doesNotMatch(node('#board').innerHTML, /data-piece-id="enemy"/);
    assert.match(node('#board').innerHTML, /data-piece-id="mover"/);
    // After committing our own move the state turn has already changed, but
    // its animation still belongs to our piece.
    context.movement.piece = context.state.pieces[0];
    context.boardMarkup();
    assert.match(node('#board').innerHTML, /class="cell[^\"]*\bmove-destination\b/);
    assert.doesNotMatch(node('#board').innerHTML, /data-piece-id="mover"/);
    assert.match(node('#board').innerHTML, /data-piece-id="enemy"/);
  }
});
