import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { DEFAULT_CONFIG, WIDE_PLAYTEST_CONFIG, SMALL_PLAYTEST_CONFIG, upgradeSelectedBalancePreset } from '../dist/rules.js';
import { createGame, validateConfig } from '../dist/engine.js';
const app=fs.readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
test('combat parameters are reachable only from custom game setup',()=>{
 const start=app.indexOf("$('#settings-open').addEventListener");
 const source=app.slice(start,app.indexOf("$('#settings-form').elements.geometry",start));
 for(const [gamePhase,positionKind,editor,allowed] of [['setup','custom',false,true],['setup','default',false,false],['playing','custom',false,false],['setup','custom',true,false]]){
  let click,opened=0,filled=0;
  const context=vm.createContext({playMode:'local',gamePhase,positionKind,editor,refreshingNewGame:false,config:DEFAULT_CONFIG,
   $:selector=>selector==='#settings-open'?{addEventListener:(_type,fn)=>{click=fn;}}:{showModal(){opened++;}},
   cancelBot(){},cancelMovement(){},fillSettings(){filled++;},render(){}});
  vm.runInContext(source,context);click();assert.equal(opened,allowed?1:0);assert.equal(filled,opened);
 }
});
test('board presets restore their rules and formations while keeping the previous game',()=>{
 const handlers=new Map(),previousGame={saved:true};
 const context=vm.createContext({playMode:'local',gamePhase:'setup',positionKind:'custom',editor:false,refreshingNewGame:false,config:{custom:true},
  START_GAME_CONFIG:DEFAULT_CONFIG,WIDE_PLAYTEST_CONFIG,SMALL_PLAYTEST_CONFIG,previousGame,startPreferences:{boardSize:'large'},CURRENT_GAME_VERSION:'latest',
  createGame,validateConfig,upgradeSelectedBalancePreset,resetBotContext(){},render(){},toast(error){throw new Error(error);},
  $:selector=>({addEventListener:(_type,fn)=>handlers.set(selector,fn)})});
 const reset=app.indexOf('function resetNewGameDefaults(');
 vm.runInContext(app.slice(reset,app.indexOf('\nfunction applyStartPreferences',reset)),context);
 const start=app.indexOf("$('#board-size').addEventListener");
 vm.runInContext(app.slice(start,app.indexOf("$('#configure-position').addEventListener",start)),context);
 const change=(selector,value)=>handlers.get(selector)({target:{value}});
 change('#position-kind','default');
 assert.deepEqual(context.config,WIDE_PLAYTEST_CONFIG);
 for (const [size,preset] of [['small',SMALL_PLAYTEST_CONFIG],['standard',DEFAULT_CONFIG],['large',WIDE_PLAYTEST_CONFIG]]) {
  change('#board-size',size);
  assert.deepEqual(context.config,preset);
  assert.deepEqual(context.state,createGame(preset));
  assert.equal(context.positionKind,'default');
  assert.equal(context.previousGame,previousGame);
 }
});
test('settings button is outside the header and grouped with custom formation controls',()=>{
 const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 assert.ok(!html.slice(html.indexOf('<header'),html.indexOf('</header>')).includes('id="settings-open"'));
 const start=html.slice(html.indexOf('<dialog id="start-dialog"'),html.indexOf('<dialog id="settings-dialog"'));
 assert.ok(start.includes('Расстановка и правила'));assert.ok(start.includes('id="settings-open"'));assert.ok(start.includes('Параметры боя'));
 assert.ok(!html.includes('settings-gear'));
});
