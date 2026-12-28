import { BrowserAnalytics } from './browser-analytics.js';
import { explainHint, createHintVoice } from './hint.js';
import { boardNavigationTarget } from './board-navigation.js';
import { renderTokenBody, ICON_PATHS, TOKEN_BODY_SIZE } from './token-presentation.js';
import { CAVALRY_CONFIG, DEFAULT_CONFIG, WIDE_PLAYTEST_CONFIG, PREVIOUS_WIDE_SUPPORT_CONFIG, SMALL_PLAYTEST_CONFIG, PREVIOUS_SMALL_PLAYTEST_CONFIG, PREVIOUS_LOCAL_CONFIG, TYPES, LABELS, TEAM_NAMES, BALANCE_REVISION, updateSavedBalance, upgradeSelectedBalancePreset } from './rules.js';
import { consumeNewGameRefresh, refreshNewGamePage, hasNewerGameVersion, needsNewGame, latestGameVersion } from './new-game-refresh.js';
import { isCombatUnit, clone, key, cells, validateConfig, validateState, createGame, analyze, inspectCell, effective, reachable, movementArea, movementPath, shieldCanRetreat, archerHasEdgeBonus, move, pass, resolve } from './engine.js';
import { BotRunner, BOT_DIFFICULTIES, readBotDifficulty } from './bot-client.js';
import { positionAdvantage } from './bot.js';
import { classifyPosition, prepareStartPosition } from './start-position.js';
import { DEFAULT_START_CHOICES, resolveStartChoices } from './start-preferences.js';
import { createMovementPlan, sampleMovement, MovementAnimator, CombatAnimator, DEATH_EFFECT_DURATION } from './move-animation.js';
import { GameRecorder } from './game-archive.js';
import { hexGridPoint, hexGridPolygon, boardMaterialPaths, boardMaterialMarkup, inspectionDamageArrows, renderHintArrow, renderUnitBadges, lethalAttackPresentation, renderDamageArrows, unitStatParts, alliedBonusDetails, damageArrowMarkers, auraCircleMarkup, renderDeathEffects, renderMovingToken, unitAppearance, attackReachPresentation } from './board-presentation.js';
import { createGuideController } from './guide-controller.js';
import { MultiplayerSession } from './multiplayer-session.js';
import { bindButtonSounds, GameAudio } from './audio.js';
import { TableKnocks } from './table-knocks.js';
import { TableRattle } from './table-rattle.js';
import { BoardDrag } from './board-drag.js';
import { BoardCamera } from './board-camera.js';
const $ = selector => document.querySelector(selector);
const gameAudio = new GameAudio();
const BATTLE_INTRO_DURATION = 1000;
const soundButton = $('#sound-toggle');
const soundControl = $('#sound-control'), soundScale = $('#sound-scale'), soundVolume = $('#sound-volume');
function renderSoundButton() {
  const percent = Math.round(gameAudio.volume * 100);
  soundButton.dataset.muted = String(!gameAudio.enabled);
  soundButton.title = soundScale.hidden ? `Громкость: ${percent}%` : 'Закрыть настройку звука';
  soundVolume.value = percent;
  soundVolume.style.setProperty('--volume', `${percent}%`);
  soundVolume.setAttribute('aria-valuetext', `${percent}%`);
  $('#sound-value').textContent = `${percent}%`;
}
function setSoundScaleOpen(open, restoreFocus = false) {
  soundScale.hidden = !open;
  $('#app-version').hidden = open;
  soundControl.classList.toggle('is-open', open);
  soundButton.setAttribute('aria-expanded', String(open));
  soundButton.setAttribute('aria-label', open ? 'Закрыть настройку звука' : 'Громкость');
  renderSoundButton();
  if (open) soundVolume.focus({preventScroll:true});
  else if (restoreFocus) soundButton.focus({preventScroll:true});
}
renderSoundButton();
soundButton.addEventListener('click', () => setSoundScaleOpen(soundScale.hidden, true));
soundVolume.addEventListener('input', () => { gameAudio.setVolume(Number(soundVolume.value) / 100); renderSoundButton(); });
soundControl.addEventListener('keydown', event => {
  if (event.key === 'Escape') { event.stopPropagation(); setSoundScaleOpen(false, true); }
});
soundControl.addEventListener('focusout', event => {
  if (event.relatedTarget && !soundControl.contains(event.relatedTarget)) setSoundScaleOpen(false);
});
document.addEventListener('pointerdown', event => {
  if (!soundControl.contains(event.target)) setSoundScaleOpen(false);
});
document.addEventListener('pointerdown', () => { void gameAudio.unlock(); }, { capture: true });
document.addEventListener('click', () => { void gameAudio.unlock(); }, { capture: true });
document.addEventListener('contextmenu', event => { if (event.button === 2) event.preventDefault(); }, { capture: true });
document.addEventListener('keydown', () => { void gameAudio.unlock(); }, { capture: true });
bindButtonSounds(document, gameAudio);
document.addEventListener('visibilitychange', () => { if (document.hidden) gameAudio.stopAll(); });
addEventListener('pagehide', () => gameAudio.stopAll());
const CURRENT_GAME_VERSION = $('#version-number').textContent;
const CURRENT_RULES_VERSION = $('#version-number').dataset.rulesVersion;
$('#version-channel').textContent = location.protocol === 'file:' || ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname) ? ' · Тест' : '';
const archiveEndpoint = $('meta[name="game-archive-endpoint"]')?.content || '';
const archiveIsSite = location.origin === 'https://oladii.github.io' && (location.pathname.startsWith('/standards/') || location.pathname.startsWith('/GameOfThrows/'));
const START_GAME_CONFIG = CAVALRY_CONFIG;
const archiveRecorder = new GameRecorder({
  endpoint: archiveEndpoint, enabled: archiveIsSite && Boolean(archiveEndpoint),
  app: { version: CURRENT_GAME_VERSION, build: $('#version-build').dataset.builtAt, channel: archiveIsSite ? 'site' : 'local' }
});
const browserAnalytics = new BrowserAnalytics({ enabled:archiveIsSite && Boolean(archiveEndpoint),geoEnabled:true,endpoint:archiveEndpoint });
function analyticsContext(localGameId) {
  if (gamePhase !== 'playing' || editor || state.winner !== null || docGuideOpen()) return null;
  const gameId = playMode === 'online' ? roomView?.selfSeat != null ? roomView?.matchId : null : localGameId;
  return gameId ? {gameId,humanTeam:playMode === 'online' ? roomView.selfSeat : humanTeam,...(playMode === 'bot' ? {botDifficulty} : {})} : null;
}
function docGuideOpen() { return document.body.classList.contains('guide-open'); }
async function trackGameTime() { const id=playMode === 'online' ? null : await archiveRecorder.analyticsGameId(); browserAnalytics.tick(analyticsContext(id),!document.hidden && document.hasFocus()); }
async function trackHint(type) { const key=hintPositionKey(), id=await archiveRecorder.analyticsGameId(); if(key!==hintPositionKey())return; const context=analyticsContext(id); if (context) browserAnalytics.event(type,context); }
// Initialization waits until the game and room state have been restored.
setTimeout(() => { browserAnalytics.event('visit'); trackGameTime(); },0);
setInterval(() => { trackGameTime(); void browserAnalytics.flush(); },1000*15);
addEventListener('visibilitychange',trackGameTime); addEventListener('focus',trackGameTime); addEventListener('blur',trackGameTime);
addEventListener('online',() => void browserAnalytics.flush());
addEventListener('pagehide',() => { browserAnalytics.tick(null,false); void browserAnalytics.flush(); });

function archiveGameMetadata() { return { config, state, mode: playMode, humanTeam, firstMove, botDepth: playMode === 'bot' ? BOT_DIFFICULTIES[botDifficulty].depth : undefined }; }
function recordGameAction(type, details = {}) {
  if ((type === 'move' || type === 'pass') && state.winner != null) pendingMatchResults.add(state);
  archiveRecorder.record(type, { config, state, ...details, ...(details.action ? { action: readAction(details.action) } : {}) });
  if (state.winner !== null) archiveRecorder.record('finish', { config, state, outcome: { winner: state.winner } });
}
addEventListener('online', () => { void archiveRecorder.flush(); });
addEventListener('pagehide', () => { void archiveRecorder.flush(); });
const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, forms) => n % 100 >= 11 && n % 100 <= 14 ? forms[2] : n % 10 === 1 ? forms[0] : n % 10 >= 2 && n % 10 <= 4 ? forms[1] : forms[2];
const icon = (type, piece = null) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${piece ? unitAppearance(piece, config, ICON_PATHS, piece.team, playMode === 'online' && roomView?.selfSeat === 0).icon : ICON_PATHS[type]}</svg>`;
for (const type of ['rider', 'heavy']) {
  const svg = icon(type).replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" color="#756B5B" ');
  document.documentElement.style.setProperty(`--${type}-icon`, `url("data:image/svg+xml;base64,${btoa(svg)}")`);
}
const unitBadges = renderUnitBadges;
let config = clone(START_GAME_CONFIG), state = createGame(config), history = [], log = [];
let gameVersion = CURRENT_GAME_VERSION, latestVersion = null, latestRulesVersion = null, versionCheckPending = false;
let firstMove = DEFAULT_START_CHOICES.firstMove;
let gamePhase = 'setup', positionKind = 'default', previousGame = null;
let battleIntro = null;
let botDifficulty = DEFAULT_START_CHOICES.botDifficulty;
let startPreferences = null;
let playMode = 'bot', humanTeam = DEFAULT_START_CHOICES.humanTeam, lastTurn = null, reviewingTurn = false, botTimer = null, botFailures = 0;
let reviewTurn = null, reviewLoading = false, reviewRequest = 0;
const ROOM_STORAGE = 'trows-online-room-v1';
let roomSession = null, roomView = null, roomLocalGame = null, roomTarget = null, roomSnapshot = null, roomConnecting = false, roomLeaving = false, roomError = '';
let roomMovePreview = null;
let boardDrag = null;
let boardCamera = null;
let roomWantsFirst = true;
const roomFirstMoveNotices = new Set();
const botRunner = new BotRunner();
const hintRunner = new BotRunner();
const hintVoice = createHintVoice();
let hint = null, hintThinkingTimer = null;
function clearHint() { hintRunner.cancel(); clearInterval(hintThinkingTimer); hintThinkingTimer = null; hint = null; }
function hintPositionKey() { return JSON.stringify({ state, config }); }
function canRequestHint(position = state) { return playMode !== 'online' && gamePhase === 'playing' && !battleIntro && !editor && !reviewingTurn && !isBotTurn(position) && position.winner === null; }
function setFooterDisabled(button, disabled, visiblyDisabled = disabled) {
  button.disabled = disabled;
  button.dataset.visiblyDisabled = String(visiblyDisabled);
}
function loadAdvisorAnimation() {
  const still = $('#advisor-portrait');
  const sources = still?.dataset.animation;
  if (!sources || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  delete still.dataset.animation;
  const animation = new Image(131, 180);
  animation.alt = '';
  animation.className = 'hint-portrait hint-portrait-animation';
  animation.srcset = sources;
  animation.decode().then(() => still.before(animation), () => { still.dataset.animation = sources; });
}
function requestHint() {
  if (!canRequestHint()) return;
  if (hint) { const retry = hint.failed; clearHint(); if (!retry) { render(); return; } }
  loadAdvisorAnimation();
  trackHint('hint_requested');
  const positionKey = hintPositionKey();
  selected = null; hover = null; inspection = null;
  hint = { positionKey, pending: true };
  hintRunner.run({ state, config, options: { advisor: true, seed: crypto.getRandomValues(new Uint32Array(1))[0], adviceDiversity: true,
    ...recentBotHistory() } }, result => {
    if (hint?.positionKey !== positionKey || hintPositionKey() !== positionKey || !canRequestHint()) return;
    try { hint = { positionKey, ...explainHint(state, config, result?.action, hintVoice), action: result?.action }; trackHint('hint_shown'); }
    catch { hint = { positionKey, failed: true, title: 'Советник уснул — попробуй ещё раз', reasons: [] }; }
    render();
  }, () => {
    if (hint?.positionKey !== positionKey || hintPositionKey() !== positionKey || !canRequestHint()) return;
    hint = { positionKey, failed: true, title: 'Советник уснул — попробуй ещё раз', reasons: [] }; render();
  });
  render();
}
function renderHint() {
  const button = $('#show-hint'), panel = $('#move-hint');
  const hasAdvice = Boolean(hint && !hint.failed);
  setFooterDisabled(button, !canRequestHint() || hasAdvice, !canRequestHint(visibleState()) || hasAdvice);
  button.textContent = 'Подсказать ход';
  button.setAttribute('aria-expanded', String(Boolean(hint)));
  panel.hidden = !hint;
  panel.setAttribute('aria-busy', String(Boolean(hint?.pending)));
  if (!hint?.pending) { clearInterval(hintThinkingTimer); hintThinkingTimer = null; }
  $('#hint-message').innerHTML = !hint ? '' : `<div class="hint-bubble">${hint.pending
    ? '<p class="hint-thinking">Думовую<span id="hint-thinking-dots">.</span></p>'
    : `${hint.failed ? `<p>${escape(hint.title)}</p>` : ''}${hint.reasons.map(reason => `<p>${escape(reason)}</p>`).join('')}`}</div>`;
  if (hint?.pending && hintThinkingTimer === null) {
    let dots = 1;
    hintThinkingTimer = setInterval(() => {
      const node = $('#hint-thinking-dots');
      if (node) node.textContent = '.'.repeat(dots = dots % 3 + 1);
    }, 400);
  }
}
function dismissHintOnClick(event) {
  if (!hint || event.target.closest?.('#show-hint, .left-panel')) return;
  clearHint(); renderHint();
  $('#board .hint-trace')?.remove();
  renderInspector(inspectionContext());
}
function hintTrace() {
  if (!hint?.action || hint.suppressArrow || hint.action.pass || hint.pending || movement || combat || currentDeaths.length) return '';
  const piece = state.pieces.find(p => p.id === hint.action.id);
  return piece ? renderHintArrow(piece, hint.action.to, point) : '';
}
let boardFocus = null, restoringBoardFocus = false;
let selected = null, editor = false, tool = 'shield', editorTeam = 0, hover = null, inspection = null, toastTimer;
let report = analyze(state, config), available = [], ready = false;
const STORAGE = archiveIsSite ? 'lamps-prototype-v1' : 'lamps-local-r5-5-4-mixed';
let botSeed = null;
const PRESET_REVISION = 1;
const START_PREFS_REVISION = 2;
let presetUpdated = false, balanceUpdated = false, commanderUpdated = false;
let refreshingNewGame = false, startRefreshController = null;
const freshNewGameStartRequested = new URL(location.href).searchParams.get('_newGame') === 'start';
const freshNewGameRequested = consumeNewGameRefresh(location, window.history);
let currentDeaths = [], deathEffectTimer;
let movement = null, combat = null;
let tableKnocks = null;
let tableRattle = null;
const moveAnimator = new MovementAnimator(frame => {
  const token = $('#moving-token');
  if (token) { token.setAttribute('transform', `translate(${frame.x},${frame.y})`); token.dataset.progress = String(frame.progress); }
}, () => { const completed = movement; movement = null; completeMovementPresentation(completed); });
const combatAnimator = new CombatAnimator((phase, frame) => {
  if (!combat) return;
  const previousPhase = combat.phase;
  const previousGroup = combat.groupIndex;
  if (phase === 'idle') {
    if (reviewTurn?.battle) {
      combat.phase = 'review';
      combat.visiblePosition = combat.position;
      combat.activeDeaths = [];
    } else combat = null;
  }
  else {
    combat.phase = phase;
    combat.groupIndex = frame.groupIndex; combat.arrowCount = frame.arrowCount;
    if (boardCamera?.zoomed && (phase === 'dimming' || phase === 'deaths' || frame.groupIndex !== previousGroup)) {
      boardCamera.frame(combat.groups[frame.groupIndex].deaths.map(point));
    }
    if (phase === 'deaths') {
      combat.activeDeaths = combat.groups[frame.groupIndex].deaths;
      if (combat.activeDeaths.length) combat.stopRemoval = gameAudio.play('remove');
      const removed = new Set(combat.activeDeaths.map(p => p.id));
      combat.visiblePosition = { ...combat.visiblePosition, pieces: combat.visiblePosition.pieces.filter(p => !removed.has(p.id)) };
    } else combat.activeDeaths = [];
  }
  if (phase === 'attacks' && previousPhase === 'attacks') { highlightSources(); return; }
  render();
}, () => {});
function formatGameMessage(message) {
  return String(message)
    .replace(/(?<![\p{L}\p{N}_])(а|без|в|во|для|до|за|и|из|или|к|на|не|ни|но|о|об|от|по|под|при|с|со|у) (?=[\p{L}\p{N}«])/giu, '$1 ')
    .replace(/(?<=[\p{L}\p{N}»]) (бы|ли|же)(?![\p{L}\p{N}_])/giu, ' $1');
}
function toast(message) { $('#toast').textContent = formatGameMessage(message); $('#toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => $('#toast').hidden = true, 4500); }
function currentSnapshot() { return clone({ config, state, log, positionKind, gameVersion }); }
function checkpoint(actor = 'other', action = null) { history.push({ ...currentSnapshot(), actor, action }); }
function currentStartPreferences() { return readStartPreferences({ firstMove, playMode, humanTeam, botDifficulty, explicit: startPreferences?.explicit, defaults: startPreferences?.defaults, positionKind, boardSize: positionKind === 'default' ? boardSizeForConfig(config) : startPreferences?.boardSize, customSetup: positionKind === 'custom' ? { config, state } : null }); }
function save() {
  if (playMode === 'online') return true;
  try {
    if (gamePhase === 'setup') startPreferences = currentStartPreferences();
    localStorage.setItem(STORAGE, JSON.stringify({ ...currentSnapshot(), history, firstMove, playMode, humanTeam, botDifficulty, startPreferences, lastTurn, gamePhase, editor, previousGame, balanceRevision: BALANCE_REVISION, presetRevision: PRESET_REVISION, startPrefsRevision: START_PREFS_REVISION }));
    return true;
  } catch { if (ready) toast('Не удалось сохранить позицию в браузере'); return false; }
}
function normalizeUnitNames(value) {
  const commanderForms = { '': 'командир', а: 'командира', у: 'командиру', ом: 'командиром', е: 'командире', и: 'командиры', ов: 'командиров', ам: 'командирам', ами: 'командирами', ах: 'командирах' };
  value = value.replace(/([Рр])азведчик(ами|ов|ом|ам|ах|а|у|и|е)?/g, (_, initial, ending = '') => { const name = commanderForms[ending]; return initial === 'Р' ? name[0].toUpperCase() + name.slice(1) : name; });
  const names = [['Барабанщик', LABELS.attackLamp], ['Знаменосец', LABELS.defenseLamp], ['Горнист', LABELS.horn], ['Лампа атаки', LABELS.attackLamp], ['Лампа защиты', LABELS.defenseLamp], ['Знамя атаки', LABELS.attackLamp], ['Знамя защиты', LABELS.defenseLamp], ['Щитоносец', LABELS.shield], ['Броненосец', LABELS.shield], ['Стрелок', LABELS.archer]];
  return names.reduce((text, [oldName, newName]) => text.replaceAll(oldName, newName), value);
}
function normalizeLog(value) { return Array.isArray(value) ? value.slice(-100).filter(x => x && typeof x.text === 'string' && x.text.length < 600 && typeof x.detail === 'string' && x.detail.length < 1000).map(x => ({ text: normalizeUnitNames(x.text), detail: normalizeUnitNames(x.detail) })) : []; }
function readSnapshot(value) { const c = validateConfig(value.config), s = validateState(value.state, c); return { config: c, state: s, log: normalizeLog(value.log), positionKind: ['default', 'custom'].includes(value.positionKind) ? value.positionKind : classifyPosition(s, c), gameVersion: typeof value.gameVersion === 'string' ? value.gameVersion : null, actor: ['human', 'bot'].includes(value.actor) ? value.actor : 'other', action: readAction(value.action) }; }
function readAction(value) {
  if (!value || typeof value !== 'object') return null;
  if (value.pass === true) return { pass: true };
  if (typeof value.id !== 'string' || !/^[\w-]{1,60}$/.test(value.id) || ![value.from?.q, value.from?.r, value.to?.q, value.to?.r].every(Number.isInteger)) return null;
  return { id: value.id, from: { q: value.from.q, r: value.from.r }, to: { q: value.to.q, r: value.to.r } };
}
function readLastTurn(value, currentConfig = config, currentState = state) {
  if (!value) return null;
  try {
    const before = readSnapshot(value.before), action = readAction(value.action);
    if (!action || JSON.stringify(before.config) !== JSON.stringify(currentConfig) || before.state.ply + 1 !== currentState.ply) return null;
    return { before, action };
  } catch { return null; }
}
function readPreviousGame(value) {
  if (!value) return null;
  try {
    const snapshot = readSnapshot(value.snapshot);
    return { snapshot, history: (Array.isArray(value.history) ? value.history : []).map(readSnapshot), lastTurn: readLastTurn(value.lastTurn, snapshot.config, snapshot.state), playMode: value.playMode === 'bot' ? 'bot' : 'local', humanTeam: value.humanTeam === 1 ? 1 : 0, botDifficulty: readBotDifficulty(value.botDifficulty), firstMove: ['north', 'south', 'random'].includes(value.firstMove) ? value.firstMove : 'north' };
  } catch { return null; }
}
function readStartPreferences(value) {
  const input = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const preferences = {
    playMode: input.playMode === 'local' ? 'local' : 'bot',
    ...resolveStartChoices(input),
    boardSize: ['large', 'small'].includes(input.boardSize) ? input.boardSize : 'standard',
    positionKind: 'default', customSetup: null
  };
  if (input.positionKind === 'custom' && input.customSetup) {
    try {
      const customConfig = validateConfig(input.customSetup.config);
      const customState = validateState(input.customSetup.state, customConfig);
      preferences.positionKind = 'custom';
      delete customState.drawState; delete customState.drawReason; delete customState.mutualDefeat;
      preferences.customSetup = { config: customConfig, state: { ...customState, ply: 0, winner: null } };
    } catch { /* Invalid custom data must not discard the other preferences. */ }
  }
  return preferences;
}
function boardSizeForConfig(config) {
  const extension = config.hexSideExtension ?? 0;
  return (config.geometry === 'hex' && config.boardPreset === 'small') || extension < 0 ? 'small' : extension > 0 ? 'large' : 'standard';
}
function rememberStartChoice(key, value) {
  const preferences = currentStartPreferences();
  startPreferences = readStartPreferences({ ...preferences, [key]: value, explicit: { ...preferences.explicit, [key]: true } });
}
function pendingSetupBalance(input, revision) {
  const updated = updateSavedBalance(input, revision);
  const same = (a, b) => a === b || !!a && !!b && typeof a === 'object' && typeof b === 'object'
    && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => same(a[key], b[key]));
  if (same(updated, PREVIOUS_SMALL_PLAYTEST_CONFIG)) return clone(SMALL_PLAYTEST_CONFIG);
  if (same(updated, PREVIOUS_WIDE_SUPPORT_CONFIG)) return clone(WIDE_PLAYTEST_CONFIG);
  // Only an exact historical standard preset adopts the current new-game rules.
  return (revision ?? 0) < BALANCE_REVISION && same(updated, PREVIOUS_LOCAL_CONFIG) ? clone(DEFAULT_CONFIG) : updated;
}
try {
  const raw = localStorage.getItem(STORAGE);
  if (raw) {
    const saved = JSON.parse(raw), restored = readSnapshot(saved);
    if (['north', 'south', 'random'].includes(saved.firstMove)) firstMove = saved.firstMove;
    if (['local', 'bot'].includes(saved.playMode)) playMode = saved.playMode;
    if ([0, 1].includes(saved.humanTeam)) humanTeam = saved.humanTeam;
    botDifficulty = readBotDifficulty(saved.botDifficulty);
    config = restored.config; state = restored.state; log = restored.log; gameVersion = restored.gameVersion;
    positionKind = restored.positionKind;
    gamePhase = saved.gamePhase === 'playing' || (saved.gamePhase === undefined && (state.ply > 0 || state.winner !== null)) ? 'playing' : 'setup';
    if (gamePhase === 'setup' && (saved.startPrefsRevision ?? 0) < START_PREFS_REVISION) {
      if ((saved.startPrefsRevision ?? 0) < 1) { playMode = 'bot'; humanTeam = 1; }
      firstMove = 'random';
    }
    editor = gamePhase === 'setup' && saved.editor === true;
    previousGame = gamePhase === 'setup' ? readPreviousGame(saved.previousGame) : null;
    history = (Array.isArray(saved.history) ? saved.history : []).map(readSnapshot);
    lastTurn = readLastTurn(saved.lastTurn || saved.lastBotTurn) || lastTurnFromHistory();
    // Arm the existing local13 commander without rebuilding the saved position.
    if (saved.balanceRevision === 20 || saved.balanceRevision === 21) {
      const commanderBalance = updateSavedBalance(config, saved.balanceRevision);
      if (JSON.stringify(commanderBalance) !== JSON.stringify(config)) {
        config = validateConfig(commanderBalance); balanceUpdated = true; commanderUpdated = true; gameVersion = CURRENT_GAME_VERSION;
      }
    }
    const updatedBalance = gamePhase === 'setup' && positionKind === 'default' && !editor && classifyPosition(state, config) === 'default' ? pendingSetupBalance(config, saved.balanceRevision) : config;
    if (JSON.stringify(updatedBalance) !== JSON.stringify(config)) {
      checkpoint(); config = validateConfig(updatedBalance); state = createGame(config); log = []; lastTurn = null;
      balanceUpdated ||= boardSizeForConfig(config) === 'standard';
      gameVersion = CURRENT_GAME_VERSION;
    }
    // Migrate existing choices, but never mistake an unfinished battle for a
    // reusable custom starting position. Running games keep their own settings.
    const savedPreferences = saved.startPreferences ?? {
      firstMove, playMode, humanTeam, botDifficulty,
      ...(gamePhase === 'setup' ? { positionKind, customSetup: { config, state } } : {})
    };
    startPreferences = readStartPreferences({ boardSize: boardSizeForConfig(config), ...savedPreferences });
    if (gamePhase === 'setup') ({ firstMove, humanTeam, botDifficulty } = startPreferences);
  }
} catch {
  resetNewGameDefaults();
  ({ firstMove, humanTeam, botDifficulty } = DEFAULT_START_CHOICES);
  playMode = 'bot'; gamePhase = 'setup'; editor = false; previousGame = null; startPreferences = null;
  toast('Сохранённая позиция не прошла проверку. Загружена исходная расстановка');
}
function startLocalOnArrival() {
  if (gamePhase !== 'setup' || editor) return;
  if (previousGame) returnToGame();
  else if (positionKind === 'default') startGame();
}
function resetNewGameDefaults(boardSize = startPreferences?.boardSize) {
  const preset = boardSize === 'large' ? WIDE_PLAYTEST_CONFIG : boardSize === 'small' ? SMALL_PLAYTEST_CONFIG : START_GAME_CONFIG;
  config = validateConfig(upgradeSelectedBalancePreset(preset)); state = createGame(config);
  gameVersion = CURRENT_GAME_VERSION;
  positionKind = 'default'; history = []; log = []; lastTurn = null; selected = null;
}
function applyStartPreferences() {
  const preferences = readStartPreferences(startPreferences ?? { firstMove, playMode, humanTeam, botDifficulty });
  ({ firstMove, playMode, humanTeam, botDifficulty } = preferences);
  resetNewGameDefaults(preferences.boardSize);
  if (preferences.positionKind === 'custom') {
    config = clone(preferences.customSetup.config); state = clone(preferences.customSetup.state); positionKind = 'custom';
  }
  startPreferences = preferences;
}
// Standard setups use this release's rules; explicitly chosen custom setups
// and the player's other start selections survive the refresh.
if (freshNewGameRequested && gamePhase === 'setup') applyStartPreferences();
function positionText(p) { return `${p.q}, ${p.r}`; }
function startingTeam() { return firstMove === 'random' ? Math.floor(Math.random() * 2) : firstMove === 'south' ? 1 : 0; }
function visibleState() { return movement?.before.state ?? combat?.visiblePosition ?? roomMovePreview?.position ?? reviewTurn?.before.state ?? state; }
function isBotTurn(position = state) { return gamePhase === 'playing' && playMode === 'bot' && position.turn !== humanTeam && position.winner === null && !editor; }
function humanCanMove(position = state, ignorePresentation = false) { return gamePhase === 'playing' && !battleIntro && (ignorePresentation || (!tableRattle?.active && !roomMovePreview && !movement && !combat && !currentDeaths.length && !reviewLoading)) && !reviewingTurn && !isBotTurn(position) && position.winner === null && (playMode !== 'online' || roomView?.canMove === true); }
function cancelBattleIntro() {
  if (battleIntro) clearTimeout(battleIntro.timer);
  battleIntro = null;
}
function startBattleIntro(room = null) {
  cancelBattleIntro();
  const intro = { room, timer: null, pendingView: null };
  battleIntro = intro;
  const start = () => {
    if (battleIntro !== intro) return;
    intro.timer = setTimeout(() => {
      if (battleIntro !== intro) return;
      battleIntro = null;
      const canPlayCue = () => !docGuideOpen() && (room
        ? playMode === 'online' && !roomLeaving && roomView?.selfSeat != null && roomSnapshot?.phase === 'playing'
          && roomSnapshot.roomId === room.roomId && roomSnapshot.matchId === room.matchId
        : playMode !== 'online' && gamePhase === 'playing' && !battleIntro && state.ply === 0);
      render();
      gameAudio.playGameStart(canPlayCue);
      if (intro.pendingView) applyRoomView(intro.pendingView);
    }, BATTLE_INTRO_DURATION);
  };
  const startup = globalThis.window?.gameStartup;
  if (startup) startup.whenReady(start); else start();
}
function cancelBot() { clearTimeout(botTimer); botTimer = null; botRunner.cancel(); }
function cancelMovement() {
  tableRattle?.cancel(); roomMovePreview = null;
  if (movement?.startTimer != null) clearTimeout(movement.startTimer);
  movement?.stopRestore?.(); movement?.sound?.cancel(); combat?.stopRemoval?.();
  moveAnimator.cancel(); movement = null; combatAnimator.cancel(); combat = null;
}
function resetBotContext(clearLastTurn = true) { reviewRequest++; reviewLoading = false; reviewTurn = null; clearHint(); cancelBattleIntro(); cancelBot(); cancelMovement(); gameAudio.stopAll(); if (clearLastTurn) lastTurn = null; reviewingTurn = false; botFailures = 0; }
function completeMovementPresentation(completed) {
  if (!completed) return;
  if (completed.startTimer != null) clearTimeout(completed.startTimer);
  completed.sound?.finish();
  if (completed.undoSteps) { presentUndo(completed.undoSteps); return; }
  if (completed.finishReview) { completed.finishReview(); return; }
  if (completed.preview) {
    if (roomMovePreview !== completed.preview) return;
    completed.preview.completed = true;
    if (!completed.preview.confirmed) { render(); return; }
    roomMovePreview = null;
  }
  presentKills(completed.before, completed.forecast, completed.deaths);
}
function presentMove(before, action, deaths, preview = null) {
  cancelMovement();
  const piece = action && !action.pass ? before.state.pieces.find(p => p.id === action.id) : null;
  const route = piece ? movementPath(piece, before.state, before.config, action.to) : [];
  const forecast = piece ? inspectCell(before.state, before.config, action.to, piece.id) : { position: before.state, report: analyze(before.state, before.config) };
  if (preview) { roomMovePreview = preview; preview.position = forecast.position; preview.forecast = forecast; }
  if (route.length < 2) { completeMovementPresentation({ before, forecast, deaths, preview }); return; }
  const plan = createMovementPlan(route.map(point));
  const opponentMove = playMode === 'bot' ? piece.team !== humanTeam : playMode === 'online' && !preview && piece.team !== roomView?.selfSeat;
  if (opponentMove) boardCamera?.frame(plan.points);
  const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = gameAudio.movement(route, before.state.pieces, plan.duration, { instant });
  if (instant) { completeMovementPresentation({ before, forecast, deaths, sound, preview }); return; }
  movement = { before, piece, action: { ...action, from: action.from || { q: piece.q, r: piece.r } }, plan, route, deaths, forecast, sound, preview };
  render(); moveAnimator.start(plan);
}
function presentUndo(undoSteps) {
  const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const restoredIds = new Set();
  while (undoSteps.length) {
    const { before, after } = undoSteps.shift(), action = before.action;
    if (!action) continue;
    const survivingIds = new Set(after.pieces.map(piece => piece.id));
    for (const piece of before.state.pieces) {
      if (!survivingIds.has(piece.id)) restoredIds.add(piece.id);
    }
    if (!animate || action.pass || before.config.geometry !== config.geometry || before.config.size !== config.size) continue;
    const piece = before.state.pieces.find(p => p.id === action.id);
    if (!piece || piece.q !== action.from.q || piece.r !== action.from.r) continue;
    const route = movementPath(piece, before.state, before.config, action.to).reverse();
    if (route.length < 2) continue;

    // Restore the pieces removed by combat as they stood at the end of the move.
    const forecast = inspectCell(before.state, before.config, action.to, piece.id);
    if (!forecast.isPreview) continue;
    for (const [id, info] of forecast.report) {
      if (info.dead || !survivingIds.has(id)) forecast.report.set(id, { ...info, dead: false, incoming: 0 });
    }
    const plan = createMovementPlan(route.map(point));
    const reverse = movement = {
      before: { state: forecast.position }, piece: forecast.piece,
      action: { from: action.to, to: action.from }, plan, forecast, undoSteps
    };
    render([], restoredIds);
    if (restoredIds.size) reverse.stopRestore = gameAudio.play('remove');
    const start = () => {
      if (movement !== reverse) return;
      reverse.startTimer = null;
      reverse.sound = gameAudio.movement(route, forecast.position.pieces, plan.duration);
      moveAnimator.start(plan);
    };
    if (survivingIds.has(piece.id)) start();
    else {
      const hold = () => {
        if (movement === reverse) reverse.startTimer = setTimeout(start, 200);
      };
      const restoration = $('#moving-token .restoring-token')?.getAnimations?.().find(animation => animation.animationName === 'token-to-skull');
      // Rendering and painting the first frame can take time on a busy device.
      if (restoration) restoration.finished.then(hold, hold);
      else hold();
    }
    return;
  }
  render([], animate ? restoredIds : undefined);
  if (restoredIds.size) gameAudio.play('remove');
}
function presentKills(before, forecast, deaths) {
  if (!deaths.length) { render(); return; }
  const presentation = lethalAttackPresentation(forecast.position, forecast.report, deaths);
  combat = { before, position: forecast.position, visiblePosition: forecast.position, report: forecast.report, deaths,
    ...presentation, activeDeaths: [], groupIndex: 0, arrowCount: 0, phase: 'dimming' };
  // Reduced motion keeps the explanation and timing; CSS removes the spatial
  // death effect and fades while each contribution still appears in order.
  combatAnimator.startSequence(presentation.groups);
}
function reviewBattle(turn) {
  const { before, action } = turn;
  if (!action) return null;
  const forecast = action.pass ? { position: before.state, report: analyze(before.state, before.config) }
    : inspectCell(before.state, before.config, action.to, action.id);
  if (!action.pass && !forecast.isPreview) return null;
  const deaths = forecast.position.pieces.filter(p => forecast.report.get(p.id)?.dead);
  return deaths.length ? { forecast, deaths } : null;
}
function lastTurnFromHistory() { const entry = history.at(-1); return entry?.action ? readLastTurn({ before: entry, action: entry.action }) : null; }
function recentBotHistory(rulesKey = JSON.stringify(config)) {
  const recent = []; let ply = state.ply;
  for (let index = history.length - 1; index >= 0 && recent.length < 40; index--) {
    const entry = history[index];
    if (entry.state.ply !== ply - 1 || JSON.stringify(entry.config) !== rulesKey) break;
    recent.unshift(entry); ply--;
  }
  const lastActions = new Map();
  for (const entry of recent) if (entry.action?.id) lastActions.set(entry.action.id, entry.action);
  return { previousStates: [...recent.map(entry => entry.state), state], lastActions: [...lastActions] };
}
function queueBot() {
  const canStart = () => ready && !globalThis.window?.gameStartup && !battleIntro && isBotTurn() && !movement && !combat && !currentDeaths.length
    && !reviewingTurn && $('#rules-dialog')?.hidden !== false && !$('dialog[open]');
  if (!canStart() || botRunner.active || botTimer !== null) return;
  botTimer = setTimeout(() => {
    botTimer = null;
    if (canStart()) startBot();
  }, 420);
}
function fallbackBotAction() {
  for (const piece of state.pieces) {
    if (piece.team !== state.turn) continue;
    const [to] = reachable(piece, state, config);
    if (to) return { id: piece.id, to };
  }
  return null;
}
function applyBotAction(candidate) {
  const action = readAction(candidate?.pass === true ? candidate : {
    id: candidate?.id, to: candidate?.to, from: state.pieces.find(piece => piece.id === candidate?.id)
  });
  if (!action) return false;
  let outcome;
  try {
    outcome = action.pass ? pass(state, config) : move(state, config, action.id, action.to);
  } catch { return false; }

  const before = currentSnapshot();
  checkpoint('bot', action);
  lastTurn = { before, action };
  state = outcome.state;
  botFailures = 0;
  log.push({ text: action.pass ? `${TEAM_NAMES[before.state.turn]} · бот · пропуск хода` : `${TEAM_NAMES[outcome.action.team]} · бот · ${LABELS[outcome.action.type]}: ${positionText(outcome.action.from)} → ${positionText(outcome.action.to)}`, detail: deathDetail(outcome.deaths) });
  recordGameAction(action.pass ? 'pass' : 'move', { action, deaths: outcome.deaths, actor: 'bot' });
  selected = null;
  try { presentMove(before, action, outcome.deaths); }
  catch { cancelMovement(); render(); }
  return true;
}
function newBotSeed() {
  const seed = crypto.getRandomValues(new Uint32Array(1))[0];
  botSeed = seed === botSeed ? (seed + 1) >>> 0 : seed;
  try { localStorage.setItem(`${STORAGE}-bot-seed`, String(botSeed)); } catch { /* Keep the same seed in memory. */ }
  return botSeed;
}
function localBotSeed() {
  if (botSeed !== null) return botSeed;
  try {
    const saved = localStorage.getItem(`${STORAGE}-bot-seed`);
    if (saved !== null && /^\d+$/.test(saved) && Number(saved) <= 0xffffffff) return botSeed = Number(saved);
  } catch { /* The game is still playable without storage. */ }
  return newBotSeed();
}
function startBot() {
  if (botFailures >= 2) {
    applyBotAction(fallbackBotAction());
    return;
  }
  const requestedState = state, requestedConfig = config;
  const rulesKey = JSON.stringify(config);
  const initialOwnCount = history.reduce((count, entry) => JSON.stringify(entry.config) === rulesKey
    ? Math.max(count, entry.state.pieces.filter(piece => piece.team === state.turn).length) : count,
  state.pieces.filter(piece => piece.team === state.turn).length);
  const recovery = botFailures > 0;
  const difficulty = BOT_DIFFICULTIES[botDifficulty];
  const options = { ...difficulty, depth: recovery ? BOT_DIFFICULTIES.easy.depth : difficulty.depth, seed: localBotSeed(), initialOwnCount, ...recentBotHistory(rulesKey) };
  const stillCurrent = () => state === requestedState && config === requestedConfig && isBotTurn() && !reviewingTurn;
  const retry = () => {
    if (!stillCurrent()) return;
    botFailures++;
    queueBot();
  };
  botRunner.run({ state, config, options }, result => {
    if (stillCurrent() && !applyBotAction(result?.action)) retry();
  }, retry, recovery ? 5000 : undefined);
}
function point(c) { const p = config.geometry === 'hex' ? hexGridPoint(c) : { x: c.q * 59, y: c.r * 59 }; return playMode === 'online' && roomView?.selfSeat === 0 ? { x: -p.x, y: -p.y } : p; }
function polygon(c) { const { x, y } = point(c); return config.geometry === 'hex' ? hexGridPolygon({ x, y }) : `${x-28},${y-28} ${x+28},${y-28} ${x+28},${y+28} ${x-28},${y+28}`; }
function boardMarkup(restoredIds) {
  const restoreFocus = $('#board').contains(document.activeElement) && document.activeElement?.hasAttribute('data-cell');
  const state = visibleState();
  const board = cells(config), points = board.map(point), minX = Math.min(...points.map(p => p.x)) - 37, maxX = Math.max(...points.map(p => p.x)) + 37, minY = Math.min(...points.map(p => p.y)) - 40, maxY = Math.max(...points.map(p => p.y)) + 40;
  const boardBounds = { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
  if (boardCamera) boardCamera.setBounds(boardBounds);
  else $('#board').setAttribute('viewBox', `${boardBounds.x} ${boardBounds.y} ${boardBounds.width} ${boardBounds.height}`);
  const occupied = new Map(state.pieces.map(p => [key(p.q, p.r), p]));
  const selectedPiece = state.pieces.find(p => p.id === selected);
  const turn = movement?.piece.team ?? state.turn;
  const playerTeam = playMode === 'bot' ? humanTeam : playMode === 'online' ? roomView?.selfSeat : turn;
  const showMoveHighlights = !movement?.undoSteps && !movement?.finishReview && turn === playerTeam;
  const showEnemyMoves = selectedPiece && playerTeam != null && selectedPiece.team !== playerTeam
    && !editor && gamePhase === 'playing' && state.winner === null && !reviewingTurn && !movement && !combat && !currentDeaths.length;
  // Only the player's actionable moves belong in available.
  const destinations = new Set((showEnemyMoves ? reachable(selectedPiece, state, config) : available).map(c => key(c.q, c.r)));
  const movementCells = new Set(destinations.size ? movementArea(selectedPiece, state, config).map(c => key(c.q, c.r)) : []);
  if (!board.some(cell => key(cell.q, cell.r) === boardFocus)) {
    const first = selectedPiece || state.pieces.find(piece => piece.team === state.turn) || board[0];
    boardFocus = first ? key(first.q, first.r) : null;
  }
  const tokens = [];
  const material = boardMaterialPaths(points, config.geometry);
  $('#board').innerHTML = `<defs><clipPath id="aura-field-clip">${board.map(cell => `<polygon points="${polygon(cell)}"/>`).join('')}</clipPath><filter id="damage-arrow-outline" filterUnits="userSpaceOnUse" x="${minX}" y="${minY}" width="${maxX - minX}" height="${maxY - minY}" color-interpolation-filters="sRGB"><feMorphology in="SourceAlpha" operator="dilate" radius="1" result="edge"/><feFlood flood-color="#fffefb" result="outline-color"/><feComposite in="outline-color" in2="edge" operator="in" result="outline"/><feGaussianBlur in="SourceAlpha" stdDeviation="1.5" result="shadow-blur"/><feOffset in="shadow-blur" dx="0" dy="2" result="shadow-offset"/><feFlood flood-color="#29251c" flood-opacity="0.38" result="shadow-color"/><feComposite in="shadow-color" in2="shadow-offset" operator="in" result="arrow-shadow"/><feMerge><feMergeNode in="arrow-shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge></filter>${damageArrowMarkers('damage-arrow')}</defs>` + boardMaterialMarkup(material) + board.map((c, index) => {
    const k = key(c.q, c.r), p = occupied.get(k), { x, y } = points[index];
    const classes = ['cell'];
    if (p && !editor && playerTeam != null) classes.push(p.team === playerTeam ? 'ally' : 'enemy');
    const destination = destinations.has(k);
    if (destination) classes.push(showEnemyMoves ? 'enemy-reachable' : 'reachable');
    if (p && (movementCells.has(k) || (showMoveHighlights && movement?.piece.id === p.id))) classes.push(showEnemyMoves ? 'enemy-range' : 'movement-range');
    if (showMoveHighlights && (movement ? c.q === movement.action.to.q && c.r === movement.action.to.r : p?.id === selected)) classes.push('selected');
    if (showMoveHighlights && movement && c.q === movement.action.to.q && c.r === movement.action.to.r) classes.push('move-destination');
    const details = p ? `${TEAM_NAMES[p.team]}, ${LABELS[p.type]}${shieldCanRetreat(p, config) || archerHasEdgeBonus(p, config) ? '‑ветеран' : ''}` : destination && showEnemyMoves ? 'возможный ход соперника' : 'пусто';
    let token = '';
    if (p && movement?.piece.id !== p.id) {
      const info = report.get(p.id);
      const appearance = unitAppearance(p, config, ICON_PATHS, p.team, playMode === 'online' && roomView?.selfSeat === 0);
      const body = renderTokenBody(appearance, p.team) + unitBadges(info, { pieceType: p.type, veteran: appearance.veteran });
      const contents = restoredIds?.has(p.id) ? `<g class="restoring-token">${body}</g>` : body;
      token = `<g class="piece${appearance.veteran ? ' veteran' : ''} ${p.team === 0 ? 'north' : 'south'} ${info.dead ? 'fatal' : ''} ${combat && !combat.participants.has(p.id) ? 'combat-muted' : ''}" data-piece-id="${p.id}" data-piece-type="${p.type}" data-veteran="${appearance.veteran}" transform="translate(${x},${y})">${contents}</g>`;
    }
    tokens.push(token);
    const info = p && report.get(p.id);
    const description = info ? `<desc id="cell-stats-${k}">Урон: ${info.damage}. Стойкость: ${info.fortitude}. Входящий урон: ${info.incoming}.${info.dead ? ' Погибнет при расчёте' : ''}</desc>` : '';
    return `<g class="${classes.join(' ')}" data-cell="${k}" tabindex="${k === boardFocus ? 0 : -1}" role="button" ${p ? `aria-pressed="${p.id === selected}" aria-describedby="cell-stats-${k}"` : ''} aria-label="Клетка ${k}: ${details}"><polygon class="tile" points="${material.tilePolygons[index]}" pointer-events="none"/><polygon class="tile-hit" points="${polygon(c)}" fill="transparent" stroke="transparent" stroke-width="1.3" aria-hidden="true"/>${description}</g>`;
  }).join('') + '<g id="aura-circles" clip-path="url(#aura-field-clip)" aria-hidden="true"></g><g id="selected-attack-reach" aria-hidden="true"></g>' + `<g id="board-pieces" pointer-events="none" aria-hidden="true">${tokens.join('')}</g><g id="attack-lines" class="attack-lines" aria-hidden="true"></g>` + `<g id="death-effects" class="death-effects" aria-hidden="true">${renderDeathEffects(currentDeaths, point, polygon({ q: 0, r: 0 }), ICON_PATHS, config, undefined, playMode === 'online' && roomView?.selfSeat === 0)}</g>` + lastMoveTrace() + hintTrace() + movingTokenMarkup(restoredIds);
  if (restoreFocus) {
    // Replacing cells preserves keyboard focus without starting a new forecast.
    restoringBoardFocus = true;
    try { $('#board [tabindex="0"]')?.focus({ preventScroll: true }); }
    finally { restoringBoardFocus = false; }
  }
}
function paintAuras() {
  const layer = $('#aura-circles');
  if (combat) { layer.innerHTML = ''; layer.auraMarkup = ''; return; }
  const context = inspectionContext();
  const position = context.isPreview && context.piece?.id === selected ? context.position : visibleState();
  const source = position.pieces.find(piece => piece.id === selected);
  const markup = source ? auraCircleMarkup(source, position, config, point, config.geometry === 'hex' ? Math.sqrt(3) * 33 : 59) : '';
  if (layer.auraMarkup !== markup) { layer.innerHTML = markup; layer.auraMarkup = markup; }
}
function lastMoveTrace() {
  const turn = reviewTurn || lastTurn;
  if (gamePhase !== 'playing' || !reviewingTurn || movement || turn?.battle || !turn?.action || turn.action.pass) return '';
  const points = [turn.action.from, turn.action.to].map(point);
  const from = points[0], to = points.at(-1), start = { ...from }, end = { ...to };
  const next = points[1], prior = points.at(-2), firstLength = Math.hypot(next.x - from.x, next.y - from.y), lastLength = Math.hypot(to.x - prior.x, to.y - prior.y);
  if (!firstLength || !lastLength) return '';
  start.x += (next.x - from.x) / firstLength * 20; start.y += (next.y - from.y) / firstLength * 20;
  end.x -= (to.x - prior.x) / lastLength * 25; end.y -= (to.y - prior.y) / lastLength * 25;
  const path = `M${start.x},${start.y}L${end.x},${end.y}`, color = '#9b7325';
  return `<g class="last-move-trace" style="--move-color:${color};--hint-color:${color}" aria-hidden="true"><title>Перемещение в просматриваемом ходе</title><defs><marker id="last-move-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 10 5 0 10Z" fill="${color}"/></marker></defs><path class="damage-arrow-path" d="${path}" marker-end="url(#last-move-arrow)"/><circle class="move-arrival" cx="${to.x}" cy="${to.y}" r="26"/></g>`;
}
function movingTokenMarkup(restoredIds) {
  if (!movement) return '';
  const p = movement.piece, frame = moveAnimator.active ? moveAnimator.frame : sampleMovement(movement.plan, 0);
  return renderMovingToken(p, frame, ICON_PATHS, 'moving-token', config, p.team, movement.forecast.report.get(p.id), playMode === 'online' && roomView?.selfSeat === 0, restoredIds?.has(p.id));
}
function inspectionContext() {
  const position = visibleState();
  return inspection || { piece: position.pieces.find(p => p.id === selected), position, report, isPreview: false };
}
function highlightSources() {
  if (combat) {
    const revealing = combat.phase === 'attacks';
    const arrows = revealing ? combat.groups[combat.groupIndex].arrows : combat.phase === 'review' ? combat.arrows : [];
    $('#attack-lines').innerHTML = arrows.length ? renderDamageArrows(arrows, point, { config, pieces: combat.visiblePosition.pieces, board: cells(config), visibleCount: revealing ? combat.arrowCount : null, report: combat.report }) : '';
    return;
  }
  if (movement) { $('#attack-lines').innerHTML = ''; return; }
  const context = movement ? { ...movement.forecast, isPreview: false } : inspectionContext(), target = context.piece;
  const inspectionArrows = inspectionDamageArrows(hover ? target : null, selected, context.position, context.report);
  const potentialDamage = new Map();
  for (const attack of inspectionArrows) {
    if (attack.source.id === selected) potentialDamage.set(attack.target.id, context.report.get(attack.target.id)?.incoming || 0);
  }
  const sourceIds = new Set(target ? context.report.get(target.id).attackers.map(a => a.id) : []);
  document.querySelectorAll('#board [data-piece-id]').forEach(element => {
    const id = element.dataset.pieceId;
    const previewOrigin = context.isPreview && id === target?.id;
    element.classList.toggle('preview-origin', previewOrigin);
    const info = previewOrigin ? report.get(id) : context.report.get(id);
    element.classList.toggle('fatal', !previewOrigin && (info?.dead || false));
    element.classList.toggle('attacking-source', sourceIds.has(id));
    if (info) {
      element.querySelector('.unit-badges').outerHTML = unitBadges(info, { showIncoming: !previewOrigin && (potentialDamage.has(id) || id === selected || id === target?.id), potentialDamage: potentialDamage.has(id), pieceType: element.dataset.pieceType, veteran: element.dataset.veteran === 'true' });
    }
  });
  const showMoveHighlights = playMode === 'bot' ? context.position.turn === humanTeam : playMode !== 'online' || roomView?.selfSeat != null && context.position.turn === roomView.selfSeat;
  const selectedPosition = showMoveHighlights ? context.position.pieces.find(piece => piece.id === selected) : null;
  document.querySelectorAll('#board [data-cell]').forEach(element => {
    element.classList.toggle('inspection-target', !!target && element.dataset.cell === key(target.q, target.r));
    element.classList.toggle('selected', !!selectedPosition && element.dataset.cell === key(selectedPosition.q, selectedPosition.r));
    element.classList.toggle('move-destination', context.isPreview && !!selectedPosition && element.dataset.cell === key(selectedPosition.q, selectedPosition.r));
  });
  paintAttackReach(context); renderInspector(context);
  const layer = $('#attack-lines');
  if (!layer) return;
  const end = target ? point(target) : null;
  const targetInfo = target ? context.report.get(target.id) : null;
  const previewAppearance = context.isPreview ? unitAppearance(target, config, ICON_PATHS, target.team, playMode === 'online' && roomView?.selfSeat === 0) : null;
  const preview = context.isPreview && !context.isDragPreview ? `<g class="piece preview-token ${target.team ? 'south' : 'north'}${previewAppearance.veteran ? ' veteran' : ''} ${targetInfo.dead ? 'fatal' : ''}" transform="translate(${end.x},${end.y})">${renderTokenBody(previewAppearance, target.team)}${unitBadges(targetInfo, { showIncoming: true, pieceType: target.type, veteran: previewAppearance.veteran })}</g>` : '';
  layer.innerHTML = renderDamageArrows(inspectionArrows, point, { config, pieces: context.position.pieces, board: cells(config), report: context.report, previewMarkup: preview, maxBend: 18 });
}
function paintAttackReach(context) {
  const layer = $('#selected-attack-reach');
  if (!layer) return;
  const visible = visibleState();
  const position = context.isPreview && context.piece?.id === selected ? context.position : visible;
  const piece = position.pieces.find(p => p.id === selected);
  const {cells: attackCells, markup} = attackReachPresentation(piece, position, config, {point, polygonPoints: polygon({q:0,r:0}), visiblePosition: visible, friendlyTeam: playMode === 'bot' ? humanTeam : visible.turn});
  const targetKeys = new Set(attackCells.map(cell => key(cell.q, cell.r)));
  document.querySelectorAll('#board [data-cell]').forEach(element => element.classList.toggle('selected-attack-target', targetKeys.has(element.dataset.cell)));
  if (layer.attackReachMarkup !== markup) { layer.innerHTML = markup; layer.attackReachMarkup = markup; }
}
function renderInspector(context) {
  const position = context.isPreview && context.piece?.id === selected ? context.position : visibleState();
  const piece = position.pieces.find(p => p.id === selected), panel = $('#inspector');
  const pieceId = piece?.id || '';
  $('#sidebar-overview').hidden = Boolean(piece) || Boolean(hint);
  $('#selection-panel').hidden = !piece || Boolean(hint);
  if (panel.dataset.pieceId !== pieceId) {
    panel.dataset.pieceId = pieceId;
    $('.left-panel').scrollTop = $('#selection-panel').scrollTop = 0;
  }
  if (!piece) {
    panel.innerHTML = '';
    return;
  }
  const info = effective(piece, position, config), base = config.stats[piece.type];
  const desktop = !document.body.classList.contains('mobile-game');
  const names = { move: 'Шаг', damage: 'Урон', range: 'Дальность атаки', fortitude: 'Стойкость' };
  const recipients = config.isolateSupport ? 'боевых фигур' : 'всех союзников';
  const cavalryMove = 'Раз за ход может перескочить через врага на свободную клетку сразу за ним. На это уходят два шага';
  const descriptions = {
    rider: `Стреляет по прямой с той клетки, где остановился. ${cavalryMove}`,
    heavy: `Бьёт всех соседних врагов. ${cavalryMove}. Не прикрывает союзников от стрел`,
    scoutLamp: `Увеличивает дальность ${config.army?.riders ? 'пеших и конных' : 'союзных'} лучников на ${base.rangeBonus}. Не увеличивает дальность щитоносцев. ${base.damage > 0 && base.range > 0 ? `Атакует самостоятельно: урон ${base.damage}, дальность ${base.range}. Дальность не увеличивается от аур.` : 'Может атаковать только рядом с союзным ветераном'}`,
    shield: `Ходит вперёд и вбок, сражается вблизи и прикрывает соседних ${config.shieldDefenseOnly ? 'союзных щитоносцев' : 'союзников'}. Завершив ход на чужом краю, получает постоянное усиление`,
    archer: `Стреляет издалека, прячется за щитоносцами. Союзные ауры усиливают урон, дальность и стойкость. ${config.archerEdgeDamageBonus > 0 ? `Достигнув чужого края, навсегда получает +${config.archerEdgeDamageBonus} к урону и венок, даже после отхода. Ауру ветерана не получает.` : 'В правилах этой партии усиление лукаря за край не включено.'}${base.aura > 0 && base.damageBonus > 0 ? ' Его аура усиливает атаку союзников, кроме него самого.' : ''}`,
    attackLamp: `${config.drumMoveAllies ? (config.isolateSupport ? 'Ускоряет боевые фигуры' : 'Ускоряет всех союзников') : 'Ускоряет союзных щитоносцев'}: +${config.drumShieldMoveBonus ?? 0} к шагу при начале действия в ауре.${base.damageBonus > 0 ? ` Также даёт +${base.damageBonus} к урону.` : ''} Сам себя не усиливает. Может атаковать только под поддержкой союзного ветерана.`,
    horn: `Усиливает урон ${recipients} на ${base.damageBonus}. Сам себя не усиливает. Может атаковать только под поддержкой союзного ветерана.`,
    defenseLamp: `Повышает стойкость ${recipients}. Может атаковать только под поддержкой союзного ветерана.`
  };
  const stats = unitStatParts(piece, position, config).map(stat => {
    const total = `<strong title="Итого: ${stat.total}">${stat.total}</strong>`;
    let value = total;
    if (stat.personal || stat.allied) {
      const gap = desktop ? '' : ' ';
      const personal = stat.personal ? `${gap}+${gap}${stat.personal}` : '';
      const allied = stat.allied ? `${gap}${stat.allied > 0 ? '+' : '−'}${gap}${Math.abs(stat.allied)}` : '';
      const formula = `${stat.base}${personal}${allied}${gap}=`;
      value = desktop ? `<em class="stat-calculation">${formula}</em>${total}`
        : `${total}<em class="stat-calculation">(${formula} ${stat.total})</em>${stat.personal ? `<small class="personal-bonus">+${stat.personal} за край</small>` : ''}`;
    }
    return `<div class="stat-box" data-unit-stat="${stat.field}"><span>${names[stat.field]}</span>${value}</div>`;
  }).join('');
  const sources = alliedBonusDetails(piece, position, config);
  const bonusLabels = { move: 'к шагу', damage: 'к урону', range: 'к дальности', fortitude: 'к стойкости' };
  const sourceDetails = sources.map(({source, bonuses}) => `<li><strong data-unit-type="${source.type}">${LABELS[source.type]}</strong><span>${Object.entries(bonuses).filter(([,value]) => value > 0).map(([field,value]) => `+${value} ${bonusLabels[field]}`).join(', ')}</span></li>`).join('');
  const alliedBonuses = sourceDetails ? `<section class="sources"><strong>Усиления от союзников</strong><ul class="allied-bonus-list">${sourceDetails}</ul></section>` : '';
  const aura = shieldCanRetreat(piece, config) ? config.shieldPromotion.allies ?? config.shieldPromotion : base;
  const bonuses = [[piece.type === 'attackLamp' ? config.drumShieldMoveBonus ?? 0 : 0, config.drumMoveAllies ? (config.isolateSupport ? 'шаг боевых фигур' : 'шаг союзников') : 'шаг щитоносцев'], [aura.damageBonus, 'урон'], [aura.rangeBonus, 'дальность'], [aura.defenseBonus, config.shieldDefenseOnly && piece.type === 'shield' ? 'стойкость щитоносцев' : 'стойкость']].filter(([value]) => value > 0).map(([value, name]) => `${name} +${value}`).join(', ');
  const radius = `${info.aura} ${plural(info.aura, ['клетка', 'клетки', 'клеток'])}`;
  const extendsRange = (piece.type === 'attackLamp' || piece.type === 'horn') && base.rangeBonus > 0;
  const auraTitle = desktop ? 'Аура' : `Аура · ${radius}`;
  const auraDescription = desktop ? `Радиус ${radius}: ${bonuses}` : bonuses;
  panel.innerHTML = `<section class="sidebar-card inspector-card"><p class="inspection-label desktop-only">Выбран</p><div class="piece-heading"><span class="unit-icon ${piece.team ? 'south' : 'north'}${shieldCanRetreat(piece, config) || archerHasEdgeBonus(piece, config) ? ' veteran' : ''}" data-unit-type="${piece.type}">${icon(piece.type, piece)}</span><div><h2>${LABELS[piece.type]}${shieldCanRetreat(piece, config) || archerHasEdgeBonus(piece, config) ? ' · ветеран' : ''}</h2></div></div><p class="unit-description">${descriptions[piece.type]}${extendsRange ? (config.army.riders ? ' Даёт пешим и конным лучникам +' : ' Даёт лукарям +')+base.rangeBonus+' к дальности.' : ''}${config.isolateSupport && ['attackLamp', 'horn', 'defenseLamp', 'scoutLamp'].includes(piece.type) ? ' Фигуры поддержки не усиливают друг друга.' : ''}</p><div class="stat-grid">${stats}</div>${info.aura > 0 ? `<section class="unit-aura"><strong>${auraTitle}</strong><p>${auraDescription}</p></section>` : ''}${alliedBonuses}</section>`;
}
function shieldPromotionDescription() {
  const stats = config.stats.shield, p = config.shieldPromotion, allies = p.allies ?? p;
  const radius = allies.aura === stats.aura ? '' : ` радиусом в ${allies.aura} ${plural(allies.aura, ['клетку', 'клетки', 'клеток'])}`;
  return `Достигнув чужого края получает способность ходить назад и усиливается: урон: ${stats.damage + p.damageBonus}, дальность: ${Math.min(stats.range + p.rangeBonus, p.maxRange)}, стойкость: ${stats.fortitude + p.defenseBonus}. Усиливает свою ауру${radius}: добавляет союзникам +${allies.damageBonus} к урону, +${allies.rangeBonus} к дальности лучников и +${allies.defenseBonus} к стойкости${config.shieldDefenseOnly ? ' только щитоносцев' : ''}. Под этой аурой фигуры без собственной атаки могут атаковать.`;
}
function shieldDescriptionMarkup(open = false) {
  return `<p class="shield-description">Ходит вперёд и вбок. Аура ${config.stats.shield.aura} ${plural(config.stats.shield.aura, ['клетка', 'клетки', 'клеток'])}: стойкость ${config.shieldDefenseOnly ? 'союзных щитоносцев' : 'союзников'} +${config.stats.shield.defenseBonus}.</p><details class="shield-promotion" data-shield-promotion${open ? ' open' : ''}><summary>Ветеран</summary><p>${shieldPromotionDescription()}</p></details>`;
}
function archerPromotionMarkup(open = false) {
  const enabled = config.archerEdgeDamageBonus > 0;
  const bonus = enabled ? config.archerEdgeDamageBonus : DEFAULT_CONFIG.archerEdgeDamageBonus;
  return `<details class="archer-promotion" data-archer-promotion${open ? ' open' : ''}><summary>Ветеран</summary><p>Достигнув чужого края, получает +${bonus} к урону.</p>${enabled ? '' : '<p>Это стандартное правило; в текущей партии усиление за край не включено</p>'}</details>`;
}
function modeUnitTypes() {
  const army = config.army;
  const unitsPerSide = {
    shield: army.groups * army.shields + (army.centralShields ?? 0) + (army.rearShields ?? 0),
    archer: army.groups * army.archers + (army.rearArchers ?? 0),
    rider: army.riders,
    heavy: army.heavy,
    scoutLamp: army.scoutLamps,
    attackLamp: army.attackLamps,
    defenseLamp: army.defenseLamps,
    horn: army.horns
  };
  const initial = positionKind === 'custom' ? (gamePhase === 'playing' ? history[0]?.state ?? state : state) : null;
  const customTypes = new Set(initial?.pieces.map(piece => piece.type));
  return Object.keys(unitsPerSide).filter(type => config.stats[type] &&
    (customTypes.has(type) || initial?.ply !== 0 && unitsPerSide[type] > 0));
}
function unitReferenceMarkup(promotionOpen = false, archerPromotionOpen = false) {
  const statLabels = { move: 'Шаг', damage: 'Урон', range: 'Дальность атаки', fortitude: 'Стойкость' };
  const fields = Object.keys(statLabels);
  const recipients = config.isolateSupport ? 'боевых фигур' : 'всех союзников';
  const rows = modeUnitTypes().map(type => {
    const stats = config.stats[type];
    let aura = '';
    if (type === 'archer' && stats.aura > 0 && stats.damageBonus > 0) aura = `Аура ${stats.aura} ${plural(stats.aura, ['клетка', 'клетки', 'клеток'])}: урон союзников +${stats.damageBonus}, кроме самого лукаря. Бонусы нескольких лукарей складываются.`;
    if (type === 'archer') {
      aura = `<p class="archer-description">Стреляет издалека, прячется за щитоносцами${aura ? `. ${aura}` : ''}</p>${archerPromotionMarkup(archerPromotionOpen)}`;
    }
    if (type === 'scoutLamp') aura = `Аура ${stats.aura} ${plural(stats.aura, ['клетка', 'клетки', 'клеток'])}: дальность ${config.army?.riders ? 'пеших и конных лучников' : 'лучников'} +${stats.rangeBonus}`;
    if (type === 'attackLamp') aura = `Аура ${stats.aura} ${plural(stats.aura, ['клетка', 'клетки', 'клеток'])}: шаг ${config.drumMoveAllies ? recipients : 'щитоносцев'} +${config.drumShieldMoveBonus ?? 0} при начале действия в ауре${stats.damageBonus > 0 ? `, урон +${stats.damageBonus}` : ''}`;
    if (type === 'horn') aura = `Аура ${stats.aura} ${plural(stats.aura, ['клетка', 'клетки', 'клеток'])}: урон ${recipients} +${stats.damageBonus}`;
    if ((type === 'attackLamp' || type === 'horn') && stats.rangeBonus > 0) aura += `, дальность ${config.army.riders ? 'пеших и конных лучников' : 'лукарей'} +${stats.rangeBonus}`;
    if (type === 'defenseLamp') aura = `Аура ${stats.aura} ${plural(stats.aura, ['клетка', 'клетки', 'клеток'])}: стойкость${config.isolateSupport ? ' боевых фигур' : ''} +${stats.defenseBonus}`;
    if (type === 'rider') aura = 'Как пеший, только мобильнее, бьёт сильнее, но не так далеко';
    if (type === 'heavy') aura = 'Таран вражеского строя. Может перескакивать через врагов';
    if (type === 'shield') aura = shieldDescriptionMarkup(promotionOpen);
    return `<tr data-reference-type="${type}"><th scope="row"><span class="reference-unit">${LABELS[type]}</span></th>${fields.map(field => `<td data-stat="${field}">${stats[field]}</td>`).join('')}</tr>${aura ? `<tr class="reference-aura" data-reference-aura="${type}"><td colspan="5">${aura}</td></tr>` : ''}`;
  }).join('');
  const headings = Object.entries(statLabels).map(([field, label]) => `<th scope="col" aria-label="${label}"><span class="reference-stat" data-stat="${field}" tabindex="0" aria-label="${label}" aria-describedby="reference-stat-${field}-hint"><span class="reference-stat-hint" role="tooltip" id="reference-stat-${field}-hint">${label}</span></span></th>`).join('');
  return '<table class="unit-reference-table"><thead><tr><th scope="col">Фигура</th>' + headings + '</tr></thead><tbody>' + rows + '</tbody></table>';
}
function matchResult(position) {
  const finished = !editor && !roomMovePreview && position.winner !== null && gamePhase === 'playing' && !movement && !combat && !currentDeaths.length && !reviewingTurn;
  if (!finished) return null;
  const winner = position.winner;
  const loss = [0, 1].map(team => {
    const pieces = position.pieces.filter(piece => piece.team === team);
    if (config.victoryCondition === 'all-units') return pieces.length ? null : 'all';
    if (config.victoryCondition === 'flag-or-combat' && !pieces.some(piece => piece.type === 'defenseLamp')) return 'flag';
    return pieces.some(isCombatUnit) ? null : 'combat';
  });
  let reason = '';
  if (winner === 'draw') {
    if (position.drawReason === 'repetition') reason = 'Позиция повторилась четыре раза';
    else if (position.drawReason === 'no-progress') reason = position.mutualDefeat ? `${config.drawRules?.noProgress ?? 100} ходов подряд без гибели фигур` : `${config.drawRules?.noProgress ?? 100} полуходов подряд без прогресса`;
    else if (loss[0] && loss[0] === loss[1]) {
      reason = { flag: 'Знамёна обеих сторон уничтожены', combat: 'У обеих сторон уничтожены все боевые фигуры', all: 'Все войска разбиты' }[loss[0]];
    } else if (loss[0] && loss[1]) {
      reason = loss.map((kind, team) => kind === 'flag' ? `Знамя ${team === 0 ? 'Синих' : 'Красных'} уничтожено` : `У ${team === 0 ? 'Синих' : 'Красных'} уничтожены все боевые фигуры`).join('. ');
    }
  } else {
    reason = { flag: 'Уничтожено знамя противника', combat: 'Уничтожены все боевые фигуры', all: 'Уничтожены все фигуры противника' }[loss[1 - winner]] || '';
    if (!reason && position.turn === 1 - winner) reason = `У ${winner === 0 ? 'Красных' : 'Синих'} нет доступных ходов`;
  }
  const viewerTeam = playMode === 'bot' ? humanTeam : playMode === 'online' ? roomView?.selfSeat : null;
  const roomResult = roomView?.snapshot?.lastResult;
  if (playMode === 'online' && roomResult?.reason === 'resignation' && roomResult.matchId === roomView.snapshot.matchId) {
    reason = viewerTeam == null ? `${TEAM_NAMES[1 - winner]} сдались` : viewerTeam === winner ? 'Противник сдался' : 'Вы сдались';
  }
  const owner = winner === viewerTeam ? 'Вы' : playMode === 'bot' ? `${BOT_DIFFICULTIES[botDifficulty].label}${botDifficulty === 'hard' ? '' : ' бот'}` : playMode === 'online' && viewerTeam != null ? 'Соперник' : '';
  if (winner === 'draw') {
    if (position.drawReason && !position.mutualDefeat) return { winner, title: 'Ничья', reason };
    if (position.drawReason === 'repetition') return { winner, title: 'Это не учения', reason: (config.drawRules?.repetition ?? 4) === 4 ? 'Четырёхкратное повторение позиции' : `Повторений позиции: ${config.drawRules.repetition}` };
    if (position.drawReason === 'no-progress') return { winner, title: 'Никто не хотел нападать', reason: (config.drawRules?.noProgress ?? 100) === 100 ? 'Сто бессмысленных ходов подряд' : `Ходов подряд без гибели фигур: ${config.drawRules.noProgress}` };
    return { winner, title: 'Некому праздновать победу', reason: 'Все войска разбиты' };
  }
  return { winner, title: `Победили ${winner === 0 ? 'Синие' : 'Красные'}${owner ? ` (${owner})` : ''}`, reason };
}
// Only a live finish arms the effect. Loading a saved result or replaying combat stays silent.
const pendingMatchResults = new WeakSet();
let stopVictoryConfetti = null;

function showerVictoryConfetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'victory-confetti';
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  $('.arena').append(canvas);
  const width = canvas.clientWidth, height = canvas.clientHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = '#e87824';
  const count = Math.min(560, Math.max(220, Math.round(width * .52)));
  const pieces = Array.from({ length: count }, () => ({
    x: Math.random() * width, delay: Math.random() * .68,
    duration: 1.15 + Math.random() * .78, phase: Math.random() * 2 * Math.PI,
    w: 1.5 + Math.random() * 1.8, h: 3 + Math.random() * 2.5
  }));
  let frame;
  const start = performance.now();
  stopVictoryConfetti = () => { cancelAnimationFrame(frame); canvas.remove(); stopVictoryConfetti = null; };
  function draw(now) {
    const elapsed = (now - start) / 1000;
    ctx.clearRect(0, 0, width, height);
    for (const piece of pieces) {
      const t = (elapsed - piece.delay) / piece.duration;
      if (t < 0 || t > 1) continue;
      const angle = piece.phase + t * 5;
      ctx.save();
      ctx.translate(piece.x + Math.sin(angle) * 14, -7 + (height + 14) * (.72 * t + .28 * t * t));
      ctx.rotate(angle);
      ctx.fillRect(-piece.w / 2, -piece.h / 2, piece.w * (.35 + .65 * Math.abs(Math.cos(angle))), piece.h);
      ctx.restore();
    }
    if (elapsed < 2.62) frame = requestAnimationFrame(draw);
    else stopVictoryConfetti();
  }
  frame = requestAnimationFrame(draw);
}

function connectionStatus() {
  if (playMode !== 'online') return '';
  if (roomView?.status !== 'connected') return 'Нет связи с вами';
  const snapshot = roomView.snapshot, viewer = roomView.selfSeat;
  const offline = team => snapshot?.seats[team] && !snapshot.participants.some(person => person.guestId === snapshot.seats[team].guestId && person.present);
  if (viewer === 0 || viewer === 1) {
    if (offline(viewer)) return 'Нет связи с вами';
    if (offline(1 - viewer)) return 'Нет связи с соперником';
  } else {
    const sides = [0, 1].filter(offline);
    if (sides.length === 2) return 'Нет связи с игроками';
    if (sides.length) return `Нет связи с ${sides[0] === 0 ? 'Синими' : 'Красными'}`;
  }
  return '';
}
function renderGameResult(position) {
  const result = matchResult(position), finished = Boolean(result);
  const resolvingCombat = Boolean(combat || currentDeaths.length);
  $('#mode-caption').hidden = playMode === 'bot' || resolvingCombat || Boolean(movement);
  const viewerTeam = playMode === 'bot' ? humanTeam : playMode === 'online' ? roomView?.selfSeat : null;
  if (!finished) stopVictoryConfetti?.();
  if (finished && pendingMatchResults.delete(position) && !document.hidden
      && (playMode === 'local' || viewerTeam != null)) {
    const won = result.winner !== 'draw' && (playMode === 'local' || result.winner === viewerTeam);
    if (!position.drawReason || position.mutualDefeat) gameAudio.play(won ? 'victory' : 'defeat');
    if (won) showerVictoryConfetti();
  }
  const turnStatus = finished || reviewingTurn || editor ? '' : connectionStatus() || (viewerTeam === 0 || viewerTeam === 1
    ? position.turn === viewerTeam ? 'Ваш ход' : 'Ждем хода противника'
    : `Ход ${position.turn === 0 ? 'синих' : 'красных'}`);
  $('#move-counter').textContent = reviewingTurn && combat ? `Бой · Ход ${position.ply + 1}` : resolvingCombat ? 'Расчёт боя…' : movement ? 'Движение…' : gamePhase === 'setup' ? editor ? 'Редактор' : 'Подготовка' : `${reviewingTurn ? 'Просмотр · ' : ''}Ход ${position.ply + 1}${turnStatus ? ' • ' + turnStatus : ''}`;
  $('.arena-top').dataset.result = '';
  if (playMode === 'online' && gamePhase === 'setup') $('#move-counter').textContent = 'Ожидание игроков';
}
function renderUpdateNotice() {
  const rulesUpdate = needsNewGame({ phase: gamePhase, savedVersion: gameVersion, currentRulesVersion: CURRENT_RULES_VERSION, latestRulesVersion });
  const pageUpdate = hasNewerGameVersion(CURRENT_GAME_VERSION, latestVersion);
  const notice = $('#update-notice');
  notice.hidden = playMode === 'online' || !(rulesUpdate || pageUpdate);
  notice.textContent = rulesUpdate ? 'Правила игры обновлены. Начни новую партию, чтобы играть по ним' : 'Доступно обновление игры. Обнови вкладку, чтобы применить его';
}
async function checkGameVersion() {
  if (versionCheckPending || document.visibilityState === 'hidden') return;
  versionCheckPending = true;
  try {
    const found = await latestGameVersion({ location, online: navigator.onLine !== false, includeRules: true });
    if (hasNewerGameVersion(CURRENT_GAME_VERSION, found?.version)) latestVersion = found.version;
    latestRulesVersion = found?.rulesVersion ?? latestRulesVersion;
    renderUpdateNotice();
  } finally { versionCheckPending = false; }
}
function renderStartSettings() {
  for (const id of ['first-move', 'play-mode', 'human-side', 'bot-difficulty', 'position-kind', 'board-size']) $('#' + id).disabled = refreshingNewGame;
  $('#first-move').value = firstMove;
  // The hosted room server uses a different medium formation.
  const linkPlay = $('#play-mode option[value="online"]');
  const localMedium = boardSizeForConfig(config) === 'standard';
  if (linkPlay) linkPlay.disabled = localMedium;
  if (localMedium) $('#play-mode').dataset.online = 'false';
  const choosingOnline = $('#play-mode').dataset.online === 'true' && playMode !== 'online';
  $('#start-dialog').dataset.playMode = choosingOnline ? 'online' : playMode;
  $('#start-game').disabled = refreshingNewGame;
  $('#start-game').textContent = choosingOnline ? 'Создать комнату' : 'Начать';
  $('#play-mode').value = choosingOnline ? 'online' : playMode; $('#human-side').value = String(humanTeam);
  $('#bot-difficulty').value = botDifficulty;
  const mobile = document.body.classList.contains('mobile-game'), botOptions = !choosingOnline && playMode === 'bot';
  $('#human-side-field').hidden = mobile && !botOptions;
  $('.bot-difficulty-field').hidden = mobile && !botOptions;
  $('#human-side').disabled ||= !botOptions;
  $('#bot-difficulty').disabled ||= !botOptions;
  $('#first-move').disabled ||= choosingOnline;
  $('.first-move-field').hidden = mobile && choosingOnline;
  $('.board-size-field').hidden = false;
  $('#board-size').value = positionKind === 'default' ? boardSizeForConfig(config) : startPreferences?.boardSize ?? 'standard';
  $('#board-size').disabled ||= positionKind === 'custom';
  $('.position-field').hidden = $('.custom-game-actions').hidden = !mobile || choosingOnline;
  $('#settings-open').disabled = gamePhase !== 'setup' || positionKind !== 'custom' || editor || refreshingNewGame;
  $('#settings-open').hidden = positionKind !== 'custom';
  $('#position-kind').value = positionKind;
  globalThis.window?.gameSelects?.sync();
  $('#configure-position').disabled = positionKind !== 'custom' || refreshingNewGame;
  $('#configure-position').hidden = positionKind !== 'custom';
}
function renderAdvantage(position) {
  const meter = $('#advantage');
  if (gamePhase !== 'playing' || editor) {
    meter.hidden = true;
    return;
  }
  // Keep the last settled score while pieces move or disappear in groups.
  if (movement || roomMovePreview || combat && combat.phase !== 'review') return;
  meter.hidden = false;
  const value = $('#advantage-score');
  if (position.winner !== null) {
    // Keep both rows in the layout. Finished games have no numeric evaluation.
    const red = position.winner === 1, blue = position.winner === 0;
    const result = red ? 'Победа красных' : blue ? 'Победа синих' : 'Без победителя';
    delete meter.dataset.leader;
    meter.setAttribute('aria-label', result);
    meter.title = result;
    value.textContent = '—';
    meter.style.setProperty('--red-share', red ? '100%' : blue ? '0%' : '50%');
    return;
  }
  const score = positionAdvantage(position, config, report);
  const leader = score > 0 ? 'red' : score < 0 ? 'blue' : 'even';
  if (meter.dataset.leader !== leader) {
    meter.dataset.leader = leader;
    meter.setAttribute('aria-label', score > 0 ? 'Перевес красных' : score < 0 ? 'Перевес синих' : 'Равная позиция');
  }
  const viewerTeam = playMode === 'bot' ? humanTeam : playMode === 'online' ? roomView?.selfSeat : null;
  // Spectators and players sharing a screen see the score from Red's perspective.
  const relative = viewerTeam === 0 ? -score : score;
  const label = (relative > 0 ? '+' : '') + (relative / 100).toFixed(2);
  meter.title = (viewerTeam == null ? 'Плюс означает перевес красных, минус — синих.' : 'Плюс означает ваш перевес, минус — перевес соперника.') + ' 1.00 — базовая ценность одного лукаря.';
  if (value.textContent !== label) value.textContent = label;
  // Compress large leads on the bar only. The number always shows the full score.
  const redShare = 50 + 50 * score / (200 + Math.abs(score));
  meter.style.setProperty('--red-share', `${redShare}%`);
}
function render(deaths = [], restoredIds) {
  boardDrag?.cancel();
  tableRattle?.cancel();
  tableKnocks?.reset();
  if (typeof browserAnalytics !== 'undefined') queueMicrotask(trackGameTime);
  // Keep the current board behind the start dialog while its draft is edited.
  if (previousGame && gamePhase === 'setup' && !editor && $('#start-dialog').open) { renderStartSettings(); save(); return; }
  if (hint && (hint.positionKey !== hintPositionKey() || !canRequestHint())) clearHint();
  if (hint) selected = null;
  renderHint();
  renderUpdateNotice();
  const state = visibleState();
  clearTimeout(deathEffectTimer);
  deaths = combat?.phase === 'deaths' ? combat.activeDeaths : deaths;
  currentDeaths = Array.isArray(deaths) && !matchMedia('(prefers-reduced-motion: reduce)').matches ? deaths : [];
  renderStartSettings();
  $('#start-setup').hidden = playMode === 'online' || gamePhase !== 'setup' || editor;
  $('#start-setup').disabled = refreshingNewGame;
  $('#new-game').disabled = false;
  $('#new-game').hidden = playMode === 'online' || gamePhase !== 'playing';
  $('#mode-caption').textContent = playMode === 'online' ? roomView?.selfSeat == null ? 'По ссылке · зритель' : 'По ссылке' : playMode === 'bot' ? `${BOT_DIFFICULTIES[botDifficulty].label.toLocaleLowerCase('ru-RU')}${botDifficulty === 'hard' ? '' : ' бот'}` : '2 игрока на одном экране';
  hover = null; inspection = null;
  report = combat?.report ?? (movement?.undoSteps || movement?.finishReview ? movement.forecast.report : analyze(state, config));
  const p = state.pieces.find(p => p.id === selected); if (!p) selected = null;
  available = p && !editor && humanCanMove() && p.team === state.turn && state.winner === null ? reachable(p, state, config) : [];
  $('#board').dataset.intro = String(Boolean(battleIntro));
  boardMarkup(restoredIds); paintAuras(); highlightSources();
  boardDrag?.refresh();
  $('#board').setAttribute('aria-busy', String(Boolean(battleIntro || movement || combat && combat.phase !== 'review')));
  $('#board').setAttribute('data-combat-phase', combat?.phase || 'idle');
  renderGameResult(state);
  renderScoreboard(state);
  renderAdvantage(state);
  $('#unit-reference').innerHTML = unitReferenceMarkup(Boolean($('#unit-reference [data-shield-promotion]')?.open), Boolean($('#unit-reference [data-archer-promotion]')?.open));
  $('#config-summary').innerHTML = `<div class="summary-row"><span>Групп на игрока</span><strong>${config.army.groups}</strong></div><div class="summary-row"><span>Состав группы</span><strong>${config.army.shields} ${plural(config.army.shields, ['щитоносец', 'щитоносца', 'щитоносцев'])} + ${config.army.archers} ${plural(config.army.archers, ['лукарь', 'лукаря', 'лукарей'])}</strong></div>${config.army.riders ? `<div class="summary-row"><span>Конные лучники / тяжёлая конница</span><strong>${config.army.riders} / ${config.army.heavy}</strong></div>` : ''}<div class="summary-row"><span>Барабаны / горны / знамёна / командиры</span><strong>${config.army.attackLamps} / ${config.army.horns ?? 0} / ${config.army.defenseLamps} / ${config.army.scoutLamps}</strong></div><div class="summary-row"><span>Дополнительно в центре</span><strong>${(config.army.centralShields ?? 0) + (config.army.rearShields ?? 0)} щитоносцев / ${config.army.rearArchers ?? 0} лукарей</strong></div><div class="summary-row"><span>Стрельба</span><strong>${config.geometry === 'hex' ? '6 лучей через грани' : config.experiments.squareDiagonals ? '8 направлений' : '4 направления'}</strong></div>`;
  $('#editor-controls').hidden = !editor;
  $('#pass-turn').hidden = !config.experiments.allowPass || gamePhase !== 'playing';
  setFooterDisabled($('#pass-turn'), !humanCanMove(), !humanCanMove(state, true));
  const undoUnavailable = !history.length || reviewingTurn || (gamePhase === 'setup' && !editor);
  setFooterDisabled($('#undo'), Boolean(movement || combat) || undoUnavailable, undoUnavailable);
  $('#undo').title = playMode === 'bot' && !editor ? 'Отменить свой ход и ответ бота' : 'Отменить последнее действие';
  const reviewBlocked = !canStepReview(), previousUnavailable = !hasPreviousReview();
  setFooterDisabled($('#review-previous'), reviewBlocked || previousUnavailable, previousUnavailable);
  setFooterDisabled($('#review-current'), reviewBlocked || !reviewingTurn, !reviewingTurn);
  const shownTurn = reviewingTurn ? reviewTurn || lastTurn : lastTurn;
  const lastAction = shownTurn?.action;
  const lastPiece = lastAction && !lastAction.pass ? shownTurn.before.state.pieces.find(p => p.id === lastAction.id) : null;
  const lastMoveText = lastAction ? lastAction.pass ? `Ход: ${TEAM_NAMES[shownTurn.before.state.turn]} · пропуск` : `Ход: ${TEAM_NAMES[shownTurn.before.state.turn]} · ${LABELS[lastPiece?.type] || 'Фигура'} · ${positionText(lastAction.from)} → ${positionText(lastAction.to)}` : 'Сделай ход. Стрелки рядом с «Отменить» позволяют посмотреть предыдущую позицию';
  let boardMessage = editor ? 'Выбери фигуру в палитре и нажми на пустую клетку. Для удаления выбери фигуру и нажми Backspace или используй ластик' : selected && p?.team === state.turn ? 'Подсвечены пустые клетки, до которых можно пройти. Наведи на клетку для прогноза' : 'Выбери свою фигуру, затем подсвеченную клетку';
  if (!editor && selected && p?.team === state.turn && p.type === 'shield') boardMessage = shieldCanRetreat(p, config) ? `Край достигнут: ход во все стороны, постоянные +${config.shieldPromotion.damageBonus} к урону и +${config.shieldPromotion.defenseBonus} к стойкости, дальность до ${config.shieldPromotion.maxRange}; аура атаки и защиты — ${(config.shieldPromotion.allies ?? config.shieldPromotion).aura} ${plural((config.shieldPromotion.allies ?? config.shieldPromotion).aura, ['клетка', 'клетки', 'клеток'])}` : 'Щитоносец ходит вперёд и вбок. Завершив ход на противоположном краю поля, навсегда получает ход назад';
  if (!editor && state.winner === null && !state.pieces.filter(p => p.team === state.turn).some(p => reachable(p, state, config).length)) boardMessage = 'У команды нет доступных ходов. Исследуй позицию в редакторе или разреши пропуск в настройках';
  if (!editor && isBotTurn()) boardMessage = 'Сейчас ход бота. Можно рассматривать атаки и ауры или открыть настройки';
  else if (!editor && !selected && lastAction) boardMessage = `${lastMoveText}. Выбери свою фигуру`;
  if (!editor && p && p.team !== state.turn && !isBotTurn()) boardMessage = `Выбрана фигура команды «${TEAM_NAMES[p.team]}». Сейчас ходит «${TEAM_NAMES[state.turn]}» — выбери ${state.turn === 0 ? 'синюю' : 'красную'} фигуру`;
  if (gamePhase === 'setup') boardMessage = editor ? 'Выбери фигуру и пустую клетку для перестановки. Палитра добавляет фигуры. «Готово» завершает настройку позиции' : '';
  if (reviewingTurn) boardMessage = `Просмотр истории. ${lastMoveText}. Стрелки переключают позиции и бои. Escape возвращает к партии`;
  if (currentDeaths.length) boardMessage = 'Расчёт боя: погибшие фигуры удаляются одновременно';
  if (movement) boardMessage = `${TEAM_NAMES[movement.piece.team]} · ${LABELS[movement.piece.type]}: ${positionText(movement.action.from)} → ${positionText(movement.action.to)}. Движение…`;
  if (combat && !reviewingTurn) boardMessage = combat.phase === 'dimming' ? 'Выделяем участников расчёта боя' : combat.phase === 'attacks' ? 'Стрелки по очереди показывают вклад в смертельный урон каждой цели' : 'Показ гибели. Ход перейдёт другой стороне после завершения расчёта';
  $('#board-hint').textContent = boardMessage;
  $('#board-hint').hidden = true;
  document.querySelectorAll('[data-team]').forEach(b => b.classList.toggle('active', Number(b.dataset.team) === editorTeam));
  $('#erase-tool').classList.toggle('selected-tool', tool === 'erase');
  $('#piece-palette').innerHTML = TYPES.filter(type => config.stats[type]).map(type => `<button class="palette-item ${tool === type ? 'active' : ''}" data-tool="${type}">${icon(type)}<span>${LABELS[type]}</span></button>`).join('');
  renderOnlineRoom();
  save();
  if (currentDeaths.length && !combat) deathEffectTimer = setTimeout(() => { currentDeaths = []; render(); }, DEATH_EFFECT_DURATION);
  queueBot();
}
function deathDetail(deaths) { return deaths.length ? 'Погибли: ' + [0, 1].map(team => { const n = deaths.filter(p => p.team === team).length; return n ? `${TEAM_NAMES[team]} — ${n}` : ''; }).filter(Boolean).join(', ') : 'Все фигуры держатся'; }
function clearSelection() {
  if (!selected || movement || combat || currentDeaths.length) return;
  selected = null; render();
}
function deleteEditorSelection(event) {
  if (event.key !== 'Backspace' || !editor || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || $('dialog[open]')) return;
  const focus = document.activeElement;
  if (focus?.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(focus?.tagName)) return;
  if (!state.pieces.some(piece => piece.id === selected)) return;
  event.preventDefault();
  checkpoint();
  state.pieces = state.pieces.filter(piece => piece.id !== selected);
  selected = null; inspection = null; hover = null; state.winner = null;
  render();
}
function onCell(q, r) {
  if (tableRattle?.active) return;
  const occupant = visibleState().pieces.find(p => p.q === q && p.r === r);
  if (!editor && occupant && !movement && !combat && !currentDeaths.length) { selected = selected === occupant.id ? null : occupant.id; render(); return; }
  if (!editor && !humanCanMove()) { clearSelection(); return; }
  if (editor) {
    if (tool === 'erase') { if (occupant) { checkpoint(); state.pieces = state.pieces.filter(p => p !== occupant); selected = null; state.winner = null; render(); } return; }
    if (occupant) { selected = selected === occupant.id ? null : occupant.id; render(); return; }
    const moving = state.pieces.find(p => p.id === selected);
    if (moving) { checkpoint(); moving.q = q; moving.r = r; state.winner = null; selected = null; render(); gameAudio.play('place'); return; }
    checkpoint(); const id = 'e' + crypto.randomUUID(); state.pieces.push({ id, type: tool, team: editorTeam, q, r, group: null }); state.winner = null; selected = id; render(); gameAudio.play('place'); return;
  }
  if (occupant) { selected = selected === occupant.id ? null : occupant.id; render(); return; }
  if (!selected) return;
  if (!available.some(c => c.q === q && c.r === r)) { clearSelection(); return; }
  if (playMode === 'online') { const action = { id: selected, to: { q, r } }; selected = null; void sendRoomMove(action); return; }
  try { const result = move(state, config, selected, { q, r }), before = currentSnapshot(), action = { id: selected, from: result.action.from, to: result.action.to }; checkpoint(playMode === 'bot' ? 'human' : 'other', action); lastTurn = { before, action }; state = result.state; log.push({ text: `${TEAM_NAMES[result.action.team]} · ${LABELS[result.action.type]}: ${positionText(result.action.from)} → ${q}, ${r}`, detail: deathDetail(result.deaths) }); recordGameAction('move', { action, deaths: result.deaths, actor: 'human' }); selected = null; presentMove(before, action, result.deaths); } catch (error) { toast(error.message); }
}
function activateBoardCell(q, r) {
  if (tableRattle?.active) return;
  const occupant = visibleState().pieces.find(piece => piece.q === q && piece.r === r);
  const empty = !occupant;
  const placing = editor && tool !== 'erase' && empty;
  const moving = !editor && humanCanMove() && selected && empty && available.some(cell => cell.q === q && cell.r === r);
  const deselecting = selected !== null && (editor
    ? tool !== 'erase' && occupant?.id === selected
    : !movement && !combat && !currentDeaths.length && (occupant ? occupant.id === selected : !moving));
  gameAudio.click(`board:${q},${r}`, { silent: Boolean(placing || moving), soft: deselecting });
  onCell(q, r);
}
function focusBoardCell(cellKey, moveFocus = false) {
  boardFocus = cellKey;
  document.querySelectorAll('#board [data-cell]').forEach(cell => cell.setAttribute('tabindex', cell.dataset.cell === cellKey ? '0' : '-1'));
  if (moveFocus) $('#board [tabindex="0"]')?.focus({ preventScroll: true });
}
$('.board-wrap').addEventListener('click', event => {
  const cell = event.target.closest('[data-cell]');
  if (cell) { focusBoardCell(cell.dataset.cell); activateBoardCell(...cell.dataset.cell.split(',').map(Number)); hoverCell(event); }
  else clearSelection();
});
$('.board-wrap').addEventListener('contextmenu', event => {
  if (event.button !== 2 || !selected) return;
  event.preventDefault();
  clearSelection();
  if (!selected) gameAudio.click(undefined, { soft: true });
});
$('#board').addEventListener('mousedown', event => { if (event.target === $('#board')) event.preventDefault(); });
$('#board').addEventListener('keydown', event => {
  const cell = event.target.closest('[data-cell]');
  if (!cell) return;
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault(); activateBoardCell(...cell.dataset.cell.split(',').map(Number)); hoverCell(event);
  } else if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    event.preventDefault();
    const [q, r] = cell.dataset.cell.split(',').map(Number);
    const target = boardNavigationTarget(cells(config), { q, r }, event.key, config.geometry, event.ctrlKey || event.metaKey, point);
    focusBoardCell(key(target.q, target.r), true);
  }
});
function hoverCell(event) {
  if (boardDrag?.active || boardCamera?.active) return;
  if (restoringBoardFocus || combat || movement) return;
  const c = event.target.closest('[data-cell]'), k = c?.dataset.cell;
  if (event.type === 'pointermove' && event.pointerType !== 'touch') gameAudio.hover(k ? `board:${k}` : null);
  if (tableRattle?.active) return;
  if (!k || k === hover) return; hover = k;
  const [q, r] = k.split(',').map(Number);
  inspection = inspectCell(visibleState(), config, { q, r }, editor || !humanCanMove() ? null : selected, report);
  paintAuras(); highlightSources();
}
function clearHover() { hover = null; inspection = null; paintAuras(); highlightSources(); }
$('#board').addEventListener('pointermove', hoverCell);
$('#board').addEventListener('focusin', hoverCell);
$('#board').addEventListener('pointerleave', () => { gameAudio.hover(null); clearHover(); });
$('#board').addEventListener('focusout', event => { if (!$('#board').contains(event.relatedTarget)) clearHover(); });
document.addEventListener('click', dismissHintOnClick, true);
$('#show-hint').addEventListener('click', requestHint);
$('#undo').addEventListener('click', () => {
  if (playMode === 'online' || movement || combat || !history.length || reviewingTurn || (gamePhase === 'setup' && !editor)) return;
  const latest = history.pop(), undoSteps = [latest];
  if (playMode === 'bot' && !editor && latest.actor === 'bot' && history.at(-1)?.actor === 'human' && history.at(-1).state.ply === latest.state.ply - 1) undoSteps.push(history.pop());
  const previous = undoSteps.at(-1), current = state;
  resetBotContext(); config = previous.config; state = previous.state; log = previous.log; positionKind = previous.positionKind; gameVersion = previous.gameVersion ?? null; selected = null;
  lastTurn = lastTurnFromHistory();
  if (editor || gamePhase !== 'playing') { render(); return; }
  archiveRecorder.record('undo', { config, state });
  presentUndo(undoSteps.map((before, index) => ({ before, after: undoSteps[index - 1]?.state ?? current })));
});
function openStartSettings() {
  if (playMode === 'online' || gamePhase !== 'setup' || editor || refreshingNewGame) return;
  const dialog = $('#start-dialog');
  if (!dialog.open) dialog.showModal();
}
function cancelStartRefresh() {
  startRefreshController?.abort(); startRefreshController = null; refreshingNewGame = false;
}
function dismissDialog(dialog) {
  if (dialog.id === 'start-dialog') cancelStartRefresh();
  if (dialog.id === 'start-dialog' && previousGame && gamePhase === 'setup' && !editor) return returnToGame();
  dialog.close();
}
async function openNewGame() {
  if (playMode === 'online' || gamePhase !== 'playing' || refreshingNewGame) return;
  // The move is already committed; preserve its result before canceling its presentation.
  const backup = { snapshot: currentSnapshot(), history: clone(history), lastTurn: clone(lastTurn), playMode, humanTeam, firstMove, botDifficulty };
  resetBotContext(); previousGame = backup; gamePhase = 'setup'; editor = false;
  applyStartPreferences();
  renderStartSettings();
  openStartSettings();
  save();
}
async function refreshAndStartGame() {
  const controller = new AbortController(); startRefreshController = controller;
  refreshingNewGame = true; renderStartSettings();
  const navigated = save() && await refreshNewGamePage({ location, online: navigator.onLine !== false, startGame: true, signal: controller.signal });
  if (controller.signal.aborted || startRefreshController !== controller || navigated) return;
  startRefreshController = null; refreshingNewGame = false; renderStartSettings();
  toast('Не удалось загрузить обновление. Проверь подключение и нажми «Начать» ещё раз');
}
function startGame() {
  if (playMode === 'online' || gamePhase !== 'setup' || editor || refreshingNewGame) return;
  if ($('#play-mode').value === 'online') { openOnlineRoom(); return; }
  if (hasNewerGameVersion(CURRENT_RULES_VERSION, latestRulesVersion) && $('#bot-worker-source')) { void refreshAndStartGame(); return; }
  try {
    const next = prepareStartPosition(state, config, startingTeam());
    startPreferences = currentStartPreferences();
    resetBotContext(); state = next; gamePhase = 'playing'; positionKind = classifyPosition(state, config); gameVersion = CURRENT_GAME_VERSION;
    if (playMode === 'bot') newBotSeed();
    archiveRecorder.start(archiveGameMetadata());
    if (state.winner === null) startBattleIntro();
    else archiveRecorder.record('finish', { config, state, outcome: { winner: state.winner } });
    history = []; log = []; previousGame = null; selected = null; $('#start-dialog').close(); render();
  } catch (error) { toast(error.message); }
}
$('#start-setup').addEventListener('click', openStartSettings);
$('#new-game').addEventListener('click', openNewGame);
$('#start-game').addEventListener('click', startGame);
function returnToGame() {
  if (playMode === 'online' || !previousGame || gamePhase !== 'setup') return;
  cancelStartRefresh();
  const backup = previousGame; resetBotContext();
  config = backup.snapshot.config; state = backup.snapshot.state; log = backup.snapshot.log; positionKind = backup.snapshot.positionKind; gameVersion = backup.snapshot.gameVersion ?? null;
  history = backup.history; lastTurn = backup.lastTurn; playMode = backup.playMode; humanTeam = backup.humanTeam; firstMove = backup.firstMove; botDifficulty = readBotDifficulty(backup.botDifficulty);
  previousGame = null; gamePhase = 'playing'; editor = false; selected = null; $('#start-dialog').close(); render();
  archiveRecorder.resume(archiveGameMetadata());
}
$('#start-dialog').addEventListener('cancel', event => { event.preventDefault(); dismissDialog(event.currentTarget); });
$('#first-move').addEventListener('change', event => { if (gamePhase !== 'setup') return; firstMove = event.target.value; rememberStartChoice('firstMove', firstMove); save(); });
$('#play-mode').addEventListener('change', event => { if (playMode === 'online' || gamePhase !== 'setup') return; if ($('#play-mode').dataset) $('#play-mode').dataset.online = String(event.target.value === 'online'); if (event.target.value === 'online') { render(); return; } resetBotContext(false); playMode = event.target.value; selected = null; render(); });
$('#human-side').addEventListener('change', event => { if (gamePhase !== 'setup') return; resetBotContext(false); humanTeam = Number(event.target.value); rememberStartChoice('humanTeam', humanTeam); selected = null; render(); });
$('#bot-difficulty').addEventListener('change', event => { if (gamePhase !== 'setup') return; resetBotContext(false); botDifficulty = readBotDifficulty(event.target.value); rememberStartChoice('botDifficulty', botDifficulty); render(); });
$('#board-size').addEventListener('change', event => {
  if (gamePhase !== 'setup' || playMode === 'online' || positionKind !== 'default' || editor || refreshingNewGame) return;
  resetBotContext(); resetNewGameDefaults(event.target.value); render();
});
$('#position-kind').addEventListener('change', event => {
  if (playMode === 'online' || gamePhase !== 'setup' || editor) return;
  try {
    const kind = event.target.value;
    if (kind === 'default') { resetBotContext(); resetNewGameDefaults(); }
    positionKind = kind; render();
  } catch (error) { render(); toast(error.message); }
});
$('#configure-position').addEventListener('click', () => {
  if (playMode === 'online' || gamePhase !== 'setup' || positionKind !== 'custom' || editor || refreshingNewGame) return;
  resetBotContext(); editor = true; delete state.drawState; delete state.drawReason; delete state.mutualDefeat; history = []; selected = null; $('#start-dialog').close(); render();
});
$('#editor-done').addEventListener('click', () => {
  if (!editor) return;
  try { state = validateState(state, config); positionKind = 'custom'; editor = false; history = []; log = []; selected = null; render(); openStartSettings(); }
  catch (error) { toast(error.message); }
});
function canReviewPrevious() {
  return canStepReview() && hasPreviousReview();
}
function hasPreviousReview() {
  if (gamePhase !== 'playing' || editor) return false;
  if (reviewTurn?.battle) return true;
  const ply = reviewTurn?.before.state.ply ?? state.ply;
  return playMode === 'online' ? ply > 0 : Boolean(localReviewTurn(ply - 1));
}
function canStepReview() {
  return gamePhase === 'playing' && !editor && !roomMovePreview && !movement && !reviewLoading
    && (reviewTurn?.battle || (!combat && !currentDeaths.length));
}
function localReviewTurn(ply) {
  if (lastTurn?.before.state.ply === ply) return lastTurn;
  const entry = history.find(item => item.action && item.state.ply === ply);
  return entry && { before: entry, action: entry.action };
}
function showReview(turn, { battle = null, replay = null, reverse = false } = {}) {
  if (reviewTurn?.battle) cancelMovement();
  const finishReview = () => {
    reviewTurn = turn && { before: turn.before, action: turn.action, battle: Boolean(battle) };
    reviewingTurn = Boolean(turn);
    if (battle) presentKills(turn.before, battle.forecast, battle.deaths);
    else render();
  };
  const action = replay?.action;
  if (!action || action.pass) return finishReview();
  const before = replay.before;
  const piece = before.state.pieces.find(p => p.id === action.id);
  const route = piece ? movementPath(piece, before.state, before.config, action.to) : [];
  if (route.length < 2) return finishReview();
  const forecast = reverse ? inspectCell(before.state, before.config, action.to, piece.id)
    : { position: before.state, report: analyze(before.state, before.config), piece };
  if (reverse) route.reverse();
  const plan = createMovementPlan(route.map(point));
  const instant = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sound = gameAudio.movement(route, forecast.position.pieces, plan.duration, { instant });
  if (instant) { completeMovementPresentation({ sound, finishReview }); return; }
  reviewingTurn = true;
  movement = {
    before: { state: forecast.position }, piece: forecast.piece, action: { from: route[0], to: route.at(-1) },
    plan, forecast, sound, finishReview
  };
  render(); moveAnimator.start(plan);
}
async function stepReview(direction) {
  if (direction < 0 ? !canReviewPrevious() : !reviewingTurn || !canStepReview()) return;
  const request = ++reviewRequest;
  cancelBot(); selected = null;
  if (direction < 0 && reviewTurn?.battle) { showReview(reviewTurn, { replay: reviewTurn, reverse: true }); return; }
  if (direction > 0 && !reviewTurn.battle) {
    const battle = reviewBattle(reviewTurn);
    if (battle) { showReview(reviewTurn, { battle, replay: reviewTurn }); return; }
  }
  const ply = (reviewTurn?.before.state.ply ?? state.ply) + direction;
  if (ply >= state.ply) { showReview(null, { replay: reviewTurn.battle ? null : reviewTurn }); return; }
  let turn;
  if (playMode !== 'online') turn = localReviewTurn(ply);
  else if (lastTurn?.before.state.ply === ply) turn = lastTurn;
  else {
    const session = roomSession, snapshot = roomSnapshot;
    reviewLoading = true; render();
    try {
      const position = await session.historyPosition(ply);
      if (request !== reviewRequest || playMode !== 'online' || session !== roomSession ||
        snapshot.matchId !== roomSnapshot?.matchId || snapshot.revision !== roomSnapshot?.revision) return;
      turn = { before: { ...currentSnapshot(), state: position.state }, action: position.action };
    } catch {
      if (request === reviewRequest) toast('Не удалось загрузить ход. Попробуйте ещё раз.');
    } finally {
      if (request === reviewRequest) {
        reviewLoading = false;
        if (!turn) render();
      }
    }
  }
  if (!turn || request !== reviewRequest) return;
  const reverse = direction < 0;
  const battle = reverse ? reviewBattle(turn) : null;
  const replay = reverse ? (battle ? null : turn) : (reviewTurn.battle ? null : reviewTurn);
  showReview(turn, { battle, replay, reverse });
}
$('#review-previous').addEventListener('click', () => stepReview(-1));
$('#review-current').addEventListener('click', () => stepReview(1));
document.querySelector('.team-select').addEventListener('click', event => { const b = event.target.closest('[data-team]'); if (b) { editorTeam = Number(b.dataset.team); selected = null; render(); } });
$('#piece-palette').addEventListener('click', event => { const b = event.target.closest('[data-tool]'); if (b) { tool = b.dataset.tool; selected = null; render(); } });
$('#erase-tool').addEventListener('click', () => { tool = 'erase'; selected = null; render(); });
$('#clear-board').addEventListener('click', () => { if (!editor) return; resetBotContext(); checkpoint(); state = { pieces: [], turn: 0, ply: 0, winner: null }; log = []; selected = null; render(); });
$('#resolve-position').addEventListener('click', () => { if (!editor) return; resetBotContext(); checkpoint(); const result = resolve(state, config); state = result.state; state.ply = 0; state.winner = null; delete state.drawState; delete state.drawReason; delete state.mutualDefeat; log.push({ text: 'Расчёт позиции без перемещения', detail: deathDetail(result.deaths) }); selected = null; render(result.deaths); if (result.deaths.length) gameAudio.play('remove'); toast(deathDetail(result.deaths)); });
$('#pass-turn').addEventListener('click', () => { if (playMode === 'online' || !humanCanMove()) return; try { const result = pass(state, config), before = currentSnapshot(), action = { pass: true }; checkpoint(playMode === 'bot' ? 'human' : 'other', action); lastTurn = { before, action }; log.push({ text: `${TEAM_NAMES[state.turn]} · пропуск хода`, detail: deathDetail(result.deaths) }); state = result.state; recordGameAction('pass', { action, deaths: result.deaths, actor: 'human' }); selected = null; presentMove(before, action, result.deaths); } catch (e) { toast(e.message); } });

function rememberRoom(roomId) {
  try { localStorage.setItem(ROOM_STORAGE, JSON.stringify({ roomId })); } catch { /* The session owns credential storage and reports failures. */ }
}
function roomInvitation(roomId) {
  const url = new URL(location.href);
  url.searchParams.delete('_fresh'); url.searchParams.delete('_newGame');
  url.searchParams.set('room', roomId); url.hash = '';
  return url.href;
}
function roomErrorText(error) {
  const restart = roomTarget ? 'Не удалось войти в комнату. Обновите страницу.' : 'Не удалось создать комнату. Обновите страницу и попробуйте снова.';
  if (error?.code === 'network_error' || error?.code === 'storage_unavailable' && error.status === 503) {
    return roomView?.snapshot ? 'Нет связи с комнатой. Восстанавливаем подключение…' : restart;
  }
  const messages = {
    ROOM_NOT_FOUND: 'Комната закрыта. Обновите страницу, чтобы войти снова.',
    NOT_FOUND: 'Комната закрыта. Обновите страницу, чтобы войти снова.',
    SEAT_TAKEN: 'Это место уже занято. Выберите свободную сторону.',
    REVISION_CONFLICT: 'Позиция изменилась. Дождитесь обновления и повторите действие.',
    CONFLICT: 'Комната изменилась. Проверьте места и повторите действие.',
    STORAGE_UNAVAILABLE: 'Не удалось сохранить участие. Разрешите хранение данных в браузере и повторите вход.',
    INVALID_IDENTITY: 'Не удалось прочитать сохранённое участие. Попробуйте открыть комнату в прежнем браузере.',
    INVALID_ROOM: 'Ссылка на комнату неверна. Проверьте ссылку приглашения.',
    RULES_CHANGED: 'Правила обновились. Заверши эту партию и начни новую.',
    STALE_REVISION: 'Позиция изменилась. Дождитесь обновления и повторите действие.',
    MATCH_CONFLICT: 'Партия уже завершена. Дождитесь обновления комнаты.',
    STALE_MATCH: 'Партия уже завершена. Дождитесь обновления комнаты.',
    UNAUTHORIZED: 'Не удалось восстановить участие. Попробуйте войти в комнату снова.',
    FORBIDDEN: 'Это действие доступно только игроку на своём месте.',
    RATE_LIMITED: 'Слишком много действий. Подождите немного и повторите.'
  };
  return messages[error?.code?.toUpperCase()] || (roomView?.snapshot ? 'Не удалось выполнить действие. Проверьте подключение и повторите.' : restart);
}
function openOnlineRoom(roomId = null) {
  if (playMode === 'online') return;
  save();
  roomLocalGame = clone({ config, state, history, log, playMode, humanTeam, firstMove, botDifficulty, gamePhase, positionKind, previousGame, startPreferences, lastTurn, gameVersion, editor });
  resetBotContext(); clearTimeout(deathEffectTimer); currentDeaths = [];
  playMode = 'online'; gamePhase = 'setup'; editor = false; positionKind = 'default';
  config = clone(roomId ? START_GAME_CONFIG : config); state = createGame(config); history = []; log = []; selected = null;
  roomTarget = roomId; roomSnapshot = null; roomView = null; roomError = ''; roomConnecting = false;
  $('#play-mode').dataset.online = 'false';
  document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
  render(); void connectOnlineRoom();
}
function applyRoomView(view) {
  if (playMode !== 'online') return;
  const previousView = roomView, previous = roomSnapshot, next = view.snapshot;
  if (next && roomTarget && next.roomId !== roomTarget) return;
  if (next && previous && next.revision < previous.revision) return;
  const openingRoom = battleIntro?.room;
  const introCancelled = openingRoom && (view.status === 'closed' || next && (
    next.roomId !== openingRoom.roomId || next.matchId !== openingRoom.matchId || next.phase !== 'playing'));
  if (introCancelled) cancelBattleIntro();
  else if (openingRoom && next?.state && (next.state.ply > 0 || next.state.winner !== null)) {
    // Keep the opening position visible even if a peer has already started their turn.
    if (!battleIntro.pendingView || next.revision >= battleIntro.pendingView.snapshot.revision) battleIntro.pendingView = view;
    return;
  }
  roomView = view;
  if (view.status === 'connected' && view.error === null) roomError = '';
  if (view.status === 'closed' && roomMovePreview) { cancelMovement(); render(); }
  if (!next || previous?.roomId === next.roomId && previous.revision === next.revision) {
    if (!movement && !combat && !currentDeaths.length && (introCancelled || previousView?.canMove !== view.canMove)) render();
    else renderOnlineRoom();
    return;
  }
  if (previous?.roomId === next.roomId && previousView?.status === 'connected' && view.status === 'connected' &&
      view.selfSeat != null && next.seats.some(seat => seat && !previous.seats.some(old =>
        old && old.guestId === seat.guestId && old.joinedRevision === seat.joinedRevision))) {
    gameAudio.play('room-join');
  }
  const before = currentSnapshot(), action = next.lastAction;
  const animate = Boolean(previous?.state && next.state && next.matchId === previous.matchId
    && next.revision === previous.revision + 1 && action?.revision === next.revision
    && action.matchId === next.matchId && next.state.ply === previous.state.ply + 1
    && JSON.stringify(action.beforeState) === JSON.stringify(previous.state));
  const preview = roomMovePreview;
  const confirmsPreview = Boolean(preview && animate && next.roomId === preview.roomId && next.matchId === preview.matchId
    && previous.revision === preview.revision && action.action.id === preview.action.id
    && action.action.to.q === preview.action.to.q && action.action.to.r === preview.action.to.r);
  if (!confirmsPreview) cancelMovement();
  clearTimeout(deathEffectTimer); currentDeaths = []; clearHint();
  reviewRequest++; reviewLoading = false; reviewTurn = null;
  reviewingTurn = false; selected = null; hover = null; inspection = null; lastTurn = null;
  const previousPosition = state;
  roomSnapshot = next; roomTarget = next.roomId;
  config = clone(next.config); state = next.state ? clone(next.state) : createGame(config);
  if (previous?.matchId === next.matchId && previous?.state && state.winner != null
    && (previous.state.winner === null || pendingMatchResults.has(previousPosition))) pendingMatchResults.add(state);
  gamePhase = next.phase === 'waiting' ? 'setup' : 'playing'; editor = false;
  history = []; log = []; gameVersion = CURRENT_GAME_VERSION;
  if (location.protocol !== 'file:') window.history.replaceState(null, '', roomInvitation(next.roomId));
  rememberRoom(next.roomId);
  if (action && next.state && action.matchId === next.matchId && action.beforeState.ply + 1 === next.state.ply) {
    lastTurn = { before: { ...currentSnapshot(), state: clone(action.beforeState) }, action: clone(action.action) };
  }
  if (previous?.roomId === next.roomId && previous.phase === 'waiting' && next.phase === 'playing'
      && next.matchId && next.matchId !== previous.matchId && next.state?.ply === 0 && next.state.winner === null
      && view.status === 'connected') {
    startBattleIntro({ roomId: next.roomId, matchId: next.matchId });
  }
  if (confirmsPreview) {
    preview.confirmed = true;
    if (movement?.preview === preview) { movement.deaths = action.deaths || []; render(); }
    else { roomMovePreview = null; presentKills(preview.before, preview.forecast, action.deaths || []); }
  } else if (animate) { presentMove(before, action.action, action.deaths || []); }
  else render();
}
async function connectOnlineRoom() {
  if (playMode !== 'online' || roomConnecting || roomView?.snapshot) return;
  if (location.protocol === 'file:') {
    roomError = 'Для игры по ссылке откройте веб‑версию игры.'; renderOnlineRoom(); return;
  }
  roomConnecting = true; roomError = ''; renderOnlineRoom();
  roomSession?.stop();
  roomSession = null;
  let session;
  try {
    session = new MultiplayerSession({
      endpoint: $('meta[name="game-room-endpoint"]')?.content || '',
      onChange: view => { if (roomSession === session) applyRoomView(view); },
      onError: error => { if (roomSession === session && playMode === 'online') { roomError = roomErrorText(error); renderOnlineRoom(); } }
    });
    roomSession = session;
    if (roomTarget) await session.join(roomTarget); else await session.create({ boardSize: boardSizeForConfig(config) });
  } catch (error) { if (!session || roomSession === session) roomError = roomErrorText(error); }
  finally { if (!session || roomSession === session) { roomConnecting = false; renderOnlineRoom(); } }
}
async function runRoomAction(action) {
  if (playMode !== 'online' || !roomSession || roomView?.pending || roomView?.status !== 'connected') return;
  const session = roomSession;
  roomError = '';
  try { await action(); }
  catch (error) { if (roomSession === session) roomError = roomErrorText(error); }
  if (playMode === 'online' && roomSession === session) renderOnlineRoom();
}
async function sendRoomMove(action) {
  if (!humanCanMove()) return;
  const session = roomSession;
  return runRoomAction(async () => {
    const before = currentSnapshot(), piece = before.state.pieces.find(piece => piece.id === action.id);
    const snapshot = roomView.snapshot;
    const preview = { before, action: clone(action), roomId: snapshot.roomId, matchId: snapshot.matchId,
      revision: snapshot.revision, confirmed: false, completed: false };
    try {
      presentMove(before, { ...action, from: { q: piece.q, r: piece.r } }, [], preview);
      await session.move(action);
    }
    catch (error) {
      if (roomMovePreview === preview && !preview.confirmed) { cancelMovement(); render(); }
      throw error;
    }
  });
}
async function leaveOnlineRoom() {
  if (playMode !== 'online' || roomLeaving) return;
  roomLeaving = true; $('#room-leave').disabled = true;
  cancelBattleIntro();
  const session = roomSession;
  roomSession = null;
  // Stop receiving snapshots immediately, including an in-flight create or join.
  try { await session?.leave(); } catch { /* Returning to local play is available offline too. */ }
  session?.stop(); rememberRoom(null);
  cancelMovement(); clearTimeout(deathEffectTimer); currentDeaths = [];
  const url = new URL(location.href); url.searchParams.delete('room');
  if (location.protocol !== 'file:') window.history.replaceState(null, '', url.href);
  if (roomLocalGame) ({ config, state, history, log, playMode, humanTeam, firstMove, botDifficulty, gamePhase, positionKind, previousGame, startPreferences, lastTurn, gameVersion, editor } = roomLocalGame);
  else { playMode = 'bot'; gamePhase = 'setup'; resetNewGameDefaults(); }
  roomLocalGame = null; roomView = null; roomSnapshot = null; roomTarget = null; roomError = ''; roomConnecting = false; roomLeaving = false; $('#room-leave').disabled = false;
  reviewRequest++; reviewLoading = false; reviewTurn = null; reviewingTurn = false; selected = null; render();
  if (!document.body.classList.contains('mobile-game')) startLocalOnArrival();
  $(gamePhase === 'playing' ? '#new-game' : '#start-setup').focus();
}
function renderScoreboard(position) {
  const desktop = !document.body.classList.contains('mobile-game');
  const online = playMode === 'online', snapshot = roomView?.snapshot;
  const waiting = !snapshot || snapshot.phase === 'waiting';
  const seated = roomView?.selfSeat === 0 || roomView?.selfSeat === 1;
  const canClaim = snapshot && waiting && !seated && roomView.status === 'connected' && !roomView.pending && !roomConnecting;
  const result = matchResult(position);
  const unitTypes = modeUnitTypes();
  const teamCards = [0, 1].map(team => {
    const seat = snapshot?.seats[team], free = online && !seat;
    const side = team === 0 ? 'Синих' : 'Красных';
    const ownTeam = online ? roomView?.selfSeat === team : playMode === 'bot' && team === humanTeam;
    const bot = playMode === 'bot' && !ownTeam ? BOT_DIFFICULTIES[botDifficulty].label + (botDifficulty === 'hard' ? '' : ' бот') : '';
    const role = ownTeam ? `Вы играете за ${side}` : bot ? `${bot} играет за ${side}`
      : free ? desktop ? 'Ожидаем игрока' : `${TEAM_NAMES[team]} — ожидаем игрока`
      : online && seated ? `Соперник играет за ${side}` : `Игрок за ${side}`;
    const shortRole = ownTeam ? `Вы за ${side}` : bot;
    const title = `<span class="team-title">${role}</span>${desktop && shortRole ? `<span class="team-title team-title-short">${shortRole}</span>` : ''}`;
    const pieces = position.pieces.filter(piece => piece.team === team), count = pieces.length;
    const active = gamePhase === 'playing' && position.turn === team && position.winner === null && !editor && !combat && !currentDeaths.length;
    const roster = TYPES.filter(type => unitTypes.includes(type)).map(type => {
      const amount = pieces.filter(piece => piece.type === type).length, label = `${LABELS[type]}: ${amount}`;
      return `<li class="team-unit ${amount ? '' : 'empty'}" data-unit-type="${type}" title="${label}" aria-label="${label}">${icon(type)}<span aria-hidden="true">${amount}</span></li>`;
    }).join('');
    if (online && !desktop) {
      const canStand = roomView?.status === 'connected' && !roomView.pending && !roomConnecting;
      const action = free ? `<button class="button outline full" type="button" data-claim-seat="${team}" ${canClaim ? '' : 'disabled'}>Играть за ${team ? 'красных' : 'синих'}</button>`
        : waiting && roomView.selfSeat === team && roomView.status !== 'closed' ? `<button class="button subtle full" type="button" data-stand-seat="${team}" ${canStand ? '' : 'disabled'}>Отменить выбор</button>` : '';
      const details = free ? '' : `<span class="team-count">${count} ${plural(count, ['фигура', 'фигуры', 'фигур'])}</span><ul class="team-roster" role="list" aria-label="Оставшиеся фигуры команды ${TEAM_NAMES[team]}">${roster}</ul>`;
      const body = action ? `<div class="team-card-action">${action}</div>` : `<div class="team-card-details">${details}</div>`;
      return `<div class="team-card ${team ? 'south' : 'north'} ${active ? 'active' : ''}" role="group" data-room-seat="${team}" aria-label="${TEAM_NAMES[team]}"><div class="team-card-heading">${title}</div><div class="team-card-body">${body}</div></div>`;
    }
    return `<div class="team-card ${team ? 'south' : 'north'} ${active ? 'active' : ''}" role="group" aria-label="${TEAM_NAMES[team]}"><div class="team-card-heading">${title}</div><div class="team-card-body"><div class="team-card-details"><span class="team-count">${count} ${plural(count, ['фигура', 'фигуры', 'фигур'])}</span><ul class="team-roster" role="list" aria-label="Оставшиеся фигуры команды ${TEAM_NAMES[team]}">${roster}</ul></div></div></div>`;
  }).join('');
  const viewer = playMode === 'bot' ? humanTeam : online ? roomView?.selfSeat : null;
  let status = '';
  if (desktop && !result) {
    const battle = Boolean(combat || movement || currentDeaths.length);
    const turn = `ход ${position.ply + 1}`;
    const summary = gamePhase === 'setup' ? 'Подготовка' : reviewingTurn ? `История: ${turn}` : `Ход ${position.ply + 1}`;
    const detail = gamePhase === 'setup' ? online ? 'Ждём игроков' : editor ? 'Редактор' : '' :
      battle ? 'Бой' : reviewingTurn ? TEAM_NAMES[position.turn] :
      viewer == null ? `Ход ${position.turn === 0 ? 'Синих' : 'Красных'}` : viewer === position.turn ? 'Ваш ход' : 'Ход противника';
    status = `<div class="turn-badge" role="status"><span>${summary}</span>${detail ? `<strong>${detail}</strong>` : ''}</div>`;
  }
  const resultTitle = !desktop || !result ? result?.title : result.winner === 'draw' ? result.title :
    result.winner === viewer ? 'Вы победили' : result.title.replace(' (Соперник)', '');
  const markup = result ? teamCards + `<div class="team-card match-result ${result.winner === 'draw' ? 'draw' : result.winner === 1 ? 'south' : 'north'}" role="status" aria-live="polite"><div class="team-card-heading"><span class="team-title">${resultTitle}</span></div>${result.reason ? `<div class="match-result-reason">${result.reason}</div>` : ''}</div>` : teamCards + status;
  if ($('#scoreboard').innerHTML !== markup) $('#scoreboard').innerHTML = markup;
}
function renderFirstMoveNotice() {
  const snapshot = roomView?.snapshot, choice = snapshot?.firstMove, seat = roomView?.selfSeat;
  const dialog = $('#first-move-dialog');
  const neitherWantsFirst = choice && !choice.contested && snapshot.seats.every(player => player?.wantsFirst === false);
  const shouldNotify = choice && (choice.contested ? choice.team !== seat : neitherWantsFirst && choice.team === seat);
  if (playMode !== 'online' || !snapshot?.matchId || (seat !== 0 && seat !== 1) || !shouldNotify) {
    if (dialog.open) dialog.close();
    return;
  }
  const key = `room-first-move:${snapshot.roomId}:${snapshot.matchId}:${snapshot.self.guestId}`;
  if (roomFirstMoveNotices.has(key)) return;
  try { if (sessionStorage.getItem(key)) { roomFirstMoveNotices.add(key); return; } } catch { /* In-memory tracking still prevents repeat polls. */ }
  $('#first-move-message').textContent = neitherWantsFirst
    ? 'Никто не хотел ходить первым. Но кто-то должен сделать первый шаг, и этот кто-то — вы'
    : `${choice.team === 0 ? 'Синий' : 'Красный'} тоже хотел ходить первым, и удача оказалась\nна его стороне`;
  if (!dialog.open) dialog.showModal();
  roomFirstMoveNotices.add(key);
  try { sessionStorage.setItem(key, 'shown'); } catch { /* Storage can be unavailable. */ }
}
function renderOnlineRoom() {
  renderFirstMoveNotice();
  const online = playMode === 'online', desktop = !document.body.classList.contains('mobile-game');
  const snapshot = roomView?.snapshot, closed = roomView?.status === 'closed', waiting = snapshot?.phase === 'waiting';
  const seated = roomView?.selfSeat === 0 || roomView?.selfSeat === 1;
  document.body.classList.toggle('online-room', online);
  $('#room-panel').hidden = !online; $('.multiplayer-panel').hidden = !online;
  for (const id of ['show-hint', 'undo']) $('#' + id).hidden = online;
  const board = $('.board-wrap'), roomWaiting = online && (!snapshot || waiting || closed);
  board.hidden = online && (closed || !desktop && roomWaiting);
  board.inert = roomWaiting || Boolean(battleIntro);
  document.body.classList.toggle('room-waiting', roomWaiting);
  $('.arena-top').hidden = desktop;
  for (const id of ['review-previous', 'review-current']) $('#' + id).hidden = online && (!snapshot || waiting || closed);
  const banner = $('#room-banner');
  const connectionMessage = closed ? roomErrorText({ code: 'room_not_found' }) : roomError;
  const reconnecting = snapshot && roomView.status === 'reconnecting';
  const roomConnectionLost = 'Нет связи с комнатой. Восстанавливаем подключение…';
  const message = online && desktop
    ? connectionMessage || (reconnecting ? roomConnectionLost : snapshot ? connectionStatus() : '')
    : '';
  if (banner.textContent !== message) banner.textContent = message;
  banner.hidden = !message;
  if (!online) return;
  $('#pass-turn').hidden = true; $('#editor-controls').hidden = true; $('#settings-open').disabled = true; $('#configure-position').disabled = true;
  const busy = roomConnecting || Boolean(roomView?.pending), connected = roomView?.status === 'connected', canAct = connected && !busy;
  $('#room-title').textContent = Number.isSafeInteger(snapshot?.roomNumber) ? `Игровая комната ${desktop ? '№ ' : '#'}${snapshot.roomNumber}` : 'Игровая комната';
  $('#room-panel').setAttribute('aria-busy', String(busy));
  $('#room-connected').hidden = !snapshot;
  $('#room-first-choice').hidden = desktop || !snapshot || !waiting || closed;
  if (waiting && seated) roomWantsFirst = snapshot.seats[roomView.selfSeat]?.wantsFirst === true;
  $('#room-wants-first').checked = roomWantsFirst;
  $('#room-wants-first').disabled = !canAct;
  $('#room-seat').hidden = !desktop || !waiting || closed;
  $('#room-seat').disabled = !canAct;
  $('#room-seat').textContent = seated ? 'Изменить выбор' : 'Присоединиться к игре';
  $('#room-finish').hidden = !seated || waiting || !snapshot || closed;
  $('#room-finish').disabled = !canAct;
  $('#room-finish').dataset.action = snapshot?.phase === 'playing' ? 'resign' : 'finish';
  $('#room-finish').textContent = snapshot?.phase === 'playing' ? 'Позорно отступить' : 'Завершить игру';
  $('#room-participants').hidden = !snapshot || closed;
  if (snapshot) {
    const players = snapshot.seats.filter(Boolean).length;
    const spectators = snapshot.participants.filter(person => person.present && person.seat == null).length;
    const playerCount = players === 1 ? 'Один игрок' : `${players} ${plural(players, ['игрок', 'игрока', 'игроков'])}`;
    const spectatorCount = spectators === 1 ? 'Один зритель' : `${spectators} ${plural(spectators, ['зритель', 'зрителя', 'зрителей'])}`;
    $('#room-participants').textContent = desktop ? players && spectators ? `${playerCount} и ${spectatorCount.toLowerCase()}` :
      `${players ? playerCount : spectatorCount}${players + spectators === 1 ? ' (вы)' : ''}` :
      `${players} ${plural(players, ['игрок', 'игрока', 'игроков'])} и ${spectators} ${plural(spectators, ['зритель', 'зрителя', 'зрителей'])}`;
  }
  const connectionError = snapshot && !connected && !busy && !closed ? roomConnectionLost : '';
  $('#room-error').textContent = connectionMessage || connectionError; $('#room-error').hidden = desktop || !$('#room-error').textContent;
  if (desktop) renderRoomSeatDialog(waiting && !closed, canAct);
  renderGameResult(visibleState());
  renderScoreboard(visibleState());
}
function renderRoomSeatDialog(available, canAct) {
  const dialog = $('#room-seat-dialog');
  if (!dialog.open) return;
  if (!available) { dialog.close(); return; }
  const team = $('#room-seat-team'), first = $('#room-seat-first');
  const { selfSeat, snapshot } = roomView;
  for (const option of team.options) option.disabled = Number(option.value) !== selfSeat && Boolean(snapshot.seats[Number(option.value)]);
  if (!team.selectedOptions.length || team.selectedOptions[0].disabled) {
    team.value = Array.from(team.options).find(option => !option.disabled)?.value ?? '';
  }
  team.disabled = first.disabled = !canAct;
  $('#room-seat-submit').disabled = !canAct || !team.value;
  const error = $('#room-seat-error');
  error.textContent = roomError;
  error.hidden = !roomError;
  const selectHost = team.nextElementSibling;
  const signature = JSON.stringify([team.disabled, team.value, ...Array.from(team.options, option => option.disabled)]);
  if (selectHost && selectHost.dataset.roomOptions !== signature) {
    selectHost.dataset.roomOptions = signature;
    window.gameSelects?.sync();
  }
}
$('#room-seat').addEventListener('click', () => {
  const dialog = $('#room-seat-dialog');
  if (dialog.open || roomView?.snapshot?.phase !== 'waiting' || roomView.status !== 'connected' || roomView.pending) return;
  const editing = roomView.selfSeat != null;
  roomError = '';
  $('#room-seat-team').value = String(roomView.selfSeat ?? (roomView.snapshot.seats[1] ? 0 : 1));
  $('#room-seat-first').checked = roomWantsFirst;
  $('#room-seat-submit').textContent = editing ? 'Применить' : 'Начать';
  dialog.showModal();
  renderRoomSeatDialog(true, true);
});
$('#room-seat-form').addEventListener('submit', event => {
  event.preventDefault();
  const team = $('#room-seat-team'), choice = Number(team.value);
  if (roomView?.snapshot?.phase !== 'waiting' || !team.value || team.selectedOptions[0]?.disabled) return;
  const first = $('#room-seat-first').checked;
  void runRoomAction(async () => {
    if (roomView.selfSeat == null) await roomSession.claimSeat(choice, first);
    else await roomSession.changeSeat(choice, first);
    $('#room-seat-dialog').close();
  });
});
$('#scoreboard').addEventListener('click', event => {
  const button = event.target.closest('[data-claim-seat], [data-stand-seat]');
  if (!button || button.disabled || roomView?.snapshot?.phase !== 'waiting') return;
  if (button.dataset.standSeat !== undefined) {
    if (roomView.selfSeat === Number(button.dataset.standSeat)) void runRoomAction(() => roomSession.stand());
    return;
  }
  if (roomView.selfSeat != null) return;
  const team = Number(button.dataset.claimSeat);
  if (!roomView.snapshot.seats[team]) void runRoomAction(() => roomSession.claimSeat(team, roomWantsFirst));
});
$('#room-wants-first').addEventListener('change', event => {
  if (roomView?.snapshot?.phase !== 'waiting' || roomView.status !== 'connected' || roomView.pending) { renderOnlineRoom(); return; }
  roomWantsFirst = event.target.checked;
  if (roomView.selfSeat !== null) void runRoomAction(() => roomSession.setFirstMovePreference(roomWantsFirst));
});
$('#room-finish').addEventListener('click', () => {
  if (roomView?.selfSeat == null) return;
  if (roomView.snapshot.phase === 'playing') return runRoomAction(() => roomSession.resign());
  if (roomView.snapshot.phase === 'won') return runRoomAction(() => roomSession.endMatch());
});
$('#room-leave').addEventListener('click', () => { void leaveOnlineRoom(); });
$('#room-copy').addEventListener('click', async () => {
  const roomId = roomView?.snapshot?.roomId;
  if (!roomId) return;
  try { await navigator.clipboard.writeText(roomInvitation(roomId)); toast('Ссылка скопирована.'); }
  catch { toast('Не удалось скопировать ссылку. Скопируйте адрес комнаты из адресной строки браузера.'); }
});

const statFields = [['move', 'Шаг'], ['damage', 'Урон'], ['range', 'Дальность поражения'], ['fortitude', 'Стойкость'], ['aura', 'Радиус ауры'], ['damageBonus', 'Бонус урона'], ['rangeBonus', 'Бонус дальности'], ['defenseBonus', 'Бонус стойкости']];
const promotionFields = [['damageBonus', 'Личный бонус урона'], ['rangeBonus', 'Личный бонус дальности'], ['defenseBonus', 'Личный бонус стойкости'], ['maxRange', 'Предел дальности щитоносца']];
const promotionAllyFields = [['aura', 'Радиус ауры'], ['damageBonus', 'Союзникам: бонус урона'], ['rangeBonus', 'Союзникам: бонус дальности'], ['defenseBonus', 'Союзникам: бонус стойкости']];
const armyFields = [['groups', 'Групп на игрока'], ['shields', 'Щитоносцев в группе'], ['archers', 'Лукарей в группе'], ['attackLamps', 'Барабанов'], ['horns', 'Горнов'], ['defenseLamps', 'Знамён'], ['scoutLamps', 'Командиров'], ['centralShields', 'Щитоносцев в центре'], ['rearArchers', 'Доп. лукарей в центре'], ['rearShields', 'Щитоносцев в заднем центре']];
const experimentFields = [['squareDiagonals', 'На квадратах диагональ считается одним шагом; атака по 8 направлениям'], ['lampShieldBlocking', 'Вражеские щитоносцы перекрывают атаки поддержки'], ['allyShotsPass', 'Союзные фигуры пропускают атаки своей команды'], ['aurasThroughShields', 'Ауры поддержки проходят сквозь щитоносцев'], ['allowPass', 'Разрешить пропуск хода с обычным расчётом боя']];
function fillSettings(c) {
  const settingsTypes = TYPES.filter(type => c.stats[type]);
  const form = $('#settings-form'); form.elements.geometry.value = c.geometry; form.elements.size.value = c.size; form.elements.auraDefenseCap.value = c.auraDefenseCap ?? -1; form.elements.victoryCondition.value = c.victoryCondition ?? 'all-units'; form.elements.deploymentOffset.value = c.deploymentOffset ?? 0; form.elements.drumShieldMoveBonus.value = c.drumShieldMoveBonus ?? 0;
  $('#army-inputs').innerHTML = armyFields.map(([name, label]) => `<label>${label}<input type="number" name="army.${name}" value="${c.army[name] ?? 0}" min="0" max="${name === 'groups' ? 6 : 12}" required></label>`).join('');
  $('#stats-table').innerHTML = `<thead><tr><th>Параметр</th>${settingsTypes.map(t => `<th>${LABELS[t]}</th>`).join('')}</tr></thead><tbody>${statFields.map(([field, label]) => `<tr><td>${label}</td>${settingsTypes.map(type => { const na = (type === 'horn' && ['damage','range','defenseBonus'].includes(field)) || (type === 'scoutLamp' && ['damageBonus','defenseBonus'].includes(field)) || ((type === 'attackLamp' || type === 'horn') && field === 'rangeBonus' && !c.stats[type].rangeBonus) || (type === 'defenseLamp' && ['damage', 'range'].includes(field)) || (type === 'archer' && ['rangeBonus', 'defenseBonus'].includes(field)) || (type === 'shield' && ['damageBonus', 'rangeBonus'].includes(field)) || (type === 'attackLamp' && field === 'defenseBonus') || (type === 'defenseLamp' && ['damageBonus', 'rangeBonus'].includes(field)); return `<td>${na ? '<span class="na">—</span>' : `<input aria-label="${LABELS[type]}: ${label}" name="stats.${type}.${field}" type="number" min="${field === 'move' ? 1 : 0}" max="${field === 'move' ? 6 : 20}" value="${c.stats[type][field]}" required>`}</td>`; }).join('')}</tr>`).join('')}</tbody>`;
  $('#promotion-inputs').innerHTML = promotionFields.map(([name, label]) => `<label>${label}<input aria-label="Щитоносец после края: ${label}" type="number" name="shieldPromotion.${name}" value="${c.shieldPromotion[name]}" min="0" max="20" required></label>`).join('');
  const allies = c.shieldPromotion.allies ?? c.shieldPromotion;
  $('#promotion-allies-inputs').innerHTML = promotionAllyFields.map(([name, label]) => `<label>${label}<input aria-label="Аура ветерана: ${label}" type="number" name="shieldPromotion.allies.${name}" value="${allies[name]}" min="0" max="20" required></label>`).join('');
  $('#experiment-inputs').innerHTML = experimentFields.map(([name, label]) => `<label><input type="checkbox" name="experiment.${name}" ${c.experiments[name] ? 'checked' : ''}>${label}</label>`).join('');
  if ($('#drum-move-label')) $('#drum-move-label').textContent = `Барабан: бонус шага ${c.drumMoveAllies ? (c.isolateSupport ? 'боевых фигур' : 'всех союзников') : 'щитоносцев'}`;
  if ($('#drum-move-help')) $('#drum-move-help').textContent = `Дополнительный шаг получает ${c.drumMoveAllies ? (c.isolateSupport ? 'боевая фигура, начинающая' : 'любая союзная фигура, начинающая') : 'союзный щитоносец, начинающий'} действие в ауре барабана. Дальность перемещения сохраняется до конца этого действия`;
  $('#settings-error').textContent = ''; updateSizeLabel(); globalThis.window?.gameSelects?.sync();
}
function updateSizeLabel() { const form = $('#settings-form'), hex = form.elements.geometry.value === 'hex'; $('#size-label').textContent = hex ? 'Радиус поля' : 'Сторона поля'; form.elements.size.min = hex ? 3 : 6; form.elements.size.max = hex ? 7 : 12; }
function settingsFromForm() {
  const next = clone(config), form = $('#settings-form'); next.geometry = form.elements.geometry.value; next.size = Number(form.elements.size.value); next.auraDefenseCap = Number(form.elements.auraDefenseCap.value); next.victoryCondition = form.elements.victoryCondition.value; next.deploymentOffset = Number(form.elements.deploymentOffset.value); next.drumShieldMoveBonus = Number(form.elements.drumShieldMoveBonus.value);
  if (next.geometry === 'square') {
    delete next.hexSideExtension;
    delete next.boardPreset;
  }
  for (const [name] of armyFields) next.army[name] = Number(form.elements['army.' + name].value);
  for (const type of TYPES) for (const [field] of statFields) { const input = form.elements[`stats.${type}.${field}`]; if (input) { if (input.value.trim() === '') throw new Error('Заполни все числовые параметры'); next.stats[type][field] = Number(input.value); } }
  for (const [name] of promotionFields) { const input = form.elements['shieldPromotion.' + name]; if (input.value.trim() === '') throw new Error('Заполни параметры усиления щитоносца'); next.shieldPromotion[name] = Number(input.value); }
  next.shieldPromotion.allies = {};
  for (const [name] of promotionAllyFields) { const input = form.elements['shieldPromotion.allies.' + name]; if (input.value.trim() === '') throw new Error('Заполни параметры ауры ветерана'); next.shieldPromotion.allies[name] = Number(input.value); }
  for (const [name] of experimentFields) next.experiments[name] = form.elements['experiment.' + name].checked;
  return validateConfig(next);
}
$('#settings-open').addEventListener('click', () => { if (playMode === 'online' || gamePhase !== 'setup' || positionKind !== 'custom' || editor || refreshingNewGame) return; cancelBot(); cancelMovement(); fillSettings(config); $('#settings-dialog').showModal(); render(); });
$('#settings-form').elements.geometry.addEventListener('change', () => { $('#settings-form').elements.size.value = $('#settings-form').elements.geometry.value === 'hex' ? 5 : 11; updateSizeLabel(); });
$('#settings-form').addEventListener('submit', event => {
  event.preventDefault();
  if (playMode === 'online') return;
  try {
    const next = settingsFromForm();
    if (gamePhase === 'playing' && (next.geometry !== config.geometry || next.size !== config.size)) throw new Error('Для изменения поля открой «Новую игру»');
    const nextState = gamePhase === 'setup' && positionKind === 'default' ? createGame(next) : validateState(state, next);
    if (gamePhase === 'playing' || editor) checkpoint();
    resetBotContext(); config = next; state = nextState; selected = null;
    if (gamePhase === 'playing' && !editor) archiveRecorder.record('config', { config, state });
    $('#settings-dialog').close(); render();
  } catch (error) { $('#settings-error').textContent = formatGameMessage(error.message); }
});
$('#reset-defaults').addEventListener('click', () => fillSettings(START_GAME_CONFIG));
function draggablePiece(cellKey) {
  if (docGuideOpen() || $('dialog[open]') || movement || combat || currentDeaths.length || reviewingTurn || reviewLoading || tableRattle?.active) return null;
  if (editor ? tool === 'erase' : !humanCanMove()) return null;
  const piece = state.pieces.find(p => key(p.q, p.r) === cellKey);
  return piece && (editor || piece.team === state.turn) ? piece : null;
}
function previewDraggedPiece(piece, cellKey, token) {
  hover = cellKey;
  if (!editor && cellKey) {
    const [q, r] = cellKey.split(',').map(Number);
    inspection = { ...inspectCell(state, config, { q, r }, piece.id, report), isDragPreview: true };
  } else inspection = null;
  paintAuras(); highlightSources();
  const context = inspectionContext();
  const shownPiece = context.position.pieces.find(p => p.id === piece.id) || piece;
  const info = context.report.get(piece.id);
  const appearance = unitAppearance(shownPiece, config, ICON_PATHS, piece.team, playMode === 'online' && roomView?.selfSeat === 0);
  token.classList.toggle('veteran', appearance.veteran);
  token.classList.toggle('fatal', info.dead);
  token.dataset.veteran = String(appearance.veteran);
  token.innerHTML = renderTokenBody(appearance, piece.team) + unitBadges(info, { showIncoming: true, pieceType: piece.type, veteran: appearance.veteran });
}
boardDrag = new BoardDrag({ board: $('#board'), canStart: draggablePiece,
  start: piece => {
    if (draggablePiece(key(piece.q, piece.r)) !== piece) return null;
    clearHint(); selected = piece.id; render();
    return [...$('#board').querySelectorAll('[data-piece-id]')].find(node => node.dataset.pieceId === piece.id);
  },
  canDrop: (piece, cellKey) => {
    if (selected !== piece.id || draggablePiece(key(piece.q, piece.r)) !== piece) return false;
    const [q, r] = cellKey.split(',').map(Number);
    return !state.pieces.some(p => p.q === q && p.r === r) && (editor || available.some(c => c.q === q && c.r === r));
  },
  drop: (piece, cellKey) => { focusBoardCell(cellKey); activateBoardCell(...cellKey.split(',').map(Number)); },
  onReturn: piece => {
    if (selected !== piece.id) return;
    clearSelection();
    if (!selected) gameAudio.click(undefined, { soft: true });
  },
  preview: previewDraggedPiece,
  finish: clearHover
});
boardCamera = new BoardCamera({ board: $('#board'), surface: $('.board-wrap'), tokenSize: TOKEN_BODY_SIZE,
  canZoom: () => !boardDrag?.gesture && !tableRattle?.active && !$('dialog[open]') && !docGuideOpen(),
  canPan: event => !boardDrag?.gesture && !tableRattle?.active && !$('dialog[open]') && !docGuideOpen()
    && !draggablePiece(event.target.closest('[data-cell]')?.dataset.cell),
  onPan: clearHover });
tableRattle = new TableRattle({ surface: $('.board-wrap'), board: $('#board'), onFinish: queueBot,
  onDisappear: () => gameAudio.play('remove') });
tableKnocks = new TableKnocks({ surface: $('.board-wrap'), board: $('#board'), audio: gameAudio,
  onShake: () => tableRattle.start(),
  canShake: () => !tableRattle.active,
  canKnock: () => selected === null && !boardCamera?.zoomed && ready && gamePhase === 'playing' && !editor && !reviewingTurn && !reviewLoading
    && !roomMovePreview && !movement && !combat && !currentDeaths.length && !isBotTurn() && !botRunner.active
    && !hint?.pending && !document.hidden && !$('dialog[open]') && $('#rules-dialog')?.hidden !== false });
createGuideController({ onAnalytics:(type,extra) => { browserAnalytics.event(type,extra); queueMicrotask(trackGameTime); }, icons: ICON_PATHS, renderBadges: unitBadges, audio: gameAudio,
  beforeOpen: () => { cancelBot(); cancelMovement(); gameAudio.stopAll(); }, onClose: render });
document.querySelectorAll('dialog').forEach(dialog => dialog.addEventListener('close', () => { render(); }));
document.querySelectorAll('.close-dialog').forEach(b => b.addEventListener('click', () => dismissDialog(b.closest('dialog'))));
document.querySelectorAll('dialog').forEach(d => d.addEventListener('click', event => { if (event.target === d) { const r = d.getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dismissDialog(d); } }));
document.addEventListener('keydown', event => { if ($('#rules-dialog')?.hidden === false) return; deleteEditorSelection(event); if (event.key === 'Escape' && !$('dialog[open]')) { if (selected) gameAudio.click(undefined, { soft: true }); if (reviewTurn?.battle || movement?.finishReview) cancelMovement(); reviewRequest++; reviewLoading = false; reviewTurn = null; reviewingTurn = false; selected = null; render(); } if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !['INPUT', 'SELECT', 'TEXTAREA'].includes(document.activeElement.tagName) && !$('dialog[open]')) { event.preventDefault(); $('#undo').click(); } });
document.querySelectorAll('[data-icon]').forEach(element => element.innerHTML = icon(element.dataset.icon));
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', event => { if (event.matches && movement) { const completed = movement; moveAnimator.cancel(); movement = null; completeMovementPresentation(completed); } });
let attackReachInView = true;
function updateAttackReachPlayback() {
  $('#board').classList.toggle('attack-reach-paused', document.hidden || !attackReachInView);
}
const attackReachObserver = new IntersectionObserver(entries => {
  attackReachInView = entries[0].isIntersecting; updateAttackReachPlayback();
});
attackReachObserver.observe($('#board'));
document.addEventListener('visibilitychange', updateAttackReachPlayback);
updateAttackReachPlayback();
if (gamePhase === 'playing') archiveRecorder.resume(archiveGameMetadata());
function afterGameStartup(callback) {
  const startup = window.gameStartup;
  if (startup) startup.whenReady(callback); else callback();
}
const initialRoomId = new URL(location.href).searchParams.get('room');
if (!initialRoomId && !freshNewGameRequested) startLocalOnArrival();
ready = true; render();
globalThis.window?.gameSelects?.mount();
setTimeout(() => { void gameAudio.prepare(); }, 0);
void checkGameVersion();
setInterval(() => { void checkGameVersion(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void checkGameVersion(); });
addEventListener('online', () => { void checkGameVersion(); });
afterGameStartup(() => {
  if (freshNewGameStartRequested && gamePhase === 'setup') startGame();
  else if (freshNewGameRequested && gamePhase === 'setup' && previousGame) openStartSettings();
  if (presetUpdated) toast('Подготовлена расстановка с одним барабаном и одним знаменем. Нажми «Начать», чтобы играть');
  if (balanceUpdated) toast(commanderUpdated ? 'Командир: урон 3, дальность 2. Расстановка сохранена' : 'Обновлена расстановка: щитоносец в центре, два новых лукаря; знамя и барабан отодвинуты назад');
  if (initialRoomId) openOnlineRoom(initialRoomId);
  queueBot();
});
if (window.gameStartup) {
  const mobile = document.body.classList.contains('mobile-game');
  const home = mobile && !initialRoomId && !freshNewGameRequested;
  const startSettings = freshNewGameRequested && !freshNewGameStartRequested && gamePhase === 'setup' && previousGame;
  const artwork = home || startSettings ? [] : [...$('#board').querySelectorAll('image.token-art')].map(image => image.getAttribute('href'));
  window.gameStartup.complete(home ? $('#mobile-home .home-logo') : mobile ? null : $('.brand-logo'), artwork);
}
