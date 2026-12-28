import { CAVALRY_CONFIG, LABELS, TEAM_NAMES } from './rules.js';
import { renderTokenBody } from './token-presentation.js';
import { clone, cells, analyze, inspectCell, move, movementArea, movementPath, reachable } from './engine.js';
import { hexGridPoint, hexGridPolygon, unitAppearance, inspectionDamageArrows, renderDamageArrows, damageArrowMarkers, renderMovingToken, renderDeathEffects, attackReachPresentation, auraCircleMarkup, lethalAttackPresentation, renderHintArrow } from './board-presentation.js';
import { CombatAnimator, MovementAnimator, createMovementPlan } from './move-animation.js';

export const showcasePoint = cell => { const point = hexGridPoint(cell); return { x: 280 + point.x, y: 205 + point.y }; };
export const TRAINING_ACTIONS = [
  { id: 's-shield-left', to: { q: -1, r: 0 } },
  { id: 'n-shield-left', to: { q: 0, r: 0 } },
  { id: 's-shield-left', to: { q: 0, r: -1 } }
];
export const TRAINING_COPY = [
  ['Выбери левого красного щитоносца и передвинь его на клетку со стрелкой. Он ударит вместе с лукарём. Их общего урона хватит, чтобы пробить строй.'],
  ['Теперь враг контратакует — ставит оставшегося щитоносца между двумя нашими',
    'Он ударит по обоим. Наш левый выдержит 5 урона при стойкости 6. Правый получит ещё и 2 урона от лукаря: всего 7 против стойкости 6 — и погибнет.',
    'Вражеский щитоносец тоже погибнет под ответным огнём. Атаки происходят одновременно: фигура успевает ударить, даже если в этом же бою погибает'],
  ['Знамя врага осталось без защиты. Перемести оставшегося щитоносца на клетку со стрелкой — он уничтожит знамя и принесёт победу'],
  ['Победа! Ты уничтожил вражеское знамя и сохранил своё']
];
const sameCell = (a, b) => a && b && a.q === b.q && a.r === b.r;

export function createShowcaseBattle() {
  const config = clone(CAVALRY_CONFIG);
  config.geometry = 'hex'; config.size = 3;
  config.army = { ...config.army, groups: 2, riders: 0, heavy: 0, shields: 1, archers: 1, attackLamps: 0, scoutLamps: 0, horns: 0, defenseLamps: 1, centralShields: 0, rearArchers: 0, rearShields: 0 };
  const south = [
    ['shield-left', 'shield', -1, 1], ['shield-right', 'shield', 0, 1],
    ['bow-left', 'archer', -2, 2], ['flag', 'defenseLamp', -1, 2], ['bow-right', 'archer', 0, 2]
  ];
  const pieces = [0, 1].flatMap(team => south.map(([id, type, q, r]) => ({
    id: `${team ? 's' : 'n'}-${id}`, type, team, q: team ? q : -q || 0, r: team ? r : -r
  })));
  return { config, position: { pieces, turn: 1, ply: 0, winner: null }, phase: 'ready', selectedId: null, previewCell: null, hoverCell: null };
}

// Unit demos share the tutorial battle's controller, preview and combat presentation.
export const UNIT_BATTLE_SCENES = ['unit-shield', 'unit-shield-defense', 'unit-shield-formation', 'unit-drum-shield', 'unit-archer', 'unit-archer-veteran', 'unit-rider', 'unit-heavy', 'unit-flag-defense'];
export function createUnitBattle(sceneKey) {
  const config = clone(CAVALRY_CONFIG);
  config.geometry = 'hex'; config.size = 3; config.victoryCondition = 'all-units';
  const piece = (id, type, team, q, r) => ({id, type, team, q, r});
  const scenarios = {
    'unit-rider': {
      title: 'Конный лучник',
      description: 'Конница может пройти через одного врага за ход. На это уходят два шага. Клетка сразу за врагом по прямой должна быть свободна.',
      pieces: [piece('rider','rider',1,0,2), piece('guard','shield',0,0,1), piece('bow','archer',0,0,-3), piece('drum','attackLamp',0,-2,-1)],
      actions: [{id:'rider',to:{q:0,r:-1}}],
      copy: [
        ['Выбери конного лучника. Пройди сквозь щитоносца и сделай ещё один шаг по прямой до отмеченной клетки. Проверь, кого достанут стрелы.'],
        ['Конный лучник прошёл 3 клетки и поразил две цели на расстоянии 2 клеток. Он получил 2 урона и выжил. Под горном вражеский лукарь нанёс бы 3 урона и сбил всадника.']
      ]
    },
    'unit-heavy': {
      title: 'Тяжёлая конница',
      description: 'Тяжёлая конница ходит на 3 клетки и наносит 6 урона каждому соседнему врагу. При стойкости 4 даже удар одного щитоносца для неё смертелен.',
      pieces: [piece('heavy','heavy',1,0,3), piece('flag','defenseLamp',1,-3,2), piece('left','shield',0,0,-1), piece('right','shield',0,1,-1)],
      actions: [{id:'heavy',to:{q:0,r:0}}],
      copy: [
        ['Щитоносцы прикрывают друг друга. У каждого стойкость 6. Подведи тяжёлую конницу к обоим и посмотри в прогнозе, кто погибнет.'],
        ['Каждый щитоносец получил 6 урона. Вместе они нанесли всаднику 10 урона. Все трое погибли одновременно.']
      ]
    },
    'unit-flag-defense': {
      title: 'Знамя — не обуза',
      description: 'Аура знамени добавляет стойкости его защитникам',
      pieces: [piece('blue','shield',1,0,-1), piece('flag','defenseLamp',1,0,1), piece('enemy','shield',0,0,-2), piece('enemy-flag','defenseLamp',0,0,-3)],
      actions: [{id:'flag',to:{q:0,r:3}}],
      copy: [
        ['Рядом с знаменем стойкость нашего щитоносца — 6: он выдерживает атаку в 5 урона. Выбери красное знамя и отведи его на отмеченную клетку. Посмотри, что произойдёт с защитником.'],
        ['Знамя отошло, и щитоносец потерял +1 к стойкости. Без ауры у него 5 стойкости против 5 урона — защитник погиб']
      ]
    },
    'unit-shield': {
      title: 'Щитоносец — ветеран',
      description: 'Обычный щитоносец не может ходить назад, но как только он достигает противоположного края он становится ветераном. Ветеран может ходить назад и наносить урон на дистанции',
      pieces: [piece('blue','shield',1,0,-2), piece('enemy','shield',0,0,1)],
      actions: [{id:'blue',to:{q:0,r:-3}}, {id:'blue',to:{q:0,r:-2}}],
      copy: [
        ['Выбери красного щитоносца возле края. Сделай ход вперёд на отмеченную стрелкой клетку, чтобы стать ветераном'],
        ['Щитоносец достиг противоположного края и стал ветераном. Теперь выбери его и сделай ход на одну клетку назад. Ветеран поразит врага на расстоянии трёх клеток.'],
        ['Ветеран отступил на одну клетку и уничтожил врага дистанционной атакой. Венок и способности сохраняются после отхода от края']
      ]
    },
    'unit-shield-defense': {
      title: 'Щитоносец — защитник',
      description: 'Щитоносец перекрывает вражеские стрелы. Поставь его между своим лукарём и вражеским, чтобы закрыть союзника от выстрела',
      pieces: [piece('blue','shield',1,1,0), piece('ally','archer',1,0,1), piece('enemy','archer',0,0,-2)],
      actions: [{id:'blue',to:{q:0,r:0}}],
      copy: [
        ['Выбери красного щитоносца. Поставь его между двумя лукарями на отмеченную стрелкой клетку. Посмотри прогноз: щитоносец примет выстрел и защитит союзника.'],
        ['Щитоносец перекрыл стрелу и выдержал выстрел. Наш лукарь больше не получает урон. Его собственные стрелы проходят через союзного щитоносца.']
      ]
    },
    'unit-shield-formation': {
      title: 'Строй — сила',
      description: 'Собери щитоносцев в кулак, чтобы усилить их характеристики',
      pieces: [piece('blue','shield',1,0,1), piece('left','shield',1,-1,0), piece('front-left','shield',1,0,-1), piece('front-right','shield',1,1,-1), piece('right','shield',1,1,0)],
      actions: [{id:'blue',to:{q:0,r:0}}],
      copy: [
        ['Щитоносцы имеют ауру +1 к стойкости, поэтому вместе они находятся под пересечением аур'],
        ['Щитоносец встал в центр: его стойкость выросла с 6 до 9. Его аура также повысила стойкость соседей']
      ]
    },
    'unit-drum-shield': {
      title: 'Барабан и щитоносец',
      description: 'Барабан даёт боевым фигурам в своей ауре один дополнительный шаг. Вместе с ним щитоносец за один ход достаёт до вражеского лукаря',
      pieces: [piece('blue','shield',1,0,2), piece('drum','attackLamp',1,-3,3), piece('enemy','archer',0,0,-1)],
      actions: [{id:'drum',to:{q:-1,r:3}}, {id:'blue',to:{q:0,r:0}}],
      copy: [
        ['Выбери барабан и подведи его к щитоносцу на отмеченную клетку. Его аура даст щитоносцу дополнительный шаг'],
        ['Барабан подошёл. Выбери щитоносца. Без барабана он может пройти одну клетку, а под барабаном — две. Сделай ход на отмеченную клетку и уничтожь лукаря.'],
        ['Щитоносец прошёл две клетки за один ход и уничтожил лукаря. Дополнительный шаг от барабана сохраняется до конца хода, даже после выхода из его ауры']
      ]
    },
    'unit-archer-veteran': {
      title: 'Лукарь — ветеран',
      description: 'Обычный лукарь не может в одиночку расправиться с знаменем противника. Проверь, удастся ли это ветерану',
      pieces: [piece('blue','archer',1,0,-2), piece('enemy','defenseLamp',0,0,0)],
      actions: [{id:'blue',to:{q:0,r:-3}}],
      copy: [
        ['Обычный лукарь наносит 2 урона, а стойкость знамени — 3. Выбери лукаря и сделай ход на край, чтобы проверить атаку ветерана'],
        ['Лукарь стал ветераном и уничтожил знамя: 5 урона против стойкости 3']
      ]
    },
    'unit-archer': {
      title: 'Лукарь, горн и командир',
      description: 'Горн даёт боевым фигурам +1 к урону. Командир сам не атакует, зато увеличивает дальность пеших и конных лучников на одну клетку.',
      pieces: [piece('commander','scoutLamp',1,-3,1), piece('archer','archer',1,0,2), piece('horn','horn',1,1,1), piece('enemy','archer',0,0,-2)],
      actions: [{id:'commander',to:{q:-1,r:1}}],
      copy: [
        ['Враг в четырёх клетках, а наш лукарь стреляет на три. Подведи командира к лукарю. Горн уже усилил выстрел.'],
        ['С командиром лукарь стреляет на 4 клетки. Под усилением горна лукарь нанёс 3 урона и уничтожил цель, до которой прежде не доставал']
      ]
    }
  };
  const scenario = scenarios[sceneKey];
  if (!scenario) throw new Error('Неизвестная учебная сцена');
  const {pieces, ...details} = scenario;
  return {config, sceneKey, ...details, position:{pieces,turn:1,ply:0,winner:null}, phase:'ready',
    selectedId:null, previewCell:null, hoverCell:null};
}

// This isolated lesson executes the approved moves through the regular engine.
// Its snapshots and timers never touch the player's saved game or bot.
export class ShowcaseBattle {
  constructor({ onChange = () => {}, onPreview = onChange, onFrame = () => {}, clock = {}, reducedMotion = () => false, sceneKey = null, audio = null } = {}) {
    this.initialSceneKey=sceneKey;
    Object.assign(this, sceneKey?createUnitBattle(sceneKey):createShowcaseBattle());
    Object.assign(this, { onChange, onPreview, onFrame, clock, reducedMotion, audio });
    this.presentation = null; this.replyTimer = null; this.serial = 0;
    this.setTimer = clock.setTimer || ((callback, delay) => setTimeout(callback, delay));
    this.clearTimer = clock.clearTimer || (handle => clearTimeout(handle));
  }
  get busy() { return Boolean(this.presentation) || this.phase === 'reply-preview' || this.phase === 'paused'; }
  get expectedAction() { return !this.busy && this.position.winner === null && this.position.turn === 1 ? (this.actions||TRAINING_ACTIONS)[this.position.ply] : null; }
  get previewMoves() {
    const position = this.position;
    const piece = position.pieces.find(piece => piece.id === this.selectedId);
    if (this.busy || position.turn !== 1 || position.winner !== null || !piece || piece.team !== position.turn) return [];
    return reachable(piece, position, this.config);
  }
  selectPiece(id) {
    if (this.busy || !this.position.pieces.some(piece => piece.id === id)) return;
    this.selectedId = this.selectedId === id ? null : id; this.previewCell = null; this.hoverCell = null; this.onChange();
  }
  clearSelection() { if (!this.busy && this.selectedId !== null) { this.selectedId = null; this.previewCell = null; this.hoverCell = null; this.onChange(); } }
  preview(cell) {
    if (this.busy) return;
    const hovered = cell && cells(this.config).some(candidate => sameCell(candidate, cell)) ? { q: cell.q, r: cell.r } : null;
    const route = hovered && this.previewMoves.find(candidate => sameCell(candidate, hovered));
    const next = route ? { q: route.q, r: route.r } : null;
    if (((!next && !this.previewCell) || sameCell(next, this.previewCell)) &&
        ((!hovered && !this.hoverCell) || sameCell(hovered, this.hoverCell))) return;
    this.previewCell = next; this.hoverCell = hovered; this.onPreview();
  }
  moveTo(cell) {
    const action = this.expectedAction;
    if (!action || action.id !== this.selectedId || !sameCell(cell, action.to)) return false;
    this.playAction(action); return true;
  }
  playAction(action) {
    const before = clone(this.position), forecast = inspectCell(before, this.config, action.to, action.id);
    const outcome = move(before, this.config, action.id, action.to);
    const piece = before.pieces.find(piece => piece.id === action.id);
    const route = movementPath(piece, before, this.config, action.to);
    const plan = createMovementPlan(route.map(showcasePoint));
    const instant = this.reducedMotion();
    const sound = this.audio?.movement(route, before.pieces, plan.duration, { instant });
    this.selectedId = null; this.previewCell = null; this.hoverCell = null; this.phase = 'playing';
    const combat = lethalAttackPresentation(forecast.position, forecast.report, outcome.deaths);
    const presentation = { before, forecast, outcome, action, combat, visiblePosition: forecast.position,
      activeDeaths: [], groupIndex: 0, arrowCount: 0, frame: { ...showcasePoint(piece), progress: 0 }, phase: 'movement' };
    this.presentation = presentation;
    const finish = () => {
      if (this.presentation !== presentation) return;
      this.position = outcome.state; this.presentation = null;
      // Unit exercises allow the next prescribed friendly action without a bot reply.
      if (this.sceneKey && this.position.winner === null) this.position.turn = 1;
      this.phase = this.position.winner !== null || this.actions&&this.position.ply>=this.actions.length ? 'finished' : 'ready';
      if (!this.sceneKey&&this.position.ply === 1) this.scheduleReply();
      this.onChange();
    };
    const animator = new CombatAnimator((phase, frame) => {
      if (this.presentation !== presentation) return;
      if (phase === 'idle') return finish();
      presentation.phase = phase;
      presentation.groupIndex = frame.groupIndex; presentation.arrowCount = frame.arrowCount;
      presentation.activeDeaths = phase === 'deaths' ? combat.groups[frame.groupIndex].deaths : [];
      if (phase === 'deaths') {
        if (presentation.activeDeaths.length) presentation.stopRemoval = this.audio?.play('remove');
        const removed = new Set(presentation.activeDeaths.map(piece => piece.id));
        presentation.visiblePosition = { ...presentation.visiblePosition, pieces: presentation.visiblePosition.pieces.filter(piece => !removed.has(piece.id)) };
      }
      this.onChange();
    }, () => {}, this.clock);
    const resolveCombat = () => {
      if (this.presentation !== presentation) return;
      if (outcome.deaths.length) animator.startSequence(combat.groups);
      else finish();
    };
    const startCombat = () => {
      if (this.presentation !== presentation) return;
      sound?.finish();
      if (!this.sceneKey && before.turn === 0) {
        presentation.phase = 'awaiting-combat';
        presentation.proceedCombat = resolveCombat;
        this.phase = 'awaiting-combat';
        this.onChange();
      } else resolveCombat();
    };
    const movement = new MovementAnimator(frame => {
      if (this.presentation === presentation) { presentation.frame = frame; this.onFrame(frame); }
    }, startCombat, this.clock);
    presentation.animator = { cancel() { sound?.cancel(); presentation.stopRemoval?.(); movement.cancel(); animator.cancel(); } };
    this.onChange();
    if (instant) startCombat();
    else movement.start(plan);
  }
  continueCombat() {
    const presentation = this.presentation;
    if (presentation?.phase !== 'awaiting-combat' || !presentation.proceedCombat) return false;
    const proceed = presentation.proceedCombat;
    presentation.proceedCombat = null;
    this.phase = 'playing';
    proceed();
    return true;
  }
  scheduleReply() {
    this.phase = 'reply-preview';
    const serial = ++this.serial;
    this.replyTimer = this.setTimer(() => {
      if (this.serial !== serial || this.phase !== 'reply-preview' || this.position.ply !== 1) return;
      this.replyTimer = null; this.playAction(TRAINING_ACTIONS[1]);
    }, 420);
  }
  cancelPending() {
    this.serial++; this.presentation?.animator.cancel(); this.presentation = null;
    if (this.replyTimer !== null) this.clearTimer(this.replyTimer);
    this.replyTimer = null; this.selectedId = null; this.previewCell = null; this.hoverCell = null;
  }
  stop() { if (this.presentation?.phase === 'awaiting-combat') return; this.cancelPending(); this.phase = !this.sceneKey&&this.position.ply === 1 ? 'paused' : this.position.winner !== null||this.actions&&this.position.ply>=this.actions.length ? 'finished' : 'ready'; }
  resume() { if (this.phase === 'paused') this.scheduleReply(); }
  restart() {
    this.cancelPending();
    Object.assign(this, this.initialSceneKey?createUnitBattle(this.initialSceneKey):createShowcaseBattle());
    this.focusCell = this.position.pieces.find(piece=>piece.team===1)?`${this.position.pieces.find(piece=>piece.team===1).q},${this.position.pieces.find(piece=>piece.team===1).r}`:'-1,1';
    this.onChange();
  }

}

function displayBattle(battle) {
  const presentation = battle.presentation;
  let position = battle.position;
  let context, moving = null, deaths = [];
  const selectedId = battle.selectedId;
  if (presentation) {
    if (presentation.phase === 'movement') {
      position = presentation.before; moving = presentation;
      context = { ...presentation.forecast, isPreview: false };
    } else {
      position = presentation.visiblePosition;
      context = { position, report: presentation.forecast.report, isPreview: false, piece: null };
      deaths = presentation.activeDeaths;
    }
  } else {
    context = battle.hoverCell
      ? inspectCell(position, battle.config, battle.hoverCell, position.turn === 1 ? selectedId : null)
      : { position, report: analyze(position, battle.config), piece: position.pieces.find(piece => piece.id === selectedId), isPreview: false };
  }
  const target = context.piece, report = context.report, attackPosition = context.position;
  const potentialDamage = new Set();
  let arrows = [], visibleCount = null;
  if (!presentation || moving) {
    const inspectionArrows = inspectionDamageArrows(battle.hoverCell ? target : null, selectedId, attackPosition, report);
    for (const attack of inspectionArrows) {
      if (attack.source.id === selectedId) potentialDamage.add(attack.target.id);
    }
    if (!presentation) arrows = inspectionArrows;
  } else if (presentation.phase === 'attacks') {
    arrows = presentation.combat.groups[presentation.groupIndex].arrows;
    visibleCount = presentation.arrowCount;
  }
  const sourceIds = new Set(target ? report.get(target.id)?.attackers.map(attack => attack.id) : []);
  return { position, report, selectedId, target, potentialDamage, sourceIds, attackPosition, moving, deaths, arrows, visibleCount,
    ghost: context.isPreview ? target : null };
}

export function renderShowcaseBattle(battle = createShowcaseBattle(), icons = {}, renderBadges = () => '') {
  const { config } = battle, board = cells(config), view = displayBattle(battle);
  const points = board.map(showcasePoint), minX = Math.min(...points.map(point => point.x)) - 37, minY = Math.min(...points.map(point => point.y)) - 40;
  const width = Math.max(...points.map(point => point.x)) + 37 - minX, height = Math.max(...points.map(point => point.y)) + 40 - minY;
  const { position, report, selectedId, target, potentialDamage, sourceIds, attackPosition, moving, deaths, ghost, arrows, visibleCount } = view;
  const selected = position.pieces.find(piece => piece.id === selectedId);
  const showEnemyMoves = selected?.team === 0 && !battle.busy && position.turn === 1 && position.winner === null;
  const shownMoves = showEnemyMoves ? reachable(selected, position, config) : battle instanceof ShowcaseBattle ? battle.previewMoves : [];
  const enemyArea = showEnemyMoves && shownMoves.length ? movementArea(selected, position, config) : [];
  const tiles = board.map(cell => {
    const p = showcasePoint(cell), active = sameCell(selected, cell), destination = shownMoves.some(route => sameCell(route, cell));
    const selection = active ? (showEnemyMoves ? ' selected enemy' : ' selected') : '';
    const moveClass = destination ? (showEnemyMoves ? ' enemy-reachable' : ' reachable')
      : enemyArea.some(c => sameCell(c, cell)) ? ' enemy-range' : '';
    const moveLabel = destination ? (showEnemyMoves ? ': возможный ход соперника' : ': доступный ход') : '';
    return `<g class="cell lesson-tile${selection}${moveClass}${sameCell(target, cell) ? ' inspection-target' : ''}" data-showcase-cell="${cell.q},${cell.r}" role="button" tabindex="${`${cell.q},${cell.r}` === (battle.focusCell || (battle.sceneKey?`${position.pieces[0].q},${position.pieces[0].r}`:'-1,1')) ? 0 : -1}" aria-label="Клетка ${cell.q},${cell.r}${moveLabel}"><polygon class="tile" points="${hexGridPolygon(p)}"/></g>`;
  }).join('');
  const baseReport = ghost ? analyze(position, config) : report;
  const pieces = position.pieces.map(piece => {
    const p = showcasePoint(piece), origin = ghost?.id === piece.id;
    const info = (origin ? baseReport : report).get(piece.id), appearance = unitAppearance(piece, config, icons);
    const hidden = moving?.action.id === piece.id;
    const muted = battle.presentation && !moving && battle.presentation.phase !== 'awaiting-combat' && !battle.presentation.combat.participants.has(piece.id);
    return `<g class="piece training-piece${appearance.veteran ? ' veteran' : ''} ${piece.team ? 'south' : 'north'}${!origin && info.dead ? ' fatal' : ''}${hidden ? ' moving-origin' : ''}${origin ? ' preview-origin' : ''}${sourceIds.has(piece.id) ? ' attacking-source' : ''}${muted ? ' combat-muted' : ''}" data-showcase-piece="${piece.id}" role="button" tabindex="-1" aria-pressed="${piece.id === selectedId}" aria-label="Посмотреть: ${TEAM_NAMES[piece.team]}, ${LABELS[piece.type]}" transform="translate(${p.x},${p.y})"><title>${TEAM_NAMES[piece.team]}: ${LABELS[piece.type]}</title>${renderTokenBody(appearance, piece.team)}${renderBadges(info, { showIncoming: !origin && (piece.id === selectedId || piece.id === target?.id || potentialDamage.has(piece.id)), potentialDamage: potentialDamage.has(piece.id), pieceType: piece.type, veteran: appearance.veteran })}</g>`;
  }).join('');
  const defs = `<defs><clipPath id="training-field-clip">${board.map(cell => `<polygon points="${hexGridPolygon(showcasePoint(cell))}"/>`).join('')}</clipPath><filter id="training-damage-arrow-outline" filterUnits="userSpaceOnUse" x="${minX}" y="${minY}" width="${width}" height="${height}" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="1" result="edge"/><feFlood flood-color="#fffefb" result="outline-color"/><feComposite in="outline-color" in2="edge" operator="in" result="outline"/><feGaussianBlur in="SourceAlpha" stdDeviation="1.5" result="shadow-blur"/><feOffset in="shadow-blur" dx="0" dy="2" result="shadow-offset"/><feFlood flood-color="#29251c" flood-opacity="0.38" result="shadow-color"/><feComposite in="shadow-color" in2="shadow-offset" operator="in" result="arrow-shadow"/><feMerge><feMergeNode in="arrow-shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter>${damageArrowMarkers('training-damage-arrow')}</defs>`;
  const ghostAppearance = ghost && unitAppearance(ghost, config, icons);
  const ghostMarkup = ghost ? `<g id="training-preview-token" class="preview-ghost ${ghost.team ? 'south' : 'north'}${ghostAppearance.veteran ? ' veteran' : ''}${report.get(ghost.id).dead ? ' fatal' : ''}" transform="translate(${showcasePoint(ghost).x},${showcasePoint(ghost).y})">${renderTokenBody(ghostAppearance, ghost.team)}${renderBadges(report.get(ghost.id), {showIncoming:true,pieceType:ghost.type,veteran:ghostAppearance.veteran})}</g>` : '';
  const damageArrows = renderDamageArrows(arrows, showcasePoint, { config, pieces: attackPosition.pieces, board, report, visibleCount, previewMarkup: ghostMarkup,
    ...(!battle.presentation || moving ? { maxBend: 18 } : {}) }).replaceAll('url(#damage-arrow-', 'url(#training-damage-arrow-');
  const selectedPosition = ghost?.id === selectedId ? attackPosition : position;
  const selectedPiece = !battle.presentation && selectedPosition.pieces.find(piece => piece.id === selectedId);
  const viewedPly = battle.position.ply;
  const action=!battle.busy&&position.turn===1&&position.winner===null?(battle.actions||TRAINING_ACTIONS)[viewedPly]:null;
  const guideSource=action&&position.pieces.find(piece=>piece.id===action.id);
  const guide=guideSource?renderHintArrow(guideSource,action.to,showcasePoint):'';
  const reach = attackReachPresentation(selectedPiece, selectedPosition, config, { point: showcasePoint, polygonPoints: hexGridPolygon({x:0,y:0}), visiblePosition: position, friendlyTeam: 1 });
  const auras = auraCircleMarkup(selectedPiece, selectedPosition, config, showcasePoint, Math.sqrt(3)*33);
  const movingPiece = moving && position.pieces.find(piece => piece.id === moving.action.id);
  const movement = moving ? renderMovingToken(movingPiece, moving.frame, icons, 'training-moving-token', config, movingPiece.team, report.get(movingPiece.id)) : '';
  const deathEffects = renderDeathEffects(deaths, showcasePoint, hexGridPolygon({ x: 0, y: 0 }), icons, config);
  const counts = [0, 1].map(team => position.pieces.filter(piece => piece.team === team).length);
  const advicePly = battle.presentation?.before.ply ?? viewedPly;
  const advice = (battle.copy||TRAINING_COPY)[Math.min((battle.copy||TRAINING_COPY).length-1, advicePly)];
  let control = '';
  if (battle.presentation?.phase === 'awaiting-combat') {
    control = '<button class="button primary" type="button" data-showcase-action="continue">Дальше</button>';
  } else if (battle.sceneKey && viewedPly > 0) {
    control = '<button class="button outline" type="button" data-showcase-action="restart">Вернуть исходную позицию</button>';
  } else if (!battle.sceneKey && battle.position.winner !== null) {
    control = '<button class="button primary training-restart" type="button" data-showcase-action="restart">Сыграть ещё раз</button>';
  }
  const markup = `<section class="showcase-scene training-scene" style="--training-arrow-outline:url(#${battle.sceneKey||'training'}-damage-arrow-outline)" data-showcase-battle="${battle.sceneKey||'main'}" data-phase="${battle.phase}" data-ply="${viewedPly}" aria-labelledby="showcase-title">
    <h3 id="showcase-title">${battle.title||'Учебный бой'}</h3>${battle.description?`<p class="training-description">${battle.description}</p>`:''}
    <div class="lesson-scene training-card">
    <div class="training-layout"><div class="showcase-field">
      <svg class="lesson-board showcase-board" data-combat-phase="${battle.presentation?.phase || 'idle'}" viewBox="${minX} ${minY} ${width} ${height}" role="group" aria-label="${battle.title||'Учебный бой'}. 37 клеток. Количество фигур у Синих — ${counts[0]}, у Красных — ${counts[1]}.">${defs}${tiles}<g id="training-overlays" pointer-events="none"><g clip-path="url(#training-field-clip)">${auras}</g>${reach.markup}</g><g id="training-units">${pieces}</g><g id="training-effects" pointer-events="none"><g class="attack-lines">${damageArrows}</g>${movement}${deathEffects}${guide}</g></svg>
      </div><aside class="lesson-details training-advice" id="training-advice" aria-label="Подсказка к учебному бою" aria-live="polite">${advice.map(text => `<p>${text}</p>`).join('')}${control ? `<div class="unit-demo-controls">${control}</div>` : ''}</aside>
    </div></div></section>`;
  // All SVG references and update targets stay local when several battles share a page.
  return battle.sceneKey?markup.replace(/(id="|url\(#)training-/g,`$1${battle.sceneKey}-`).replaceAll('showcase-title',`${battle.sceneKey}-title`).replaceAll('hint-arrow-head',`${battle.sceneKey}-hint-arrow-head`):markup.replaceAll('hint-arrow-head','training-hint-arrow-head');
}
