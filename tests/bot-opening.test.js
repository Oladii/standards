import test from 'node:test';
import assert from 'node:assert/strict';
import { chooseBotAction } from '../dist/bot.js';
import { analyze, createGame, distance, move, reachable } from '../dist/engine.js';
import { CAVALRY_CONFIG as config, SMALL_PLAYTEST_CONFIG, WIDE_PLAYTEST_CONFIG } from '../dist/rules.js';

const value = { shield: 6, archer: 3, rider: 4, heavy: 6, attackLamp: 6, horn: 6, defenseLamp: 5, scoutLamp: 4 };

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
      assert.equal(info.maxGap, 32);
      assert.equal(info.candidates, 8);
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
            const reply = move(next.state, config, enemy.id, to);
            assert.ok(reply.state.winner === null || reply.state.winner === turn);
            // The opponent can sacrifice a heavier unit in the same combat.
            const balance = reply.deaths.reduce((v, p) => v + (p.team === turn ? -1 : 1) * value[p.type], 0);
            assert.ok(balance >= 0);
          }
        }
      }
    }
    assert.ok(choices.size > 1);
    assert.deepEqual(play(1).action, JSON.parse(choices.values().next().value));
  });
}

test('the first move can develop either kind of cavalry, a shield or a commander without excluding the banner', () => {
  const state = createGame(config);
  const types = [17, 2, 3, 5, 7, 2867271705].map(seed => {
    const { action } = chooseBotAction(state, config, { depth: 2, seed, previousStates: [state] });
    return state.pieces.find(p => p.id === action.id).type;
  });
  assert.deepEqual(types, ['defenseLamp', 'archer', 'rider', 'scoutLamp', 'shield', 'heavy']);
});

test('the wider first move stays specific to the experienced medium bot', () => {
  for (const board of [SMALL_PLAYTEST_CONFIG, WIDE_PLAYTEST_CONFIG]) {
    const state = createGame(board);
    const { stats } = chooseBotAction(state, board, { depth: 2, seed: 1, previousStates: [state] });
    assert.equal(stats.openingDiversity.maxGap, 8);
    assert.ok(stats.openingDiversity.candidates <= 4);
  }
});

test('a commander can open a new shot on the advanced archer without forcing that reply', () => {
  for (const team of [0, 1]) for (const file of [1, 2]) {
    const start = createGame(config), sign = team ? -1 : 1;
    start.turn = team;
    const archer = start.pieces.find(p => p.q === file * sign && p.r === -4 * sign);
    const state = move(start, config, archer.id, { q: 0, r: -sign }).state;
    const play = seed => chooseBotAction(state, config, { depth: 2, seed, previousStates: [start, state] });
    const { action, stats } = play(2);
    assert.equal(stats.openingDiversity.maxGap, 8);
    assert.equal(stats.openingDiversity.candidates, 2);
    assert.equal(state.pieces.find(p => p.id === action.id).type, 'scoutLamp');
    const before = analyze(state, config), after = move(state, config, action.id, action.to).report;
    assert.equal(before.get(archer.id).incoming, 0);
    const [shot] = after.get(archer.id).attackers;
    assert.equal(shot.type, 'archer');
    assert.equal(after.get(shot.id).range, before.get(shot.id).range + 1);
    assert.ok(after.get(shot.id).sources.includes(action.id));
    const other = play(1).action;
    assert.equal(state.pieces.find(p => p.id === other.id).type, 'archer');
  }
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

for (const turn of [0, 1]) {
  test(`opening shield keeps the drum and heavy cavalry advances between two shields for team ${turn}`, () => {
    const start = { ...createGame(config), turn };
    const flag = start.pieces.find(p => p.type === 'defenseLamp' && p.team !== turn);
    const { stats } = chooseBotAction(start, config, { depth: 2, seed: 7, previousStates: [start] });
    for (const type of ['shield', 'heavy']) {
      const options = stats.openingDiversity.options.filter(o => start.pieces.some(p => p.id === o.action.id && p.type === type));
      assert.equal(options.length, 1);
      const { id, to } = options[0].action;
      const unit = start.pieces.find(p => p.id === id);
      const { report, deaths } = move(start, config, id, to);
      const info = report.get(id);
      assert.equal(deaths.length, 0);
      assert.equal(distance(unit, flag, config) - distance(to, flag, config), type === 'heavy' ? 2 : 1);
      assert.equal(start.pieces.filter(p => p.type === 'shield' && info.sources.includes(p.id)).length, 2);
      if (type === 'shield') assert.equal(info.move, config.stats.shield.move + 1);
    }
  });

  test(`an attacked opening shield keeps several safe continuations for team ${turn}`, () => {
    const start = { ...createGame(config), turn }, sign = turn ? -1 : 1;
    const shield = start.pieces.find(p => p.team === turn && p.type === 'shield' && p.q === sign);
    const rider = start.pieces.find(p => p.team !== turn && p.type === 'rider' && p.q === sign);
    const to = { q: 2 * sign, r: -sign }, reply = { q: 2 * sign, r: sign };
    const after = move(start, config, shield.id, to).state;
    const { state, report } = move(after, config, rider.id, reply);
    assert.ok(report.get(shield.id).attackers.some(a => a.id === rider.id));
    const lastActions = [[shield, to], [rider, reply]].map(([p, dest]) => [p.id, { id: p.id, from: { q: p.q, r: p.r }, to: dest }]);
    const options = { depth: 2, previousStates: [start, after, state], lastActions };
    const replies = new Set();
    for (const seed of [17001, 17]) {
      const { action, stats } = chooseBotAction(state, config, { ...options, seed });
      assert.equal(stats.maxDepth, 2);
      assert.equal(stats.defense.status, 'safe-one-reply');
      assert.ok(stats.openingDiversity.candidates > 1);
      replies.add(action.id);
    }
    assert.equal(replies.size, 2);
  });
}

test('the opening reply checks beyond eight alternatives before allowing a double capture', () => {
  const start = createGame(config);
  const state = move(start, config, 'p31', { q: 2, r: -1 }).state;
  const { action, stats } = chooseBotAction(state, config, { depth: 2, seed: 17001, previousStates: [start, state] });
  assert.equal(stats.exchange.balance, -6);
  assert.ok(stats.exchange.alternatives > 8);
  assert.equal(stats.exchange.replaced, true);
  assert.equal(stats.exchange.after, 0);
  assert.equal(stats.defense.status, 'safe-one-reply');
  const next = move(state, config, action.id, action.to);
  const balance = deaths => deaths.reduce((n, p) => n + value[p.type] * (p.team === state.turn ? -1 : 1), 0);
  for (const enemy of next.state.pieces.filter(p => p.team !== state.turn)) {
    for (const to of reachable(enemy, next.state, config)) {
      const reply = move(next.state, config, enemy.id, to);
      assert.ok(balance(next.deaths) + balance(reply.deaths) >= 0);
    }
  }
});

for (const turn of [0, 1]) {
  test(`opening cavalry can bypass a shield for an equal trade with enemy cavalry for team ${turn}`, () => {
    const start = { ...createGame(config), turn }, sign = turn ? -1 : 1;
    const heavy = start.pieces.find(p => p.type === 'heavy' && p.team === turn && p.q === -2 * sign);
    const shield = start.pieces.find(p => p.type === 'shield' && p.team !== turn && p.q === -3 * sign);
    const to = { q: -sign, r: -sign }, reply = { q: -sign, r: sign };
    const after = move(start, config, heavy.id, to).state;
    const state = move(after, config, shield.id, reply).state;
    const lastActions = [[heavy, to], [shield, reply]].map(([p, dest]) => [p.id, { id: p.id, from: { q: p.q, r: p.r }, to: dest }]);
    const options = { depth: 2, seed: 17001, previousStates: [start, after, state], lastActions };
    const { action, stats } = chooseBotAction(state, config, options);
    assert.equal(stats.maxDepth, 2);
    assert.equal(stats.defense.status, 'safe-one-reply');
    assert.equal(action.id, heavy.id);
    const trade = move(state, config, action.id, action.to);
    assert.equal(trade.state.winner, null);
    assert.deepEqual(trade.deaths.map(p => p.type), ['heavy', 'heavy']);
    assert.deepEqual(trade.deaths.map(p => p.team).sort(), [0, 1]);
    const late = chooseBotAction({ ...state, ply: 6 }, config, { depth: 2, seed: 17001, lastActions });
    assert.equal(late.stats.openingDiversity, undefined);
    const ordinary = move(state, config, late.action.id, late.action.to);
    assert.deepEqual(ordinary.deaths.map(p => p.type).sort(), ['heavy', 'shield']);
  });
}
