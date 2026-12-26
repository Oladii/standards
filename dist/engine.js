import { TYPES, CAVALRY_CONFIG, DEFAULT_CONFIG, WIDE_PLAYTEST_CONFIG, PREVIOUS_WIDE_SUPPORT_CONFIG, PREVIOUS_CENTER_GAP_WIDE_CONFIG, PREVIOUS_TRIMMED_WIDE_CONFIG, PREVIOUS_FILLED_WIDE_CONFIG, PREVIOUS_TWO_RANK_WIDE_CONFIG, PREVIOUS_SINGLE_RANK_WIDE_CONFIG, PREVIOUS_WIDE_PLAYTEST_CONFIG, SMALL_PLAYTEST_CONFIG, PREVIOUS_SMALL_PLAYTEST_CONFIG, PREVIOUS_SCOUT_CONFIG } from './rules.js';
export const clone = value => JSON.parse(JSON.stringify(value));
export const key = (q, r) => `${q},${r}`;
const HEX_DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
const SQUARE_DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SUPPORT_TYPES = ['attackLamp', 'defenseLamp', 'scoutLamp', 'horn'];
const SUPPORT_BITS = { attackLamp: 1, defenseLamp: 2, scoutLamp: 4, horn: 8 };
export const directions = config => config.geometry === 'hex' ? HEX_DIRS : SQUARE_DIRS.slice(0, config.experiments.squareDiagonals ? 8 : 4);
const farRow = (team, config) => config.geometry === 'hex' ? (team === 0 ? config.size : -config.size) : (team === 0 ? config.size - 1 : 0);
export const shieldCanRetreat = (piece, config) => piece.type === 'shield' && (piece.reachedFarEdge === true || piece.r === farRow(piece.team, config));
// Permanent personal archer promotion, independent of shield veteran auras.
export const archerHasEdgeBonus = (piece, config) => piece.type === 'archer' && config.archerEdgeDamageBonus > 0 && (piece.archerReachedFarEdge === true || piece.r === farRow(piece.team, config));
const promotionStats = config => config.shieldPromotion ?? PREVIOUS_SCOUT_CONFIG.shieldPromotion;
const alliedPromotionStats = config => promotionStats(config).allies ?? promotionStats(config);
export const isCavalry = piece => piece.type === 'rider' || piece.type === 'heavy';
export const isCombatUnit = piece => piece.type === 'shield' || piece.type === 'archer' || isCavalry(piece);
export function winnerForPieces(pieces, config) {
  const alive = [0, 1].map(team => config.victoryCondition === 'flag-or-combat'
    ? pieces.some(p => p.team === team && isCombatUnit(p)) && pieces.some(p => p.team === team && p.type === 'defenseLamp')
    : pieces.some(piece => piece.team === team && (config.victoryCondition !== 'combat-units' || isCombatUnit(piece))));
  return !alive[0] && !alive[1] ? 'draw' : !alive[0] ? 1 : !alive[1] ? 0 : null;
}
// Interchangeable pieces have no identity in a repetition; permanent movement
// and attack rights do. The side to move is part of the position as well.
export function drawPositionKey(state, config) {
  // Validated boards fit coordinates -12..12: fixed-width base36 encodes the
  // exact state without a hash collision or large repeated save-game strings.
  return `${state.turn}${state.pieces.map(p => (TYPES.indexOf(p.type) + TYPES.length * p.team
    + (shieldCanRetreat(p, config) || archerHasEdgeBonus(p, config) ? 2 * TYPES.length : 0)).toString(36)
    + (p.q + 12).toString(36) + (p.r + 12).toString(36)).sort().join('')}`;
}
function drawResult(state, config) {
  if (!config.drawRules || !state.drawState) return;
  const { positions, noProgress } = state.drawState;
  const current = positions.at(-1);
  if (positions.filter(position => position === current).length >= config.drawRules.repetition) return 'repetition';
  if (noProgress >= config.drawRules.noProgress) return 'no-progress';
}
function advanceDrawTracking(state, previous, config, moving) {
  if (!config.drawRules) return;
  const moved = moving && state.pieces.find(piece => piece.id === moving.id);
  const promoted = moved && (!shieldCanRetreat(moving, config) && shieldCanRetreat(moved, config)
    || !archerHasEdgeBonus(moving, config) && archerHasEdgeBonus(moved, config));
  const shieldAdvance = moving?.type === 'shield' && !shieldCanRetreat(moving, config)
    && (moved?.r - moving.r) * (moving.team === 0 ? 1 : -1) > 0;
  const progress = state.pieces.length < previous.pieces.length || config.drawRules.progress !== 'casualties' && (promoted || shieldAdvance);
  const beforeKey = drawPositionKey(previous, config), afterKey = drawPositionKey(state, config);
  // A changed editor position starts a fresh history. Histories are immutable
  // and bounded by the no-progress limit, so search children share their strings.
  const before = previous.drawState?.positions.at(-1) === beforeKey ? previous.drawState : { noProgress: 0, positions: [beforeKey] };
  state.drawState = progress ? { noProgress: 0, positions: [afterKey] }
    : { noProgress: before.noProgress + 1, positions: [...before.positions, afterKey] };
  delete state.drawReason;
  delete state.mutualDefeat;
  const reason = drawResult(state, config);
  if (state.winner === null && reason) {
    // Keep the historical wire value: "draw" also represents both sides losing.
    state.winner = 'draw'; state.drawReason = reason;
    if (config.drawRules.outcome === 'mutual-defeat') state.mutualDefeat = true;
  }
}
const hexContains = (q, r, size, sideExtension = 0) => Math.abs(r) <= size && Math.max(Math.abs(q), Math.abs(q + r)) <= size + sideExtension;
export function cells(config) {
  const out = [];
  if (config.geometry === 'hex') {
    const { size, hexSideExtension = 0 } = config;
    const span = size + hexSideExtension;
    for (let q = -span; q <= span; q++) for (let r = -size; r <= size; r++) {
      if (hexContains(q, r, size, hexSideExtension)) out.push({ q, r });
    }
  } else for (let q = 0; q < config.size; q++) for (let r = 0; r < config.size; r++) out.push({ q, r });
  return out;
}
export function distance(a, b, config) {
  const q = a.q - b.q, r = a.r - b.r;
  if (config.geometry === 'hex') return Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  return config.experiments.squareDiagonals ? Math.max(Math.abs(q), Math.abs(r)) : Math.abs(q) + Math.abs(r);
}
export function validateConfig(input) {
  const config = clone(input);
  if (!config || !['hex', 'square'].includes(config.geometry)) throw new Error('Неизвестный тип поля');
  const number = (n, min, max, label) => { if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label}: нужно целое число от ${min} до ${max}`); };
  number(config.size, config.geometry === 'hex' ? 3 : 6, config.geometry === 'hex' ? 7 : 12, 'Размер поля');
  if (config.hexSideExtension !== undefined) number(config.hexSideExtension, config.geometry === 'hex' ? -1 : 0, config.geometry === 'hex' ? 5 : 0, 'Размер поля');
  if (config.nonStackingSupportAuras !== undefined && typeof config.nonStackingSupportAuras !== 'boolean') throw new Error('Неполные настройки');
  if (config.isolateSupport !== undefined && typeof config.isolateSupport !== 'boolean') throw new Error('Неверное правило аур поддержки');
  if (config.archerEdgeDamageBonus !== undefined) number(config.archerEdgeDamageBonus, 0, 20, 'Усиление лукаря за край');
  config.auraDefenseCap ??= -1;
  number(config.auraDefenseCap, -1, 20, 'Предел бонуса стойкости от аур');
  if (config.drumShieldMoveBonus !== undefined) number(config.drumShieldMoveBonus, 0, 6, 'Бонус шага от барабана');
  if (config.drumMoveAllies !== undefined && typeof config.drumMoveAllies !== 'boolean') throw new Error('Неверное правило шага союзников');
  if (config.centerArchers !== undefined && typeof config.centerArchers !== 'boolean') throw new Error('Неверная расстановка лукарей');
  if (config.shieldDefenseOnly !== undefined && typeof config.shieldDefenseOnly !== 'boolean') throw new Error('Неверное правило защиты щитоносцев');
  if (config.victoryCondition !== undefined && !['all-units', 'combat-units', 'flag-or-combat'].includes(config.victoryCondition)) throw new Error('Неизвестное условие окончания партии');
  // Missing drawRules identifies historical rulesets; their replays retain
  // their original result. All three current presets enable the same limits.
  if (config.drawRules !== undefined) {
    if (!config.drawRules || typeof config.drawRules !== 'object' || Array.isArray(config.drawRules)) throw new Error('Неверные правила ничьей');
    number(config.drawRules.repetition, 2, 10, 'Повторения позиции');
    number(config.drawRules.noProgress, 1, 1000, 'Полуходы без прогресса');
    if (config.drawRules.progress !== undefined && config.drawRules.progress !== 'casualties') throw new Error('Неизвестное правило сброса счётчика');
    if (config.drawRules.outcome !== undefined && config.drawRules.outcome !== 'mutual-defeat') throw new Error('Неизвестный исход застоя');
  }
  if (config.deploymentOffset !== undefined) number(config.deploymentOffset, 0, 1, 'Отступ начальной расстановки');
  if (!config.army || !config.stats || !config.experiments) throw new Error('Неполные настройки');
  // Historical saves have no scout; extend the schema without adding units to a running game.
  config.army.scoutLamps ??= 0;
  config.stats.scoutLamp ??= clone(PREVIOUS_SCOUT_CONFIG.stats.scoutLamp);
  for (const field of ['groups', 'shields', 'archers', 'attackLamps', 'defenseLamps', 'scoutLamps']) number(config.army[field], 0, field === 'groups' ? 6 : 12, 'Состав армии');
  for (const field of ['centralShields', 'rearArchers', 'rearShields']) if (config.army[field] !== undefined) number(config.army[field], 0, 12, 'Фигуры в центре');
  if (config.army.rearSupportOffset !== undefined) number(config.army.rearSupportOffset, 0, 1, 'Отступ поддержки');
  if (config.army.horns !== undefined) number(config.army.horns, 0, 12, 'Горны');
  for (const type of TYPES) {
    if (type === 'rider' && !config.army.riders || type === 'heavy' && !config.army.heavy) continue;
    // Old imported configurations may omit the horn schema when no horns are present.
    if (type === 'horn' && !config.stats.horn && !(config.army.horns > 0)) continue;
    const stats = config.stats[type];
    if (!stats) throw new Error('В настройках отсутствует тип фигуры');
    for (const field of ['move', 'damage', 'range', 'fortitude', 'aura', 'damageBonus', 'rangeBonus', 'defenseBonus']) {
      number(stats[field], field === 'move' ? 1 : 0, field === 'move' ? 6 : 20, `${type}.${field}`);
    }
  }
  const unsupported = {
    shield: ['damageBonus', 'rangeBonus'],
    archer: ['rangeBonus', 'defenseBonus'],
    attackLamp: ['defenseBonus'],
    ...(config.stats.horn ? { horn: ['damage', 'range', 'defenseBonus'] } : {}),
    scoutLamp: ['damageBonus', 'defenseBonus'],
    defenseLamp: ['damage', 'range', 'damageBonus', 'rangeBonus']
  };
  for (const [type, fields] of Object.entries(unsupported)) for (const field of fields) {
    if (config.stats[type][field] !== 0) throw new Error(`${type} не поддерживает параметр ${field}: требуется 0`);
  }
  config.shieldPromotion ??= clone(PREVIOUS_SCOUT_CONFIG.shieldPromotion);
  config.shieldPromotion.maxRange ??= PREVIOUS_SCOUT_CONFIG.shieldPromotion.maxRange;
  for (const field of ['aura', 'damageBonus', 'rangeBonus', 'defenseBonus', 'maxRange']) number(config.shieldPromotion[field], 0, 20, `shieldPromotion.${field}`);
  if (config.shieldPromotion.allies !== undefined) {
    if (!config.shieldPromotion.allies || typeof config.shieldPromotion.allies !== 'object' || Array.isArray(config.shieldPromotion.allies)) throw new Error('Неверная аура ветерана для союзников');
    for (const field of ['aura', 'damageBonus', 'rangeBonus', 'defenseBonus']) number(config.shieldPromotion.allies[field], 0, 20, `shieldPromotion.allies.${field}`);
  }
  for (const field of Object.keys(DEFAULT_CONFIG.experiments)) if (typeof config.experiments[field] !== 'boolean') throw new Error('Неверный переключатель правила');
  config.version = 1;
  return config;
}
export function validateState(input, config) {
  const state = clone(input);
  if (!state || !Array.isArray(state.pieces) || ![0, 1].includes(state.turn)) throw new Error('Неверная позиция');
  if (!Number.isInteger(state.ply) || state.ply < 0) throw new Error('Неверный номер хода');
  const board = new Set(cells(config).map(c => key(c.q, c.r))), positions = new Set(), ids = new Set();
  for (const p of state.pieces) {
    if (!p || !TYPES.includes(p.type) || !config.stats[p.type] || ![0, 1].includes(p.team) || typeof p.id !== 'string' || !/^[\w-]{1,60}$/.test(p.id)) throw new Error('Неверная фигура');
    const pos = key(p.q, p.r);
    if (!Number.isInteger(p.q) || !Number.isInteger(p.r) || !board.has(pos) || positions.has(pos) || ids.has(p.id)) throw new Error('Позиция содержит пересечение фигур или клетку вне поля');
    positions.add(pos); ids.add(p.id);
    if (p.group != null && (!Number.isInteger(p.group) || p.group < 1 || p.group > 100)) throw new Error('Неверная группа');
    if (p.reachedFarEdge !== undefined && (p.type !== 'shield' || typeof p.reachedFarEdge !== 'boolean')) throw new Error('Неверный признак достижения края щитоносцем');
    if (shieldCanRetreat(p, config)) p.reachedFarEdge = true;
    if (p.archerReachedFarEdge !== undefined && (p.type !== 'archer' || typeof p.archerReachedFarEdge !== 'boolean')) throw new Error('Неверный признак достижения края лукарем');
    if (archerHasEdgeBonus(p, config)) p.archerReachedFarEdge = true;
  }
  if (![null, 0, 1, 'draw'].includes(state.winner)) throw new Error('Неверный результат партии');
  if (['combat-units', 'flag-or-combat'].includes(config.victoryCondition) || config.drawRules && state.drawReason) state.winner = winnerForPieces(state.pieces, config);
  state.winner ??= winnerForBlockedTurn(state, config);
  delete state.drawReason;
  delete state.mutualDefeat;
  if (config.drawRules && state.drawState !== undefined) {
    const tracking = state.drawState;
    if (!tracking || !Number.isInteger(tracking.noProgress) || tracking.noProgress < 0 || tracking.noProgress > Math.min(state.ply, config.drawRules.noProgress)
      || !Array.isArray(tracking.positions) || tracking.positions.length !== tracking.noProgress + 1
      || tracking.positions.some(position => typeof position !== 'string' || position.length !== 1 + 3 * state.pieces.length || !/^[01][0-9a-z]*$/.test(position))) throw new Error('Неверная история ничьей');
    if (tracking.positions.at(-1) !== drawPositionKey(state, config)) delete state.drawState;
    const reason = drawResult(state, config);
    if (state.winner === null && reason) {
      state.winner = 'draw'; state.drawReason = reason;
      if (config.drawRules.outcome === 'mutual-defeat') state.mutualDefeat = true;
    }
  }
  return state;
}
function roundCube(q, r) {
  const s = -q - r;
  let rq = Math.round(q), rr = Math.round(r), rs = Math.round(s);
  const dq = Math.abs(rq - q), dr = Math.abs(rr - r), ds = Math.abs(rs - s);
  if (dq > dr && dq > ds) rq = -rr - rs; else if (dr > ds) rr = -rq - rs;
  return { q: rq, r: rr };
}
export function lineBetween(a, b, config) {
  const steps = config.geometry === 'hex' ? distance(a, b, config) : Math.max(Math.abs(a.q - b.q), Math.abs(a.r - b.r));
  if (!steps) return [{ q: a.q, r: a.r }];
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const q = a.q + (b.q - a.q) * t, r = a.r + (b.r - a.r) * t;
    const c = config.geometry === 'hex' ? roundCube(q + 1e-6, r + 1e-6) : { q: Math.round(q), r: Math.round(r) };
    if (!out.length || key(c.q, c.r) !== key(out.at(-1).q, out.at(-1).r)) out.push(c);
  }
  return out;
}
export function isRay(a, b, config) {
  const dq = b.q - a.q, dr = b.r - a.r;
  if (dq === 0 && dr === 0) return false;
  if (dq === 0 || dr === 0) return true;
  return config.geometry === 'hex' ? dq === -dr : config.experiments.squareDiagonals && Math.abs(dq) === Math.abs(dr);
}
function auraBlocked(a, b, state, config, occupied) {
  if (config.experiments.aurasThroughShields) return false;
  const line = lineBetween(a, b, config);
  if (line.length <= 2) return false;
  occupied ??= new Map(state.pieces.map(p => [key(p.q, p.r), p]));
  for (let i = 1; i < line.length - 1; i++) {
    const c = line[i];
    if (occupied.get(key(c.q, c.r))?.type === 'shield') return true;
  }
  return false;
}
export function auraReaches(source, target, state, config, occupied) {
  if (config.isolateSupport && SUPPORT_TYPES.includes(source.type) && SUPPORT_TYPES.includes(target.type)) return false;
  // Empty cells still describe coverage; actual non-shield recipients get no ordinary shield aura.
  if (config.shieldDefenseOnly && source.type === 'shield' && target.type && target.type !== 'shield' && !shieldCanRetreat(source, config)) return false;
  const radius = shieldCanRetreat(source, config) ? alliedPromotionStats(config).aura : config.stats[source.type].aura;
  const separation = distance(source, target, config);
  const areaAura = SUPPORT_TYPES.includes(source.type);
  return separation > 0 && separation <= radius && (areaAura || isRay(source, target, config)) && !auraBlocked(source, target, state, config, occupied);
}
export function effective(piece, state, config, occupied, auraSources = state.pieces) {
  const stats = config.stats[piece.type];
  const sources = [];
  let appliedSupport = 0;
  const veteran = shieldCanRetreat(piece, config), promotion = promotionStats(config);
  let damageBonus = veteran ? promotion.damageBonus : archerHasEdgeBonus(piece, config) ? config.archerEdgeDamageBonus : 0, rangeBonus = veteran ? promotion.rangeBonus : 0, defenseBonus = veteran ? promotion.defenseBonus : 0;
  let veteranSupport = false, moveBonus = 0, drumHornRange = 0;
  for (const source of auraSources) {
    if (source.id === piece.id || source.team !== piece.team || !TYPES.includes(source.type)) continue;
    const veteranSource = shieldCanRetreat(source, config);
    const aura = veteranSource ? alliedPromotionStats(config) : config.stats[source.type];
    if (aura.aura === 0 || !auraReaches(source, piece, state, config, occupied)) continue;
    if (config.nonStackingSupportAuras) {
      const bit = SUPPORT_BITS[source.type] ?? 0;
      if (appliedSupport & bit) continue;
      appliedSupport |= bit;
    }
    if (veteranSource) veteranSupport = true;
    sources.push(source.id);
    if (source.type === 'attackLamp' && (config.drumMoveAllies === true || piece.type === 'shield')) moveBonus += config.drumShieldMoveBonus ?? 0;
    if (['attackLamp', 'archer', 'scoutLamp', 'horn'].includes(source.type) || veteranSource) {
      damageBonus += aura.damageBonus;
      if (config.stats.horn?.rangeBonus && (source.type === 'attackLamp' || source.type === 'horn')) {
        if (piece.type === 'archer' || piece.type === 'rider') drumHornRange = Math.max(drumHornRange, aura.rangeBonus);
      } else if (piece.type !== 'shield' && piece.type !== 'heavy') rangeBonus += aura.rangeBonus;
    }
    if ((['shield', 'defenseLamp'].includes(source.type) || veteranSource) && (!config.shieldDefenseOnly || source.type !== 'shield' || piece.type === 'shield')) defenseBonus += aura.defenseBonus;
  }
  rangeBonus += drumHornRange;
  if ((config.auraDefenseCap ?? -1) >= 0) {
    const personal = veteran ? promotion.defenseBonus : 0;
    defenseBonus = personal + Math.min(config.auraDefenseCap, defenseBonus - personal);
  }
  const support = SUPPORT_TYPES.includes(piece.type);
  const armedCommander = piece.type === 'scoutLamp' && stats.damage > 0 && stats.range > 0;
  const canAttack = !support || armedCommander || veteranSupport;
  const damage = canAttack ? stats.damage + damageBonus : 0;
  // An armed commander keeps its base attack reach; auras still grant its
  // damage, defense and movement. Legacy unarmed support keeps veteran range.
  const range = !canAttack ? 0 : armedCommander ? stats.range : support && stats.range === 0 ? Math.min(rangeBonus, 1) : piece.type === 'shield' ? Math.min(stats.range + rangeBonus, promotion.maxRange ?? PREVIOUS_SCOUT_CONFIG.shieldPromotion.maxRange) : stats.range + rangeBonus;
  return { damage, range, fortitude: stats.fortitude + defenseBonus, aura: veteran ? alliedPromotionStats(config).aura : stats.aura, move: stats.move + moveBonus, damageBonus: canAttack ? damageBonus : 0, rangeBonus: Math.max(0, range - stats.range), defenseBonus, sources };
}
export function attacks(attacker, target, state, config, stats = effective(attacker, state, config), occupied) {
  if (attacker.id === target.id || attacker.team === target.team || stats.damage <= 0) return false;
  if (!isRay(attacker, target, config)) return false;
  const steps = distance(attacker, target, config);
  if (steps > stats.range) return false;
  if (steps === 1) return true;
  // An attack follows one grid direction. Its intermediate cells can be
  // visited directly without building and rounding a generic line.
  occupied ??= new Map(state.pieces.map(p => [key(p.q, p.r), p]));
  const dq = Math.sign(target.q - attacker.q), dr = Math.sign(target.r - attacker.r);
  for (let step = 1; step < steps; step++) {
    const blocker = occupied.get(key(attacker.q + step * dq, attacker.r + step * dr));
    if (!blocker) continue;
    if (blocker.team === attacker.team ? !config.experiments.allyShotsPass
      : blocker.type === 'shield' && (attacker.type !== 'attackLamp' || config.experiments.lampShieldBlocking)) return false;
  }
  return true;
}
export const isLethalDamage = (incoming, fortitude) => incoming > 0 && incoming >= fortitude;
export function analyze(state, config, reusePower, reuseAttacks) {
  // One occupancy index per calculation; positions remain editable between calls.
  const result = new Map(), occupied = new Map();
  const teams = [[], []], auraSources = [[], []];
  for (const piece of state.pieces) {
    occupied.set(key(piece.q, piece.r), piece);
    teams[piece.team].push(piece);
    if (config.stats[piece.type].aura > 0 || shieldCanRetreat(piece, config)) auraSources[piece.team].push(piece);
  }
  for (const piece of state.pieces) {
    const power = reusePower?.(piece) ?? effective(piece, state, config, occupied, auraSources[piece.team]);
    // Powers may themselves be previous combat records. Copy only the power
    // fields into a stable record shape instead of spreading and overwriting
    // the old incoming/attackers/dead fields at every search node.
    result.set(piece.id, {
      damage: power.damage, range: power.range, fortitude: power.fortitude,
      aura: power.aura, move: power.move, damageBonus: power.damageBonus,
      rangeBonus: power.rangeBonus, defenseBonus: power.defenseBonus,
      sources: power.sources, incoming: 0, attackers: [], dead: false
    });
  }
  for (const attacker of state.pieces) {
    const power = result.get(attacker.id);
    if (power.damage <= 0 || power.range <= 0) continue;
    const hits = reuseAttacks?.(attacker, power);
    if (hits !== undefined) {
      for (const hit of hits) {
        const record = result.get(hit.target);
        record.incoming += power.damage;
        record.attackers.push(hit.attacker);
      }
      continue;
    }
    for (const target of teams[1 - attacker.team]) {
      if (!attacks(attacker, target, state, config, power, occupied)) continue;
      const record = result.get(target.id);
      record.incoming += power.damage;
      record.attackers.push({ id: attacker.id, damage: power.damage, type: attacker.type });
    }
  }
  for (const record of result.values()) record.dead = isLethalDamage(record.incoming, record.fortitude);
  return result;
}
// Hover/focus inspection uses the same pre-removal report as combat.
export function inspectCell(state, config, cell, selectedId = null, currentReport = analyze(state, config)) {
  const occupant = state.pieces.find(p => p.q === cell.q && p.r === cell.r);
  if (occupant) return { piece: occupant, position: state, report: currentReport, isPreview: false };
  const selected = state.pieces.find(p => p.id === selectedId);
  const route = selected && state.winner === null && selected.team === state.turn ? reachable(selected, state, config).find(c => c.q === cell.q && c.r === cell.r) : null;
  if (route) {
    const position = clone(state), piece = position.pieces.find(p => p.id === selectedId);
    piece.q = cell.q; piece.r = cell.r;
    if (route.reachedFarEdge) piece.reachedFarEdge = true;
    if (route.archerReachedFarEdge) piece.archerReachedFarEdge = true;
    return { piece, position, report: analyze(position, config), isPreview: true };
  }
  return { piece: selected || null, position: state, report: currentReport, isPreview: false };
}
export function resolve(state, config) {
  return resolveOwnedState(clone(state), config, state);
}
// The caller owns this copy. A move already cloned its input before placement.
function resolveOwnedState(next, config, state = next, reusePower, reuseAttacks) {
  const report = analyze(state, config, reusePower, reuseAttacks);
  const deaths = [];
  for (const piece of state.pieces) {
    const record = report.get(piece.id);
    if (record.dead) deaths.push({ ...piece, incoming: record.incoming, fortitude: record.fortitude });
  }
  if (deaths.length) {
    const removed = new Set(deaths.map(p => p.id));
    next.pieces = next.pieces.filter(p => !removed.has(p.id));
  }
  next.winner = winnerForPieces(next.pieces, config);
  return { state: next, deaths, report };
}
function movementSearch(piece, state, config, includePath = false, includeArea = false, stopAtFirst = false, power) {
  const mounted = isCavalry(piece);
  const occupied = new Map();
  for (const unit of state.pieces) occupied.set(key(unit.q, unit.r), unit);
  const unlocked = shieldCanRetreat(piece, config) || archerHasEdgeBonus(piece, config);
  // Fix the allowance at the start, even when the destination leaves the aura.
  const movementAllowance = (power ?? effective(piece, state, config, occupied)).move;
  const seen = new Set([`${key(piece.q, piece.r)}:${unlocked}`]), out = new Map(), queue = [{ q: piece.q, r: piece.r, steps: 0, unlocked }];
  const parents = includePath ? [-1] : null, endpoints = includePath ? new Map() : null;
  const area = includeArea ? new Map([[key(piece.q, piece.r), { q: piece.q, r: piece.r }]]) : null;
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    if (current.steps >= movementAllowance) continue;
    // Crossing uses two ordinary steps. While over the enemy, the only
    // permitted next step continues straight onto an unoccupied cell.
    for (const [dq, dr] of current.crossing ? [current.crossing] : directions(config)) {
      if (piece.type === 'shield' && !unlocked && dr * (piece.team === 0 ? 1 : -1) < 0) continue;
      const q = current.q + dq, r = current.r + dr, pos = key(q, r);
      const reached = (piece.type === 'shield' ? unlocked : current.unlocked) || ((piece.type === 'shield' || piece.type === 'archer' && config.archerEdgeDamageBonus > 0) && r === farRow(piece.team, config));
      // Shield promotion depends on the endpoint; it cannot unlock retreat mid-action.
      const routeUnlocked = piece.type === 'shield' ? unlocked : reached;
      const visit = `${pos}:${routeUnlocked}${current.crossed ? ':crossed' : ''}`;
      const onBoard = Number.isInteger(q) && Number.isInteger(r) && (config.geometry === 'hex'
        ? hexContains(q, r, config.size, config.hexSideExtension)
        : q >= 0 && r >= 0 && q < config.size && r < config.size);
      if (!onBoard || seen.has(visit)) continue;
      area?.set(pos, { q, r });
      const blocking = occupied.get(pos);
      if (current.crossing && blocking) continue;
      if (blocking && blocking.team !== piece.team) {
        if (!mounted || current.crossed || current.steps + 2 > movementAllowance) continue;
        // Different directions through one enemy have different landing cells.
        queue.push({ q, r, steps: current.steps + 1, unlocked: false, crossed: true, crossing: [dq, dr] });
        if (parents) parents.push(i);
        continue;
      }
      seen.add(visit); queue.push({ q, r, steps: current.steps + 1, unlocked: routeUnlocked, crossed: current.crossed });
      if (parents) parents.push(i);
      // Archers retain an edge-touch bonus; shield promotion is endpoint-only.
      if (!blocking && (!out.has(pos) || reached && !out.get(pos).reachedFarEdge && !out.get(pos).archerReachedFarEdge)) {
        out.set(pos, { q, r, steps: current.steps + 1, ...(piece.type === 'shield' && reached ? { reachedFarEdge: true } : {}), ...(piece.type === 'archer' && reached ? { archerReachedFarEdge: true } : {}) });
        if (stopAtFirst) return { out };
        if (endpoints) endpoints.set(pos, queue.length - 1);
      }
    }
  }
  return { out, queue, parents, endpoints, area };
}
function winnerForBlockedTurn(state, config, report) {
  const canMove = state.pieces.some(piece => piece.team === state.turn && movementSearch(piece, state, config, false, false, true, report?.get(piece.id)).out.size > 0);
  return canMove ? null : 1 - state.turn;
}
function advanceTurn(state, config, report, previous, moving) {
  state.turn = 1 - state.turn;
  state.ply++;
  state.winner ??= winnerForBlockedTurn(state, config, report);
  advanceDrawTracking(state, previous, config, moving);
}
export function reachable(piece, state, config) {
  return [...movementSearch(piece, state, config).out.values()];
}
// Visual coverage includes occupied cells, while reachable stays legal landings only.
export function movementArea(piece, state, config) {
  return [...movementSearch(piece, state, config, false, true).area.values()];
}
export function movementPath(piece, state, config, destination) {
  if (!destination || !Number.isInteger(destination.q) || !Number.isInteger(destination.r)) return [];
  const { queue, parents, endpoints } = movementSearch(piece, state, config, true);
  let index = endpoints.get(key(destination.q, destination.r));
  if (index === undefined) return [];
  const path = [];
  while (index !== -1) {
    const { q, r } = queue[index];
    path.push({ q, r });
    index = parents[index];
  }
  return path.reverse();
}
export function move(state, config, id, destination) {
  return moveWithReachable(state, config, id, destination, reachable);
}
// Search positions and their configuration are immutable for one bot request.
// Reuse each unit's routes when testing its many destinations; never retain this
// cache across requests or use it for the mutable editor/preview state.
export function createSearchMovement(config) {
  const positions = new WeakMap(), powers = new WeakMap(), combats = new WeakMap(), attacksByPosition = new WeakMap();
  const cachedReachable = (piece, state) => {
    let units = positions.get(state);
    if (!units) { units = new Map(); positions.set(state, units); }
    if (!units.has(piece.id)) units.set(piece.id, reachable(piece, state, config));
    return units.get(piece.id);
  };
  const cachedPower = (piece, state) => {
    let units = powers.get(state);
    if (!units) { units = new Map(); powers.set(state, units); }
    if (!units.has(piece.id)) units.set(piece.id, effective(piece, state, config));
    return units.get(piece.id);
  };
  const cachedAttacks = state => {
    let attacks = attacksByPosition.get(state);
    if (attacks) return attacks;
    let report = combats.get(state);
    if (!report) { report = analyze(state, config); powers.set(state, report); }
    attacks = new Map(state.pieces.map(piece => [piece.id, { power: report.get(piece.id), hits: [] }]));
    for (const [target, record] of report) for (const attacker of record.attackers) {
      attacks.get(attacker.id).hits.push({ target, attacker });
    }
    attacksByPosition.set(state, attacks);
    return attacks;
  };
  const powerBeforeMove = config.experiments.aurasThroughShields ? cachedPower : undefined;
  return { reachable: cachedReachable, move(state, id, destination) {
    const outcome = moveWithReachable(state, config, id, destination, cachedReachable, true, powerBeforeMove, cachedAttacks);
    if (!outcome.deaths.length) {
      combats.set(outcome.state, outcome.report);
      if (powerBeforeMove) powers.set(outcome.state, outcome.report);
    }
    return outcome;
  } };
}
function moveWithReachable(state, config, id, destination, getReachable, immutable = false, powerBeforeMove, attacksBeforeMove) {
  if (state.winner !== null || ['combat-units', 'flag-or-combat'].includes(config.victoryCondition) && winnerForPieces(state.pieces, config) !== null) throw new Error('Партия завершена. Можно отменить ход или открыть расстановку');
  const piece = state.pieces.find(p => p.id === id);
  if (!piece || piece.team !== state.turn) throw new Error('Сейчас ход другой команды');
  const route = getReachable(piece, state, config).find(c => c.q === destination.q && c.r === destination.r);
  if (!route) throw new Error('На эту клетку нельзя пойти');
  // A search child only edits its mover. Share the other immutable pieces
  // across the tree while keeping ordinary move results independently editable.
  const next = immutable ? { ...state, pieces: state.pieces.map(p => p === piece ? { ...p } : p) } : clone(state);
  const moving = next.pieces.find(p => p.id === id);
  moving.q = destination.q; moving.r = destination.r;
  if (route.reachedFarEdge) moving.reachedFarEdge = true;
  if (route.archerReachedFarEdge) moving.archerReachedFarEdge = true;
  // With unblocked auras, a move only changes the mover's own bonuses
  // and those of allies in the mover's previous or new aura.
  const changesAura = powerBeforeMove && (config.stats[piece.type].aura > 0 || shieldCanRetreat(piece, config) || shieldCanRetreat(moving, config));
  const reusePower = powerBeforeMove && (target => {
    if (target === moving || changesAura && target.team === moving.team && (auraReaches(piece, target, state, config) || auraReaches(moving, target, next, config))) return undefined;
    return powerBeforeMove(target, state);
  });
  const previousAttacks = attacksBeforeMove?.(state);
  // An unchanged attacker keeps every hit when the mover crosses neither its
  // old nor its new attack rays. Other pairs still use native blocker checks.
  const reuseAttacks = previousAttacks && ((attacker, power) => {
    if (attacker === moving) return undefined;
    const previous = previousAttacks.get(attacker.id);
    if (previous.power.damage !== power.damage || previous.power.range !== power.range) return undefined;
    if (isRay(attacker, piece, config) && distance(attacker, piece, config) <= power.range
      || isRay(attacker, moving, config) && distance(attacker, moving, config) <= power.range) return undefined;
    return previous.hits;
  });
  const outcome = resolveOwnedState(next, config, next, reusePower, reuseAttacks);
  advanceTurn(outcome.state, config, outcome.deaths.length ? undefined : outcome.report, state, piece);
  return { ...outcome, action: { team: piece.team, type: piece.type, from: { q: piece.q, r: piece.r }, to: destination } };
}
export function pass(state, config) {
  if (!config.experiments.allowPass) throw new Error('Пропуск хода выключен в настройках эксперимента');
  if (state.winner !== null || winnerForPieces(state.pieces, config) !== null || winnerForBlockedTurn(state, config) !== null) throw new Error('Партия завершена');
  const outcome = resolve(state, config);
  advanceTurn(outcome.state, config, outcome.deaths.length ? undefined : outcome.report, state);
  return outcome;
}
function mirror(c, config) { return config.geometry === 'hex' ? { q: -c.q, r: -c.r } : { q: config.size - 1 - c.q, r: config.size - 1 - c.r }; }
function createDeployment(config, board) {
  const pieces = [];
  const army = config.army, centralShields = army.centralShields ?? 0, rearArchers = army.rearArchers ?? 0, rearShields = army.rearShields ?? 0;
  const addPair = (type, group, cell) => {
    const id = pieces.length + 1;
    pieces.push({ id: `p${id}`, type, team: 0, ...cell, group }, { id: `p${id + 1}`, type, team: 1, ...mirror(cell, config), group });
  };
  const matchesFormation = (preset, rearRow = 4) => config.geometry === 'hex' && config.hexSideExtension === preset.hexSideExtension
    && config.size >= rearRow + (config.deploymentOffset ?? 0) && config.centerArchers
    && Object.entries(preset.army).every(([field, value]) => army[field] === value);
  if (matchesFormation(CAVALRY_CONFIG, 5)) {
    // North, left to right. addPair rotates every cell 180° for South.
    for (let q = -1; q <= 3; q++) addPair('shield', q === 1 ? null : q < 1 ? 1 : 2, { q, r: -2 });
    addPair('archer', 1, { q: 0, r: -3 });
    addPair('archer', 1, { q: 1, r: -4 });
    addPair('archer', 2, { q: 3, r: -4 });
    addPair('archer', 2, { q: 3, r: -3 });
    addPair('horn', null, { q: 1, r: -3 });
    addPair('defenseLamp', null, { q: 2, r: -5 });
    addPair('attackLamp', null, { q: 2, r: -3 });
    addPair('rider', 1, { q: -1, r: -4 });
    addPair('rider', 2, { q: 5, r: -4 });
    addPair('heavy', 1, { q: -2, r: -3 });
    addPair('heavy', 2, { q: 5, r: -3 });
    addPair('archer', null, { q: 2, r: -4 });
    addPair('scoutLamp', null, { q: 3, r: -5 });
    return pieces;
  }
  if (config.size === WIDE_PLAYTEST_CONFIG.size && matchesFormation(WIDE_PLAYTEST_CONFIG, 6)) {
    // Center each northern rank on q = -r / 2. Leave the last rank free.
    const ranks = [
      Array(11).fill('shield'),
      ['rider', 'heavy', 'archer', 'archer', 'attackLamp', 'archer', 'archer', 'attackLamp', 'archer', 'archer', 'heavy', 'rider'],
      ['rider', 'heavy', 'horn', 'archer', 'archer', 'archer', 'horn', 'heavy', 'rider'],
      ['scoutLamp', 'archer', 'archer', 'scoutLamp'],
      ['archer', 'defenseLamp', 'archer']
    ];
    ranks.forEach((rank, index) => {
      const r = -2 - index;
      rank.forEach((type, column) => {
        const x = column - (rank.length - 1) / 2;
        const group = !x || SUPPORT_TYPES.includes(type) ? null : x < 0 ? 1 : 2;
        addPair(type, group, { q: x - r / 2, r });
      });
    });
    return pieces;
  }
  const wideSupport = matchesFormation(PREVIOUS_WIDE_SUPPORT_CONFIG, 5);
  const centerGap = wideSupport || matchesFormation(PREVIOUS_CENTER_GAP_WIDE_CONFIG);
  const shorterFrontRank = centerGap || matchesFormation(PREVIOUS_TRIMMED_WIDE_CONFIG);
  const filledArcherRank = shorterFrontRank || matchesFormation(PREVIOUS_FILLED_WIDE_CONFIG);
  if (filledArcherRank || matchesFormation(PREVIOUS_TWO_RANK_WIDE_CONFIG)) {
    for (const r of [-2, -1]) {
      const lastColumn = shorterFrontRank && r === -1 ? 5 : 6;
      for (let q = -3; q <= lastColumn; q++) {
        if (centerGap && r === -1 && q === 1) continue;
        addPair('shield', q <= 1 ? 1 : 2, { q, r });
      }
    }
    for (const q of [-2, -1, 0, 3, 4, 5, 6]) addPair('archer', q <= 1 ? 1 : 2, { q, r: -3 });
    const rearArcherColumns = wideSupport ? [-1, 0, 1, 4, 5, 6] : [-1, 0, 5, 6];
    for (const q of rearArcherColumns) addPair('archer', q <= 1 ? 1 : 2, { q, r: -4 });
    const supportLine = wideSupport
      ? [[1, -5, 'attackLamp'], [2, -5, 'horn'], [2, -4, 'scoutLamp'], [2, -3, 'defenseLamp'],
        [3, -4, 'scoutLamp'], [4, -5, 'horn'], [5, -5, 'attackLamp']]
      : [[1, -4, 'horn'], [2, -4, 'scoutLamp'], [3, -4, 'defenseLamp'], [4, -4, 'attackLamp']];
    for (const [q, r, type] of supportLine) {
      addPair(type, null, { q, r });
    }
    if (filledArcherRank) {
      addPair('archer', 1, { q: 1, r: -3 });
      if (!centerGap) addPair('archer', 2, { q: 2, r: -3 });
    }
    return pieces;
  }
  const singleRankWideFormation = matchesFormation(PREVIOUS_SINGLE_RANK_WIDE_CONFIG);
  if (singleRankWideFormation || matchesFormation(PREVIOUS_WIDE_PLAYTEST_CONFIG)) {
    for (let q = -3; q <= 5; q++) addPair('shield', q === 1 ? null : q < 1 ? 1 : 2, { q, r: -2 });
    const archerColumns = singleRankWideFormation ? [-2, -1, 0, 3, 4, 5] : [-3, -2, 0, 1, 2, 3, 5, 6];
    for (const q of archerColumns) addPair('archer', q <= 1 ? 1 : 2, { q, r: -3 });
    if (singleRankWideFormation) {
      addPair('defenseLamp', null, { q: 1, r: -3 });
      addPair('scoutLamp', null, { q: 2, r: -3 });
    } else {
      // Keep the original deployment and IDs for older presets.
      for (const q of [-1, 4]) addPair('scoutLamp', null, { q, r: -3 });
    }
    addPair('attackLamp', null, { q: 1, r: -4 });
    if (!singleRankWideFormation) addPair('defenseLamp', null, { q: 2, r: -4 });
    addPair('horn', null, { q: 3, r: -4 });
    return pieces;
  }
  if (matchesFormation(PREVIOUS_SMALL_PLAYTEST_CONFIG) || (config.boardPreset === 'small' && matchesFormation(SMALL_PLAYTEST_CONFIG))) {
    for (const q of [0, 1, 2]) addPair('shield', q === 1 ? null : q < 1 ? 1 : 2, { q, r: -2 });
    for (const q of [0, 1, 2, 3]) addPair('archer', q < 2 ? 1 : 2, { q, r: -3 });
    for (const [q, type] of [[1, 'horn'], [2, 'defenseLamp'], [3, 'attackLamp']]) {
      addPair(type, null, { q, r: -4 });
    }
    if (army.riders) {
      addPair('rider', 1, { q: 0, r: -4 });
      addPair('rider', 2, { q: 4, r: -4 });
    }
    return pieces;
  }
  const total = army.groups * (army.shields + army.archers) + army.attackLamps + army.defenseLamps + army.scoutLamps + centralShields + rearArchers + rearShields + (army.horns ?? 0);
  if (!total) throw new Error('Добавь хотя бы одну фигуру в армию');
  const side = board.filter(c => config.geometry === 'hex' ? c.r < 0 : c.r < Math.floor(config.size / 2));
  if (total > side.length) throw new Error(`Армия из ${total} фигур не помещается на своей половине (${side.length} клеток). Увеличь поле или уменьши состав`);
  const occupied = new Set(), rowTarget = config.geometry === 'hex' ? -2 : Math.floor(config.size / 2) - 2;
  const centerX = c => config.geometry === 'hex' ? c.q + c.r / 2 : c.q - (config.size - 1) / 2;
  const chooseCell = target => side.filter(c => !occupied.has(key(c.q, c.r))).sort((a, b) => (Math.abs(a.r - target.r) * 3 + Math.abs(centerX(a) - target.x)) - (Math.abs(b.r - target.r) * 3 + Math.abs(centerX(b) - target.x)) || a.q - b.q)[0];
  const place = (type, group, target) => {
    const cell = chooseCell(target); occupied.add(key(cell.q, cell.r));
    addPair(type, group, cell);
  };
  // Reserve the rear centre for support before the groups fill that row.
  const banners = [['attackLamp', army.attackLamps], ['defenseLamp', army.defenseLamps]].flatMap(([type, count]) => Array(count).fill(type));
  for (const [index, type] of banners.entries()) place(type, null, { r: rowTarget - 1, x: index - (banners.length - 1) / 2 });
  // Scout occupies the rear centre; adding it keeps the existing two wings intact.
  for (let n = 0; n < army.scoutLamps; n++) place('scoutLamp', null, { r: rowTarget - 2, x: n - (army.scoutLamps - 1) / 2 });
  for (let group = 1; group <= army.groups; group++) {
    const x = (group - (army.groups + 1) / 2) * 3;
    for (let n = 0; n < army.shields; n++) place('shield', group, { r: rowTarget, x: x + (n - (army.shields - 1) / 2) });
    for (let n = 0; n < army.archers; n++) place('archer', group, { r: rowTarget - 1, x: x + n });
  }
  const rearSupportOffset = army.rearSupportOffset ?? (rearArchers || rearShields ? 1 : 0);
  if (rearSupportOffset) {
    // Keep the wings and scout fixed. Support retreats by one adjacent cell;
    // the two rearward hex directions let it flank the scout without overlap.
    const supports = pieces.filter(p => p.team === 0 && ['attackLamp', 'defenseLamp'].includes(p.type));
    for (const p of supports) occupied.delete(key(p.q, p.r));
    const rearSteps = config.geometry === 'hex' ? [0, 1] : config.experiments.squareDiagonals ? [0, -1, 1] : [0];
    for (const p of supports) {
      const cell = rearSteps.map(dq => ({ q: p.q + dq, r: p.r - 1 })).find(c => side.some(s => s.q === c.q && s.r === c.r) && !occupied.has(key(c.q, c.r)));
      if (!cell) throw new Error('Поддержку нельзя сдвинуть назад на одну клетку. Увеличь поле или уменьши состав');
      occupied.add(key(cell.q, cell.r));
      const reflected = pieces[pieces.indexOf(p) + 1];
      Object.assign(p, cell); Object.assign(reflected, mirror(cell, config));
    }
  }
  for (let n = 0; n < centralShields; n++) place('shield', null, { r: rowTarget, x: n - (centralShields - 1) / 2 });
  const rearUnits = [...Array(rearShields).fill('shield'), ...Array(rearArchers).fill('archer')];
  for (const [n, type] of rearUnits.entries()) place(type, null, { r: rowTarget - 1, x: n - (rearUnits.length - 1) / 2 });
  if (config.centerArchers) {
    const archers = pieces.filter(p => p.team === 0 && p.type === 'archer').sort((a,b) => centerX(a) - centerX(b));
    for (const p of archers) occupied.delete(key(p.q,p.r));
    for (const [n,p] of archers.entries()) {
      const cell = chooseCell({ r: rowTarget - 1, x: n - (archers.length - 1) / 2 });
      occupied.add(key(cell.q,cell.r));
      const reflected = pieces[pieces.indexOf(p) + 1];
      Object.assign(p,cell); Object.assign(reflected,mirror(cell,config));
    }
  }
  // In the four-support formation the flag sits between drum and scout.
  // Reorder their cells after placing combat units so existing ids and wings stay stable.
  if ((army.horns ?? 0) > 0 && rearSupportOffset && config.geometry === 'hex' && army.defenseLamps === 1 && army.scoutLamps === 1) {
    const flag = pieces.find(p => p.team === 0 && p.type === 'defenseLamp');
    const scout = pieces.find(p => p.team === 0 && p.type === 'scoutLamp');
    if (flag.r === scout.r && flag.q > scout.q) {
      const flagCell = { q: flag.q, r: flag.r }, scoutCell = { q: scout.q, r: scout.r };
      Object.assign(flag, scoutCell); Object.assign(pieces[pieces.indexOf(flag) + 1], mirror(scoutCell, config));
      Object.assign(scout, flagCell); Object.assign(pieces[pieces.indexOf(scout) + 1], mirror(flagCell, config));
    }
  }
  // Append horns after the existing army so old piece ids retain their meaning.
  for (let n = 0; n < (army.horns ?? 0); n++) place('horn', null, { r: rowTarget - 2, x: -2 - n });
  // Screenshot-approved local13 formation. Keep the existing pair ids and
  // combat groups; only their deployment cells change. Other army shapes keep
  // the generic placement above, including all legacy imports without horns.
  const local13Formation = config.geometry === 'hex' && config.size >= 5 && config.centerArchers && rearSupportOffset === 1
    && army.groups === 2 && army.shields === 2 && army.archers === 2 && centralShields === 1
    && rearArchers === 0 && rearShields === 0 && army.attackLamps === 1 && army.defenseLamps === 1
    && army.scoutLamps === 1 && army.horns === 1;
  if (local13Formation) {
    const north = pieces.filter(p => p.team === 0), archers = north.filter(p => p.type === 'archer');
    const setPair = (piece, q, r) => {
      Object.assign(piece, { q, r });
      Object.assign(pieces[pieces.indexOf(piece) + 1], { q: q === 0 ? 0 : -q, r: -r });
    };
    for (const [index, q] of [4, 3, 0, -1].entries()) setPair(archers[index], q, -3);
    for (const [type, q, r] of [['scoutLamp', 2, -3], ['defenseLamp', 1, -3], ['attackLamp', 3, -4], ['horn', 1, -4]]) {
      setPair(north.find(p => p.type === type), q, r);
    }
  }
  return pieces;
}
export function createGame(input) {
  const config = validateConfig(input), board = cells(config), pieces = createDeployment(config, board);
  const offset = config.deploymentOffset ?? 0, boardKeys = new Set(board.map(c => key(c.q, c.r))), deployed = new Set();
  for (const piece of pieces) {
    if ((config.army.horns || config.army.riders) && Object.is(piece.q, -0)) piece.q = 0;
    piece.r += piece.team === 0 ? -offset : offset;
    const pos = key(piece.q, piece.r);
    if (!boardKeys.has(pos) || deployed.has(pos)) throw new Error('Начальная расстановка с выбранным отступом не помещается на поле. Увеличь поле, уменьши армию или измени отступ');
    deployed.add(pos);
  }
  const state = { pieces, turn: 0, ply: 0, winner: winnerForPieces(pieces, config) };
  state.winner ??= winnerForBlockedTurn(state, config);
  return state;
}
export function createScenario(name, config) {
  if (name === 'start') return createGame(config);
  const row = config.geometry === 'hex' ? 0 : Math.floor(config.size / 2);
  const offset = config.geometry === 'hex' ? -3 : 0;
  const specs = name === 'adjacent' ? [[0, 'archer', 0], [1, 'archer', 0], [2, 'shield', 0], [3, 'shield', 1], [4, 'archer', 1], [5, 'archer', 1]] : [[0, 'archer', 0], [1, 'archer', 0], [2, 'shield', 0], [4, 'shield', 1], [5, 'archer', 1], [6, 'archer', 1]];
  if (config.geometry === 'square' && config.size < 7 && name !== 'adjacent') throw new Error('Для этого сценария нужен квадрат хотя бы 7 × 7');
  return { pieces: specs.map(([q, type, team], i) => ({ id: `s${i}`, q: q + offset, r: row, team, type, group: 1 })), turn: 0, ply: 0, winner: null };
}
