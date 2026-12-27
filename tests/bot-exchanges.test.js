import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotAction } from '../dist/bot.js';
import { createGame, move, reachable, distance } from '../dist/engine.js';
import { CAVALRY_CONFIG as medium, WIDE_PLAYTEST_CONFIG as wide } from '../dist/rules.js';

// held-medium-220009-230003-0-BB before action 4.
const early = [
  [13, 0, -1], [14, 1, 1], [25, -2, -1],
];

// extra-medium-1736189592-2928405775-1-BB before action 49.
const exchange = [
  [34, 0, 1], [13, -1, -1], [22, -2, 4], [21, 1, -4], [30, 1, 1], [31, 2, 0], [26, 2, 2],
  [5, 2, -1], [22, -4, 4], [21, 1, -2], [6, 1, 1], [3, 1, -1], [26, 2, 1], [5, 3, 0],
  [14, 2, 1], [27, 3, -1], [16, -2, 1], [29, -2, 0], [10, -1, 0], [3, 2, 0], [18, -2, 1],
  [27, 0, -1], [8, -1, 2], [11, -1, -1], [8, 1, 1], [15, 2, -1], [28, -3, 3], [1, 0, -2],
  [32, -3, 4], [15, 0, -1], [32, -1, 0], [33, 0, -1], [36, -2, 5], [33, -1, -1], [28, 0, 1],
  [9, 1, -1], [28, 2, 1], [25, -1, -2], [24, -2, 4], [35, 3, -4], [20, 1, 3], [17, 3, -2],
  [22, -3, 4], [35, 3, -3], [12, -1, 3], [17, 0, -1], [36, 0, 3], [25, 0, 0],
];

// extra-medium-3788994274-3050993334-0-BB before action 14.
const forced = [
  [33, 0, -1], [14, 1, 1], [21, 2, -4], [22, -1, 4], [29, -1, -1], [32, -2, 0], [25, -2, -2],
  [6, -2, 1], [21, 4, -4], [22, -1, 2], [5, -1, -1], [4, -1, 1], [25, -2, -1],
];

// screen-large-17001-48017-1-BA before action 395.
const remaining = [
  [1, -4, -2], [2, 4, 2], [3, -3, -2], [4, 3, 2], [6, 3, 1], [8, 4, 1], [9, -2, -2],
  [25, -1, -3], [26, 3, 3], [27, -3, -1], [29, -4, -1], [34, 4, 0], [37, 4, -6], [38, 5, 1],
  [42, 5, 0], [49, -4, -3], [52, 2, 2], [65, -2, -3], [72, 4, -1], [75, -3, -3], [76, 2, 3],
  [78, 3, 0],
];
const quiet = [
  [42, 2, 1], [37, 6, -7], [72, 5, 0], [49, -5, -1], [38, 5, 2], [37, 4, -7], [72, 5, 1],
  [37, 2, -7], [26, 0, 3], [37, 0, -5], [38, 3, 3], [49, -5, -2], [26, 1, 2], [37, 1, -6],
  [26, 1, 3], [37, 3, -6], [26, 0, 3], [37, 1, -5], [26, 1, 2], [49, -4, -3], [26, 0, 4],
  [49, -5, -1], [26, 0, 3], [37, 1, -6], [26, 1, 2], [37, 2, -5], [26, 1, 3], [37, 2, -7],
  [26, 0, 3], [49, -5, -2], [26, 1, 2], [37, 2, -6], [26, 1, 3], [37, 2, -5], [26, 0, 3],
  [37, 3, -6], [26, 1, 2], [49, -4, -3], [26, 0, 4], [49, -5, -1],
];

function position(config, first, moves, seed, initial = createGame(config), initialOwnCount) {
  let state = { ...initial, turn: first };
  const history = [state], actions = [];
  for (const [number, q, r] of moves) {
    const id = 'p' + number, to = { q, r }, piece = state.pieces.find(p => p.id === id);
    actions.push([id, { id, from: { q: piece.q, r: piece.r }, to }]);
    state = move(state, config, id, to).state;
    assert.equal(state.winner, null);
    history.push(state);
  }
  const options = { depth: 2, seed, initialOwnCount, previousStates: history.slice(-41), lastActions: [...new Map(actions.slice(-40))] };
  return { state, ...chooseBotAction(state, config, options) };
}

// Use the public engine independently of the search and include EVERY response.
function worstBalance(state, action) {
  const values = { shield: 6, archer: 3, rider: 4, heavy: 6, attackLamp: 6, horn: 6, defenseLamp: 5, scoutLamp: 4 };
  const gain = taken => taken.reduce((sum, p) => sum + (p.team === state.turn ? -1 : 1) * values[p.type], 0);
  const own = move(state, medium, action.id, action.to);
  assert.equal(own.state.winner, null);
  let worst = Infinity;
  for (const p of own.state.pieces.filter(p => p.team === own.state.turn)) {
    for (const to of reachable(p, own.state, medium)) {
      const reply = move(own.state, medium, p.id, to);
      if (reply.state.winner === state.turn) continue;
      assert.equal(reply.state.winner, null);
      worst = Math.min(worst, gain(own.deaths) + gain(reply.deaths));
    }
  }
  return worst;
}

test('a quiet commander move would expose two units to the same reply', () => {
  const { state, action, stats } = position(medium, 0, early, 230003);
  assert.equal(worstBalance(state, { id: 'p36', to: { q: -1, r: 4 } }), -6);
  assert.equal(worstBalance(state, action), 0);
  assert.equal(stats.exchange.replaced, true);
  assert.equal(stats.openingDiversity, undefined);
});

test('the other shield takes the same rider without losing a second exchange', () => {
  const { state, action, stats } = position(medium, 1, exchange, 1736189592);
  assert.equal(worstBalance(state, { id: 'p8', to: { q: 0, r: 1 } }), -6);
  assert.equal(action.id, 'p4');
  assert.equal(worstBalance(state, action), -2);
  assert.equal(stats.exchange.after, -2);
  assert.equal(stats.expansion.bannerExposed, true);
  assert.equal(stats.defense.status, 'safe-one-reply');
});

test('a material deficit does not forbid a necessary trade', () => {
  const { state, action, stats } = position(medium, 0, forced, 3050993334);
  assert.deepEqual(action, { id: 'p6', to: { q: -2, r: 0 } });
  assert.equal(worstBalance(state, action), -2);
  assert.equal(stats.exchange.replaced, false);
});

function latePosition() {
  const army = createGame(wide).pieces;
  return { ply: 354, winner: null, pieces: remaining.map(([number, q, r]) => ({
    ...army.find(p => p.id === 'p' + number), q, r
  })) };
}

test('a wide position without an initial count still uses forty quiet plies', () => {
  const initial = latePosition();
  const play = moves => position(wide, 1, moves, 17001, initial);
  assert.equal(play(quiet.slice(0, -1)).stats.stalled, undefined);
  const { state, action, stats } = play(quiet);
  assert.equal(stats.stalled, true);
  const flag = state.pieces.find(p => p.team === 0 && p.type === 'defenseLamp');
  const unit = state.pieces.find(p => p.id === action.id);
  assert.ok(distance(action.to, flag, wide) < distance(unit, flag, wide));
  const contact = play([...quiet, [26, -3, 4], [49, -5, 2], [26, -4, 2]]);
  assert.equal(contact.state.pieces.length, state.pieces.length - 2);
  assert.equal(contact.stats.stalled, undefined);
});

test('depleted armies on the wide board react after twelve quiet plies, then reset on a trade', () => {
  const initial = latePosition();
  const play = moves => position(wide, 1, moves, moves.length % 2 ? 48017 : 17001, initial, createGame(wide).pieces.length / 2);
  assert.equal(play(quiet.slice(0, 11)).stats.stalled, undefined);
  const approach = play(quiet.slice(0, 12));
  assert.equal(approach.stats.stalled, true);
  assert.deepEqual(approach.action, { id: 'p26', to: { q: 0, r: 0 } });
  const reply = play([...quiet.slice(0, 12), [26, 0, 0]]);
  assert.deepEqual(reply.action, { id: 'p25', to: { q: 1, r: -1 } });
  const contact = play([...quiet.slice(0, 12), [26, 0, 0], [25, 1, -1]]);
  assert.equal(contact.state.pieces.length, remaining.length - 2);
  assert.equal(contact.stats.stalled, undefined);
});

// M002-10, a second front opens after the first losses.
test('medium pressure joins a second attacker after twelve quiet actions and stops at the next loss', () => {
  const line = [
    [27, 2, -1], [14, 1, 1], [17, 0, -1], [10, -1, 1], [5, -1, -1], [10, 1, -1],
    [13, 0, -1], [22, -1, 4], [9, 1, -2], [30, 1, 3], [25, -2, -1], [28, -4, 4],
    [21, 1, -4], [30, 0, 4], [29, -1, -3], [30, -2, 5], [15, 3, -2], [30, 1, 3], [35, 3, -3],
  ];
  const play = n => position(medium, 0, line.slice(0, n), n % 2 ? 2867271705 : 583053054);
  assert.equal(play(17).stats.stalled, undefined);
  assert.equal(play(18).stats.stalled, true);
  const { action, state, stats } = play(19);
  assert.equal(stats.stalled, true);
  assert.equal(stats.defense.status, 'safe-one-reply');
  assert.deepEqual(action, { id: 'p28', to: { q: -3, r: 1 } });
  const result = move(state, medium, action.id, action.to);
  const targets = state.pieces.filter(p => p.team !== state.turn && result.report.get(p.id).incoming);
  assert.equal(targets.length, 2);
  assert.equal(new Set(targets.flatMap(p => result.report.get(p.id).attackers.map(a => a.id))).size, 2);
  assert.ok(worstBalance(state, action) >= 0);
  line.push([28, -3, 1], [25, -4, 1]);
  const next = play(21);
  assert.equal(next.state.pieces.length, state.pieces.length - 2);
  assert.equal(next.stats.stalled, undefined);
});

// M091-10, the attack ranking pushes the safe archer retreat out of the first eight alternatives.
test('a quiet medium attack still checks the retreat that saves a whole archer', () => {
  const line = [
    [21, 0, -4], [14, 0, 1], [13, -1, -1], [26, 2, 1], [9, 2, 0], [12, 1, 1],
    [7, 1, 0], [22, 0, 3], [15, 0, -1], [10, -1, 0], [5, -1, -1], [16, 0, 1],
    [35, 1, -4], [16, 1, 1], [17, 0, -1], [28, -3, 1], [25, -3, -1], [30, 1, 3],
    [33, -1, -3], [32, -3, 4], [23, 2, -5], [32, -1, 4], [27, 2, -4], [36, -4, 4],
    [27, -2, -1], [36, -4, 5], [21, -2, -2], [36, -3, 4], [31, 2, -3],
  ];
  const { state, action, stats } = position(medium, 0, line, 536748585);
  assert.equal(stats.stalled, true);
  assert.equal(worstBalance(state, { id: 'p34', to: { q: -4, r: 3 } }), -3);
  assert.equal(worstBalance(state, action), 0);
  assert.equal(stats.exchange.replaced, true);
  assert.equal(stats.defense.status, 'safe-one-reply');
});
