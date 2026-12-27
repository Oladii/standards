import { oneReplySafety } from './defensive-selection.mjs';
import { analyze, isCombatUnit, isCavalry, cells, effective, attacks, isRay, distance, isLethalDamage, createSearchMovement, pass, reachable, shieldCanRetreat, archerHasEdgeBonus, validateConfig, validateState } from './engine.js';
// Advice and games with mutual defeat must reject a double loss.
export function advisorReplySafety(position, team, legalActions, simulate) {
  if (position.winner === team) return { safe: true, status: 'own-win', replies: 0 };
  if (position.winner === 'draw') return { safe: Boolean(position.drawReason) && !position.mutualDefeat, status: 'draw', replies: 0 };
  if (position.winner !== null) return { safe: false, status: 'opponent-win', replies: 0 };
  const actions = legalActions(position);
  let replies = 0;
  for (const action of actions) {
    const outcome = simulate(position, action); replies++;
    if (outcome.state.winner === 1 - team || outcome.state.winner === 'draw' && (!outcome.state.drawReason || outcome.state.mutualDefeat)) return { safe: false, status: 'opponent-reply-win', replies };
  }
  return { safe: true, status: actions.length ? 'safe-one-reply' : 'no-legal-replies', replies };
}

/** Native teaching analysis of both armies through every legal next reply.
 * `safe` is universal own safety; optional `contestedSafe` also admits an early
 * exchange with a native recapture or an already prepared attack.
 * Thus deliberate opponent sacrifices do not masquerade as forced casualties.
 */
export function oneReplyRestraint(outcome, team, legalActions, simulate, value, teaching) {
  const captured = outcome.deaths.filter(piece => piece.team !== team);
  const immediateLoss = captured.length;
  const result = { safe: outcome.state.winner === null && !outcome.deaths.some(piece => piece.team === team),
    immediateLoss, unavoidableLoss: immediateLoss, unavoidableValue: value(captured), savingReplies: 0, replies: 0 };
  if (!result.safe) return result;
  if (teaching) {
    result.contestedSafe = true;
    result.atRisk = [];
    result.earned = [];
    result.earnedValue = 0;
  }
  const replyScores = [];
  let leastReplyLoss = Infinity, leastReplyValue = Infinity;
  for (const action of legalActions(outcome.state)) {
    const reply = simulate(outcome.state, action); result.replies++;
    const enemyLosses = reply.deaths.filter(piece => piece.team !== team);
    const loss = enemyLosses.length;
    leastReplyValue = Math.min(leastReplyValue, value(enemyLosses));
    leastReplyLoss = Math.min(leastReplyLoss, loss);
    if (!loss && reply.state.winner === null) result.savingReplies++;
    if (!loss && teaching?.evaluateReply && !action.pass) {
      const score = teaching.evaluateReply(reply);
      if (Number.isFinite(score)) replyScores.push(score);
    }
    const losses = reply.deaths.filter(piece => piece.team === team);
    if (reply.state.winner === 1 - team || reply.state.winner === 'draw' && (!reply.state.drawReason || reply.state.mutualDefeat)) {
      result.safe = false;
      if (teaching) result.contestedSafe = false;
    }
    if (losses.length) {
      result.safe = false;
      if (teaching && result.contestedSafe) {
        const [victim] = losses;
        const limitedLoss = losses.length === 1 && victim.type !== 'defenseLamp' && !action.pass;
        const earned = limitedLoss && !loss && teaching.earnedCapture?.(action, victim);
        const exchange = limitedLoss && teaching.remaining > 0 && !earned
          && (reply.deaths.some(piece => piece.id === action.id)
            || (reply.state.winner === null && legalActions(reply.state).some(counter => {
              const answer = simulate(reply.state, counter);
              return answer.deaths.some(piece => piece.id === action.id)
                && !answer.deaths.some(piece => piece.team === team)
                && (answer.state.winner === null || answer.state.winner === team);
            })));
        if (!earned && !exchange) result.contestedSafe = false;
        else if (!result.atRisk.includes(victim.id)) result.atRisk.push(victim.id);
        if (earned) {
          if (!result.earned.includes(victim.id)) result.earned.push(victim.id);
          result.earnedValue = Math.max(result.earnedValue, value(losses));
        }
      }
    }
  }
  result.unavoidableLoss += Number.isFinite(leastReplyLoss) ? leastReplyLoss : 0;
  result.unavoidableValue += Number.isFinite(leastReplyValue) ? leastReplyValue : 0;
  if (teaching?.evaluateReply) {
    // Count distinct legal moves, not routes. An acceptable reply avoids
    // casualties and exposed lethal damage and stays near the best such reply.
    const best = Math.max(...replyScores);
    result.goodReplies = replyScores.filter(score => score >= best - 80).length;
  }
  return result;
}

export function createStrategyPolicy(PLAN){
if(!['formation','ranged','veteran'].includes(PLAN))throw Error('Unknown plan');
const key=p=>`${p.q},${p.r}`;
const edge=(p,c)=>c.geometry==='hex'?(p.team===0?c.size:-c.size):(p.team===0?c.size-1:0);
function buildRoute(state,config,runner) {
 const occupied=new Map(state.pieces.filter(p=>p.id!==runner.id).map(p=>[key(p),p]));
 const spots=cells(config).filter(p=>!occupied.has(key(p)));
 const enemies=state.pieces.filter(p=>p.team!==runner.team).map(p=>({piece:p,stats:effective(p,state,config),positions:[p,...reachable(p,{...state,turn:p.team},config)]}));
 const hazards=new Map(),graph=new Map();
 function hazard(cell,promoted=false){const id=key(cell)+':'+promoted;if(hazards.has(id))return hazards.get(id);
  const placed={...runner,q:cell.q,r:cell.r,...(promoted?{reachedFarEdge:true}:{})};
  const s={...state,pieces:state.pieces.map(p=>p.id===runner.id?placed:p)};const stats=effective(placed,s,config);
  let incoming=0,extra=0;
  for(const e of enemies){const current=attacks(e.piece,placed,s,config,e.stats);if(current)incoming+=e.stats.damage;
   // Upper estimate for a single enemy move: ignores future blockers/aura changes.
   if(!current&&e.stats.damage>0&&e.positions.some(p=>distance(p,placed,config)<=e.stats.range&&isRay(p,placed,config)))extra=Math.max(extra,e.stats.damage);
  }
  const direct=incoming/Math.max(1,stats.fortitude),projected=(incoming+extra)/Math.max(1,stats.fortitude);
  const result={cost:1+2*direct+1.5*projected+(direct>=1?8:0)};hazards.set(id,result);return result;
 }
 for(const cell of spots){const placed={...runner,q:cell.q,r:cell.r},s={...state,pieces:state.pieces.map(p=>p.id===runner.id?placed:p)};const edges=[];
  if(cell.r===edge(runner,config)){graph.set(key(cell),[{to:'goal',cost:0}]);continue;}
  for(const to of reachable(placed,s,config)){const promoted=!!to.reachedFarEdge||to.r===edge(runner,config);edges.push({to:promoted?'goal':key(to),cost:hazard(to,promoted).cost});}
  graph.set(key(cell),edges);
 }
 const costs=new Map([['goal',0]]),next=new Map(),reverse=new Map();
 for(const [from,edges] of graph)for(const e of edges){if(!reverse.has(e.to))reverse.set(e.to,[]);reverse.get(e.to).push({from,cost:e.cost});}
 const pending=new Set(['goal']);while(pending.size){const current=[...pending].reduce((a,b)=>costs.get(a)<=costs.get(b)?a:b);pending.delete(current);for(const e of reverse.get(current)||[]){const value=costs.get(current)+e.cost;if(value<(costs.get(e.from)??Infinity)){costs.set(e.from,value);next.set(e.from,current);pending.add(e.from);}}}
 return {next,startCost:costs.get(key(runner))??Infinity,hazards};
}

function strategyBonus(state,report,config,team,teams,shieldTeams,archerTeams) {
 const own=teams[team],enemies=teams[1-team],shields=shieldTeams[team],archers=archerTeams[team];
 const sign=team===0?1:-1;let value=0;
 if(PLAN==='formation') {
  for(const p of shields){
   let guards=0;for(const q of shields)if(q.id!==p.id&&distance(p,q,config)<=1)guards++;
   const power=report.get(p.id);
   value+=6*guards+6*Math.min(2,power.defenseBonus);
   if(guards||power.sources.some(id=>own.find(q=>q.id===id)?.type==='defenseLamp')){ /* Covered shields retain their guard/defense reward, without a forward reward. */ }
   else if(shields.length>1)value-=22;
  }
  for(const p of archers){
   if(shields.some(q=>distance(p,q,config)<=1))value+=8*Math.min(3,Math.max(0,p.r*sign+3));
   const attackers=report.get(p.id).attackers;
   const covered=enemies.some(e=>{const power=report.get(e.id);if(power.damage<=0||distance(e,p,config)>power.range||!isRay(e,p,config)||attackers.some(attack=>attack.id===e.id))return false;
    return shields.some(q=>q.id!==p.id&&isRay(e,q,config)&&distance(e,q,config)<distance(e,p,config)&&distance(e,q,config)+distance(q,p,config)===distance(e,p,config));});
   if(covered)value+=16;
  }
 } else if(PLAN==='ranged') {
  const targets=enemies.map(p=>{const hit=report.get(p.id),shots=hit.attackers.filter(a=>a.type==='archer'||a.type==='rider'),damage=shots.reduce((s,a)=>s+a.damage,0);return 80*Math.min(1,damage/Math.max(1,hit.fortitude))**2+12*Math.max(0,shots.length-1);}).sort((a,b)=>b-a);
  value+=(targets[0]||0)+.4*(targets[1]||0);
  for(const p of archers){const power=report.get(p.id);if(power.sources.some(id=>{const source=own.find(q=>q.id===id);return ['attackLamp','horn'].includes(source?.type)&&(config.stats[source.type]?.damageBonus??0)>0;}))value+=10;if(power.sources.some(id=>own.find(q=>q.id===id)?.type==='scoutLamp'))value+=5;
   if(archers.some(q=>q.id!==p.id&&distance(p,q,config)<=2))value+=8;
  }
 }
 return Math.max(-180,Math.min(300,value));
}
function veteranPriorityRoutes(state,config){
 const plans=[];
 for(const team of [0,1]){
  if(state.pieces.some(p=>p.team===team&&shieldCanRetreat(p,config)))continue;
  const candidates=[];
  for(const runner of state.pieces.filter(p=>p.team===team&&p.type==='shield')){
   const guide=buildRoute(state,config,runner);if(!Number.isFinite(guide.startCost))continue;
   const path=[{q:runner.q,r:runner.r}];let current=key(runner);
   for(let step=0;step<100;step++){
    const next=guide.next.get(current);if(!next)break;
    if(next==='goal'){
     const here=path.at(-1),placed={...runner,...here},position={...state,pieces:state.pieces.map(p=>p.id===runner.id?placed:p)};
     if(!shieldCanRetreat(placed,config)){
      const ends=reachable(placed,position,config).filter(p=>shieldCanRetreat({...placed,...p},config));
      ends.sort((a,b)=>(guide.hazards.get(key(a)+':true')?.cost??0)-(guide.hazards.get(key(b)+':true')?.cost??0));
      if(ends[0])path.push({q:ends[0].q,r:ends[0].r});
     }break;
    }
    const [q,r]=next.split(',').map(Number);path.push({q,r});current=next;
   }
   if(path.length<2||!shieldCanRetreat({...runner,...path.at(-1)},config))continue;
   candidates.push({team,id:runner.id,distance:path.length-1,path,next:path[1],cost:guide.startCost,progress:runner.r*(team===0?1:-1),remaining:new Map(path.map((p,i)=>[key(p),path.length-1-i]))});
  }
  candidates.sort((a,b)=>b.progress-a.progress||a.cost-b.cost||a.distance-b.distance||a.id.localeCompare(b.id));if(candidates[0])plans.push(candidates[0]);
 }
 return plans;
}

// This search follows the production rules. It ranks all legal moves, keeps a
// small beam, then looks four half-moves ahead by default. No game rules or
// outcomes are invented for the UI. Current rules adjudicate draws in the engine;
// historical rulesets retain their original search preference against repetition.
const PIECE_VALUES = PLAN === 'formation' ? {shield:6,archer:3,rider:4,heavy:6,attackLamp:6,horn:6,defenseLamp:5,scoutLamp:4} : {shield:4,archer:4,rider:4,heavy:6,attackLamp:7,horn:7,defenseLamp:5,scoutLamp:5};
const ROOT_BEAM = 8, REPLY_BEAM = 3, WIN_SCORE = 1e7;
const WIDE_TRAINING_ALTERNATIVE_NODES = 10000;

function botPositionKey(state, config) {
  return `${state.turn}|${state.pieces.map(p => `${p.team}:${p.type}:${p.q},${p.r}:${shieldCanRetreat(p, config) ? 1 : 0}${archerHasEdgeBonus(p, config) ? ':a1' : ''}`).sort().join('|')}`;
}

function tieNoise(seed, ply, action) {
  const text = `${seed}:${ply}:${action.pass ? 'pass' : `${action.type}:${action.from.q},${action.from.r}:${action.to.q},${action.to.r}`}`;
  let hash = 2166136261;
  for (const char of text) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return ((hash >>> 0) / 4294967296) * .001;
}

// Teaching considers the whole army, rather than only the two targets used to
// reward concentrated attacks in the ordinary search.
function armyPressure(state, report, attackingTeam) {
  return state.pieces.filter(p => p.team !== attackingTeam).reduce((sum, p) => {
    const info = report.get(p.id);
    if (info.incoming <= 0) return sum;
    const fraction = Math.min(1, info.incoming / Math.max(1, info.fortitude));
    return sum + 90 * fraction * fraction + 12 * Math.max(0, info.attackers.length - 1);
  }, 0);
}

function alphaBeta(node, remaining, alpha, beta, context) {
  context.visit(remaining);
  if (remaining === 0 || node.terminal) return node.immediate;
  const children = context.children(node);
  if (!children.length) return node.immediate;
  const maximizing = node.outcome.state.turn === context.team;
  let value = maximizing ? -Infinity : Infinity;
  for (const child of children) {
    const score = alphaBeta(child, remaining - 1, alpha, beta, context);
    value = maximizing ? Math.max(value, score) : Math.min(value, score);
    if (maximizing) alpha = Math.max(alpha, value); else beta = Math.min(beta, value);
    if (beta <= alpha) break;
  }
  return value;
}

// Optimistic attacking bound, intentionally ignoring range, blockers, and
// formation. It prevents scoring defensive auras that cannot protect anything.
function damageBound(own, config) {
  let flags = 0, horns = 0, shields = 0, archers = 0;
  for (const piece of own) {
    if (piece.type === 'attackLamp') flags++;
    else if (piece.type === 'horn') horns++;
    else if (piece.type === 'shield') shields++;
    else if (piece.type === 'archer') archers++;
  }
  return own.reduce((sum, p) => sum + config.stats[p.type].damage
    + flags * config.stats.attackLamp.damageBonus
    - (p.type === 'attackLamp' ? config.stats.attackLamp.damageBonus : 0)
    + horns * (config.stats.horn?.damageBonus ?? 0)
    - (p.type === 'horn' ? (config.stats.horn?.damageBonus ?? 0) : 0)
    + shields * config.shieldPromotion.damageBonus
    + (archers - (p.type === 'archer' ? 1 : 0)) * config.stats.archer.damageBonus, 0);
}

function evaluate(state, report, config, team, repeated) {
  if (state.winner === team) return WIN_SCORE - state.ply;
  if (state.winner === 'draw' && state.drawReason && !state.mutualDefeat) return 0;
  if (state.winner !== null || repeated && !config.drawRules) return -WIN_SCORE + state.ply;
  const teams = [[], []], shields = [[], []], archers = [[], []];
  for (const piece of state.pieces) {
    teams[piece.team].push(piece);
    if (piece.type === 'shield') shields[piece.team].push(piece);
    else if (piece.type === 'archer' || piece.type === 'rider') archers[piece.team].push(piece);
  }
  const bounds = [damageBound(teams[0], config), damageBound(teams[1], config)];
  const scores = [0, 0];
  for (const piece of state.pieces) {
    const info = report.get(piece.id), own = teams[piece.team], enemies = teams[1 - piece.team];
    const enemyBound = bounds[1 - piece.team];
    scores[piece.team] += 100 * PIECE_VALUES[piece.type];
    if (info.dead) scores[piece.team] -= 30 * PIECE_VALUES[piece.type];
    const usefulDefense = Math.min(info.defenseBonus, Math.max(0, enemyBound - config.stats[piece.type].fortitude + (enemyBound > 0 ? 1 : 0)));
    scores[piece.team] += (info.damage > 0 && info.range > 0 ? info.damageBonus : 0) * 3 + usefulDefense * 3
      + (piece.type === 'archer' || piece.type === 'rider' ? info.rangeBonus * 2 : 0);
    if (shieldCanRetreat(piece, config)) scores[piece.team] += PLAN === 'veteran' ? 110 : 15;
    scores[1 - piece.team] += Math.min(info.incoming / Math.max(1, info.fortitude), 1) * 4;
    if (info.damage > 0 && info.range > 0 && enemies.length) {
      let chase = Infinity;
      for (const target of enemies) chase = Math.min(chase, distance(piece, target, config)
        / (target.type === 'shield' || target.type === 'attackLamp' || target.type === 'defenseLamp' || target.type === 'scoutLamp' || target.type === 'horn' ? 1 : 1.4));
      const comfort = piece.type === 'archer' || piece.type === 'rider' ? 2 : 1, finishing = enemies.length <= 2 ? 3 : 1;
      scores[piece.team] -= finishing * Math.max(0, chase - comfort) * (piece.type === 'shield' ? 2 : 1.4);
      if (comfort === 2 && chase < 2) scores[piece.team] -= 2;
    }
    if (piece.type === 'archer' && piece.group != null && isLethalDamage(enemyBound, config.stats.archer.fortitude)) {
      for (const guard of shields[piece.team]) {
        if (guard.group !== piece.group) continue;
        scores[piece.team] += Math.max(0, 4 - distance(piece, guard, config)) * 2;
      }
    }
    if (piece.type === 'defenseLamp' && own.some(p => isLethalDamage(enemyBound, config.stats[p.type].fortitude))) {
      const guards = shields[piece.team];
      let nearest = Infinity;
      for (const guard of guards) nearest = Math.min(nearest, distance(guard, piece, config));
      if (guards.length) scores[piece.team] -= nearest * .4;
    }
  }
  return scores[team] - scores[1 - team] + coordinationPressure(teams[1 - team], report) - coordinationPressure(teams[team], report) + strategyBonus(state, report, config, team, teams, shields, archers) - strategyBonus(state, report, config, 1 - team, teams, shields, archers);
}

// Count distinct targets and active fighters, not repeated hits on a single unit.
function attackCoverage(state, report, team) {
  const sources = new Set();
  let targets = 0;
  for (const piece of state.pieces) {
    if (piece.team === team) continue;
    const { attackers } = report.get(piece.id);
    if (attackers.length) targets++;
    for (const hit of attackers) sources.add(hit.id);
  }
  return targets + sources.size;
}

function coordinationPressure(targets, report) {
  let first = 0, second = 0;
  for (const piece of targets) {
    const info = report.get(piece.id), attackers = info.attackers;
    if (!attackers.length || info.incoming <= 0) continue;
    const fraction = Math.min(.98, info.incoming / Math.max(1, info.fortitude));
    const value = 90 * fraction * fraction + 12 * Math.max(0, attackers.length - 1);
    if (value > first) { second = first; first = value; }
    else if (value > second) second = value;
  }
  return first + .3 * second;
}


function coordinationRoutes(state, config) {
  if(PLAN==='veteran')return veteranPriorityRoutes(state,config);
  if(state.pieces.length>18)return[];
  const plans=[];
  for(const team of[0,1]){
    const runners=[];
    for(const runner of state.pieces.filter(p=>p.team===team&&p.type==='shield'&&!shieldCanRetreat(p,config))){
      const cell=p=>p.q+','+p.r,start=cell(runner),queue=[{q:runner.q,r:runner.r}],nodes=new Map([[start,{position:runner,neighbors:[],parent:null,depth:0}]]);
      let goal=null;const goals=[];
      for(let i=0;i<queue.length;i++){
        const here=queue[i],entry=nodes.get(cell(here));
        const virtual={...state,pieces:state.pieces.map(p=>p.id===runner.id?{...p,...here}:p)},piece=virtual.pieces.find(p=>p.id===runner.id);
        if(shieldCanRetreat(piece,config)){const report=analyze(virtual,config),benefit=virtual.pieces.filter(p=>p.team!==team&&report.get(p.id).dead).reduce((sum,p)=>sum+PIECE_VALUES[p.type],0);goals.push({cell:cell(here),depth:entry.depth,benefit});continue;}
        for(const to of reachable(piece,virtual,config)){
          const candidate={...virtual,pieces:virtual.pieces.map(p=>p.id===runner.id?{...p,q:to.q,r:to.r,...(to.reachedFarEdge?{reachedFarEdge:true}:{})}:p)},report=analyze(candidate,config);
          if(candidate.pieces.some(p=>p.team===team&&report.get(p.id).dead))continue;
          const next=cell(to);entry.neighbors.push(next);
          if(!nodes.has(next)){nodes.set(next,{position:{q:to.q,r:to.r},neighbors:[],parent:cell(here),depth:entry.depth+1});queue.push({q:to.q,r:to.r});}
        }
      }
      if(!goals.length)continue;const shortest=Math.min(...goals.map(g=>g.depth));goals.sort((a,b)=>b.benefit-a.benefit||a.depth-b.depth||a.cell.localeCompare(b.cell));goal=goals.find(g=>g.depth<=shortest+1).cell;
      const path=[];for(let at=goal;at!==null;at=nodes.get(at).parent)path.push(nodes.get(at).position);path.reverse();
      // Remaining graph distances are computed only on this discovered safe
      // route corridor. Unknown cells earn no progress reward.
      const remaining=new Map(path.map((p,i)=>[cell(p),path.length-1-i]));
      runners.push({team,id:runner.id,distance:path.length-1,next:path[1],path,remaining});
    }
    runners.sort((a,b)=>a.distance-b.distance||a.id.localeCompare(b.id));if(runners[0])plans.push(runners[0]);
  }
  return plans;
}


/**
 * Pure browser/worker entry point. Options are structured-cloneable:
 * {depth: 2..4, seed, forgiving: boolean, initialOwnCount, previousStates: [State, ...],
 *  seenPositions: [[positionKey,count]],
 *  lastActions: [[pieceId,{from:{q,r},to:{q,r}}]]}.
 * Small endings extend the easy planning horizon to three half-moves.
 * A bounded one-enemy probe reports a forced win only with every reply covered.
 * A null action means a finished game or no legal action. Passing is offered
 * only if all movement is blocked and the configured rules permit a pass.
 */
function chooseBotAction(inputState, inputConfig, options = {}) {
  const started = performance.now(), config = validateConfig(inputConfig), state = validateState(inputState, config);
  const advisor = options.advisor === true;
  const adviceDiversity = advisor || options.adviceDiversity === true;
  // Deep planning needs more than three static continuations to retain
  // preparatory moves and counterattacks before their material gain appears.
  const deeper = options.depth >= 4;
  const rootBeam = advisor ? 16 : deeper ? 16 : ROOT_BEAM, replyBeam = advisor ? 4 : deeper ? 8 : REPLY_BEAM;
  const forgiving = options.forgiving === true && !adviceDiversity;
  const training = forgiving && PLAN === 'formation';
  const wideTraining = training && (config.hexSideExtension ?? 0) > 0;
  const choiceSeed = options.seed ?? 17001;
  // Advice uses the same search for every seed and varies only its final choice.
  const depth = options.depth ?? 4, seed = adviceDiversity ? 17001 : choiceSeed;
  if (!Number.isInteger(depth) || depth < 2 || depth > (advisor ? 6 : 4)) throw new Error('Недопустимая глубина поиска.');
  if (!Number.isFinite(choiceSeed)) throw new Error('Неверное начальное значение бота.');
  // Unmoved pieces are shared by immutable search children. Reuse their
  // position fragments without changing the public repetition key format.
  const pieceKeys = new WeakMap(), positionKeys = new WeakMap();
  const positionKey = position => {
    let key = positionKeys.get(position);
    if (key !== undefined) return key;
    const fragments = position.pieces.map(piece => {
      let fragment = pieceKeys.get(piece);
      if (fragment === undefined) {
        fragment = `${piece.team}:${piece.type}:${piece.q},${piece.r}:${shieldCanRetreat(piece, config) ? 1 : 0}${archerHasEdgeBonus(piece, config) ? ':a1' : ''}`;
        pieceKeys.set(piece, fragment);
      }
      return fragment;
    });
    key = `${position.turn}|${fragments.sort().join('|')}`;
    positionKeys.set(position, key);
    return key;
  };
  const seen = new Map(Array.isArray(options.seenPositions) ? options.seenPositions : []);
  const historicalCounts = new Map();
  for (const previous of Array.isArray(options.previousStates) ? options.previousStates : []) {
    const key = positionKey(previous);
    historicalCounts.set(key, (historicalCounts.get(key) || 0) + 1);
  }
  // Accept either format. Supplying both does not double-count the same history.
  for (const [key, count] of historicalCounts) seen.set(key, Math.max(seen.get(key) || 0, count));
  const lastActions = new Map(Array.isArray(options.lastActions) ? options.lastActions : []);
  const stats = { depth, maxDepth: 0, nodes: 0, visits: 0, legalMoves: 0, rootCandidates: 0, score: null, elapsedMs: 0 };
  if (deeper && !advisor) stats.searchWidth = { root: rootBeam, reply: replyBeam };
  if (forgiving) stats.forgiveness = { applied: false, considered: false, candidates: 0, replies: 0 };
  const showcaseCandidates = [];
  const publicAction = action => action === null ? null : action.pass ? { pass: true } : { id: action.id, to: { q: action.to.q, r: action.to.r } };
  const finish = (action, reason) => ({ action: publicAction(action), stats: { ...stats, elapsedMs: performance.now() - started, ...(reason ? { reason } : {}) },
    ...(options.showcaseCandidates ? { candidates: [...showcaseCandidates].sort((a, b) => b.score - a.score).slice(0, 8).map(entry => publicAction(entry.action)) } : {}) });
  if (state.winner !== null) return finish(null, 'finished');
  const team = state.turn;
  // A preparation in a small ending needs its own follow-up after the reply.
  const searchDepth = depth === 2 && state.pieces.length <= 12 ? 3 : depth;
  stats.planningDepth = searchDepth;
  const movement = createSearchMovement(config);
  const actionKey = action => `${action.id}:${action.to.q},${action.to.r}`;
  const actionsByPosition = new WeakMap();
  const legalActions = position => {
    if (position.winner !== null) return [];
    if (!actionsByPosition.has(position)) {
      const actions = position.pieces.filter(p => p.team === position.turn)
        .flatMap(p => movement.reachable(p, position)
          .map(to => ({ id: p.id, to: { q: to.q, r: to.r }, type: p.type, from: { q: p.q, r: p.r } })));
      actionsByPosition.set(position, actions);
    }
    return actionsByPosition.get(position);
  };
  const simulate = (position, action) => {
    stats.nodes++;
    if (advisor && stats.nodes % 128 === 0 && performance.now() > options.deadline) { const error = new Error('Advisor search deadline'); error.name = 'AdvisorSearchTimeout'; throw error; }
    const outcome = action.pass ? pass(position, config) : movement.move(position, action.id, action.to);
    outcome.evaluationReport = outcome.deaths.length ? analyze(outcome.state, config) : outcome.report;
    return outcome;
  };
  const plans = coordinationRoutes(state, config);
  stats.strategicPlans = plans.map(({team,id,distance,next,path}) => ({team,id,distance,next,path}));
  const evaluateFor = (position, report, rules, perspective, repeated) => {
    const score = evaluate(position, report, rules, perspective, repeated);
    if (position.winner !== null || Math.abs(score) >= 1e6) return score;
    let progress = 0;
    for (const plan of plans) {
      const p = position.pieces.find(p => p.id === plan.id);
      const remaining = p && plan.remaining.get(p.q + ',' + p.r);
      const value = !p ? -240 : shieldCanRetreat(p, rules) ? Math.min(300, (PLAN === 'veteran' ? 55 : 30) * (plan.distance + 1))
        : remaining === undefined ? 0 : (PLAN === 'veteran' ? 55 : 30) * (plan.distance - remaining);
      progress += (plan.team === perspective ? 1 : -1) * value;
    }
    return score + progress;
  };
  const actions = legalActions(state);
  stats.legalMoves = actions.length;
  if (!actions.length) return finish(null, 'no-legal-moves');
  // The UI supplies the current board and up to forty consecutive earlier plies.
  // A capture by either side immediately ends this quiet stretch.
  const history = Array.isArray(options.previousStates) ? options.previousStates : [];
  // The opponent can keep changing the overall position while we shuffle support.
  // Look for three of our own quiet support moves in the consecutive history.
  const quietSupportLimit = 3;
  let supportTurns = 0;
  const experienced = PLAN === 'formation' && depth === 2 && !forgiving && !adviceDiversity;
  if (experienced) {
    let next = state;
    for (let index = history.length - 1; index >= 0 && supportTurns < quietSupportLimit; index--) {
      const previous = history[index];
      if (previous.ply === state.ply) continue;
      if (previous.ply !== next.ply - 1 || previous.pieces.length !== next.pieces.length) break;
      if (previous.turn === team) {
        const mover = previous.pieces.find(piece => piece.team === team && next.pieces.some(candidate =>
          candidate.id === piece.id && (candidate.q !== piece.q || candidate.r !== piece.r)));
        if (!mover || isCombatUnit(mover)) break;
        supportTurns++;
      }
      next = previous;
    }
  }
  const wideGame = experienced && config.hexSideExtension > 0 && config.victoryCondition === 'flag-or-combat';
  const mediumGame = experienced && config.geometry === 'hex' && config.size === 5 && config.boardPreset !== 'small'
    && !config.hexSideExtension && config.victoryCondition === 'flag-or-combat';
  // Once half of a wide deployment is gone, six quiet turns per side
  // are enough to detect another lull. Full armies still get 40 plies.
  const depleted = wideGame && Number.isInteger(options.initialOwnCount) && state.pieces.length <= options.initialOwnCount;
  const buildAttack = mediumGame && state.pieces.length > 12;
  const quietWindow = depleted || buildAttack ? 12 : 40;
  const quietStart = (training || wideGame || buildAttack) && history.find(p => p.ply === state.ply - quietWindow);
  const stalled = Boolean(quietStart && quietStart.pieces.length === state.pieces.length);
  const tempo = action => {
    if (!stalled || action.pass) return 0;
    const mover = state.pieces.find(p => p.id === action.id);
    const enemies = state.pieces.filter(p => p.team !== team);
    const targets = config.victoryCondition === 'flag-or-combat' ? enemies.filter(p => p.type === 'defenseLamp')
      : config.victoryCondition === 'combat-units' ? enemies.filter(isCombatUnit) : enemies;
    const gap = cell => Math.min(...targets.map(target => distance(cell, target, config)));
    const approach = isCombatUnit(mover) && targets.length ? gap(mover) - gap(action.to) : 0;
    // Count arrivals, so a stationary piece is free to leave its post.
    let visits = 0;
    let wasHere = false;
    for (const previous of history) {
      if (previous.ply < quietStart.ply || previous.ply > state.ply) continue;
      const here = previous.pieces.some(p => p.id === mover.id && p.q === action.to.q && p.r === action.to.r);
      if (here && !wasHere) visits++;
      wasHere = here;
    }
    return 36 * approach - 24 * visits;
  };
  const ranked = actions.map(action => {
    const outcome = simulate(state, action), key = positionKey(outcome.state), repetitions = seen.get(key) || 0;
    const previous = !action.pass && lastActions.get(action.id);
    const reverse = previous && previous.from.q === action.to.q && previous.from.r === action.to.r;
    const supportPenalty = supportTurns === quietSupportLimit && !outcome.deaths.length && !isCombatUnit(action) ? 24 : 0;
    const penalty = repetitions * 18 + (reverse ? 8 : 0) + supportPenalty;
    const repeated = !config.drawRules && repetitions >= 2;
    const immediate = evaluateFor(outcome.state, outcome.evaluationReport, config, team, repeated);
    const progress = training ? tempo(action) : 0;
    return { action, outcome, penalty, progress, immediate, bannerReturn: reverse && action.type === 'defenseLamp',
      terminal: outcome.state.winner !== null || repeated,
      rank: immediate - penalty + progress + tieNoise(seed, state.ply, action) };
  }).sort((a, b) => b.rank - a.rank);
  // A certificate checks every legal enemy reply and an actual winning
  // continuation. An incomplete bounded probe never claims a forced win.
  // Two identical unblocked veterans attack each other symmetrically. If
  // their equal damage reaches their equal fortitude, every possible capture
  // is mutual: neither side can ever win alone. Approach an actual exchange
  // rather than reject the best attainable result as though a win existed.
  const veteranPair = state.pieces.length === 2 && state.pieces[0].team !== state.pieces[1].team && state.pieces.every(p => shieldCanRetreat(p, config));
  if (veteranPair && !advisor) {
    const powers = [...analyze(state, config).values()];
    const equal = ['damage', 'range', 'fortitude'].every(k => powers[0][k] === powers[1][k]);
    if (equal && powers[0].damage > 0 && powers[0].range > 0 && powers[0].damage >= powers[0].fortitude) {
      const gap = node => node.outcome.state.pieces.length === 2 ? distance(...node.outcome.state.pieces, config) : 0;
      const exchange = ranked.find(n => n.outcome.state.winner === 'draw') || [...ranked].sort((a, b) => gap(a) - gap(b) || b.rank - a.rank)[0];
      stats.score = 0; stats.maxDepth = 1; stats.drawOnlyPosition = true;
      return finish(exchange.action, 'symmetric-veteran-draw');
    }
  }
  const direct = ranked.find(n => n.outcome.state.winner === team);
  if (direct) { stats.score = direct.immediate; return finish(direct.action); }
  stats.finishingNodes = 0; stats.finishingComplete = false;
  if (state.pieces.filter(p => p.team !== team).length === 1) {
    const startNodes = stats.nodes, probeLimit = depth === 2 ? 7000 : 14000;
    const cache = new Map(), STOP = {};
    const children = position => {
      const key = JSON.stringify(position);
      if (cache.has(key)) return cache.get(key);
      const nodes = [];
      for (const action of legalActions(position)) {
        if (stats.nodes - startNodes >= probeLimit) throw STOP;
        nodes.push({action, outcome:simulate(position, action)});
      }
      cache.set(key, nodes); return nodes;
    };
    try {
      for (const first of ranked) {
        const replies = children(first.outcome.state), certificate = [];
        let forced = replies.length > 0;
        for (const reply of replies) {
          if (reply.outcome.state.winner === team) { certificate.push({reply:reply.action, win:null}); continue; }
          if (reply.outcome.state.winner !== null) { forced = false; break; }
          const win = children(reply.outcome.state).find(n => n.outcome.state.winner === team);
          if (!win) { forced = false; break; }
          certificate.push({reply:reply.action, win:win.action});
        }
        if (forced) {
          stats.finishingNodes = stats.nodes - startNodes; stats.finishingComplete = true;
          stats.forcedWinReplies = certificate; stats.finishingDepth = 3;
          stats.maxDepth = Math.max(stats.maxDepth, 3); stats.score = WIN_SCORE - state.ply - 3;
          return finish(first.action, 'forced-win-three-ply');
        }
      }
      stats.finishingComplete = true;
    } catch (error) { if (error !== STOP) throw error; }
    stats.finishingNodes = stats.nodes - startNodes;
  }
  const checked = new Map();
  const replySafety = advisor || config.drawRules?.outcome === 'mutual-defeat' ? advisorReplySafety : oneReplySafety;
  const inspect = candidate => {
    if (!checked.has(candidate)) {
      checked.set(candidate, replySafety(candidate.outcome.state, team, legalActions, simulate));
    }
    return checked.get(candidate);
  };
  let eligible = ranked;
  let preparedCaptures, closing = false;
  const banner = PLAN === 'formation' && !adviceDiversity && config.victoryCondition === 'flag-or-combat'
    && state.pieces.find(p => p.team === team && p.type === 'defenseLamp');
  const previous = banner && history.findLast(p => p.ply === state.ply - 1 && p.turn !== team);
  const recentLoss = Boolean(previous && previous.pieces.some(p => p.team === team && !state.pieces.some(q => q.id === p.id)));
  let threatened = false, bannerExposed = false;
  const prepared = new Map();
  if (training || banner) {
    // Let the enemy move first on the current board. Actual combat resolves
    // blockers, simultaneous attacks, auras and non-lethal pressure on the flag.
    const original = { ...state, turn: 1 - team };
    for (const attack of legalActions(original)) {
      const outcome = simulate(original, attack);
      if (outcome.state.winner === 1 - team) threatened = true;
      if (banner && outcome.report.get(banner.id).incoming > 0) bannerExposed = true;
      if (!training && (threatened || bannerExposed)) break;
      if (training && !attack.pass && outcome.deaths.length === 1 && outcome.deaths[0].team === team) {
        prepared.set(actionKey(attack), outcome.deaths[0].id);
      }
    }
  }
  if (training) {
    const count = side => state.pieces.filter(p => p.team === side).length;
    const figureLead = count(team) - count(1 - team);
    preparedCaptures = {
      matches: (action, victim) => prepared.get(actionKey(action)) === victim.id,
      targets: new Set(prepared.values()).size
    };
    closing = [0, 1].every(side => ['archer', 'shield', 'rider', 'heavy'].every(type =>
      state.pieces.filter(p => p.team === side && p.type === type).length < 2));
    const hasPreparedCapture = preparedCaptures.targets > 0;
    stats.trainingRules = {
      stalled, figureLead, preparedTargets: preparedCaptures.targets, threatened, closing,
      preserveThreat: figureLead >= -1 && hasPreparedCapture,
      protectPieces: figureLead <= -2 && hasPreparedCapture
    };

    const takes = candidate => candidate.outcome.deaths.filter(piece => piece.team !== team).length;
    if (closing) {
      const limited = eligible.filter(candidate => takes(candidate) <= 1);
      if (limited.length < eligible.length) {
        const safeSingle = limited.some(candidate => inspect(candidate).safe);
        const safeMultiple = !safeSingle && eligible.some(candidate => takes(candidate) > 1 && inspect(candidate).safe);
        if (safeSingle || (!safeMultiple && limited.length)) eligible = limited;
        stats.trainingRules.multipleCaptureNeeded = safeMultiple;
      }
    }

    if (threatened) {
      const quietDefense = eligible.filter(candidate => takes(candidate) === 0 && inspect(candidate).safe);
      if (quietDefense.length) eligible = quietDefense;
      stats.trainingRules.quietDefense = quietDefense.length > 0;
    }

    if (stats.trainingRules.protectPieces) {
      const keepsPieces = outcome => !outcome.deaths.some(piece => piece.team === team);
      const defended = eligible.filter(({ outcome }) => outcome.state.winner === null && keepsPieces(outcome)
        && legalActions(outcome.state).every(action => {
          const reply = simulate(outcome.state, action);
          return keepsPieces(reply) && reply.state.winner !== 1 - team && (reply.state.winner !== 'draw' || reply.state.drawReason && !reply.state.mutualDefeat);
        }));
      if (defended.length) eligible = defended;
    }
  }
  const danger = banner && (bannerExposed || threatened || recentLoss);
  if ((wideGame || buildAttack) && stalled && banner && !danger) {
    const coverage = buildAttack && attackCoverage(state, analyze(state, config), team);
    for (const candidate of eligible) {
      const { action, outcome } = candidate;
      if (buildAttack && (outcome.deaths.length || candidate.terminal)) continue;
      // A second target or another fighter matters more than a one-cell approach.
      const extra = buildAttack ? attackCoverage(state, outcome.report, team) - coverage : 0;
      candidate.progress = buildAttack
        ? tempo(action) / 4 + 16 * Math.max(0, Math.min(2, extra))
        : tempo(action);
      candidate.rank += candidate.progress;
    }
    eligible.sort((a, b) => b.rank - a.rank);
    stats.stalled = true;
  }
  const fewFighters = state.pieces.filter(p => p.team === team && isCombatUnit(p)).length <= 2;
  const firstDevelopment = mediumGame && banner && !danger && !fewFighters && state.ply === 0 && state.pieces.length > 18;
  const beam = eligible.slice(0, rootBeam);
  if (firstDevelopment) {
    // A shield needs the drum to keep moving, heavy cavalry needs cover for its charge.
    const flag = state.pieces.find(p => p.team !== team && p.type === 'defenseLamp');
    for (const candidate of eligible) {
      const { action, outcome } = candidate;
      if (!flag || (action.type !== 'shield' && action.type !== 'heavy') || candidate.terminal || outcome.deaths.length) continue;
      const unit = outcome.report.get(action.id);
      if (!unit.defenseBonus || (action.type === 'shield' && unit.move <= config.stats.shield.move)) continue;
      const advance = distance(action.from, flag, config) - distance(action.to, flag, config);
      if (advance <= 0) continue;
      candidate.progress = 10 * Math.min(2, advance);
      if (!beam.includes(candidate)) beam.push(candidate);
    }
  }
  // Every unit retains its best candidate. Ordinary shields also retain one
  // forward move, avoiding accidental exclusion of slow promotion plans.
  for (const piece of state.pieces.filter(p => p.team === team)) {
    if (!beam.some(n => n.action.id === piece.id)) {
      const candidate = eligible.find(n => n.action.id === piece.id);
      if (candidate) beam.push(candidate);
    }
    // Include full advances from either flank before scoring the opening.
    if (firstDevelopment && isCavalry(piece)) {
      for (const n of eligible) {
        if (n.action.id !== piece.id || beam.includes(n)) continue;
        if ((n.action.to.r - piece.r) * (team === 0 ? 1 : -1) >= config.stats[piece.type].move) beam.push(n);
      }
    }
    if ((piece.type === 'shield' && !shieldCanRetreat(piece, config)) || piece.type === 'archer') {
      const forward = eligible.find(n => n.action.id === piece.id && (n.action.to.r - piece.r) * (piece.team === 0 ? 1 : -1) > 0);
      if (forward && !beam.includes(forward)) beam.push(forward);
    }
  }
  for (const plan of plans.filter(p => p.team === team)) {
    const candidate = eligible.find(n => n.action.id === plan.id && n.action.to.q === plan.next?.q && n.action.to.r === plan.next?.r);
    if (candidate && !beam.includes(candidate)) beam.push(candidate);
  }
  if (danger) {
    // Append, never displace a unit's ordinary move or waive its penalties.
    const originalWidth = beam.length;
    const back = eligible.find(n => n.bannerReturn);
    const addReturn = Boolean(back && !beam.includes(back) && inspect(back).safe);
    if (addReturn) beam.push(back);
    const extra = eligible.filter(n => !n.bannerReturn && !beam.includes(n)).slice(0, 4);
    beam.push(...extra);
    stats.expansion = { recentLoss, bannerExposed, originalWidth, addReturn, extra: extra.length };
  }
  // Only vary quiet openings with intact armies. Never randomize an ending
  // loaded as a custom setup or a response to a concrete threat.
  const varyOpening = banner && !danger && !fewFighters && state.ply < 6 && state.pieces.length > 18
    && (state.ply === 0 || history.some(p => p.ply === 0 && p.pieces.length === state.pieces.length));
  const probeTraps = banner && !training && (danger || fewFighters);
  const checkExchanges = experienced && banner && searchDepth === 2;
  if (mediumGame && varyOpening && state.ply === 2) {
    const start = history.find(p => p.ply === 0);
    const opener = state.pieces.find(p => p.team === team
      && start.pieces.some(old => old.id === p.id && (old.q !== p.q || old.r !== p.r)));
    // A countercharge can remove their mobile reserve instead of trading for the first shield.
    if (opener?.type === 'heavy') {
      for (const candidate of eligible) {
        const { action, outcome, terminal } = candidate;
        if (terminal || action.id !== opener.id || outcome.deaths.length !== 2) continue;
        if (!outcome.deaths.some(p => p.id === opener.id)
          || !outcome.deaths.some(p => p.team !== team && p.type === 'heavy')) continue;
        candidate.progress = 10 * PIECE_VALUES.heavy;
        if (!beam.includes(candidate)) beam.push(candidate);
      }
    }
  }
  stats.rootCandidates = beam.length;
  const material = outcome => outcome.deaths.reduce((v, p) => v + (p.team === team ? -1 : 1) * PIECE_VALUES[p.type], 0);
  const context = {
    team,
    visit: remaining => { stats.visits++; stats.maxDepth = Math.max(stats.maxDepth, searchDepth - remaining); },
    children: node => {
      const position = node.outcome.state, maximizing = position.turn === team;
      const exchange = checkExchanges && node.root;
      const gain = exchange ? material(node.outcome) : 0;
      const children = legalActions(position).map(action => {
        const outcome = node.replies?.get(actionKey(action)) ?? simulate(position, action);
        // Count simultaneous losses on both plies, before pruning replies.
        if (exchange && outcome.state.winner === null && (gain < 0 || outcome.deaths.length)) {
          const balance = gain + material(outcome);
          if (balance < (node.root.exchange?.balance ?? 0)) node.root.exchange = { action, outcome, balance };
        }
        const key = positionKey(outcome.state);
        const pathKeys = [...node.pathKeys, key];
        const repeated = !config.drawRules && (seen.get(key) || 0) + pathKeys.filter(k => k === key).length >= 3;
        return { action, outcome, pathKeys, terminal: outcome.state.winner !== null || repeated,
          immediate: evaluateFor(outcome.state, outcome.evaluationReport, config, team, repeated) };
      }).sort((a, b) => maximizing ? b.immediate - a.immediate : a.immediate - b.immediate).slice(0, replyBeam);
      if (probeTraps && node.root) node.root.responses = children.slice(0, 3);
      return children;
    }
  };
  const shortlistScores = new Map(), maxGap = firstDevelopment ? 32 : 8;
  const searchRoots = candidates => {
    let best = null, bestScore = -Infinity;
    for (const candidate of candidates) {
      const node = { ...candidate, root: candidate, pathKeys: [positionKey(candidate.outcome.state)] };
      const bonus = adviceDiversity ? 0 : candidate.progress + candidate.immediate * .00001 + tieNoise(seed, state.ply, candidate.action);
      const threshold = adviceDiversity && !advisor ? -Infinity : bestScore - (advisor || varyOpening ? maxGap : 0);
      const searched = alphaBeta(node, searchDepth - 1, threshold + candidate.penalty - bonus, Infinity, context) - candidate.penalty + bonus;
      // The reply search can reveal an exposed unit. Never pay an attack bonus for that move.
      const score = buildAttack && candidate.exchange ? searched - Math.max(0, candidate.progress) : searched;
      if (probeTraps) candidate.orderScore = score;
      if (options.showcaseCandidates) showcaseCandidates.push({ action: candidate.action, score });
      if ((adviceDiversity || varyOpening) && score > threshold) shortlistScores.set(candidate, score);
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    return { best, bestScore };
  };
  let { best, bestScore } = searchRoots(beam);
  if (PLAN === 'formation') {
    // Beam search ranks tactics, but it cannot certify that an omitted enemy
    // reply does not win immediately. Check the chosen move natively, then
    // rescue every safe root regardless of its static rank when necessary.
    const startNodes = stats.nodes;
    const selected = inspect(best);
    stats.defense = { checked: checked.size, fallback: !selected.safe, selectedBefore: selected.status, candidates: 0, oldBeamCandidates: beam.length, addedBeyondOldBeam: [], selectedOutsideOldBeam: !beam.includes(best), status: selected.status };
    if (!selected.safe) {
      const safe = eligible.filter(candidate => inspect(candidate).safe);
      stats.defense.checked = checked.size;
      stats.defense.candidates = safe.length;
      stats.defense.addedBeyondOldBeam = safe.filter(candidate => !beam.includes(candidate)).map(candidate => ({ action: candidate.action.pass ? {pass:true} : {id:candidate.action.id,to:candidate.action.to}, rank:ranked.indexOf(candidate)+1, status:inspect(candidate).status }));
      if (safe.length) {
        // All certified alternatives enter deep search. Do not prune them by
        // root rank or a node budget, and do not retain a losing incumbent.
        stats.rootCandidates = new Set([...beam, ...safe]).size;
        ({ best, bestScore } = searchRoots(safe));
        stats.defense.status = inspect(best).status;
        stats.defense.selectedSafeRank = ranked.indexOf(best) + 1;
        stats.defense.selectedOutsideOldBeam = !beam.includes(best);
      } else {
        // Exhaustion proves only that every root allows a terminal enemy win
        // within one reply; it says nothing about deeper minimax play.
        stats.defense.status = 'no-safe-root';
      }
    }
    // A trade or a quiet move can expose a more valuable piece. Test
    // omitted moves against the refutation before a full two-ply search.
    if (best.exchange && selected.safe) {
      const { action: counter, balance } = best.exchange;
      const alternatives = [];
      const atRisk = new Set(best.exchange.outcome.deaths.filter(p => p.team === team).map(p => p.id));
      const captured = new Set(best.outcome.deaths.filter(p => p.team !== team).map(p => p.id));
      const priority = c => Number(atRisk.has(c.action.id)) + Number(c.outcome.deaths.some(p => captured.has(p.id)));
      const omitted = eligible.filter(c => !c.terminal && !beam.includes(c)).sort((a, b) => priority(b) - priority(a));
      for (const candidate of omitted) {
        const position = candidate.outcome.state;
        if (legalActions(position).some(a => a.id === counter.id && a.to.q === counter.to.q && a.to.r === counter.to.r)) {
          const reply = simulate(position, counter);
          if (reply.state.winner !== team && (reply.state.winner !== null
            || material(candidate.outcome) + material(reply) <= balance)) continue;
        }
        alternatives.push(candidate);
        // In openings and after lulls the quiet defense can be outside the first eight.
        if (alternatives.length === rootBeam && !(buildAttack && (stats.stalled || varyOpening) && !best.outcome.deaths.length)) break;
      }
      stats.exchange = { balance, alternatives: alternatives.length, replaced: false };
      if (alternatives.length) {
        stats.rootCandidates += alternatives.length;
        const other = searchRoots(alternatives);
        if (other.bestScore > bestScore && (other.best.exchange?.balance ?? 0) > balance && inspect(other.best).safe) {
          best = other.best;
          bestScore = other.bestScore;
          stats.exchange.replaced = true;
          stats.exchange.after = best.exchange?.balance ?? 0;
          stats.defense.status = inspect(best).status;
          stats.defense.selectedSafeRank = ranked.indexOf(best) + 1;
          stats.defense.selectedOutsideOldBeam = true;
        }
      }
    }
    if (probeTraps && !best.terminal && stats.defense.status !== 'no-safe-root') {
      // Extend the strongest enemy replies by a full defense and counterattack.
      // One refutation is enough, but it must defeat EVERY legal defense.
      // An unfinished probe cannot reject a move or approve a replacement.
      const start = stats.nodes, limit = start + 6000;
      const probe = stats.trapProbe = { refuted: null, replaced: false, limited: false };
      const survives = (candidate, refutation) => {
        const responses = [...(candidate.responses || [])];
        if (refutation && !responses.some(r => actionKey(r.action) === actionKey(refutation))) {
          const position = candidate.outcome.state;
          const action = legalActions(position).find(a => actionKey(a) === actionKey(refutation));
          if (action) responses.unshift({ action, outcome: simulate(position, action) });
        }
        for (const { action, outcome } of responses) {
          if (outcome.state.winner !== null) continue;
          let escape = false;
          for (const defense of legalActions(outcome.state)) {
            if (stats.nodes >= limit) { probe.limited = true; return false; }
            const next = simulate(outcome.state, defense).state;
            if (replySafety(next, team, legalActions, simulate).safe) { escape = true; break; }
          }
          if (!escape) {
            if (!refutation) probe.refuted = publicAction(action);
            return false;
          }
        }
        return true;
      };
      if (!survives(best) && probe.refuted) {
        probe.rejected = publicAction(best.action);
        // Cutoff scores only order alternatives. Re-score the replacement
        // with a fresh window before publishing its evaluation.
        const alternatives = eligible.filter(c => c !== best && c.orderScore !== undefined)
          .sort((a, b) => b.orderScore - a.orderScore);
        for (const candidate of alternatives) {
          if (stats.nodes >= limit) { probe.limited = true; break; }
          if (!inspect(candidate).safe || !survives(candidate, probe.refuted)) continue;
          ({ best, bestScore } = searchRoots([candidate]));
          probe.replaced = true;
          stats.defense.status = inspect(best).status;
          stats.defense.selectedSafeRank = ranked.indexOf(best) + 1;
          stats.defense.selectedOutsideOldBeam = !beam.includes(best);
          break;
        }
      }
      probe.nodes = stats.nodes - start;
      stats.defense.checked = checked.size;
    }
    if (adviceDiversity || varyOpening && !stats.exchange?.replaced && !best.terminal && !best.outcome.deaths.length) {
      // Beyond the usual four, allow one safe start per missing combat type and the commander.
      // Even at the wider first-move margin, losing an archer (300) is out of range.
      // Only exact full-window root scores can enter this comparison.
      const pool = [];
      if (Math.abs(bestScore) < 1e6 && stats.defense.status !== 'no-safe-root') {
        for (const [candidate, score] of [...shortlistScores].sort((a, b) => b[1] - a[1])) {
          if (score > bestScore + 1e-8 || bestScore - score > maxGap) continue;
          if (varyOpening && (candidate.terminal || candidate.outcome.deaths.length)) continue;
          if (firstDevelopment && candidate.exchange) continue;
          if (pool.length >= 4) {
            const type = candidate.action.type;
            if (!(isCombatUnit(candidate.action) || type === 'scoutLamp') || pool.some(item => item.candidate.action.type === type)) continue;
          }
          if (!inspect(candidate).safe) continue;
          pool.push({ candidate, score });
          if (pool.length === (firstDevelopment ? 8 : 4)) break;
        }
      }
      if (!pool.length) pool.push({ candidate: best, score: bestScore });
      let random = ((choiceSeed + (varyOpening ? Math.imul(state.ply, 0x9e3779b9) : 0)) >>> 0) + 0x9e3779b9;
      random = Math.imul(random ^ random >>> 16, 0x21f0aaad);
      random = Math.imul(random ^ random >>> 15, 0x735a2d97);
      random = (random ^ random >>> 15) >>> 0;
      // Prefer developing fighters without excluding a retreat or support move.
      // All choices already passed the same safety and score checks.
      const target = varyOpening && !training && depth === 2 && pool.length > 1
        && state.pieces.find(p => p.team !== team && p.type === 'defenseLamp');
      const advancedArcher = target && mediumGame && previous && state.pieces.find(p => p.type === 'archer' && p.team !== team
        && previous.pieces.some(old => old.id === p.id && (p.r - old.r) * (p.team === 0 ? 1 : -1) > 0));
      let total = 0;
      for (const item of pool) {
        const { action } = item.candidate;
        const advance = target && isCombatUnit(action)
          ? distance(action.from, target, config) - distance(action.to, target, config) : 0;
        // Reward a commander only if its aura opens a new shot on the advancing archer.
        const { outcome, exchange } = item.candidate;
        const newShot = advancedArcher && action.type === 'scoutLamp' && !exchange
          && outcome.report.get(advancedArcher.id).attackers.some(hit => {
            if (hit.type !== 'archer' || !outcome.report.get(hit.id).sources.includes(action.id)) return false;
            const shooter = state.pieces.find(p => p.id === hit.id);
            return distance(shooter, advancedArcher, config) > effective(shooter, state, config).range;
          });
        const weight = firstDevelopment ? Number(advance > 0) : Math.max(0, advance);
        total += 1 + weight + (newShot ? 4 : 0);
        item.until = total;
      }
      const draw = random / 4294967296 * total;
      const selected = pool.find(item => draw < item.until);
      stats[varyOpening ? 'openingDiversity' : 'adviceDiversity'] = { candidates: pool.length, maxGap, bestScore,
        selectedScore: selected.score, gap: bestScore - selected.score,
        options: pool.map(item => ({ action: item.candidate.action.pass ? { pass: true } : { id: item.candidate.action.id, to: item.candidate.action.to }, score: item.score })) };
      best = selected.candidate; bestScore = selected.score;
      stats.defense.status = stats.defense.status === 'no-safe-root' ? 'no-safe-root' : inspect(best).status;
      stats.defense.selectedSafeRank = ranked.indexOf(best) + 1;
      stats.defense.selectedOutsideOldBeam = !beam.includes(best);
      stats.defense.checked = checked.size;
    }
    if (forgiving && Math.abs(bestScore) < 1e6 && stats.defense.status !== 'no-safe-root') {
      // Keep tactical knowledge, but allow the first two contested exchanges
      // without insisting on perfect preservation of every unit.
      const captured = best.outcome.deaths.filter(piece => piece.team !== team);
      const info = stats.forgiveness;
      const ownCount = state.pieces.filter(piece => piece.team === team).length;
      const knownCounts = (Array.isArray(options.previousStates) ? options.previousStates : [])
        .filter(previous => previous.ply <= state.ply)
        .map(previous => previous.pieces.filter(piece => piece.team === team).length);
      const initialCount = Math.max(ownCount, ...knownCounts,
        Number.isInteger(options.initialOwnCount) && options.initialOwnCount >= ownCount ? options.initialOwnCount : ownCount);
      const lost = initialCount - ownCount;
      const opening = { lost, remaining: Math.max(0, 2 - lost) };
      info.opening = { ...opening, accepted: false };
      const value = pieces => pieces.reduce((sum, piece) => sum + 100 * PIECE_VALUES[piece.type], 0);
      const material = side => state.pieces.filter(piece => piece.team === side)
        .reduce((sum, piece) => sum + 100 * PIECE_VALUES[piece.type]
          + (shieldCanRetreat(piece, config) ? 15 : 0)
          + (archerHasEdgeBonus(piece, config) ? 100 : 0), 0);
      info.materialLead = material(team) - material(1 - team);
      const { figureLead } = stats.trainingRules;
      info.figureDeficit = Math.max(0, -figureLead);
      info.mode = figureLead < 0 ? 'recover' : figureLead > 0 ? 'ease' : 'balanced';
      const recent = Array.isArray(options.previousStates) ? options.previousStates : [];
      info.recentOpponentLoss = recent.some(previous => previous.ply < state.ply
        && state.ply - previous.ply <= 4 && previous.pieces.some(piece => piece.team !== team
          && !state.pieces.some(current => current.id === piece.id)));
      const pressure = candidate => armyPressure(candidate.outcome.state, candidate.outcome.evaluationReport, team);
      info.pressureBefore = pressure(best);
      info.considered = true;
      const evaluateReply = reply => {
        if (reply.state.winner === 1 - team) return WIN_SCORE;
        if (reply.state.winner !== null) return -Infinity;
        if (reply.state.pieces.some(piece => piece.team !== team && reply.evaluationReport.get(piece.id).dead)) return -Infinity;
        return evaluateFor(reply.state, reply.evaluationReport, config, 1 - team, false);
      };
      const teachingChecks = new Map();
      const assess = (candidate, replies) => {
        if (teachingChecks.has(candidate)) return teachingChecks.get(candidate);
        const simulateReply = !replies ? simulate : (position, action) => {
          const reply = simulate(position, action);
          if (position === candidate.outcome.state) replies.set(actionKey(action), reply);
          return reply;
        };
        const result = oneReplyRestraint(candidate.outcome, team, legalActions, simulateReply, value, {
          remaining: opening.remaining,
          earnedCapture: (action, victim) => candidate.action.id !== victim.id && preparedCaptures.matches(action, victim),
          evaluateReply
        });
        info.replies += result.replies;
        teachingChecks.set(candidate, result);
        return result;
      };
      const before = assess(best);
      info.goodRepliesBefore = before.goodReplies ?? 0;
      info.lossBefore = { immediate: before.immediateLoss, unavoidable: before.unavoidableLoss, savingReplies: before.savingReplies };
      const replyChoices = assessment => Math.min(3, assessment.goodReplies ?? 0);
      const excess = assessment => Math.max(0, assessment.unavoidableLoss - info.figureDeficit);
      const acceptable = assessment => assessment.safe
        || (!stats.trainingRules.protectPieces && assessment.contestedSafe === true);
      const leaveThreat = stats.trainingRules.preserveThreat;
      const keepsThreat = assessment => leaveThreat && acceptable(assessment) && assessment.earned?.length > 0;
      const recovering = info.figureDeficit > 0 && captured.length > 0 && before.safe;
      const seekAlternative = (leaveThreat && !keepsThreat(before)) || captured.length > 0
        || info.pressureBefore > 8 || before.unavoidableLoss > 0 || !before.safe || replyChoices(before) < 3;
      if (!recovering && seekAlternative) {
        info.maxGap = Math.min(600, before.unavoidableValue)
          + Math.min(180, 80 + Math.max(0, info.materialLead) / 10 + (info.recentOpponentLoss ? 40 : 0));
        info.bestScore = bestScore;
        const pool = eligible.filter(candidate => candidate !== best && !candidate.terminal
          && !candidate.action.pass && candidate.penalty === 0
          && !candidate.outcome.deaths.some(piece => piece.team === team));
        // No alternative can lower the loss below zero or improve a full
        // reply count. In that case, only lower pressure can justify a switch.
        const pressureRequired = wideTraining && !leaveThreat && before.safe && excess(before) === 0 && replyChoices(before) === 3;
        // The best ordinary move has already passed the tactical checks. Only
        // limit the optional search for a gentler alternative with a large army.
        const alternativeNodeLimit = wideTraining && state.pieces.length > 26 ? stats.nodes + WIDE_TRAINING_ALTERNATIVE_NODES : Infinity;
        let alternative = null, alternativeScore = -Infinity, alternativePressure = Infinity, alternativeLoss = Infinity, alternativeChoices = -1;
        let alternativeKeepsThreat = false;
        for (const candidate of pool) {
          if (stats.nodes >= alternativeNodeLimit) { info.alternativeSearchLimited = true; break; }
          info.candidates++;
          let candidatePressure = pressureRequired ? pressure(candidate) : null;
          if (candidatePressure !== null && candidatePressure >= info.pressureBefore - 4) continue;
          // Keep only this candidate's replies. The following search can reuse
          // these outcomes without retaining reports for the whole game tree.
          const replies = wideTraining ? new Map() : null;
          const assessment = assess(candidate, replies);
          const choices = replyChoices(assessment);
          const loss = excess(assessment);
          if (!acceptable(assessment) || !assessment.replies || choices < replyChoices(before) || loss > excess(before)) continue;
          const preserves = keepsThreat(assessment);
          if (keepsThreat(before) && !preserves) continue;
          if (stalled && !preserves && (candidate.progress < best.progress || (captured.length && !assessment.immediateLoss))) continue;
          if (closing && captured.length === 1 && !preserves && assessment.immediateLoss === 0) continue;
          candidatePressure ??= pressure(candidate);
          if (!preserves && before.safe && loss === excess(before) && choices === replyChoices(before)
            && candidatePressure >= info.pressureBefore - 4) continue;
          const node = { ...candidate, pathKeys: [positionKey(candidate.outcome.state)], replies };
          // Full-window search: a cutoff bound cannot measure how much worse
          // an alternative is than the ordinary move.
          const bonus = candidate.progress + candidate.immediate * .00001 + tieNoise(seed, state.ply, candidate.action);
          const score = alphaBeta(node, searchDepth - 1, -Infinity, Infinity, context) - candidate.penalty + bonus;
          const maxGap = info.maxGap + (assessment.safe ? 0 : Math.max(300, assessment.earnedValue));
          if (Math.abs(score) >= 1e6 || bestScore - score > maxGap) continue;
          const preference = [Number(preserves) - Number(alternativeKeepsThreat), alternativeLoss - loss,
            choices - alternativeChoices, alternativePressure - candidatePressure, score - alternativeScore]
            .find(difference => difference !== 0);
          if (preference > 0) {
            alternative = candidate; alternativeScore = score; alternativePressure = candidatePressure;
            alternativeLoss = loss; alternativeChoices = choices;
            alternativeKeepsThreat = preserves;
          }
        }
        if (alternative) {
          info.applied = true; info.skippedCaptures = captured.map(piece => piece.id);
          info.pressureAfter = alternativePressure;
          const after = assess(alternative);
          info.opening.accepted = opening.remaining > 0 && !after.safe && after.contestedSafe === true;
          if (info.opening.accepted) info.opening.atRisk = after.atRisk;
          if (!after.safe) info.maxGap += Math.max(300, after.earnedValue);
          info.earnedCaptures = after.earned;
          info.goodRepliesAfter = after.goodReplies;
          info.lossAfter = { immediate: after.immediateLoss, unavoidable: after.unavoidableLoss, savingReplies: after.savingReplies };
          checked.set(alternative, { safe: true, status: 'safe-one-reply', replies: after.replies });
          info.selectedScore = alternativeScore; info.gap = bestScore - alternativeScore;
          best = alternative; bestScore = alternativeScore;
          stats.defense.status = inspect(best).status;
          stats.defense.selectedSafeRank = ranked.indexOf(best) + 1;
          stats.defense.selectedOutsideOldBeam = !beam.includes(best);
        }
        stats.defense.checked = checked.size;
      }
    }
    stats.defense.checked = checked.size;
    stats.defense.nodes = stats.nodes - startNodes;
    stats.defense.replies = [...checked.values()].reduce((sum, result) => sum + result.replies, 0);
  }
  stats.score = bestScore;
  return finish(best.action.pass ? { pass: true } : { id: best.action.id, to: best.action.to });
}

// Red is positive, independent of the side to move. Material uses 100 per
// value unit internally, so division by the archer's value gives 100 per archer.
function positionAdvantage(state, config, report) {
  if (state.winner !== null) return null;
  const score = evaluate(state, report, config, 1, false);
  const points = Math.round(Math.abs(score) / PIECE_VALUES.archer);
  return points && score < 0 ? -points : points;
}

return {chooseBotAction,botPositionKey,positionAdvantage};
}
