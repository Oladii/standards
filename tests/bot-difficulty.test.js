import { DEFAULT_START_CHOICES, resolveStartChoices } from '../dist/start-preferences.js';
import { hasNewerGameVersion } from '../dist/new-game-refresh.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DEFAULT_BOT_DIFFICULTY, BOT_DIFFICULTIES, readBotDifficulty } from '../dist/bot-client.js';
import { DEFAULT_CONFIG, PREVIOUS_WIDE_SUPPORT_CONFIG, upgradeSelectedBalancePreset } from '../dist/rules.js';
import { clone, createGame, move, cells, isCombatUnit, validateConfig, validateState } from '../dist/engine.js';
import { classifyPosition, prepareStartPosition } from '../dist/start-position.js';
import { chooseBotAction } from '../dist/bot.js';

const app = fs.readFileSync(new URL('../dist/app.js', import.meta.url), 'utf8');
function declaration(name) {
  const start = app.indexOf(`function ${name}(`), lineEnd = app.indexOf('\n', start);
  assert.ok(start >= 0);
  const prefix = app.slice(start - 6, start) === 'async ' ? start - 6 : start;
  return app.slice(prefix, app.slice(start, lineEnd).endsWith('}') ? lineEnd : app.indexOf('\n}', lineEnd) + 2);
}
function setup(storage = new Map(), randomSeed = 12345) {
  let saved, request, handler;
  const handlers = new Map();
  const nodes = { '#start-dialog': { close() {} } };
  for (const id of ['bot-difficulty', 'first-move', 'play-mode', 'human-side']) nodes['#' + id] = { addEventListener(type, callback) { handlers.set(id, callback); if (id === 'bot-difficulty') handler = callback; } };
  const context = vm.createContext({ DEFAULT_START_CHOICES, resolveStartChoices, hasNewerGameVersion, CURRENT_RULES_VERSION: '0.1.20', latestRulesVersion: null, DEFAULT_BOT_DIFFICULTY, BOT_DIFFICULTIES, readBotDifficulty, clone, createGame, classifyPosition,
    tableRattle: null, tableKnocks: null, boardDrag: null, config: clone(DEFAULT_CONFIG), state: clone(createGame(DEFAULT_CONFIG)), gamePhase: 'playing', editor: false,
    playMode: 'bot', humanTeam: 1, firstMove: 'south', history: [], log: [], lastTurn: null, previousGame: null, positionKind: 'default',
    STORAGE: 'test', BALANCE_REVISION: 5, PRESET_REVISION: 1, START_PREFS_REVISION: 1, CURRENT_GAME_VERSION: '0.1.20', gameVersion: '0.1.19',
    DEFAULT_CONFIG, START_GAME_CONFIG: DEFAULT_CONFIG, upgradeSelectedBalancePreset, validateConfig, validateState, prepareStartPosition, startPreferences: null, refreshingNewGame: false, startRefreshController: null, AbortController, movement: null, combat: null,
    localStorage: {
      getItem(key) { return storage.get(key) ?? null; },
      setItem(key, value) { storage.set(key, value); if (key === 'test') saved = JSON.parse(value); }
    },
    crypto: { getRandomValues(values) { values[0] = randomSeed++; return values; } },
    $: selector => nodes[selector], resetBotContext() {}, startBattleIntro() {}, openStartSettings() {}, renderStartSettings() {},
    archiveRecorder: { resume() {}, start() {} }, toast(message) { throw Error(message); }, readSnapshot: clone, readLastTurn: value => value,
    gameAudio: { playGameStart() {} },
    botFailures: 0, botRunner: { run(value) { request = value; } },
    render() { context.save(); }, currentSnapshot: () => clone({ config: context.config, state: context.state, log: context.log, positionKind: context.positionKind, gameVersion: context.gameVersion }) });
  vm.runInContext(app.match(/^let botDifficulty = .*$/m)[0], context);
  vm.runInContext(app.match(/^let botSeed = .*$/m)[0], context);
  for (const name of ['cancelStartRefresh', 'dismissDialog', 'rememberStartChoice', 'readStartPreferences', 'boardSizeForConfig', 'currentStartPreferences', 'applyStartPreferences', 'save', 'archiveGameMetadata', 'readPreviousGame', 'resetNewGameDefaults', 'openNewGame', 'returnToGame', 'recentBotHistory', 'newBotSeed', 'localBotSeed', 'startBot', 'startingTeam', 'startGame']) vm.runInContext(declaration(name), context);
  for (const id of ['bot-difficulty', 'first-move', 'play-mode', 'human-side']) vm.runInContext(app.split('\n').find(line => line.startsWith(`$('#${id}').addEventListener`)), context);
  return { context, run: code => vm.runInContext(code, context), saved: () => saved, request: () => request,
    change: value => handler({ target: { value } }), changePreference: (id, value) => handlers.get(id)({ target: { value } }) };
}

test('fresh and missing preferences default to training, while a saved explicit choice is restored', () => {
  const ui = setup();
  assert.equal(ui.run('botDifficulty'), 'training');
  const restore = app.match(/^    botDifficulty = readBotDifficulty\(saved.botDifficulty\);$/m)[0];
  for (const [stored, expected] of [[undefined, 'training'], [null, 'training'], ['unknown', 'training'], ['constructor', 'training'], [['hard'], 'training'], ['training', 'training'], ['easy', 'easy'], ['hard', 'hard']]) {
    ui.context.saved = { botDifficulty: stored }; ui.run(restore);
    assert.equal(ui.run('botDifficulty'), expected);
    ui.run('save()'); assert.equal(ui.saved().botDifficulty, expected);
  }
});

test('the setup selector controls Worker depth and archive metadata; changes are locked after start', () => {
  const ui = setup(); ui.context.gamePhase = 'setup';
  for (const [level, depth] of [['training', 2], ['easy', 2], ['hard', 4]]) {
    ui.change(level); ui.run('startBot()');
    assert.equal(ui.request().options.depth, depth);
    assert.equal(ui.request().options.forgiving === true, level === 'training');
    assert.equal(ui.run('archiveGameMetadata().botDepth'), depth);
    assert.equal(ui.saved().botDifficulty, level);
  }
  ui.context.gamePhase = 'playing'; ui.change('easy');
  assert.equal(ui.run('botDifficulty'), 'hard');
  ui.context.playMode = 'local'; assert.equal(ui.run('archiveGameMetadata().botDepth'), undefined);
});

test('new-game preparation retains the previous choices and returning restores the saved game, including after serialization', async () => {
  const ui = setup(); ui.run("botDifficulty = 'hard'");
  ui.context.state.ply = 12; const original = clone(ui.context.state);
  await ui.run('openNewGame()');
  assert.equal(ui.run('botDifficulty'), 'hard'); assert.equal(ui.context.gamePhase, 'setup');
  assert.equal(ui.context.firstMove, 'south'); assert.equal(ui.saved().previousGame.firstMove, 'south');
  assert.equal(ui.saved().previousGame.botDifficulty, 'hard');
  ui.context.previousGame = ui.run('readPreviousGame(JSON.parse(JSON.stringify(previousGame)))');
  ui.run('returnToGame()');
  assert.equal(ui.run('botDifficulty'), 'hard'); assert.equal(ui.context.gamePhase, 'playing');
  assert.equal(ui.context.firstMove, 'south');
  assert.deepEqual(clone(ui.context.state), original); assert.equal(ui.saved().botDifficulty, 'hard');
});

test('all start selections survive cancel, serialization and the next new game without changing the active game', async () => {
  const ui = setup(); ui.run("botDifficulty = 'hard'");
  const original = clone(ui.context.state);
  await ui.run('openNewGame()');
  ui.changePreference('first-move', 'north'); ui.changePreference('human-side', '0');
  ui.changePreference('play-mode', 'local'); ui.change('training');
  assert.deepEqual(ui.saved().startPreferences, { firstMove: 'north', playMode: 'local', humanTeam: 0, botDifficulty: 'training', boardSize: 'standard', positionKind: 'default', customSetup: null, explicit: {firstMove:true,humanTeam:true,botDifficulty:true}, defaults: DEFAULT_START_CHOICES });
  ui.run('returnToGame()');
  assert.equal(ui.run('botDifficulty'), 'hard'); assert.equal(ui.context.playMode, 'bot');
  assert.equal(ui.context.humanTeam, 1); assert.equal(ui.context.firstMove, 'south');
  assert.deepEqual(clone(ui.context.state), original);
  ui.context.startPreferences = ui.saved().startPreferences;
  await ui.run('openNewGame()');
  assert.equal(ui.run('botDifficulty'), 'training'); assert.equal(ui.context.playMode, 'local');
  assert.equal(ui.context.humanTeam, 0); assert.equal(ui.context.firstMove, 'north');
});

test('custom setup remembers the original formation and rules, never the later battle position', async () => {
  const ui = setup(); ui.context.gamePhase = 'setup'; ui.context.positionKind = 'custom';
  ui.context.config.stats.shield.damage = 4;
  const occupied = new Set(ui.context.state.pieces.map(p => `${p.q},${p.r}`));
  Object.assign(ui.context.state.pieces[0], cells(ui.context.config).find(p => !occupied.has(`${p.q},${p.r}`)));
  const custom = clone({ config: ui.context.config, state: ui.context.state });
  ui.run('startGame()');
  ui.context.state.ply = 12; ui.context.state.pieces.pop(); ui.run('save()');
  assert.deepEqual(ui.saved().startPreferences.customSetup, custom);
  const battle = clone(ui.context.state);
  await ui.run('openNewGame()');
  assert.equal(ui.context.positionKind, 'custom');
  assert.deepEqual(clone(ui.context.config), custom.config); assert.deepEqual(clone(ui.context.state), custom.state);
  ui.run('applyStartPreferences()'); // The same path runs after a new-release refresh.
  assert.deepEqual(clone(ui.context.state), custom.state);
  ui.run('returnToGame()'); assert.deepEqual(clone(ui.context.state), battle);
});

test('invalid remembered values fall back safely without discarding other valid selections', () => {
  const ui = setup();
  const defaults = ui.run("readStartPreferences({ playMode: 'invalid', humanTeam: 4, firstMove: 'none', botDifficulty: 'constructor' })");
  assert.deepEqual(clone(defaults), { playMode: 'bot', humanTeam: 1, firstMove: 'random', botDifficulty: 'training', boardSize: 'standard', positionKind: 'default', customSetup: null, explicit: {firstMove:false,humanTeam:false,botDifficulty:false}, defaults: DEFAULT_START_CHOICES });
  const custom = ui.run("readStartPreferences({ playMode: 'local', humanTeam: 0, firstMove: 'south', botDifficulty: 'hard', positionKind: 'custom', customSetup: {config: {}, state: {pieces: [{id: 'bad'}]}} })");
  assert.deepEqual(clone(custom), { playMode: 'local', humanTeam: 0, firstMove: 'south', botDifficulty: 'hard', boardSize: 'standard', positionKind: 'default', customSetup: null, explicit: {firstMove:true,humanTeam:true,botDifficulty:true}, defaults: DEFAULT_START_CHOICES });
});

test('all three names appear in setup and the active game caption', () => {
  const html = fs.readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /<option value="training" selected>Неопытный<\/option>/);
  const caption = app.split('\n').find(line => line.includes("$('#mode-caption').textContent ="));
  for (const [value, label] of [['training', 'Неопытный'], ['easy', 'Опытный'], ['hard', 'Воевода']]) {
    assert.equal(BOT_DIFFICULTIES[value].label, label);
    assert.match(html, new RegExp(`<option value="${value}"[^>]*>${label}</option>`));
    const node = {};
    vm.runInNewContext(caption, { $: () => node, playMode: 'bot', botDifficulty: value, BOT_DIFFICULTIES });
    assert.equal(node.textContent, `${label.toLocaleLowerCase('ru-RU')}${value === 'hard' ? '' : ' бот'}`);
  }
});

test('returning to a training game retains its policy after serialization', async () => {
  const ui = setup(); ui.run("botDifficulty = 'training'");
  const original = clone(ui.context.state);
  await ui.run('openNewGame()');
  assert.equal(ui.saved().previousGame.botDifficulty, 'training');
  ui.context.previousGame = ui.run('readPreviousGame(JSON.parse(JSON.stringify(previousGame)))');
  ui.run('returnToGame(); startBot()');
  assert.equal(ui.run('botDifficulty'), 'training');
  assert.equal(ui.request().options.forgiving, true);
  assert.deepEqual(clone(ui.context.state), original);
});

test('new game discards even older or custom characteristics and returning restores the entire previous game', async () => {
  const ui = setup();
  ui.context.config.size = 4; ui.context.config.deploymentOffset = 0; ui.context.config.stats.shield.damage = 4;
  ui.context.config.stats.archer.damage = 2; ui.context.config.army.scoutLamps = 0;
  ui.context.state = createGame(ui.context.config); ui.context.state.ply = 7;
  ui.context.history = [{ config: clone(ui.context.config), state: clone(ui.context.state) }];
  ui.context.log = [{ text: 'Старая партия', detail: '' }];
  const before = ui.context.currentSnapshot(), oldHistory = clone(ui.context.history);
  await ui.run('openNewGame()');
  assert.deepEqual(clone(ui.context.config), DEFAULT_CONFIG);
  assert.equal(ui.saved().gameVersion, '0.1.20');
  assert.equal(ui.context.state.ply, 0);
  assert.equal(ui.context.state.pieces.length, 26);
  assert.equal(ui.context.state.pieces.filter(p => p.type === 'scoutLamp').length, 2);
  assert.deepEqual(clone(ui.saved().previousGame.snapshot), before);
  ui.context.previousGame = ui.run('readPreviousGame(JSON.parse(JSON.stringify(previousGame)))');
  ui.run('returnToGame()');
  assert.deepEqual(ui.context.currentSnapshot(), before);
  assert.deepEqual(clone(ui.context.history), oldHistory);
});

test('new game opens settings immediately without refreshing or repainting the board', async () => {
  const ui = setup(); let opened = 0;
  ui.context.state.ply = 8;
  const before = ui.context.currentSnapshot();
  ui.context.openStartSettings = () => { opened++; };
  ui.context.refreshNewGamePage = () => assert.fail('opening settings must not refresh the page');
  ui.context.render = () => assert.fail('opening settings must not repaint the board');
  ui.context.location = { protocol: 'https:' }; ui.context.navigator = { onLine: true };
  await ui.run('openNewGame()');
  assert.equal(opened, 1);
  assert.equal(ui.context.refreshingNewGame, false);
  assert.deepEqual(clone(ui.context.previousGame.snapshot), before);
  await ui.run('openNewGame()'); assert.equal(opened, 1);
  ui.context.render = () => ui.context.save();
  ui.run('returnToGame()');
  assert.deepEqual(ui.context.currentSnapshot(), before);
});

test('editing start settings updates only the dialog while the current board stays visible', async () => {
  const ui = setup(); let updated = 0;
  await ui.run('openNewGame()');
  const before = clone(ui.context.previousGame);
  ui.context.$ = selector => {
    assert.equal(selector, '#start-dialog', 'the board must not be touched');
    return { open: true };
  };
  ui.context.renderStartSettings = () => { updated++; };
  ui.run(declaration('render'));
  ui.change('hard');
  assert.equal(updated, 1);
  assert.equal(ui.saved().startPreferences.botDifficulty, 'hard');
  assert.deepEqual(clone(ui.context.previousGame), before);
});

test('blocked game storage prevents navigation without discarding the in-memory backup', async () => {
  const ui = setup(); let called = false;
  ui.context.$ = () => ({ close() {} });
  ui.context.location = { protocol: 'https:' }; ui.context.ready = true; ui.context.toast = () => {};
  ui.context.localStorage.setItem = () => { throw new Error('storage blocked'); };
  ui.context.refreshNewGamePage = () => { called = true; };
  await ui.run('openNewGame()');
  assert.equal(called, false); assert.ok(ui.context.previousGame);
  assert.equal(ui.context.refreshingNewGame, false);
  ui.run('returnToGame()'); assert.equal(ui.context.gamePhase, 'playing');
});

test('easy performs a shallower legal search; hard retains the former search settings', () => {
  const config = clone(DEFAULT_CONFIG), state = createGame(config);
  const easy = chooseBotAction(state, config, { ...BOT_DIFFICULTIES.easy, seed: 39 });
  const hard = chooseBotAction(state, config, { ...BOT_DIFFICULTIES.hard, seed: 39 });
  assert.equal(easy.stats.maxDepth, 2); assert.equal(hard.stats.maxDepth, 4);
  assert.equal(easy.stats.searchWidth, undefined);
  assert.deepEqual(hard.stats.searchWidth, { root: 16, reply: 8 });
  assert.ok(easy.stats.nodes < hard.stats.nodes);
  for (const result of [easy, hard]) assert.equal(move(state, config, result.action.id, result.action.to).state.ply, 1);
  assert.deepEqual(hard.action, chooseBotAction(state, config, { depth: 4, seed: 39 }).action);
});

test('local13 reset defaults restores all 26 standard pieces from a custom setup', () => {
  const ui=setup();ui.context.config.army.horns=0;ui.context.config.army.shields=1;
  ui.context.state=createGame(ui.context.config);
  ui.run('resetNewGameDefaults()');
  assert.deepEqual(clone(ui.context.config),DEFAULT_CONFIG);
  assert.deepEqual(clone(ui.context.state),clone(createGame(DEFAULT_CONFIG)));
  assert.equal(ui.context.state.pieces.length,26);
});

test('choosing the old default explicitly remains a manual preference after cancel and reopen', async () => {
  const ui = setup();
  await ui.run('openNewGame()');
  ui.change('hard'); ui.change('training');
  ui.changePreference('human-side', '0'); ui.changePreference('human-side', '1');
  ui.changePreference('first-move', 'north'); ui.changePreference('first-move', 'random');
  assert.deepEqual(ui.saved().startPreferences.explicit, { firstMove: true, humanTeam: true, botDifficulty: true });
  ui.run('returnToGame()'); await ui.run('openNewGame()');
  assert.equal(ui.run('botDifficulty'), 'training'); assert.equal(ui.context.humanTeam, 1); assert.equal(ui.context.firstMove, 'random');
  assert.deepEqual(ui.saved().startPreferences.explicit, { firstMove: true, humanTeam: true, botDifficulty: true });
});

test('confirming a rules update refreshes once and never starts or archives a stale game on failure', async () => {
  const ui = setup(); let requests = 0, starts = 0, finish;
  const messages = [];
  const originalQuery = ui.context.$;
  ui.context.$ = selector => selector === '#bot-worker-source' ? {} : originalQuery(selector);
  ui.context.latestRulesVersion = '0.1.21'; ui.context.location = { href: 'https://example.test/game/' };
  ui.context.navigator = { onLine: true }; ui.context.toast = text => messages.push(text);
  ui.context.archiveRecorder.start = () => starts++;
  ui.context.refreshNewGamePage = options => {
    requests++; assert.equal(options.startGame, true);
    assert.equal(ui.saved().gamePhase, 'setup'); assert.ok(ui.saved().previousGame);
    assert.equal(ui.saved().startPreferences.botDifficulty, 'hard');
    return new Promise(resolve => { finish = resolve; });
  };
  ui.run(declaration('refreshAndStartGame'));
  await ui.run('openNewGame()'); ui.change('hard');
  ui.run('startGame(); startGame()');
  assert.equal(requests, 1); assert.equal(ui.context.refreshingNewGame, true); assert.equal(starts, 0);
  finish(false); await new Promise(resolve => setImmediate(resolve));
  assert.equal(ui.context.refreshingNewGame, false); assert.equal(ui.context.gamePhase, 'setup');
  assert.equal(starts, 0); assert.equal(messages.length, 1);
  ui.run('startGame()'); finish(true); await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, 2); assert.equal(starts, 0);
});

test('closing settings cancels a pending release start and ignores its late result', async () => {
  const ui = setup(); let finish, signal;
  const messages = [], original = ui.context.currentSnapshot();
  ui.context.location = { href: 'https://example.test/game/' }; ui.context.navigator = { onLine: true };
  ui.context.toast = message => messages.push(message);
  ui.context.refreshNewGamePage = options => { signal = options.signal; return new Promise(resolve => { finish = resolve; }); };
  ui.run(declaration('refreshAndStartGame'));
  await ui.run('openNewGame()');
  const pending = ui.run('refreshAndStartGame()');
  assert.equal(ui.context.refreshingNewGame, true);
  ui.run('returnToGame()');
  assert.equal(signal.aborted, true); assert.equal(ui.context.refreshingNewGame, false);
  finish(false); await pending;
  assert.deepEqual(messages, []); assert.equal(ui.context.gamePhase, 'playing');
  assert.deepEqual(ui.context.currentSnapshot(), original);
});


test('closing setup without a previous match also cancels a pending release start', async () => {
  const ui = setup(); let finish, signal, closed = 0;
  ui.context.gamePhase = 'setup'; ui.context.previousGame = null;
  ui.context.location = { href: 'https://example.test/game/' }; ui.context.navigator = { onLine: true };
  ui.context.toast = () => assert.fail('canceled refresh must not show a failure');
  ui.context.refreshNewGamePage = options => { signal = options.signal; return new Promise(resolve => { finish = resolve; }); };
  ui.run(declaration('refreshAndStartGame'));
  const pending = ui.run('refreshAndStartGame()');
  ui.context.dismissDialog({ id: 'start-dialog', close() { closed++; } });
  assert.equal(closed, 1); assert.equal(signal.aborted, true); assert.equal(ui.context.refreshingNewGame, false);
  finish(true); await pending;
  assert.equal(ui.context.gamePhase, 'setup'); assert.equal(ui.context.previousGame, null);
});

test('worker receives the latest action per piece since the last rules change as serializable pairs', () => {
  const ui = setup(), { state, config } = ui.context;
  const entry = (ply, id) => ({ state: { ...state, ply }, config, action: { id, from: { q: ply, r: 0 }, to: { q: ply + 1, r: 0 } } });
  const last = entry(3, 'p1');
  ui.context.history = [{ ...entry(0, 'old'), config: { ...config, size: 9 } }, entry(1, 'p1'), entry(2, 'p2'), last];
  state.ply = 4;
  ui.run('startBot()');
  const { previousStates, lastActions } = structuredClone(ui.request().options);
  assert.deepEqual(previousStates.map(s => s.ply), [1, 2, 3, 4]);
  assert.ok(Array.isArray(lastActions));
  assert.deepEqual(lastActions, [['p1', last.action], ['p2', ui.context.history[2].action]]);
});

test('local bot opening seed remains stable through requests, recovery, undo and canceled setup but changes for a new game', async () => {
  const ui = setup();
  ui.run('startBot()');
  const seed = ui.request().options.seed;
  ui.context.botFailures = 1;
  ui.run('startBot()');
  assert.equal(ui.request().options.seed, seed);
  assert.equal(ui.request().options.depth, 2);
  ui.context.botFailures = 0;
  const state = clone(ui.context.state);
  ui.context.state.ply = 1;
  ui.run('startBot()'); assert.equal(ui.request().options.seed, seed);
  ui.context.state = state; // Undo restores a snapshot of the earlier position.
  ui.run('startBot()'); assert.equal(ui.request().options.seed, seed);
  await ui.run('openNewGame()');
  ui.run('returnToGame(); startBot()'); assert.equal(ui.request().options.seed, seed);
  await ui.run('openNewGame()');
  ui.run('startGame(); startBot()');
  assert.notEqual(ui.request().options.seed, seed);
});

test('local bot opening seed survives reload, including a canceled new-game dialog, independently of the archive', async () => {
  const storage = new Map();
  const ui = setup(storage); ui.run('startBot()');
  const seed = ui.request().options.seed;
  await ui.run('openNewGame()');
  const reloaded = setup(storage, 99999);
  reloaded.context.gamePhase = 'setup';
  reloaded.context.previousGame = ui.saved().previousGame;
  reloaded.run('returnToGame(); startBot()');
  assert.equal(reloaded.request().options.seed, seed);
});

test('local bot opening seed is reused in memory when browser storage is blocked', () => {
  const ui = setup();
  ui.context.localStorage.getItem = ui.context.localStorage.setItem = () => { throw Error('storage blocked'); };
  ui.run('startBot()');
  const seed = ui.request().options.seed;
  ui.run('startBot()'); assert.equal(ui.request().options.seed, seed);
});

test('training request counts early losses from the full saved history beyond the recent search window', () => {
  const ui = setup();
  const initial = clone(ui.context.state);
  ui.context.state.pieces.splice(0, 2); ui.context.state.ply = 62;
  const older = { config: clone(ui.context.config), state: { ...initial, ply: 0 } };
  ui.context.history = [older, ...Array.from({ length: 61 }, (_, ply) => ({ config: clone(ui.context.config), state: { ...clone(ui.context.state), ply: ply + 1 } }))];
  ui.context.history = JSON.parse(JSON.stringify(ui.context.history));
  ui.run('startBot()');
  assert.equal(ui.request().options.initialOwnCount, 13);
  assert.equal(ui.request().options.previousStates.length, 41);
  ui.context.state = initial; ui.context.history = [];
  ui.run('startBot()');
  assert.equal(ui.request().options.initialOwnCount, 13);
});

test('experienced bot breaks a quiet drum streak even when the overall board never repeats', () => {
  const config = { ...PREVIOUS_WIDE_SUPPORT_CONFIG, size: 7, hexSideExtension: 1 };
  // The reported large-board position after two bot replies in the local replay.
  const positions = new Map();
  const rows = [
    [-7, 4, [75, 63]],
    [-5, 0, [67, 0, 0, 0, 57, 59, 73]],
    [-4, -2, [51, 41, 65, 77, 69, 43, 45, 47, 49, 61]],
    [-3, -2, [3, 5, 7, 9, 11, 13, 15, 17, 19]],
    [-2, -3, [21, 37, 25, 27, 71, 29, 31, 33, 35]],
    [-1, -6, [20, 0, 0, 0, 23]],
    [0, -7, [48]],
    [1, -8, [46]],
    [2, -8, [58, 76, 0, 0, 0, 32, 30, 0, 28, 26, 24, 22]],
    [3, -4, [16, 14, 12, 10, 8, 6, 4, 2]],
    [4, -3, [44, 70, 78, 42, 40, 38]],
    [5, -2, [68, 56, 54, 52]],
    [6, -2, [66]],
    [7, -2, [64]]
  ];
  for (const [r, firstQ, ids] of rows) {
    ids.forEach((id, column) => { if (id) positions.set('p' + id, { q: firstQ + column, r }); });
  }
  let state = {
    pieces: createGame(PREVIOUS_WIDE_SUPPORT_CONFIG).pieces.filter(piece => positions.has(piece.id))
      .map(piece => ({ ...piece, ...positions.get(piece.id) })),
    turn: 0, ply: 90, winner: null
  };
  const previousStates = [state], lastActions = new Map();
  for (const [id, q, r] of [
    ['p63', 5, -6], ['p64', -1, 6],
    ['p75', 5, -7], ['p64', -2, 7],
    ['p75', 3, -7], ['p64', -1, 6]
  ]) {
    const from = state.pieces.find(piece => piece.id === id);
    const to = { q, r };
    const outcome = move(state, config, id, to);
    assert.equal(outcome.deaths.length, 0);
    lastActions.set(id, { from, to });
    state = outcome.state;
    previousStates.push(state);
  }
  const options = { ...BOT_DIFFICULTIES.easy, previousStates, lastActions: [...lastActions] };
  const shortHistory = chooseBotAction(state, config, { ...options, previousStates: previousStates.slice(2) });
  assert.equal(state.pieces.find(piece => piece.id === shortHistory.action.id).type, 'attackLamp');

  const { action, stats } = chooseBotAction(state, config, options);
  assert.ok(isCombatUnit(state.pieces.find(piece => piece.id === action.id)));
  assert.equal(stats.defense.status, 'safe-one-reply');
});
