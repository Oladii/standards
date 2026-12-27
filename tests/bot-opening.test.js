import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotAction } from '../dist/bot.js';
import { createGame, move, reachable } from '../dist/engine.js';
import { CAVALRY_CONFIG as config } from '../dist/rules.js';

for (const turn of [0, 1]) {
  test(`opening choices are close, safe and reproducible for team ${turn}`, () => {
    const state = { ...createGame(config), turn };
    const choices = new Set(), checked = new Set();
    const play = seed => chooseBotAction(state, config, { depth: 2, seed, previousStates: [state] });
    for (const seed of [1, 2, 3, 17001]) {
      const { action, stats } = play(seed);
      const info = stats.openingDiversity;
      assert.equal(stats.adviceDiversity, undefined);
      assert.equal(stats.expansion, undefined);
      assert.equal(stats.maxDepth, 2);
      assert.equal(info.maxGap, 8);
      assert.ok(info.candidates > 1 && info.candidates <= 4);
      assert.equal(info.selectedScore, stats.score);
      assert.ok(info.options.some(entry => JSON.stringify(entry.action) === JSON.stringify(action)));
      choices.add(JSON.stringify(action));
      for (const option of info.options) {
        assert.ok(info.bestScore - option.score >= 0 && info.bestScore - option.score <= info.maxGap);
        const key = JSON.stringify(option.action);
        if (checked.has(key)) continue;
        checked.add(key);
        const next = move(state, config, option.action.id, option.action.to);
        assert.equal(next.state.winner, null);
        assert.equal(next.deaths.length, 0);
        for (const enemy of next.state.pieces.filter(p => p.team !== turn)) {
          for (const to of reachable(enemy, next.state, config)) {
            const reply = move(next.state, config, enemy.id, to).state;
            assert.ok(reply.winner === null || reply.winner === turn);
          }
        }
      }
    }
    assert.ok(choices.size > 1);
    assert.deepEqual(play(1).action, JSON.parse(choices.values().next().value));
  });
}

test('development is more likely without excluding a quiet banner move', () => {
  const state = createGame(config);
  const play = seed => chooseBotAction(state, config, { depth: 2, seed, previousStates: [state] });
  const a = play(3), b = play(8);
  // Three archer moves advance by three cells each. The banner retains one
  // chance in thirteen. Both draws chose the banner with uniform weights.
  for (const result of [a, b]) {
    assert.deepEqual(result.stats.openingDiversity.options.map(x => x.action.id), ['p13', 'p13', 'p21', 'p33']);
  }
  assert.deepEqual(a.action, { id: 'p13', to: { q: 0, r: -1 } });
  assert.deepEqual(b.action, { id: 'p21', to: { q: 0, r: -4 } });
});

test('opening variation stops after a casualty or the first six plies', () => {
  const start = createGame(config);
  const lost = start.pieces.find(p => p.team === 1 && p.type === 'archer');
  const reduced = start.pieces.filter(p => p !== lost);
  for (const state of [{ ...start, ply: 2, pieces: reduced }, { ...start, ply: 6 }]) {
    const { stats } = chooseBotAction(state, config, { depth: 2, seed: 1, previousStates: [start, state] });
    assert.equal(stats.openingDiversity, undefined);
    assert.equal(stats.expansion, undefined);
  }
});

test('ordinary search preserves the 0.1.193 choice after six casualty-free plies', () => {
  let state = createGame(config);
  const previousStates = [state], lastActions = new Map();
  for (const [id, q, r] of [
    ['p35', 4, -5], ['p36', -4, 5], ['p35', 3, -5], ['p36', -3, 5],
    ['p35', 4, -5], ['p36', -4, 5],
  ]) {
    const piece = state.pieces.find(p => p.id === id), to = { q, r };
    lastActions.set(id, { id, from: { q: piece.q, r: piece.r }, to });
    const next = move(state, config, id, to);
    assert.equal(next.deaths.length, 0);
    state = next.state;
    previousStates.push(state);
  }
  assert.equal(state.ply, 6);
  for (const seed of [1, 17001]) {
    const { action, stats } = chooseBotAction(state, config, { depth: 2, seed, previousStates, lastActions: [...lastActions] });
    // Recorded from the frozen 0.1.193 formation policy for this position.
    assert.deepEqual(action, { id: 'p13', to: { q: 0, r: -1 } });
    assert.equal(stats.openingDiversity, undefined);
    assert.equal(stats.expansion, undefined);
    assert.equal(stats.defense.status, 'safe-one-reply');
  }
});

test('an intact early army defends its threatened banner and takes an immediate win', () => {
  const start = createGame(config);
  const state = { ...start, ply: 2, pieces: start.pieces.map(p => p.id === 'p21' ? { ...p, q: 2, r: 0 } : p) };
  const enemy = { ...state, turn: 1, ply: 3 };
  const winningMove = position => position.pieces.some(p => p.team === position.turn && reachable(p, position, config)
    .some(to => move(position, config, p.id, to).state.winner === position.turn));
  assert.equal(state.pieces.length, start.pieces.length);
  assert.equal(winningMove(state), false);
  assert.equal(winningMove(enemy), true);

  const defense = chooseBotAction(state, config, { depth: 2, seed: 17001, previousStates: [start, state] });
  assert.deepEqual(defense.action, { id: 'p21', to: { q: 4, r: -2 } });
  assert.equal(defense.stats.openingDiversity, undefined);
  assert.equal(defense.stats.expansion.bannerExposed, true);
  assert.equal(defense.stats.defense.status, 'safe-one-reply');
  const defended = move(state, config, defense.action.id, defense.action.to).state;
  assert.equal(defended.winner, null);
  assert.equal(winningMove(defended), false);

  const attack = chooseBotAction(enemy, config, { depth: 2, seed: 17001, previousStates: [start, enemy] });
  assert.equal(attack.stats.openingDiversity, undefined);
  assert.equal(move(enemy, config, attack.action.id, attack.action.to).state.winner, enemy.turn);
});
