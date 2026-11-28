import test from 'node:test';
import assert from 'node:assert/strict';
import { analyze, cells, createGame, move, reachable, validateState } from '../dist/engine.js';
import { alliedBonusDetails } from '../dist/board-presentation.js';
import { DEFAULT_CONFIG, WIDE_PLAYTEST_CONFIG, SMALL_PLAYTEST_CONFIG } from '../dist/rules.js';
import { classifyPosition, prepareStartPosition } from '../dist/start-position.js';

const config = WIDE_PLAYTEST_CONFIG;
const board = cells(config);
const standard = createGame(DEFAULT_CONFIG);

test('small field trims both sides and deploys the compact formation on the same front rows', () => {
  const smallBoard = cells(SMALL_PLAYTEST_CONFIG), original = cells(DEFAULT_CONFIG);
  for (let r = -DEFAULT_CONFIG.size; r <= DEFAULT_CONFIG.size; r++) {
    assert.deepEqual(smallBoard.filter(cell => cell.r === r), original.filter(cell => cell.r === r).slice(1, -1));
  }
  assert.equal(smallBoard.length, 69);
  const state = createGame(SMALL_PLAYTEST_CONFIG);
  assert.deepEqual(validateState(state, SMALL_PLAYTEST_CONFIG), state);
  const red = state.pieces.filter(piece => piece.team === 1);
  const row = r => red.filter(piece => piece.r === r).sort((a, b) => a.q - b.q).map(({ q, type }) => [q, type]);
  assert.deepEqual(row(2), [[-2,'shield'],[-1,'shield'],[0,'shield']]);
  assert.deepEqual(row(3), [[-3,'archer'],[-2,'archer'],[-1,'archer'],[0,'archer']]);
  assert.deepEqual(row(4), [[-3,'attackLamp'],[-2,'defenseLamp'],[-1,'horn']]);
  for (const piece of red) assert.ok(state.pieces.some(blue => blue.team === 0 && blue.type === piece.type && blue.q === -piece.q && blue.r === -piece.r));
  assert.equal(state.pieces.length, 20);
});

test('each row loses two hexes per side from the 21-hex board', () => {
  const widerBoard = cells({ ...config, hexSideExtension: 5 });
  for (let r = -config.size; r <= config.size; r++) {
    const widerRow = widerBoard.filter(cell => cell.r === r);
    const row = board.filter(cell => cell.r === r);
    assert.deepEqual(row, widerRow.slice(2, -2));
  }
  assert.equal(board.filter(cell => cell.r === 0).length, 17);
  assert.equal(board.length, 157);
});

test('both armies retain the combat ranks and gain a mirrored rear support line', () => {
  const state = createGame(config);
  assert.equal(classifyPosition(state, config), 'default');
  assert.deepEqual(validateState(state, config), state);
  for (const team of [0, 1]) {
    const side = state.pieces.filter(piece => piece.team === team);
    const oldSide = standard.pieces.filter(piece => piece.team === team);
    const towardCenter = team === 0 ? 1 : -1;
    for (const [type, count] of [['shield', 9], ['archer', 8], ['scoutLamp', 2], ['attackLamp', 1], ['horn', 1], ['defenseLamp', 1]]) {
      assert.equal(side.filter(piece => piece.type === type).length, count);
    }
    const byQ = (a, b) => a.q - b.q;
    const oldShields = oldSide.filter(piece => piece.type === 'shield').sort(byQ);
    const shields = side.filter(piece => piece.type === 'shield').sort(byQ);
    assert.ok(shields.every(piece => piece.r === oldShields[0].r));
    assert.deepEqual(shields.slice(2, -2).map(piece => piece.q), oldShields.map(piece => piece.q));
    assert.deepEqual(shields.map(piece => piece.q), Array.from({ length: 9 }, (_, i) => oldShields[0].q - 2 + i));

    const archerRow = side.filter(piece => ['archer', 'scoutLamp'].includes(piece.type)).sort(byQ);
    assert.ok(archerRow.every(piece => piece.r === -3 * towardCenter));
    assert.ok(archerRow.every((piece, i) => piece.q === archerRow[0].q + i));
    assert.deepEqual(archerRow.map(piece => piece.type), [
      'archer', 'archer', 'scoutLamp', 'archer', 'archer', 'archer', 'archer', 'scoutLamp', 'archer', 'archer'
    ]);
    for (const { q, r } of oldSide.filter(piece => ['scoutLamp', 'defenseLamp'].includes(piece.type))) {
      assert.ok(archerRow.some(piece => piece.type === 'archer' && piece.q === q && piece.r === r));
    }
    assert.equal(Math.max(...side.map(piece => piece.r * towardCenter)), -2);
    const flag = side.find(piece => piece.type === 'defenseLamp');
    assert.equal(flag.r, oldSide.find(piece => piece.type === 'defenseLamp').r - towardCenter);
    assert.equal(flag.q + flag.r / 2, 0);
    const support = side.filter(piece => piece.r === flag.r).sort((a, b) => (a.q - b.q) * towardCenter);
    assert.deepEqual(support.map(piece => [piece.q * towardCenter - flag.q * towardCenter, piece.type]),
      [[-1, 'attackLamp'], [0, 'defenseLamp'], [1, 'horn']]);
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
