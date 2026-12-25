import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DEFAULT_CONFIG, SMALL_PLAYTEST_CONFIG, WIDE_PLAYTEST_CONFIG } from '../dist/rules.js';
import { clone, drawPositionKey, validateConfig, validateState, move, pass, reachable, createSearchMovement } from '../dist/engine.js';
import { prepareStartPosition } from '../dist/start-position.js';
import { chooseBotAction } from '../dist/bot.js';

const piece = (id, type, team, q, r, extra = {}) => ({ id, type, team, q, r, ...extra });
const position = () => ({ turn: 0, ply: 0, winner: null, pieces: [
  piece('bf', 'defenseLamp', 0, 1, -4), piece('ba', 'archer', 0, 2, -3),
  piece('rf', 'defenseLamp', 1, -1, 4), piece('ra', 'archer', 1, -2, 3)
] });
function quietConfig(preset = DEFAULT_CONFIG) {
  const config = clone(preset);
  for (const stats of Object.values(config.stats)) stats.damage = 0;
  return validateConfig(config);
}
function cycle(state, config, offset = 1) {
  for (const [id, q, r] of [['bf', 1 + offset, -4], ['rf', -1 - offset, 4], ['bf', 1, -4], ['rf', -1, 4]]) {
    state = move(state, config, id, { q, r }).state;
  }
  return state;
}

for (const [name, preset] of [['small', SMALL_PLAYTEST_CONFIG], ['standard', DEFAULT_CONFIG], ['large', WIDE_PLAYTEST_CONFIG]]) {
  test(`${name}: fourth nonconsecutive occurrence draws, including the initial position`, () => {
    const config = quietConfig(preset), initial = position();
    assert.deepEqual(config.drawRules, { repetition: 4, noProgress: 100, progress: 'casualties', outcome: 'mutual-defeat' });
    let state = cycle(initial, config);
    assert.equal(state.winner, null);
    state = cycle(state, config, 2); // A different route between occurrences.
    assert.equal(state.winner, null);
    const saved = validateState(clone(state), config);
    const final = cycle(saved, config);
    assert.equal(final.ply, 12);
    assert.equal(final.winner, 'draw');
    assert.equal(final.drawReason, 'repetition');
    assert.equal(final.mutualDefeat, true);
    assert.deepEqual(validateState(clone(final), config), final);
    assert.throws(() => move(final, config, 'bf', { q: 2, r: -4 }), /завершена/);
    assert.deepEqual(initial, position(), 'moves do not mutate history/undo snapshots');
    assert.deepEqual(cycle(saved, config), final, 'undo and replay produce the same adjudication');
    assert.equal(prepareStartPosition(saved, config, 1).drawState, undefined, 'a new custom game clears the old clock');
  });

  test(`${name}: 100 actual quiet half-moves draw; saved and search continuations agree`, () => {
    const config = quietConfig(preset), search = createSearchMovement(config);
    let state = position();
    for (let ply = 1; ply <= 100; ply++) {
      const mover = state.pieces.find(p => p.type === 'defenseLamp' && p.team === state.turn);
      const candidates = reachable(mover, state, config).map(to => {
        const outcome = move(state, config, mover.id, to);
        const k = drawPositionKey(outcome.state, config);
        return { to, outcome, visits: outcome.state.drawState.positions.filter(p => p === k).length };
      }).sort((a, b) => a.visits - b.visits);
      assert.ok(candidates.length);
      const { to, outcome } = candidates[0];
      assert.notEqual(outcome.state.drawReason, 'repetition');
      if (ply === 100) {
        assert.deepEqual(search.move(state, mover.id, to), outcome);
        assert.deepEqual(move(validateState(clone(state), config), config, mover.id, to), outcome);
      }
      state = outcome.state;
      assert.equal(state.drawState.noProgress, ply);
      assert.equal(state.winner, ply === 100 ? 'draw' : null);
    }
    assert.equal(state.drawReason, 'no-progress');
    assert.equal(state.mutualDefeat, true);
    assert.deepEqual(validateState(state, config), state);
    assert.equal(chooseBotAction(state, config, { depth: 2 }).action, null);
  });
}

test('position identity includes turn and permanent rights, ignores piece IDs/order/groups', () => {
  const config = quietConfig(), state = position();
  state.pieces[1].type = 'shield';
  const k = drawPositionKey(state, config);
  assert.notEqual(drawPositionKey({ ...state, turn: 1 }, config), k);
  const same = clone(state); same.pieces.reverse(); same.pieces.forEach((p, i) => { p.id = `other${i}`; p.group = 9; });
  assert.equal(drawPositionKey(same, config), k);
  same.pieces.find(p => p.type === 'shield').reachedFarEdge = true;
  assert.notEqual(drawPositionKey(same, config), k);
  const archer = clone(state); archer.pieces.find(p => p.type === 'archer').archerReachedFarEdge = true;
  assert.notEqual(drawPositionKey(archer, config), k);
});

test('shield advances, sideways moves and promotions do not reset the casualty-only clock', () => {
  const config = quietConfig();
  for (const [from, to, extra, expected] of [
    [[0, -2], [0, -1], {}, 0], [[0, -2], [1, -2], {}, 1],
    [[0, -2], [0, -1], { reachedFarEdge: true }, 1],
    [[0, 4], [0, 5], {}, 0]
  ]) {
    let state = position(); state.pieces.push(piece('s', 'shield', 0, ...from, extra));
    state = cycle(state, config);
    assert.equal(state.drawState.noProgress, 4);
    const result = move(state, config, 's', { q: to[0], r: to[1] }).state;
    assert.equal(result.drawState.noProgress, 5);
    assert.equal(result.drawState.positions.length, 6);
  }
  config.stats.archer.fortitude = 20; config.stats.defenseLamp.fortitude = 20;
  const state = position(); state.pieces.push(piece('a', 'archer', 0, 0, 4));
  const first = move(state, config, 'a', { q: 0, r: 5 }).state;
  assert.equal(first.drawState.noProgress, 1);
  assert.equal(first.pieces.find(p => p.id === 'a').archerReachedFarEdge, true);
  const reply = move(first, config, 'rf', { q: -2, r: 4 }).state;
  assert.equal(reply.drawState.noProgress, 2);
  assert.equal(move(reply, config, 'a', { q: 0, r: 4 }).state.drawState.noProgress, 3);
});

test('damage without a casualty does not reset the quiet clock', () => {
  const config = quietConfig(); config.stats.archer.damage = 2;
  const state = position();
  Object.assign(state.pieces[1], { q: 0, r: 0 });
  Object.assign(state.pieces[3], { q: 0, r: 3 });
  const result = move(state, config, 'bf', { q: 2, r: -4 });
  assert.equal(result.deaths.length, 0);
  assert.equal(result.report.get('ba').incoming, 2);
  assert.equal(result.state.drawState.noProgress, 1);
});

test('a casualty resets the clock; eliminating the last combat unit wins before a draw', () => {
  const config = quietConfig(); config.stats.archer.damage = 10;
  const state = position();
  state.pieces.find(p => p.id === 'ba').q = 0; state.pieces.find(p => p.id === 'ba').r = 0;
  state.pieces.find(p => p.id === 'ra').q = 0; state.pieces.find(p => p.id === 'ra').r = 2;
  const result = move(state, config, 'bf', { q: 2, r: -4 });
  assert.equal(result.state.drawState.noProgress, 0);
  assert.ok(result.deaths.length > 0);
  assert.equal(result.state.drawReason, undefined);
  assert.equal(result.state.winner, 'draw', 'simultaneous combat elimination keeps the existing double-defeat result');
  const oneSided = position();
  oneSided.pieces[1] = piece('bs', 'shield', 0, 0, 0);
  oneSided.pieces[3] = piece('rs', 'shield', 1, 0, 2);
  config.stats.shield.damage = 10; config.stats.shield.range = 1;
  config.stats.shield.fortitude = 20;
  oneSided.pieces[3].type = 'archer'; config.stats.archer.damage = 0;
  const win = move(oneSided, config, 'bs', { q: 0, r: 1 }).state;
  assert.equal(win.winner, 0);
  assert.ok(win.pieces.some(p => p.id === 'rf'), 'the surviving enemy flag does not prevent defeat');
});

test('a permitted pass counts as a quiet half-move and respects the repetition rule', () => {
  const config = quietConfig(); config.experiments.allowPass = true;
  let state = position();
  for (let i = 0; i < 6; i++) state = pass(state, config).state;
  assert.equal(state.winner, 'draw'); assert.equal(state.drawReason, 'repetition');
  assert.equal(state.drawState.noProgress, 6);
});

test('a blocked opponent loses even when the quiet limit is reached on that move', () => {
  const config = quietConfig(); config.geometry = 'square'; config.size = 6; config.drawRules.noProgress = 1;
  const state = { pieces: [], turn: 0, ply: 0, winner: null };
  for (let q = 0; q < 6; q++) for (let r = 0; r < 6; r++) {
    if (q === 0 && r === 1) continue;
    const team = q === 5 && r >= 4 ? 1 : 0;
    const type = q === 5 && r === 5 || q === 1 && r === 1 ? 'archer' : 'defenseLamp';
    state.pieces.push(piece(`p${q}-${r}`, type, team, q, r));
  }
  const final = move(state, config, 'p0-0', { q: 0, r: 1 }).state;
  assert.equal(final.drawState.noProgress, 1);
  assert.equal(final.winner, 0); assert.equal(final.drawReason, undefined);
  assert.deepEqual(validateState(final, config), final);
});

test('all bot difficulty policies treat repetition and casualty-clock termination as defeat', () => {
  const config = quietConfig(); config.drawRules.noProgress = 1; config.archerEdgeDamageBonus = 0;
  for (const options of [{ depth: 2 }, { depth: 2, forgiving: true }, { depth: 4 }]) {
    const choice = chooseBotAction(position(), config, options);
    assert.ok(choice.action); assert.ok(choice.stats.score < -1e6, 'both sides lose rather than receive a neutral score');
    const final = move(position(), config, choice.action.id, choice.action.to).state;
    assert.equal(final.winner, 'draw'); assert.equal(final.drawReason, 'no-progress');
  }
});

test('historical configs keep old replay rules and malformed tracking is rejected', () => {
  const config = quietConfig(); delete config.drawRules;
  let state = position(); for (let i = 0; i < 5; i++) state = cycle(state, config);
  assert.equal(state.winner, null); assert.equal(state.drawState, undefined);
  for (const tracking of [null, { noProgress: -1, positions: [] }, { noProgress: 2, positions: [] }]) {
    assert.throws(() => validateState({ ...position(), drawState: tracking }, DEFAULT_CONFIG), /история ничьей/);
  }
  assert.throws(() => validateConfig({ ...DEFAULT_CONFIG, drawRules: { repetition: 4, noProgress: 0 } }), /Полуходы/);
});

test('Basics contains the proofread user wording and mutual-defeat rules', () => {
  const source = fs.readFileSync(new URL('../dist/guide-controller.js', import.meta.url), 'utf8').replaceAll('\u00a0', ' ');
  for (const text of ['Как играть', 'Как проиграть', 'Не надо показывать своим фишкам кого бить', 'приводит к немедленному поражению', 'погибли все боевые фигуры', 'К боевым относятся щитоносцы и лукари.', 'На среднем поле к ним добавляются конные лучники и тяжёлая конница.', 'поражением обеих сторон', '100 ходов подряд без гибели фигур', 'Ничьих нет. Ничья — это когда обе стороны проиграли.']) assert.ok(source.includes(text), text);
  assert.ok(!source.includes('первое получение ветеранства'));
  assert.ok(source.includes('Если атакованная фигура выжила, этот урон не переносится на следующий ход.'));
});

test('historical draw rules still reset on progress and end in a neutral draw', () => {
  const config = quietConfig(); delete config.drawRules.progress; delete config.drawRules.outcome;
  let state = position(); state.pieces.push(piece('s', 'shield', 0, 0, -2));
  state = cycle(state, config);
  assert.equal(move(state, config, 's', { q: 0, r: -1 }).state.drawState.noProgress, 0);
  let repeated = position(); for (let i = 0; i < 3; i++) repeated = cycle(repeated, config);
  assert.equal(repeated.winner, 'draw'); assert.equal(repeated.mutualDefeat, undefined);
  assert.deepEqual(validateState(repeated, config), repeated);
});
