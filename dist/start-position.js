import { createGame, isCombatUnit, validateConfig, validateState } from './engine.js';

// IDs and game history do not describe the deployment. Missing/false promotion
// flags and missing/null groups have the same meaning to the rules engine.
export function deploymentKey(state) {
  return JSON.stringify(state.pieces.map(piece => JSON.stringify([
    piece.type, piece.team, piece.q, piece.r, piece.group ?? null, piece.reachedFarEdge === true, piece.archerReachedFarEdge === true
  ])).sort());
}

export function classifyPosition(state, inputConfig) {
  const config = validateConfig(inputConfig), position = validateState(state, config);
  let standard;
  try {
    standard = createGame(config);
  } catch {
    // A valid editor configuration can have no standard deployment (for
    // example, an empty army). It can still describe a custom draft.
    return 'custom';
  }
  return deploymentKey(position) === deploymentKey(validateState(standard, config)) ? 'default' : 'custom';
}

export function prepareStartPosition(state, inputConfig, turn) {
  const config = validateConfig(inputConfig), position = validateState(state, config);
  if (![0, 1].includes(turn)) throw new Error('Выбери, какая сторона ходит первой: Синие или Красные');
  const flagRequired = config.victoryCondition === 'flag-or-combat';
  if (flagRequired && ![0, 1].every(team => position.pieces.filter(p => p.team === team && p.type === 'defenseLamp').length === 1)) throw new Error('Для начала игры нужно ровно одно знамя у каждой стороны');
  const combatOnly = flagRequired || config.victoryCondition === 'combat-units';
  if (![0, 1].every(team => position.pieces.some(piece => piece.team === team && (!combatOnly || isCombatUnit(piece))))) {
    if (!combatOnly) throw new Error('Для начала игры нужна хотя бы одна фигура у каждой стороны');
    throw new Error(config.army.riders
      ? 'Для начала игры нужна хотя бы одна боевая фигура у каждой стороны'
      : 'Для начала игры нужен хотя бы один щитоносец или лукарь у каждой стороны');
  }
  delete position.drawState; delete position.drawReason; delete position.mutualDefeat;
  return validateState({ ...position, turn, ply: 0, winner: null }, config);
}
