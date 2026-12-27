import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotAction } from '../dist/bot.js';
import { createGame, move, reachable } from '../dist/engine.js';
import { CAVALRY_CONFIG, TEAM_NAMES } from '../dist/rules.js';

// The first 27 legal moves of a medium-board game, before the banner is threatened.
// IDs and coordinates rotate together when the opposite team starts.
const opening = [
  [13, -1, -1], [14, 0, 1], [35, 1, -4], [14, 1, 1],
  [15, 0, -1], [10, -1, 0], [21, 3, -4], [22, -1, 4],
  [5, -1, -1], [22, 1, 3], [33, 1, -2], [14, -1, 1],
  [35, 2, -4], [32, -2, 0], [3, -1, 0], [34, -1, 4],
  [3, -2, 0], [16, -2, 4], [11, -1, -1], [18, -5, 3],
  [35, 0, -3], [8, -2, 0], [7, 0, -2], [16, -1, 1],
  [7, -2, -1], [34, 1, 1], [25, -1, -1],
];

function rotatedId(number, first) {
  return `p${first === 0 ? number : number + (number % 2 ? 1 : -1)}`;
}

test('a mounted archer triggers search before lethal damage, but a losing return gets no extra slot', () => {
  const state = { turn: 0, ply: 16, winner: null, pieces: [
    ['defenseLamp', 0, 0, -3], ['shield', 0, -4, 2], ['shield', 0, -5, 2], ['shield', 0, -4, 3],
    ['rider', 1, 0, 1], ['defenseLamp', 1, 0, 5], ['shield', 1, 4, 0],
  ].map(([type, team, q, r], i) => ({ id: 'u' + i, type, team, q, r })) };
  const from = { q: 0, r: -1 }, lastActions = [['u0', { from, to: { q: 0, r: -3 } }]];
  for (const fortitude of [3, 7]) {
    const config = structuredClone(CAVALRY_CONFIG);
    config.stats.defenseLamp.fortitude = fortitude;
    const enemy = { ...state, turn: 1 };
    const attacks = enemy.pieces.filter(p => p.team === 1).flatMap(p =>
      reachable(p, enemy, config).map(to => move(enemy, config, p.id, to)));
    assert.ok(attacks.some(result => result.report.get('u0').incoming > 0));
    assert.equal(attacks.some(result => result.state.winner === 1), fortitude === 3);
    assert.equal(move(state, config, 'u0', from).state.winner, fortitude === 3 ? 1 : null);
    const { action, stats } = chooseBotAction(state, config, { depth: 2, seed: 7, lastActions });
    assert.ok(stats.expansion.bannerExposed && !stats.expansion.recentLoss);
    assert.equal(stats.expansion.addReturn, fortitude === 7);
    assert.equal(stats.defense.status, 'safe-one-reply');
    assert.notDeepEqual(action, { id: 'u0', to: from });
  }
});

for (const first of [0, 1]) {
  test(`experienced bot considers a banner return after a loss on move 28 (${TEAM_NAMES[1 - first]})`, () => {
    const config = structuredClone(CAVALRY_CONFIG);
    let state = createGame(config);
    state.turn = first;
    const initialOwnCount = state.pieces.length / 2;
    const previousStates = [state];
    const lastActions = new Map();
    const direction = first === 0 ? 1 : -1;

    for (const [number, q, r] of opening) {
      const id = rotatedId(number, first);
      const piece = state.pieces.find(piece => piece.id === id);
      assert.equal(piece.team, state.turn);
      const to = { q: q * direction || 0, r: r * direction || 0 };
      lastActions.set(id, { id, from: { q: piece.q, r: piece.r }, to });
      state = move(state, config, id, to).state;
      assert.equal(state.winner, null);
      previousStates.push(state);
    }

    assert.equal(state.ply, 27);
    assert.equal(state.turn, 1 - first);
    const id = rotatedId(22, first);
    const banner = state.pieces.find(piece => piece.id === id);
    assert.equal(banner.team, state.turn);
    assert.equal(banner.type, 'defenseLamp');
    const to = { q: -direction, r: 4 * direction };
    assert.deepEqual(lastActions.get(id).from, to);
    assert.ok(reachable(banner, state, config).some(cell => cell.q === to.q && cell.r === to.r));

    const result = chooseBotAction(state, config, {
      depth: 2, seed: 17001, initialOwnCount,
      previousStates, lastActions: [...lastActions],
    });
    const expansion = result.stats.expansion;
    assert.ok(expansion.recentLoss && !expansion.bannerExposed && expansion.addReturn);
    assert.equal(expansion.extra, 4);
    assert.deepEqual(result.stats.exchange, { balance: -3, alternatives: 8, replaced: false });
    assert.equal(result.stats.rootCandidates, expansion.originalWidth + expansion.extra + 1 + result.stats.exchange.alternatives);
    assert.deepEqual(result.action, { id, to });
    const returned = move(state, config, id, result.action.to).state;
    assert.ok(returned.pieces.some(piece => piece.id === id));
    assert.equal(returned.winner, null);
  });
}
