import test from 'node:test';
import assert from 'node:assert/strict';
import { positionAdvantage } from '../dist/bot.js';
import { analyze, createGame, move } from '../dist/engine.js';
import { SMALL_PLAYTEST_CONFIG, CAVALRY_CONFIG, WIDE_PLAYTEST_CONFIG } from '../dist/rules.js';

const score = (state, config) => positionAdvantage(state, config, analyze(state, config));

test('both starting turns are even on all three boards', () => {
  for (const config of [SMALL_PLAYTEST_CONFIG, CAVALRY_CONFIG, WIDE_PLAYTEST_CONFIG]) {
    const state = createGame(config);
    for (const turn of [0, 1]) assert.equal(score({ ...state, turn }, config), 0);
  }
});

test('a positional gain without captures changes sign on rotation, not on a change of turn', () => {
  const config = CAVALRY_CONFIG, start = { ...createGame(config), turn: 1 };
  const archer = start.pieces.find(p => p.q === -1 && p.r === 4);
  const { state, deaths } = move(start, config, archer.id, { q: 0, r: 1 });
  assert.equal(deaths.length, 0);
  const lead = score(state, config);
  assert.ok(lead > 0 && lead < 100);
  assert.equal(score({ ...state, turn: 1 }, config), lead);
  const pieces = state.pieces.map(p => ({ ...p, team: 1 - p.team, q: -p.q, r: -p.r }));
  assert.equal(score({ ...state, pieces }, config), -lead);
});

test('one extra archer is worth about 100 points and game results have no numeric score', () => {
  const config = CAVALRY_CONFIG, state = createGame(config);
  const missing = state.pieces.find(piece => piece.team === 1 && piece.type === 'archer');
  state.pieces.splice(state.pieces.indexOf(missing), 1);
  const lead = score(state, config);
  assert.ok(lead < -90 && lead > -110);
  for (const winner of [0, 1, 'draw']) assert.equal(score({ ...state, winner }, config), null);
});
