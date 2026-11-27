import test from 'node:test';
import assert from 'node:assert/strict';
import { cells, createGame, move, reachable, validateState } from '../dist/engine.js';
import { DEFAULT_CONFIG, WIDE_PLAYTEST_CONFIG } from '../dist/rules.js';
import { classifyPosition, prepareStartPosition } from '../dist/start-position.js';

const config = WIDE_PLAYTEST_CONFIG;
const board = cells(config);
const standard = createGame(DEFAULT_CONFIG);

test('every original row gains five hexes on either side without adding rows', () => {
  const original = cells(DEFAULT_CONFIG);
  for (let r = -config.size; r <= config.size; r++) {
    const oldRow = original.filter(cell => cell.r === r);
    const wideRow = board.filter(cell => cell.r === r);
    assert.equal(wideRow.length, oldRow.length + 10);
    assert.equal(wideRow[0].q, oldRow[0].q - 5);
    assert.equal(wideRow.at(-1).q, oldRow.at(-1).q + 5);
  }
  assert.equal(board.length, 201);
});

test('both armies retain the combat ranks and gain a mirrored rear support line', () => {
  const state = createGame(config);
  assert.equal(classifyPosition(state, config), 'default');
  assert.deepEqual(validateState(state, config), state);
  for (const team of [0, 1]) {
    const side = state.pieces.filter(piece => piece.team === team);
    const oldSide = standard.pieces.filter(piece => piece.team === team);
    const towardCenter = team === 0 ? 1 : -1;
    for (const [type, count] of [['shield', 9], ['archer', 8], ['scoutLamp', 2], ['attackLamp', 2], ['horn', 2], ['defenseLamp', 1]]) {
      assert.equal(side.filter(piece => piece.type === type).length, count);
    }
    for (const type of ['shield', 'archer']) {
      const oldRank = oldSide.filter(piece => piece.type === type).sort((a, b) => a.q - b.q);
      const rank = side.filter(piece => piece.type === type).sort((a, b) => a.q - b.q);
      const min = oldRank[0].q, max = oldRank.at(-1).q;
      assert.ok(rank.every(piece => piece.r === oldRank[0].r));
      assert.deepEqual(rank.map(piece => piece.q), [min - 2, min - 1, ...oldRank.map(piece => piece.q), max + 1, max + 2]);
    }
    const oldCenter = oldSide.filter(piece => ['scoutLamp', 'defenseLamp'].includes(piece.type));
    for (const { q, r } of oldCenter) assert.ok(side.some(piece => piece.type === 'scoutLamp' && piece.q === q && piece.r === r));
    assert.equal(Math.max(...side.map(piece => piece.r * towardCenter)), -2);
    const flag = side.find(piece => piece.type === 'defenseLamp');
    assert.equal(flag.r, oldCenter.find(piece => piece.type === 'defenseLamp').r - towardCenter);
    assert.equal(flag.q + flag.r / 2, 0);
    const support = side.filter(piece => piece.r === flag.r).sort((a, b) => a.q - b.q);
    assert.deepEqual(support.map(piece => [piece.q - flag.q, piece.type]),
      [[-2, 'horn'], [-1, 'attackLamp'], [0, 'defenseLamp'], [1, 'attackLamp'], [2, 'horn']]);
    assert.equal(prepareStartPosition(state, config, team).turn, team);
  }
});

test('the outer flank is reachable and has a real movement boundary', () => {
  const state = createGame(config);
  const archer = state.pieces.find(piece => piece.team === 0 && piece.type === 'archer');
  Object.assign(archer, { q: -9, r: 0 });
  const outermost = { q: -10, r: 0 };
  const outside = { q: -11, r: 0 };
  const destinations = reachable(archer, validateState(state, config), config);
  assert.ok(destinations.some(cell => cell.q === outermost.q && cell.r === outermost.r));
  assert.ok(!destinations.some(cell => cell.q === outside.q && cell.r === outside.r));
  assert.equal(move(state, config, archer.id, outermost).state.ply, 1);
  assert.throws(() => move(state, config, archer.id, outside));
});
