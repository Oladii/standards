import test from 'node:test';
import assert from 'node:assert/strict';
import { CAVALRY_CONFIG as rules, SMALL_PLAYTEST_CONFIG, WIDE_PLAYTEST_CONFIG } from '../dist/rules.js';
import { cells, createGame, validateConfig, validateState, drawPositionKey, isCavalry, effective, analyze, move, reachable, movementPath, movementArea, createSearchMovement, winnerForPieces, attacks } from '../dist/engine.js';
import { chooseBotAction } from '../dist/bot.js';
import { alliedBonusDetails } from '../dist/board-presentation.js';
import { classifyPosition } from '../dist/start-position.js';

const piece = (type, q, r, team = 0) => ({ id: type + q + '_' + r, type, q, r, team, group: null });
const pos = (...pieces) => ({pieces, turn: 0, ply: 0, winner: null});
const target = (q, r) => p => p.q === q && p.r === r;
const flags = [piece('defenseLamp', 5, -5), piece('defenseLamp', -5, 5, 1)];
const ranks = ['··ЩЩЩЩЩ··', 'Т·ЛБГЛ·Т', 'В·ЛЛЛ·В', '··КЗ··'];
const hexRadius = ({q, r}) => Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
test('medium board is a radius-five hex with both cavalry pairs on the perimeter', () => {
  const board = cells(rules);
  assert.equal(rules.size,5);
  assert.equal(board.length,91);
  assert.equal(new Set(board.map(({q, r})=>`${q},${r}`)).size,91);
  assert(board.every(cell=>hexRadius(cell)<=5));
  assert.equal(board.filter(cell=>hexRadius(cell)===5).length,30);
  const outer = createGame(rules).pieces.filter(p=>hexRadius(p)===5);
  for (const team of [0,1]) {
    assert.deepEqual(outer.filter(p=>p.team===team).map(p=>p.type).sort(),['defenseLamp','heavy','heavy','rider','rider','scoutLamp']);
  }
});
test('medium board deploys 18 pieces per side with the cavalry on both flanks', () => {
  const state = createGame(validateConfig(rules));
  assert.equal(state.pieces.length,36);
  for (const team of [0,1]) {
    const army = state.pieces.filter(p=>p.team===team);
    const counts = Object.fromEntries([...new Set(army.map(p=>p.type))]
      .map(type=>[type,army.filter(p=>p.type===type).length]));
    assert.deepEqual(counts,{shield:5,archer:5,defenseLamp:1,attackLamp:1,horn:1,scoutLamp:1,rider:2,heavy:2});
  }
  assert.equal(state.winner,null);
  assert.equal(classifyPosition(state,rules),'default');
  assert.deepEqual(validateState(state,rules),state);
  const code={shield:'Щ',archer:'Л',scoutLamp:'К',defenseLamp:'З',heavy:'Т',rider:'В',horn:'Г',attackLamp:'Б'};
  for(const [i,row] of ranks.entries()){
    const actual=cells(rules).filter(c=>c.r===i+2).sort((a,b)=>a.q-b.q)
      .map(c=>code[state.pieces.find(target(c.q,c.r))?.type]??'·').join('');
    assert.equal(actual,row);
  }
  for(const p of state.pieces)assert(state.pieces.some(u=>u.team!==p.team&&u.q===-p.q&&u.r===-p.r&&u.type===p.type));
  assert.deepEqual(state.pieces.filter(isCavalry).map(({id,type,team,q,r,group})=>[id,type,team,q,r,group]),[
    ['p25','rider',0,-1,-4,1], ['p26','rider',1,1,4,1],
    ['p27','rider',0,5,-4,2], ['p28','rider',1,-5,4,2],
    ['p29','heavy',0,-2,-3,1], ['p30','heavy',1,2,3,1],
    ['p31','heavy',0,5,-3,2], ['p32','heavy',1,-5,3,2]
  ]);
  assert.deepEqual(state.pieces.slice(32).map(({id,type,team})=>[id,type,team]),[
    ['p33','archer',0], ['p34','archer',1], ['p35','scoutLamp',0], ['p36','scoutLamp',1]
  ]);
  for (const heavy of state.pieces.filter(p=>p.type==='heavy')) {
    const start = {...state, turn: heavy.team};
    const sign = heavy.team === 0 ? 1 : -1;
    const destination = heavy.group === 1 ? {q:-2*sign,r:-2*sign} : {q:4*sign,r:-2*sign};
    assert(reachable(heavy,start,rules).some(target(destination.q,destination.r)));
    const moved = move(start,rules,heavy.id,destination).state.pieces.find(p=>p.id===heavy.id);
    assert(moved && target(destination.q,destination.r)(moved));
  }
  assert(![...analyze(state,rules).values()].some(i=>i.dead));
  for(const [cfg,riders,heavy] of [[SMALL_PLAYTEST_CONFIG,2,0],[WIDE_PLAYTEST_CONFIG,4,4]]){
    const game=createGame(cfg);
    for (const team of [0,1]) {
      const army = game.pieces.filter(p => p.team === team);
      assert.equal(army.filter(p => p.type === 'rider').length, riders);
      assert.equal(army.filter(p => p.type === 'heavy').length, heavy);
      assert.equal(army.filter(isCavalry).length, riders + heavy);
    }
  }
});
test('both riders spend two steps to cross one enemy, then can turn, with the same path for animation and AI', () => {
  for (const type of ['rider','heavy']){
    const unit=piece(type,0,0), enemy=piece('shield',1,0,1);
    const state=pos(unit,enemy,...flags);
    const path=movementPath(unit,state,rules,{q:2,r:0});
    assert.deepEqual(path,[{q:0,r:0},{q:1,r:0},{q:2,r:0}]);
    assert(!reachable(unit,state,rules).some(target(1,0)));
    assert(movementArea(unit,state,rules).some(target(2,0)));
    assert.equal(reachable(unit,state,rules).find(target(2,0)).steps,2);
    const end={q:2,r:1};
    assert.equal(reachable(unit,state,rules).find(target(2,1)).steps,3);
    const ai=createSearchMovement(rules);
    assert.deepEqual(ai.move(state,unit.id,end),move(state,rules,unit.id,end));
    for (const team of [0,1]) {
      const wall=pos(unit,enemy,piece('shield',2,0,team));
      assert(!reachable(unit,wall,rules).some(target(2,0)));
      assert(!reachable(unit,wall,rules).some(p=>p.q===3&&p.r===0&&p.steps===3));
    }
  }
});
test('an occupied landing, turning on an enemy and two crossings in a turn are illegal', () => {
  const horse=piece('rider',0,0),wall=piece('archer',1,0,1),drum=piece('attackLamp',-1,0);
  assert(!reachable(horse,pos(horse,drum,wall,piece('archer',3,0,1)),rules).some(target(4,0)));
  const stuck=pos(horse,wall,piece('shield',0,1,1));
  assert(!reachable(horse,stuck,rules).some(p=>p.q===1&&p.r===1&&p.steps===2));
  const bow=piece('archer',0,0);
  assert(!reachable(bow,pos(bow,wall),rules).some(target(2,0)));
  assert.equal(reachable(horse,pos(horse,drum,piece('shield',1,0),piece('shield',2,0),piece('shield',3,0,1)),rules).find(target(4,0)).steps,4);
});
test('an unsupported rider can move three hexes and kill an exposed archer two hexes away', () => {
  const rider=piece('rider',0,0), archer=piece('archer',5,0,1);
  const state=pos(rider,archer,...flags);
  assert(!reachable(rider,state,rules).some(target(4,0)));
  const {report}=move(state,rules,rider.id,{q:3,r:0});
  assert.equal(report.get(archer.id).incoming,3);
  assert.equal(report.get(archer.id).dead,true);
  assert.equal(report.get(rider.id).dead,false);
  const horn=piece('horn',5,-1,1);
  const counter=move(pos(rider,archer,horn,...flags),rules,rider.id,{q:3,r:0});
  assert.equal(counter.report.get(rider.id).incoming,3);
  assert.equal(counter.report.get(rider.id).dead,true);
  assert.equal(counter.report.get(archer.id).dead,true);
});
test('the commander extends both kinds of archers while the horn adds damage and the drum adds movement', () => {
  const drum=piece('attackLamp',-3,0), horn=piece('horn',-1,2), commander=piece('scoutLamp',0,1);
  for (const [type,base,baseMove,baseDamage] of [['archer',3,2,2],['rider',2,3,3]]) {
    const p=piece(type,-1,0), target=piece('shield',base,0,1), beyond=piece('shield',base+1,0,1);
    for (const sources of [[],[drum],[horn],[commander],[drum,horn],[drum,horn,commander],[commander,horn,drum]]) {
      const state=pos(p,...sources);
      const power=effective(p,state,rules);
      const extended=sources.includes(commander);
      assert.equal(power.move,baseMove+Number(sources.includes(drum)));
      assert.equal(power.damage,baseDamage+Number(sources.includes(horn)));
      assert.equal(power.range,base+Number(extended));
      assert.equal(attacks(p,target,pos(...state.pieces,target),rules),extended);
      assert(!attacks(p,beyond,pos(...state.pieces,beyond),rules));
      const bonusField = { attackLamp: 'move', horn: 'damage', scoutLamp: 'range' };
      assert.deepEqual(alliedBonusDetails(p,state,rules).map(({source,bonuses})=>[
        source.id,Object.fromEntries(Object.entries(bonuses).filter(([,value])=>value>0))
      ]),sources.map(source=>[source.id,{[bonusField[source.type]]:1}]));
    }
    for (const scout of [piece('scoutLamp',-1,3),piece('scoutLamp',-1,-1,1)]) {
      const outside=pos(p,scout);
      assert.equal(effective(p,outside,rules).range,base);
      assert.deepEqual(alliedBonusDetails(p,outside,rules),[]);
    }
    const supported=pos(p,drum,horn,commander,{...piece('shield',0,0),reachedFarEdge:true});
    assert.equal(effective(p,supported,rules).range,base+2);
    assert.equal(alliedBonusDetails(p,supported,rules).find(d=>d.source.type==='shield').bonuses.range,1);
  }
  for (const type of ['shield','heavy','attackLamp','horn','defenseLamp']) {
    const p=piece(type,-1,0);
    const state=pos(p,commander);
    assert.equal(effective(p,state,rules).range,rules.stats[type].range);
    assert.deepEqual(alliedBonusDetails(p,state,rules),[]);
  }
  for (const type of ['shield','heavy']) {
    const p=piece(type,-1,0);
    const power=effective(p,pos(p,drum,horn,commander),rules);
    assert.equal(power.move,rules.stats[type].move+1);
    assert.equal(power.damage,rules.stats[type].damage+1);
  }
});
test('medium support cannot boost other support, while shields and veterans still help', () => {
  const {move,fortitude,damage,range,aura,damageBonus,rangeBonus,defenseBonus}=rules.stats.scoutLamp;
  assert.deepEqual([move,fortitude,damage,range,aura,damageBonus,rangeBonus,defenseBonus],[2,3,0,0,2,0,1,0]);
  for (const team of [0,1]) {
    const units=[piece('attackLamp',-1,0,team),piece('horn',0,1,team),piece('defenseLamp',1,-1,team),piece('scoutLamp',0,-1,team)];
    const state=pos(...units), guard=piece('shield',0,0,team);
    for (const p of units) {
      const power=effective(p,state,rules);
      assert.deepEqual([power.move,power.fortitude,power.damage,power.range],[2,3,0,0]);
      assert.deepEqual(power.sources,[]);
      assert.deepEqual(alliedBonusDetails(p,state,rules),[]);
      assert.equal(Math.max(...reachable(p,state,rules).map(c=>c.steps)),2);
      const covered=pos(...units,guard);
      assert.equal(effective(p,covered,rules).fortitude,4);
      assert.deepEqual(alliedBonusDetails(p,covered,rules).map(d=>d.source.id),[guard.id]);
      const veteran=effective(p,pos(...units,{...guard,reachedFarEdge:true}),rules);
      assert.deepEqual([veteran.damage,veteran.range,veteran.fortitude],[1,1,4]);
    }
  }
});
test('medium banner gives combat units one fortitude through radius two', () => {
  const flag=piece('defenseLamp',0,0);
  for (const type of ['archer','rider','heavy','shield']) {
    for (const [q,r,team,bonus] of [[1,0,0,1],[1,1,0,1],[1,2,0,0],[1,0,1,0]]) {
      const p=piece(type,q,r,team);
      assert.equal(effective(p,pos(p,flag),rules).fortitude,rules.stats[type].fortitude+bonus);
    }
  }
  assert.equal(effective(flag,pos(flag),rules).defenseBonus,0);
  const state=createGame(rules),report=analyze(state,rules);
  for (const team of [0,1]) {
    const row=(type,rank)=>state.pieces.filter(p=>p.team===team&&p.type===type&&Math.abs(p.r)===rank)
      .sort((a,b)=>(a.q-b.q)*(team===0?-1:1)).map(p=>report.get(p.id).fortitude);
    assert.deepEqual(row('shield',2),[6,7,7,7,6]);
    assert.deepEqual(row('archer',3),[5,6]);
    assert.deepEqual(row('archer',4),[4,4,4]);
    assert.deepEqual(row('heavy',3),[4,4]);
    assert.deepEqual(row('rider',4),[3,3]);
  }
});
test('foot archers start with support while both cavalry pairs start outside all auras', () => {
  const state=createGame(rules);
  for (const team of [0,1]) {
    const stats = type => state.pieces.filter(p => p.team === team && p.type === type)
      .sort((a, b) => Math.abs(a.r) - Math.abs(b.r) || (a.q - b.q) * (team === 0 ? -1 : 1))
      .map(p => {
        const { move, damage, range } = effective(p, state, rules);
        return { move, damage, range };
      });
    assert.deepEqual(stats('archer'), [
      { move: 3, damage: 3, range: 4 },
      { move: 3, damage: 3, range: 3 },
      { move: 3, damage: 3, range: 4 },
      { move: 3, damage: 3, range: 4 },
      { move: 3, damage: 3, range: 4 }
    ]);
    for (const p of state.pieces.filter(p => p.team === team && isCavalry(p))) {
      const current = effective(p, state, rules);
      assert.deepEqual(current.sources, []);
      for (const key of ['move', 'damage', 'range', 'fortitude']) assert.equal(current[key], rules.stats[p.type][key]);
    }
  }
});
test('a heavy falls to two ordinary arrows unless protected by a banner or shield', () => {
  for (const team of [0,1]) {
    const heavy=piece('heavy',0,0,team);
    const bows=[piece('archer',-2,0,1-team),piece('archer',0,-2,1-team)];
    for (const support of [[],[piece('shield',1,0,team)],[piece('defenseLamp',1,1,team)]]) {
      const {fortitude,incoming,dead}=analyze(pos(heavy,...bows,...support),rules).get(heavy.id);
      assert.equal(incoming,4);
      assert.equal(fortitude,4+support.length);
      assert.equal(dead,support.length===0);
    }
  }
});
test('a heavy strikes for six, or seven by a horn, and takes the shield counterattack', () => {
  for (const team of [0,1]) {
    const heavy=piece('heavy',0,0,team), shield=piece('shield',1,0,1-team);
    const banner=piece('defenseLamp',3,0,1-team), guard=piece('shield',2,0,1-team);
    const horn=piece('horn',-1,0,team);
    for (const [support,damage,fortitude,dead] of [[[banner],6,6,true],[[banner,guard],6,7,false],[[banner,guard,horn],7,7,true]]) {
      const report=analyze(pos(heavy,shield,...support),rules);
      assert.equal(report.get(heavy.id).damage,damage);
      assert.equal(report.get(heavy.id).dead,true);
      assert.equal(report.get(shield.id).fortitude,fortitude);
      assert.equal(report.get(shield.id).dead,dead);
    }
  }
});
test('cavalry uses allied auras, has no aura or promotion, and contributes to victory', () => {
  for(const [type,base,boost] of [['rider',[3,3,2,3],[4,4,3,5]],['heavy',[3,6,1,4],[4,7,1,6]]]){
    const p=piece(type,0,0), ally=piece('shield',1,0);
    const state=pos(p,ally,piece('attackLamp',-1,0),piece('horn',0,1),piece('defenseLamp',1,-1),piece('scoutLamp',0,-1));
    const stats=(p,s)=>{ const a=effective(p,s,rules); return [a.move,a.damage,a.range,a.fortitude]; };
    assert.deepEqual(stats(p,pos(p)),base);
    assert.deepEqual(stats(p,state),boost);
    assert.equal(effective(p,state,rules).aura,0);
    assert.equal(effective(ally,pos(p,ally),rules).fortitude,5);
    assert.equal(effective(p,pos(p,piece('scoutLamp',1,0)),rules).rangeBonus,type==='heavy'?0:1);
    assert.doesNotThrow(()=>alliedBonusDetails(p,state,rules));
    const near=piece(type,0,rules.size-1);
    const moved=move(pos(near,...flags,piece('shield',-1,-1,1)),rules,near.id,{q:0,r:rules.size});
    assert.deepEqual(stats(moved.state.pieces[0],moved.state),base);
    assert(!moved.state.pieces[0].reachedFarEdge&&!moved.state.pieces[0].archerReachedFarEdge);
    assert.equal(winnerForPieces([p,piece('archer',-2,2,1),...flags],rules),null);
    assert.equal(winnerForPieces([p,...flags],rules),0);
    assert.equal(winnerForPieces([p,...flags.slice(1),piece('archer',-2,2,1)],rules),1);
  }
});
test('only shields intercept shots and combat is resolved at the destination',()=>{
  const rider=piece('rider',0,0), enemy=piece('archer',2,0,1), heavy=piece('heavy',1,0,1);
  assert(attacks(rider,enemy,pos(rider,heavy,enemy),rules));
  assert(!attacks(rider,enemy,pos(rider,piece('shield',1,0,1),enemy),rules));
  const jumped=move(pos(rider,heavy,...flags),rules,rider.id,{q:3,r:0});
  assert.equal(jumped.report.get(heavy.id).incoming,3);
  assert.equal(jumped.report.get(rider.id).incoming,0);
  assert.equal(jumped.deaths.length,0);
});
test('repetition distinguishes both teams, both promotions and every mounted type',()=>{
  const keys=new Set();
  for(const team of [0,1]){
    for (const type of Object.keys(rules.stats))keys.add(drawPositionKey(pos(piece(type,0,0,team)),rules));
    keys.add(drawPositionKey(pos({...piece('shield',0,0,team),reachedFarEdge:true}),rules));
    keys.add(drawPositionKey(pos({...piece('archer',0,0,team),archerReachedFarEdge:true}),rules));
  }
  assert.equal(keys.size,20);
});
test('bot plays both sides on the medium preset and understands a mounted win',()=>{
  let state=createGame(rules);
  for(let i=0;i<4;i++){
    const {action}=chooseBotAction(state,rules,{depth:2,seed:100+i});
    assert(action);
    state=move(state,rules,action.id,action.to).state;
    assert.equal(state.ply,i+1);
    validateState(state,rules);
  }
  const cavalry=piece('heavy',0,0);
  state=pos(cavalry,piece('shield',1,0,1),piece('defenseLamp',3,0,1),flags[0]);
  const {action}=chooseBotAction(state,rules,{depth:2});
  assert.equal(move(state,rules,action.id,action.to).state.winner,0);
});
