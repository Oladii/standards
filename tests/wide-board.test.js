import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, archerHasEdgeBonus, cells, createGame, move, reachable, validateState } from '../dist/engine.js';
import { alliedBonusDetails } from '../dist/board-presentation.js';
import { DEFAULT_CONFIG, PREVIOUS_CENTER_GAP_WIDE_CONFIG, PREVIOUS_WIDE_SUPPORT_CONFIG, WIDE_PLAYTEST_CONFIG, SMALL_PLAYTEST_CONFIG, PREVIOUS_SMALL_PLAYTEST_CONFIG } from '../dist/rules.js';
import { classifyPosition, prepareStartPosition } from '../dist/start-position.js';

const config = WIDE_PLAYTEST_CONFIG;
const board = cells(config);

test('small field adds a playable cell to each side of every row and keeps the compact formation', () => {
  const smallBoard = cells(SMALL_PLAYTEST_CONFIG), original = cells(PREVIOUS_SMALL_PLAYTEST_CONFIG);
  for (let r = -DEFAULT_CONFIG.size; r <= DEFAULT_CONFIG.size; r++) {
    assert.deepEqual(smallBoard.filter(cell => cell.r === r).slice(1, -1), original.filter(cell => cell.r === r));
  }
  assert.equal(original.length, 69);
  assert.equal(smallBoard.length, 91);
  const state = createGame(SMALL_PLAYTEST_CONFIG);
  assert.deepEqual(state, createGame(PREVIOUS_SMALL_PLAYTEST_CONFIG));
  assert.deepEqual(validateState(state, SMALL_PLAYTEST_CONFIG), state);
  assert.equal(classifyPosition(state, SMALL_PLAYTEST_CONFIG), 'default');
  const red = state.pieces.filter(piece => piece.team === 1);
  const row = r => red.filter(piece => piece.r === r).sort((a, b) => a.q - b.q).map(({ q, type }) => [q, type]);
  assert.deepEqual(row(2), [[-2,'shield'],[-1,'shield'],[0,'shield']]);
  assert.deepEqual(row(3), [[-3,'archer'],[-2,'archer'],[-1,'archer'],[0,'archer']]);
  assert.deepEqual(row(4), [[-3,'attackLamp'],[-2,'defenseLamp'],[-1,'horn']]);
  for (const piece of red) assert.ok(state.pieces.some(blue => blue.team === 0 && blue.type === piece.type && blue.q === -piece.q && blue.r === -piece.r));
  assert.equal(state.pieces.length, 20);

  const archer = state.pieces.find(piece => piece.team === 0 && piece.type === 'archer');
  for (const q of [-4, 4]) {
    Object.assign(archer, { q, r: 0 });
    const flank = { q: q + Math.sign(q), r: 0 };
    assert.equal(move(state, SMALL_PLAYTEST_CONFIG, archer.id, flank).state.ply, 1);
    assert.throws(() => move(state, PREVIOUS_SMALL_PLAYTEST_CONFIG, archer.id, flank));
  }
});

test('the large field adds a row at each end and preserves every existing cell', () => {
  assert.deepEqual(board.filter(cell => Math.abs(cell.r) <= 6), cells(PREVIOUS_WIDE_SUPPORT_CONFIG));
  assert.equal(board.filter(cell => cell.r === -7).length, 10);
  assert.equal(board.filter(cell => cell.r === 7).length, 10);
  assert.equal(board.filter(cell => cell.r === -6).length, 11);
  assert.equal(board.filter(cell => cell.r === 6).length, 11);
  assert.equal(board.filter(cell => cell.r === 0).length, 17);
  assert.equal(board.length, 199);
  const state = createGame(config);
  assert.deepEqual(state, createGame(PREVIOUS_WIDE_SUPPORT_CONFIG));
  assert.ok(state.pieces.every(piece => Math.abs(piece.r) < 7));
  const archer = state.pieces.find(piece => piece.team === 0 && piece.type === 'archer');
  Object.assign(archer, { q: -8, r: 6 });
  assert.equal(archerHasEdgeBonus(archer, config), false);
  assert.equal(archerHasEdgeBonus(archer, PREVIOUS_WIDE_SUPPORT_CONFIG), true);
  const lastRow = reachable(archer, state, config).find(cell => cell.q === -8 && cell.r === 7);
  assert.equal(lastRow?.archerReachedFarEdge, true);
});

test('the large armies center the flag between the archers and tighten the rear musicians', () => {
  const state = createGame(config);
  assert.equal(classifyPosition(state, config), 'default');
  assert.deepEqual(validateState(state, config), state);
  const row = (team, r) => state.pieces.filter(piece => piece.team === team && piece.r === r)
    .sort((a, b) => a.q - b.q).map(({ q, type }) => [q, type]);
  assert.deepEqual(row(1, 2), [-5, -4, -3, -2, 0, 1, 2, 3].map(q => [q, 'shield']));
  assert.deepEqual(row(1, 3), Array.from({ length: 10 }, (_, i) => [i - 6, 'shield']));
  assert.deepEqual(row(1, 4), [-6, -5, -4, -3, -2, -1, 0, 1, 2].map(q => [q, q === -2 ? 'defenseLamp' : 'archer']));
  assert.deepEqual(row(1, 5), [[-6, 'archer'], [-5, 'archer'], [-4, 'archer'], [-3, 'scoutLamp'],
    [-2, 'scoutLamp'], [-1, 'archer'], [0, 'archer'], [1, 'archer']]);
  assert.deepEqual(row(1, 6), [[-5, 'attackLamp'], [-4, 'horn'], [-2, 'horn'], [-1, 'attackLamp']]);
  for (const r of [2, 3, 4, 5, 6]) {
    assert.deepEqual(row(0, -r), row(1, r).reverse().map(([q, type]) => [q === 0 ? 0 : -q, type]));
  }
  assert.equal(state.pieces.length, 78);
  const previous = createGame(PREVIOUS_CENTER_GAP_WIDE_CONFIG);
  assert.equal(previous.pieces.length, 68);
  const frontRanks = ({ r, type }) => Math.abs(r) < 5 && type !== 'defenseLamp';
  assert.deepEqual(state.pieces.filter(frontRanks).map(({ id, ...piece }) => piece),
    previous.pieces.filter(frontRanks).map(({ id, ...piece }) => piece));
  for (const team of [0, 1]) {
    assert.equal(prepareStartPosition(state, config, team).turn, team);
  }
});

test('the outer flank is reachable and has a real movement boundary', () => {
  const state = createGame(config);
  const archer = state.pieces.find(piece => piece.team === 0 && piece.type === 'archer');
  Object.assign(archer, { q: -7, r: 0 });
  const outermost = { q: -8, r: 0 };
  const outside = { q: -9, r: 0 };
  const destinations = reachable(archer, validateState(state, config), config);
  assert.ok(destinations.some(cell => cell.q === outermost.q && cell.r === outermost.r));
  assert.ok(!destinations.some(cell => cell.q === outside.q && cell.r === outside.r));
  assert.equal(move(state, config, archer.id, outermost).state.ply, 1);
  assert.throws(() => move(state, config, archer.id, outside));
});

test('overlapping support auras each contribute once to combat, movement and the inspector', () => {
  const archer = { id: 'archer', type: 'archer', team: 0, q: 0, r: 0 };
  const allies = [
    ['scoutLamp', 4, -1], ['scoutLamp', 1, 1], ['scoutLamp', 2, -1],
    ['defenseLamp', 1, -1], ['defenseLamp', 0, -2], ['horn', 0, 1], ['horn', -2, 1],
    ['shield', -1, 0], ['shield', 1, 0], ['attackLamp', 0, -1], ['attackLamp', -1, 1]
  ].map(([type, q, r], i) => ({ id: `ally${i}`, type, q, r, team: 0 }));
  const enemy = { id: 'enemy', type: 'archer', team: 1, q: 5, r: 0 };
  const state = { pieces: [archer, ...allies, enemy], turn: 0, ply: 0, winner: null };
  const report = analyze(state, config);
  const { range, damage, fortitude, move: movement } = report.get(archer.id);
  assert.deepEqual({ range, damage, fortitude, movement }, { range: 5, damage: 3, fortitude: 6, movement: 3 });
  assert.equal(report.get(enemy.id).incoming, 3);
  const destinations = reachable(archer, state, config);
  assert.ok(destinations.some(cell => cell.q === 3 && cell.r === 0));
  assert.ok(!destinations.some(cell => cell.q === 4 && cell.r === 0));
  const details = alliedBonusDetails(archer, state, config);
  assert.deepEqual(details.map(({ source }) => source.id), ['ally1', 'ally3', 'ally5', 'ally7', 'ally8', 'ally9']);
  assert.equal(details.at(-1).bonuses.move, 1);
});
