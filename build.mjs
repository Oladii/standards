import './ui/build.mjs';
import { interFontCss, mobilePage, routePage } from './mobile/build.mjs';
import { buildWebArt } from './scripts/build-web-art.mjs';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('./', import.meta.url));
const read = name => fs.readFile(root + 'dist/' + name, 'utf8');
const audioManifest = JSON.parse(await read('audio/source-manifest.json'));
const soundData = Object.fromEntries(await Promise.all(Object.entries(audioManifest.runtime_files).map(async ([name, file]) => {
  const mime = file.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav';
  return [name, `data:${mime};base64,` + (await fs.readFile(root + 'dist/audio/' + file)).toString('base64')];
})));
const { defeat } = audioManifest.runtime_sources;
const audioAssets = [
  '// Generated from the runtime files in dist/audio/source-manifest.json.',
  `// Defeat sound: ${defeat.source} by ${defeat.author}. ${defeat.url}`,
  `// ${defeat.license} (${defeat.license_url}). ${defeat.processing}`,
  'export const GAME_AUDIO_ASSETS = ' + JSON.stringify(soundData) + ';',
  ''
].join('\n');
await fs.writeFile(root + 'dist/audio-assets.js', audioAssets);
const audio = await read('audio.js');
const tableKnocksSource = await read('table-knocks.js');
const tableRattleSource = await read('table-rattle.js');
const boardDragSource = await read('board-drag.js');
const boardCameraSource = await read('board-camera.js');
const startupSource = await read('startup.js');
const [sourceHtml, css, rules, engine, defensiveSelection, formationStrategy, bot, worker, client, startChoices, startPosition, moveAnimation, gameArchive, browserAnalytics, boardPresentation, onboardingUnits, onboardingShowcase, boardNavigation, newGameRefresh, hint, guideController, app] = await Promise.all(['index.html', 'styles.css', 'rules.js', 'engine.js', 'defensive-selection.mjs', 'formation-strategy.mjs', 'bot.js', 'bot-worker.js', 'bot-client.js', 'start-preferences.js', 'start-position.js', 'move-animation.js', 'game-archive.js', 'browser-analytics.js', 'board-presentation.js', 'onboarding-units.js', 'onboarding-showcase.js', 'board-navigation.js', 'new-game-refresh.js', 'hint.js', 'guide-controller.js', 'app.js'].map(read));
const { version } = JSON.parse(await fs.readFile(root + 'package.json', 'utf8'));
const [tokenAssets, tokenPresentation] = await Promise.all(['token-assets.js', 'token-presentation.js'].map(read));
const builtAt = new Date();
const buildDateOptions = { timeZone: 'Europe/Moscow', day: '2-digit', month: '2-digit', year: 'numeric' };
const buildDate = new Intl.DateTimeFormat('ru-RU', buildDateOptions).format(builtAt);
const buildLabel = new Intl.DateTimeFormat('ru-RU', { ...buildDateOptions, hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(builtAt);
const html = sourceHtml.replace(/(<span id="version-number"[^>]*>)[^<]*(<\/span>)/, (_, start, end) => `${start}${version}${end}`).replace(/<span id="version-build"[^>]*>[^<]*<\/span>/, `<span id="version-build" data-built-at="${builtAt.toISOString()}">${buildLabel}</span>`);

const strip = code => code.replace(/^import .*?;\n/gm, '').replace(/^export /gm, '');
const [multiplayerClient, multiplayerSession] = await Promise.all(['multiplayer-client.js', 'multiplayer-session.js'].map(read));
const inlineBoardPresentation = boardPresentation.replace('./board-ivory.webp', await dataUrl('board-ivory.webp', 'image/webp'));
const gameLogic = [rules, engine, defensiveSelection, formationStrategy, bot];
const script = artwork => [...gameLogic, client, startChoices, startPosition, moveAnimation, gameArchive, browserAnalytics, artwork, tokenPresentation, inlineBoardPresentation, audioAssets, audio, tableKnocksSource, tableRattleSource, boardDragSource, boardCameraSource, onboardingUnits, onboardingShowcase, boardNavigation, newGameRefresh, hint, guideController, multiplayerClient, multiplayerSession, app].map(strip).join('\n').replaceAll('</script', '<\\/script');
const workerSource = JSON.stringify([...gameLogic, worker].map(strip).join('\n')).replaceAll('<', '\\u003c');
// Published standalone pages use the hosted API; the development page keeps its local API.
const publicRoomEndpoint = html.match(/<meta name="game-archive-endpoint" content="([^"]+)">/)?.[1];
if (!publicRoomEndpoint) throw new Error('Missing production room API endpoint');
// Normalise the generated development entry before deriving either distribution.
const brandTag = /(<img class="(?:brand-logo|startup-logo)") src="[^"]+"(?: srcset="[^"]+")?/g;
const template = html.replace(/<style id="web-art">[^<]*<\/style>\n?/g, '')
  .replace(/ *<link id="startup-logo-preload"[^>]*>\n/g, '')
  .replace(/<img id="advisor-portrait"[^>]*>/g, '')
  .replace(/<style id="(?:board-control|interface)-font">[^<]*<\/style>\n?/g, '')
  .replace(/<script type="importmap" id="web-token-art">[^<]*<\/script>\n?/g, '');
const publicHtml = template.replace('<meta name="game-room-endpoint" content="">', `<meta name="game-room-endpoint" content="${publicRoomEndpoint}">`);
const selectBundle = (await read('game-selects.js')).replaceAll('</script', '<\\/script');
function assemble(page, styles, artwork) {
  return page.replace('<link rel="stylesheet" href="/styles.css">', () => `<style>\n${styles}\n</style>`)
    .replace('<script src="/startup.js"></script>', () => `<script>\n${startupSource}</script>`)
    .replace('<script src="/game-selects.js"></script>', () => `<script>${selectBundle}</script>`)
    .replace('<script type="module" src="/app.js"></script>', () => `<script id="bot-worker-source" type="application/json">${workerSource}</script>\n<script type="module">\n${script(artwork)}\n</script>`)
    .replace('<a class="brand" href="/"', '<a class="brand" href="#"');
}
const graphics = await buildWebArt(root);
function webPage(page) {
  return page.replace(brandTag, `$1 src="${graphics.logoFallback}" srcset="${graphics.logo}"`)
    .replace('  <link rel="icon"', `  <link id="startup-logo-preload" rel="preload" as="image" imagesrcset="${graphics.logo}">\n  <link rel="icon"`)
    .replace('</head>', `<style id="web-art">:root{${graphics.backgrounds}}</style>\n</head>`);
}
const development = webPage(template).replace('</head>', `<script type="importmap" id="web-token-art">{"imports":{"./token-assets.js":"${graphics.tokenModuleUrl}"}}</script>\n</head>`);
const faviconSource = './token-art/bullseye.svg';
async function dataUrl(file, type) {
  return 'data:' + type + ';base64,' + (await fs.readFile(root + 'dist/' + file)).toString('base64');
}
const advisorStill = await dataUrl(graphics.advisorStill.slice(2), graphics.advisorStill.endsWith('.png') ? 'image/png' : 'image/webp');
function withAdvisorPortrait(page, animation) {
  const portrait = `<img id="advisor-portrait" class="hint-portrait" width="131" height="180" alt="" decoding="sync" src="${advisorStill}" data-animation="${animation}">`;
  return page.replace('<div id="hint-message"></div>', () => portrait + '<div id="hint-message"></div>');
}
const controlIconPath = /\.\/(?:control|desktop)-icons\/[\w-]+\.svg/g;
const iconUrls = new Map(await Promise.all([...new Set(css.match(controlIconPath))].map(async file => [file, await dataUrl(file.slice(2), 'image/svg+xml')])));
const inlinedIconsCss = css.replace(controlIconPath, file => iconUrls.get(file));
let webCss = inlinedIconsCss;
for (const [source, url] of Object.entries(graphics.resultFlags)) webCss = webCss.replaceAll(source, url);
const publishedHtml = publicHtml.replace(/(<span id="version-build"[^>]*>)[^<]*(<\/span>)/, (_, start, end) => `${start}${buildDate}${end}`);
const web = assemble(webPage(publishedHtml).replace(faviconSource, graphics.favicon), webCss, graphics.tokenModule);
const interfaceFont = await interFontCss();
const withInterfaceFont = page => page.replace('</head>', () => `<style id="interface-font">${interfaceFont}</style>\n</head>`);
const offlineLogos = await Promise.all(graphics.logoVariants.map(file => dataUrl(file.slice(2), file.endsWith('.png') ? 'image/png' : 'image/webp')));
const offlineLogoSet = offlineLogos.map((url, i) => `${url} ${i + 1}x`).join(', ');
const offlineHtml = publicHtml.replace(brandTag, `$1 src="${offlineLogos[0]}" srcset="${offlineLogoSet}"`)
  .replace(faviconSource, await dataUrl('token-art/bullseye.svg', 'image/svg+xml'));
let offlineCss = inlinedIconsCss;
for (const file of Object.keys(graphics.resultFlags)) offlineCss = offlineCss.replaceAll(file, await dataUrl(file.slice(2), 'image/png'));
for (const [name, file] of Object.entries(graphics.teamFlags)) {
  const asset = await dataUrl(file.slice(2), file.endsWith('.webp') ? 'image/webp' : 'image/png');
  offlineCss = offlineCss.replaceAll('./brand/' + name + '.png', asset);
}
const standalone = assemble(offlineHtml, offlineCss, tokenAssets);
const offlineAdvisorAnimation = await dataUrl('brand/advisor.webp', 'image/webp');
const rulesVersion = html.match(/id="version-number"[^>]*data-rules-version="(\d+\.\d+\.\d+)"/)?.[1];
if (!rulesVersion) throw new Error('Missing rules version');
const manifest = JSON.stringify({ version, rulesVersion }) + '\n';
await Promise.all([
  fs.writeFile(root + 'Lamps.html', withInterfaceFont(withAdvisorPortrait(standalone, offlineAdvisorAnimation))),
  fs.writeFile(root + 'dist/index.html', withInterfaceFont(withAdvisorPortrait(development, graphics.advisorAnimation))),
  fs.writeFile(root + 'dist/version.json', manifest),
  fs.writeFile(root + 'docs/index.html', withInterfaceFont(routePage(withAdvisorPortrait(web, graphics.advisorAnimation), false))),
  fs.writeFile(root + 'docs/mobile.html', await mobilePage(web)),
  fs.writeFile(root + 'docs/version.json', manifest),
  fs.writeFile(root + 'docs/.nojekyll', '')
]);
console.log('Standalone: ' + root + 'Lamps.html');
