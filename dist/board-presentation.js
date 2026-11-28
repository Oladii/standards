import { cells, attacks, distance, effective, shieldCanRetreat, archerHasEdgeBonus, key } from './engine.js';
import { renderTokenBody, renderTokenBadges, renderDeathSkull, tokenBadgeBounds } from './token-presentation.js';

export const ATTACK_TEAM_COLORS = ['#4c9fc9', '#ab3300'];
export function damageArrowMarkers(prefix = 'damage-arrow') {
  return ATTACK_TEAM_COLORS.map((color, index) => `<marker id="${prefix}-${['north', 'south'][index]}" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="${color}"/></marker>`).join('');
}
export const hexGridPoint = cell => ({ x: Math.sqrt(3) * 33 * (cell.q + cell.r / 2), y: 49.5 * cell.r });
export const hexGridPolygon = point => Array.from({ length: 6 }, (_, i) => {
  const angle = (60 * i - 30) * Math.PI / 180;
  return `${point.x + 32 * Math.cos(angle)},${point.y + 32 * Math.sin(angle)}`;
}).join(' ');

export function boardMaterialPaths(points, geometry) {
  const hex = geometry === 'hex';
  const unitX = hex ? Math.sqrt(3) * 16.5 : 29.5;
  const unitY = hex ? 16.5 : 29.5;
  const corners = hex ? [[1, -1], [1, 1], [0, 2], [-1, 1], [-1, -1], [0, -2]]
    : [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  const boundary = new Map();
  const seams = [];
  const tilePolygons = [];
  const svgPoint = vertex => {
    const [x, y] = vertex.split(',').map(Number);
    return `${(x * unitX).toFixed(3)},${(y * unitY).toFixed(3)}`;
  };

  // Tile highlights and the engraved lines share identical vertices.
  for (const point of points) {
    const x = Math.round(point.x / unitX), y = Math.round(point.y / unitY);
    const cellCorners = corners.map(([dx, dy]) => `${x + dx},${y + dy}`);
    tilePolygons.push(cellCorners.map(svgPoint).join(' '));
    for (let i = 0; i < cellCorners.length; i++) {
      const from = cellCorners[i], to = cellCorners[(i + 1) % cellCorners.length];
      if (boundary.delete(`${to}/${from}`)) seams.push(`M${svgPoint(from)}L${svgPoint(to)}`);
      else boundary.set(`${from}/${to}`, [from, to]);
    }
  }

  const nextVertex = new Map(boundary.values());
  const start = nextVertex.keys().next().value;
  if (start === undefined) return { outline: '', grid: '', tilePolygons };
  const outline = [];
  let vertex = start;
  do {
    outline.push(svgPoint(vertex));
    vertex = nextVertex.get(vertex);
  } while (vertex !== start);
  return { outline: `M${outline.join('L')}Z`, grid: seams.join(''), tilePolygons };
}

const BOARD_IVORY_GRAIN = './board-ivory.webp';

export function boardMaterialMarkup({ outline, grid }) {
  return `<g class="board-material" aria-hidden="true" pointer-events="none">
    <defs>
      <path id="board-material-outline" d="${outline}"/>
      <linearGradient id="board-ivory" x1="0%" y1="0%" x2="92%" y2="100%">
        <stop stop-color="#faf6eb"/><stop offset=".48" stop-color="#f6efdf"/>
        <stop offset=".83" stop-color="#f8f2e5"/><stop offset="1" stop-color="#f9f3e6"/>
      </linearGradient>
      <pattern id="board-ivory-grain" width="180" height="180" patternUnits="userSpaceOnUse" patternTransform="rotate(-16)">
        <image href="${BOARD_IVORY_GRAIN}" width="180" height="180"/>
      </pattern>
      <linearGradient id="board-metal" x1="9%" y1="0%" x2="81%" y2="100%">
        <stop stop-color="#c4c4c4"/><stop offset=".27" stop-color="#d3d3d3"/>
        <stop offset=".56" stop-color="#bbbbbb"/><stop offset=".76" stop-color="#c8c8c8"/>
        <stop offset="1" stop-color="#a8a8a8"/>
      </linearGradient>
    </defs>
    <use href="#board-material-outline" fill="url(#board-ivory)"/>
    <use href="#board-material-outline" fill="url(#board-ivory-grain)" stroke="url(#board-metal)" stroke-width="1.4"/>
    <path d="${grid}" fill="none" stroke="#b9ac94" stroke-opacity=".67" stroke-width="1"/>
  </g>`;
}

export const AURA_COLORS = { attack: '#c96060', defense: '#5d89bd', combined: '#9770be', move: '#70935e', horn: '#9770be' };
export function auraKind(source, config) {
  if (source.type === 'horn') return 'horn';
  if (source.type === 'attackLamp' && config.drumShieldMoveBonus > 0 && !config.stats.attackLamp.damageBonus && !config.stats.attackLamp.rangeBonus) return 'move';
  return shieldCanRetreat(source, config) ? 'combined' : ['shield', 'defenseLamp'].includes(source.type) ? 'defense' : 'attack';
}
export function unitAppearance(piece, config, icons, displayTeam = piece.team, flipped = false) {
  const facingTeam = flipped ? 1 - displayTeam : displayTeam;
  const veteran = config ? shieldCanRetreat(piece, config) || archerHasEdgeBonus(piece, config) : piece.type === 'shield' && piece.reachedFarEdge === true || piece.type === 'archer' && piece.archerReachedFarEdge === true;
  const glyph = icons[piece.type];
  return { veteran, facingTeam, type:piece.type, icon: piece.type === 'archer' ? `<g transform="rotate(${facingTeam === 0 ? 90 : -90} 12 12)">${glyph || ''}</g>` : glyph };
}

// Both weapon glyphs point up and right before rotation, at -45 degrees.
export function attackMarkerRotation(from, to) {
  return Math.atan2(to.y - from.y, to.x - from.x) * 180 / Math.PI + 45;
}

// The ring passes a little beyond the centre of the outermost covered cell.
export function auraCircleMarkup(source, position, config, point, spacing) {
  if (!source) return '';
  const radius = effective(source, position, config).aura;
  if (radius <= 0) return '';
  const { x, y } = point(source);
  const diagonal = config.geometry === 'square' && config.experiments.squareDiagonals ? Math.SQRT2 : 1;
  const extent = radius * spacing * diagonal + spacing * .1;
  const color = AURA_COLORS[auraKind(source, config)];
  return `<g class="aura-circles" data-aura-kind="${auraKind(source, config)}" data-aura-origin="${source.q},${source.r}" data-aura-radius="${radius}" aria-hidden="true"><circle class="aura-ring" cx="${x}" cy="${y}" r="${extent}" stroke="${color}" fill="${color}"/></g>`;
}

export const skullShape = () => '<path class="skull-head" d="M8 1.5c-3.4 0-5.5 2.4-5.5 5.3 0 2 1.2 3.4 2.5 3.9V14h6v-3.3c1.3-.5 2.5-1.9 2.5-3.9C13.5 3.9 11.4 1.5 8 1.5Z"/><circle class="skull-eye" cx="5.5" cy="6.8" r="1.4"/><circle class="skull-eye" cx="10.5" cy="6.8" r="1.4"/><path class="skull-nose" d="m8 8.6-1.2 1.8h2.4Z"/><path class="skull-teeth" d="M7 11.5V14m2-2.5V14"/>';

export function renderDeathEffects(deaths, point, polygonPoints, icons, config = null, displayTeamOf = piece => piece.team, flipped = false) {
  return deaths.map(piece => {
    const { x, y } = point(piece);
    const displayTeam = displayTeamOf(piece), appearance = unitAppearance(piece, config, icons, displayTeam, flipped);
    return `<g transform="translate(${x},${y})"><polygon class="death-glow" points="${polygonPoints}"/><circle class="death-pulse" r="25"/><g class="death-ghost${appearance.veteran ? ' veteran' : ''} ${displayTeam === 0 ? 'north' : 'south'}"><g class="death-token">${renderTokenBody(appearance, displayTeam)}</g><g class="death-skull">${renderDeathSkull()}</g></g></g>`;
  }).join('');
}

export function renderMovingToken(piece, frame, icons, id = 'moving-token', config = null, displayTeam = piece.team, info = null, flipped = false, restoring = false) {
  const appearance = unitAppearance(piece, config, icons, displayTeam, flipped);
  const body = renderTokenBody(appearance, displayTeam) + (info ? renderUnitBadges(info, { showIncoming: true, pieceType: piece.type, veteran: appearance.veteran }) : '');
  const contents = restoring ? `<g class="restoring-token">${body}</g>` : body;
  return `<g id="${id}" class="moving-token${appearance.veteran ? ' veteran' : ''} ${displayTeam ? 'south' : 'north'}${info?.dead ? ' fatal' : ''}" data-progress="${frame.progress}" transform="translate(${frame.x},${frame.y})" aria-hidden="true">${contents}</g>`;
}

// Both the board and onboarding use the same selected-aura palette and hatch.
export function auraPatternDefinitions(prefix = 'aura', masks = Array.from({ length: 15 }, (_, i) => i + 1)) {
  return masks.map(mask => {
    const strokes = [AURA_COLORS.attack, AURA_COLORS.defense, AURA_COLORS.attack, AURA_COLORS.defense].map((color, bit) => {
      if (!(mask & (1 << bit))) return '';
      const offset = bit < 2 ? 0 : 6;
      const path = bit % 2 === 0
        ? [0, 1, 2].map(k => `M${offset + k * 12 - 12} 12L${offset + k * 12} 0`).join(' ')
        : [-1, 0, 1].map(k => `M${offset + k * 12} 0L${offset + k * 12 + 12} 12`).join(' ');
      return `<path d="${path}" fill="none" stroke="${color}" stroke-width="3" stroke-opacity="0.4"/>`;
    }).join('');
    return `<pattern id="${prefix}-${mask}" width="12" height="12" patternUnits="userSpaceOnUse">${strokes}</pattern>`;
  }).join('');
}

export function durabilityDisplay(info) {
  return { value: info.fortitude,
    threatened: info.incoming > 0, dead: info.dead,
    description: `Стойкость: ${info.fortitude}` };
}

export function renderUnitBadges(info, options = {}) {
  return renderTokenBadges(info, options);
}

export function numberBadge(value, x, y, kind, radius = 8.5) {
  const text = String(value), width = damageBadgeWidth(value, radius);
  // Corner badges grow outwards so large attack and defense values never meet.
  const center = kind === 'attack' ? x - (width - radius * 2) / 2 : kind === 'fort' ? x + (width - radius * 2) / 2 : x;
  return `<rect class="${kind}-badge" x="${center - width / 2}" y="${y - radius}" width="${width}" height="${radius * 2}" rx="${radius}"/><text class="${kind}-text" x="${center}" y="${y + .4}" style="font-size:10px">${text}</text>`;
}
function damageBadgeWidth(value, radius) { return Math.max(radius * 2, 7 + String(value).length * 6.5); }

// Show the fewest contributions needed to explain each death. The report and
// simultaneous combat dependencies still include every actual attacker.
export function lethalAttackPresentation(position, report, deaths) {
  const victims = new Set(deaths.map(p => p.id)), participants = new Set(victims), arrows = [], contributions = [];
  const pieces = new Map(position.pieces.map(p => [p.id, p]));
  for (const id of victims) {
    const target = pieces.get(id), candidates = [];
    for (const attack of report.get(id)?.attackers || []) {
      const source = pieces.get(attack.id);
      if (!source || !target || attack.damage <= 0) continue;
      candidates.push({ source, target, damage: attack.damage });
    }
    contributions.push(...candidates);
    candidates.sort((a,b) => b.damage-a.damage || a.source.id.localeCompare(b.source.id));
    let shownDamage = 0;
    const fortitude = report.get(id)?.fortitude ?? deaths.find(p => p.id === id)?.fortitude ?? Infinity;
    for (const arrow of candidates) {
      if (shownDamage > 0 && shownDamage >= fortitude) break;
      participants.add(arrow.source.id); arrows.push(arrow); shownDamage += arrow.damage;
    }
  }
  // Resolve victims with no outgoing lethal contribution first, one at a
  // time. Removing a sink can expose another; cycles remain together so no
  // attacker disappears before its own contribution has been explained.
  const remaining = new Set(victims), groups = [];
  while (remaining.size) {
    const sink = deaths.find(p => remaining.has(p.id) && !contributions.some(a => a.source.id === p.id && remaining.has(a.target.id)));
    if (!sink) break;
    groups.push({ deaths: [sink], arrows: arrows.filter(a => a.target.id === sink.id) });
    remaining.delete(sink.id);
  }
  if (remaining.size) groups.push({ deaths: deaths.filter(p => remaining.has(p.id)),
    arrows: deaths.filter(p => remaining.has(p.id)).flatMap(p => arrows.filter(a => a.target.id === p.id)) });
  return { participants, victims, arrows, groups };
}

export const MAX_DAMAGE_ARROW_BEND = 32;

export function layoutDamageArrows(arrows, point, { pieces = [], bounds = null, report = null, straight = false, maxBend = MAX_DAMAGE_ARROW_BEND } = {}) {
  const edges = arrows.map((arrow, order) => {
    const { source, target } = arrow;
    const start = point(source), end = point(target), length = Math.hypot(end.x - start.x, end.y - start.y);
    if (!length) return null;
    const shorten = Math.min(24, length / 3), dx = (end.x - start.x) / length, dy = (end.y - start.y) / length;
    // Canonical direction gives opposite and overlapping rays separate lanes.
    const sign = dx < -1e-6 || Math.abs(dx) < 1e-6 && dy < 0 ? -1 : 1;
    const ux = dx * sign, uy = dy * sign;
    const lineKey = `${ux.toFixed(5)},${uy.toFixed(5)},${(ux * start.y - uy * start.x).toFixed(3)}`;
    const a = ux * start.x + uy * start.y, b = ux * end.x + uy * end.y;
    return { ...arrow, order, start, end, dx, dy, ux, uy, shorten, lineKey, low: Math.min(a,b), high: Math.max(a,b) };
  }).filter(Boolean).sort((a,b) => `${a.source.id}:${a.target.id}`.localeCompare(`${b.source.id}:${b.target.id}`));
  // Hover explains incoming damage; other unit badges may sit under the label.
  if (straight) return edges.map(edge => {
    const reciprocal = edges.some(other => other.source.id === edge.target.id && other.target.id === edge.source.id);
    const lane = reciprocal ? 12 : 0;
    const from = { x: edge.start.x + edge.dx * edge.shorten - edge.dy * lane, y: edge.start.y + edge.dy * edge.shorten + edge.dx * lane };
    const to = { x: edge.end.x - edge.dx * edge.shorten - edge.dy * lane, y: edge.end.y - edge.dy * edge.shorten + edge.dx * lane };
    const center = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
    const width = damageBadgeWidth(edge.damage, 9);
    return { ...edge, from, to, control: center, labelT: .5,
      label: { ...center, width, left: center.x - width / 2, right: center.x + width / 2, top: center.y - 9, bottom: center.y + 9 } };
  });
  const groups = new Map();
  for (const edge of edges) {
    if (!groups.has(edge.lineKey)) groups.set(edge.lineKey, []);
    const group = groups.get(edge.lineKey);
    let lane = 0;
    while (group.some(other => other.lane === lane && edge.low < other.high && edge.high > other.low)) lane++;
    edge.lane = lane; group.push(edge);
  }
  const obstacles = [...new Map([...pieces, ...arrows.flatMap(a => [a.source,a.target])].map(p => [p.id,p])).values()].map(p => {
    const c = point(p); return { id:p.id,left:c.x-32, right:c.x+32, top:c.y-30, bottom:c.y+24 };
  });
  const badgeObstacles = report ? [...new Map(arrows.flatMap(a => [a.source,a.target]).map(p => [p.id,p])).values()].flatMap(p => {
    const info = report.get(p.id);
    if (!info) return [];
    const c = point(p);
    return tokenBadgeBounds(info).map(b => ({ id: p.id, left: c.x + b.left, right: c.x + b.right, top: c.y + b.top, bottom: c.y + b.bottom }));
  }) : [];
  const placed = [];
  const overlapArea = (a,b) => Math.max(0,Math.min(a.right,b.right+3)-Math.max(a.left,b.left-3))
    * Math.max(0,Math.min(a.bottom,b.bottom+3)-Math.max(a.top,b.top-3));
  for (const edge of edges) {
    const group = groups.get(edge.lineKey), lanes = Math.max(...group.map(e => e.lane))+1;
    const offset = (edge.lane-(lanes-1)/2)*Math.min(28,maxBend*2/Math.max(1,lanes-1));
    edge.from = { x:edge.start.x+edge.dx*edge.shorten, y:edge.start.y+edge.dy*edge.shorten };
    edge.to = { x:edge.end.x-edge.dx*edge.shorten, y:edge.end.y-edge.dy*edge.shorten };
    const width = damageBadgeWidth(edge.damage,9);
    const middle = { x:(edge.from.x+edge.to.x)/2,y:(edge.from.y+edge.to.y)/2 };
    const controlAt = bend => ({x:middle.x-edge.uy*bend*2,y:middle.y+edge.ux*bend*2});
    const at = (t,control) => ({ x:(1-t)**2*edge.from.x+2*(1-t)*t*control.x+t*t*edge.to.x, y:(1-t)**2*edge.from.y+2*(1-t)*t*control.y+t*t*edge.to.y });
    const boxAt = (x,y) => ({ left:x-width/2,right:x+width/2,top:y-9,bottom:y+9,x,y,width });
    // Interleaved choices let a lane use either side of a crowded fight while
    // overlapping attacks retain distinct curves, including reciprocal hits.
    const slots = Math.max(15,lanes*4);
    const bends = Array.from({length:slots},(_,i)=>i).filter(i=>i%lanes===edge.lane)
      .map(i=>-maxBend+i*maxBend*2/(slots-1));
    const candidates = [];
    for (const bend of bends) {
      const control=controlAt(bend);
      for (const t of [.55,.35,.75,.2,.85,.45,.65,.1,.9,.5]) {
        const p=at(t,control),label=boxAt(p.x,p.y);
        const overflow = bounds ? Math.max(0,bounds.left-label.left)+Math.max(0,label.right-bounds.right)
          +Math.max(0,bounds.top-label.top)+Math.max(0,label.bottom-bounds.bottom) : 0;
        const pieceOverlap = [...obstacles.filter(other => other.id !== edge.source.id && other.id !== edge.target.id),
          ...badgeObstacles.filter(other => other.id === edge.source.id || other.id === edge.target.id)]
          .reduce((sum,other) => sum+overlapArea(label,other),0);
        candidates.push({label,control,t,clear:overflow===0&&pieceOverlap===0,
          cost:overflow*100000+pieceOverlap*100+Math.abs(bend-offset)*.01+Math.abs(t-.55)});
      }
    }
    // Never send a label across the board to make room. In an impossible
    // imported scene, choose the least obstructed position within this bend.
    edge.candidates = candidates;
    const score = candidate => candidate.cost+placed.reduce((sum,other) => sum+overlapArea(candidate.label,other.label)*100000,0);
    const placement = candidates.reduce((best,candidate) => score(candidate)<score(best) ? candidate : best);
    edge.label = placement.label; edge.control = placement.control; edge.labelT = placement.t; placed.push(edge);
  }
  // Solve the small local packing problem together: greedy placement alone can
  // trap the last reciprocal hit between labels that could have moved aside.
  const chosen = new Map();
  let visits = 0;
  function fitTogether(remaining) {
    if (!remaining.length) return true;
    if (++visits>2000) return false;
    let next,available;
    for (const edge of remaining) {
      const options = edge.candidates.filter(candidate=>candidate.clear
        && ![...chosen.values()].some(other=>overlapArea(candidate.label,other.label)>0));
      if (!options.length) return false;
      if (!available||options.length<available.length) {next=edge;available=options;}
    }
    available.sort((a,b)=>a.cost-b.cost);
    for (const candidate of available) {
      chosen.set(next,candidate);
      if (fitTogether(remaining.filter(edge=>edge!==next))) return true;
      chosen.delete(next);
      if (visits>2000) break;
    }
    return false;
  }
  const fitted = fitTogether(edges);
  if (fitted) for (const [edge,placement] of chosen) {
    edge.label=placement.label;edge.control=placement.control;edge.labelT=placement.t;
  }
  // A later arrow can make an earlier choice crowded; allow local correction
  // without expanding the bounded search or changing progressive reveal order.
  for (let pass=0;!fitted&&pass<4;pass++) {
    let changed = false;
    for (const edge of edges) {
      const score = candidate => candidate.cost+edges.reduce((sum,other) => sum+(other===edge ? 0 : overlapArea(candidate.label,other.label)*100000),0);
      const current = edge.candidates.find(candidate => candidate.label===edge.label);
      const placement = edge.candidates.reduce((best,candidate) => score(candidate)<score(best) ? candidate : best,current);
      if (placement!==current) {
        edge.label=placement.label;edge.control=placement.control;edge.labelT=placement.t;changed=true;
      }
    }
    if (!changed) break;
  }
  for (const edge of edges) delete edge.candidates;
  return edges;
}

// Build both halves from the same arc-length samples, so every dash shares
// its ends and centreline even on a bend. Each side is half the 2.5px shaft.
function splitDamageDashes(edge, colors) {
  const { from, to, control, straight } = edge;
  const at = t => straight ? { x: from.x + (to.x-from.x)*t, y: from.y + (to.y-from.y)*t }
    : { x:(1-t)**2*from.x+2*(1-t)*t*control.x+t*t*to.x, y:(1-t)**2*from.y+2*(1-t)*t*control.y+t*t*to.y };
  const normal = t => {
    const dx = straight ? to.x-from.x : 2*((1-t)*(control.x-from.x)+t*(to.x-control.x));
    const dy = straight ? to.y-from.y : 2*((1-t)*(control.y-from.y)+t*(to.y-control.y));
    const length = Math.hypot(dx,dy) || 1;
    return { x:-dy/length*1.25, y:dx/length*1.25 };
  };
  const estimate = Math.hypot(control.x-from.x,control.y-from.y)+Math.hypot(to.x-control.x,to.y-control.y);
  const steps = Math.max(2,Math.ceil(estimate*2)), samples = [{...from,t:0,length:0}];
  for(let i=1;i<=steps;i++) {
    const t=i/steps,p=at(t),prev=samples[samples.length-1];
    samples.push({...p,t,length:prev.length+Math.hypot(p.x-prev.x,p.y-prev.y)});
  }
  let cursor=1;
  const atLength = length => {
    while(cursor<samples.length-1&&samples[cursor].length<length)cursor++;
    const a=samples[cursor-1],b=samples[cursor],fraction=(length-a.length)/(b.length-a.length||1);
    const t=a.t+(b.t-a.t)*fraction;
    return {...at(t),t};
  };
  const paths=['',''],total=samples[samples.length-1].length;
  for(let start=0;start<total;start+=8) {
    const end=Math.min(start+5,total),points=[];
    for(let length=start;length<end;length+=.5)points.push(atLength(length));
    points.push(atLength(end));
    for(const [index,sign] of [[0,1],[1,-1]]) {
      const outline=[...points,...points.map(p=>{const n=normal(p.t);return {x:p.x+n.x*sign,y:p.y+n.y*sign};}).reverse()];
      paths[index]+=`M${outline.map(p=>`${p.x},${p.y}`).join('L')}Z`;
    }
  }
  return paths.map((d,index)=>`<path class="damage-arrow-half" data-side="${index}" d="${d}" fill="${colors[index]}"/>`).join('');
}

export function renderDamageArrows(arrows, point, { pieces = [], board = [], visibleCount = null, report = null, previewMarkup = '', straight = false, maxBend = MAX_DAMAGE_ARROW_BEND, config = { geometry: 'hex' } } = {}) {
  const points = board.map(point), bounds = points.length ? { left:Math.min(...points.map(p=>p.x))-32,right:Math.max(...points.map(p=>p.x))+32,top:Math.min(...points.map(p=>p.y))-32,bottom:Math.max(...points.map(p=>p.y))+32 } : null;
  // Pair reciprocal contributions before layout, while retaining their original
  // reveal steps. The second arrowhead appears only when that attack is revealed.
  const grouped = [], pairs = new Map();
  arrows.forEach((arrow, order) => {
    const pairKey = JSON.stringify([arrow.source.id, arrow.target.id].sort());
    const existing = pairs.get(pairKey);
    if (existing && existing.source.id === arrow.target.id && existing.target.id === arrow.source.id) {
      existing.reverseOrder = order;
    } else if (!existing) {
      const edge = { ...arrow, firstOrder: order, reverseOrder: null };
      pairs.set(pairKey, edge); grouped.push(edge);
    }
  });
  const direct = new Map(layoutDamageArrows(grouped, point, { straight: true }).map(edge => [edge.order, edge]));
  const edges = layoutDamageArrows(grouped,point,{pieces,bounds,report,straight,maxBend})
    .map(edge => straight || distance(edge.source, edge.target, config) === 1
      ? { ...direct.get(edge.order), straight: true } : edge)
    .filter(e => visibleCount === null || e.firstOrder < visibleCount);
  const rays = edges.map(e => {
    const mutual = e.reverseOrder !== null && (visibleCount === null || e.reverseOrder < visibleCount);
    const sourceTeam = e.source.team === 1 ? 'south' : 'north';
    const targetTeam = e.target.team === 1 ? 'south' : 'north';
    const team = mutual ? 'mutual' : sourceTeam;
    const sourceColor = ATTACK_TEAM_COLORS[e.source.team === 1 ? 1 : 0];
    const targetColor = ATTACK_TEAM_COLORS[e.target.team === 1 ? 1 : 0];
    const halves = mutual ? splitDamageDashes(e, [sourceColor, targetColor]) : '';
    const reveal = visibleCount !== null && (e.firstOrder === visibleCount - 1 || mutual && e.reverseOrder === visibleCount - 1) ? ' data-revealing="true"' : '';
    return `<g class="attack-ray" data-source="${e.source.id}" data-target="${e.target.id}" data-attack-team="${team}"${mutual ? ' data-bidirectional="true"' : ''} style="--attack-color:${sourceColor}${mutual ? ';opacity:.9' : ''}"${reveal}>${halves}<path class="damage-arrow-path" d="M${e.from.x},${e.from.y}${e.straight ? `L${e.to.x},${e.to.y}` : `Q${e.control.x},${e.control.y} ${e.to.x},${e.to.y}`}"${mutual ? ` style="stroke:none;opacity:1" marker-start="url(#damage-arrow-${sourceTeam})"` : ''} marker-end="url(#damage-arrow-${mutual ? targetTeam : sourceTeam})"></path></g>`;
  }).join('');
  // Keep attack paths and preview tokens without damage labels.
  return rays+previewMarkup;
}
export function attackCellsFor(piece, position, config) {
  if (!piece) return [];
  const power = effective(piece, position, config);
  return cells(config).filter(cell => !position.pieces.some(p => p.team === piece.team && p.q === cell.q && p.r === cell.r)
    && attacks(piece, { ...cell, id: '__attack_cell', type: 'archer', team: 1 - piece.team }, position, config, power));
}
export function unitStatParts(piece, position, config) {
  const power = effective(piece, position, config), base = config.stats[piece.type];
  const veteran = shieldCanRetreat(piece, config), promotion = config.shieldPromotion;
  const bonusFields = { damage: 'damageBonus', range: 'rangeBonus', fortitude: 'defenseBonus' };
  return ['move', 'damage', 'range', 'fortitude'].map(field => {
    const personal = piece.type === 'archer' && archerHasEdgeBonus(piece, config) && field === 'damage' ? config.archerEdgeDamageBonus : veteran && bonusFields[field] ? Math.min(promotion[bonusFields[field]], Math.max(0, power[field] - base[field])) : 0;
    return { field, base: base[field], personal, allied: power[field] - base[field] - personal, total: power[field] };
  });
}

export function alliedBonusDetails(piece, position, config) {
  const power = effective(piece, position, config);
  const remaining = Object.fromEntries(unitStatParts(piece, position, config).map(part => [part.field, Math.max(0, part.allied)]));
  return power.sources.map(id => {
    const source = position.pieces.find(p => p.id === id);
    const veteran = shieldCanRetreat(source, config);
    const aura = veteran ? config.shieldPromotion.allies ?? config.shieldPromotion : config.stats[source.type];
    const offensive = veteran || ['attackLamp', 'horn', 'archer', 'scoutLamp'].includes(source.type);
    const raw = {
      ...(source.type === 'attackLamp' && (config.drumMoveAllies || piece.type === 'shield') && config.drumShieldMoveBonus ? { move: config.drumShieldMoveBonus } : {}),
      damage: offensive ? aura.damageBonus : 0,
      range: offensive && piece.type !== 'shield' && !(piece.type === 'scoutLamp' && config.stats.scoutLamp.damage > 0 && config.stats.scoutLamp.range > 0) ? aura.rangeBonus : 0,
      fortitude: (veteran || ['shield', 'defenseLamp'].includes(source.type)) && (!config.shieldDefenseOnly || source.type !== 'shield' || piece.type === 'shield') ? aura.defenseBonus : 0
    };
    const bonuses = Object.fromEntries(Object.entries(raw).map(([field, value]) => {
      const applied = Math.min(value, remaining[field]);
      remaining[field] -= applied;
      return [field, applied];
    }));
    return { source, bonuses };
  }).filter(detail => Object.values(detail.bonuses).some(value => value > 0));
}

// Shared by the live board and unit lessons, including movement forecasts.
export function attackReachPresentation(piece, position, config, {point, polygonPoints, visiblePosition = position, displayTeam = piece?.team, friendlyTeam = position.turn}) {
  if (!piece) return { cells: [], markup: '' };
  const friendlyCells = new Set([...visiblePosition.pieces, ...position.pieces].filter(p => p.team === piece.team).map(p => key(p.q, p.r)));
  const attackCells = attackCellsFor(piece, position, config).filter(cell => !friendlyCells.has(key(cell.q, cell.r)));
  const outlines = [], markers = [];
  for (const cell of attackCells) {
    const { x, y } = point(cell);
    const target = position.pieces.find(p => p.q === cell.q && p.r === cell.r);
    const friendly = piece.team === friendlyTeam ? ' friendly-target' : '';
    if (target) outlines.push(`<polygon class="attack-target-fill ${displayTeam ? 'south' : 'north'}" data-threat-cell="${key(cell.q, cell.r)}" transform="translate(${x},${y})" points="${polygonPoints}"/>`);
    if (!target) {
      const kind = piece.type === 'archer' ? 'arrow' : 'sword';
      const glyph = kind === 'arrow'
        ? '<path d="M3 21 18 6M13 5l8-2-2 8Z"/><path d="M3 15l5 1 1 5M6 12l5 1 1 5"/>'
        : '<path d="m5 19 9-9M10 8l6-6 6-1-1 6-6 6M6 12l6 6M3 21l3-3"/>';
      markers.push(`<g class="attack-target-weapon ${displayTeam ? 'south' : 'north'}${friendly}" data-weapon-cell="${key(cell.q, cell.r)}" data-weapon-kind="${kind}" transform="translate(${x},${y}) rotate(${attackMarkerRotation(point(piece), { x, y })})" data-threat-cell="${key(cell.q, cell.r)}"><g transform="translate(-6.24,-6.24) scale(.52)">${glyph}</g></g>`);
    }
  }
  // Incoming-only attackers need the same cell highlight as our own targets.
  const highlighted = new Set(attackCells.map(cell => key(cell.q, cell.r)));
  const incomingCells = [];
  for (const attacker of position.pieces) {
    if (!attacks(attacker, piece, position, config)) continue;
    const cellKey = key(attacker.q, attacker.r);
    if (highlighted.has(cellKey)) continue;
    highlighted.add(cellKey); incomingCells.push(attacker);
    const { x, y } = point(attacker);
    outlines.push(`<polygon class="attack-target-fill incoming-attack-fill ${displayTeam ? 'south' : 'north'}" data-threat-cell="${cellKey}" data-attacker-id="${attacker.id}" transform="translate(${x},${y})" points="${polygonPoints}"/>`);
  }
  const markup = outlines.join('') + markers.join('');
  return { cells: [...attackCells, ...incomingCells], markup };
}

// Same departure offset as straight damage arrows; an empty cell ends at its centre.
export function renderHintArrow(source, destination, point) {
  const edge = layoutDamageArrows([{ source, target: { ...destination, id: '__hint_destination' }, damage: 0 }], point, { straight: true })[0];
  if (!edge) return '';
  return `<g class="hint-trace" pointer-events="none" aria-hidden="true"><defs><marker id="hint-arrow-head" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10Z" fill="#44834a"/></marker></defs><path class="damage-arrow-path" d="M${edge.from.x},${edge.from.y}L${edge.end.x},${edge.end.y}" marker-end="url(#hint-arrow-head)"><title>Рекомендуемый ход</title></path></g>`;
}

// Selection explains outgoing attacks; hover adds incoming attacks, without duplicates.
export function inspectionDamageArrows(target, selectedId, position, report) {
  const arrows = new Map();
  const add = (source, target, damage) => {
    if (source && target) arrows.set(`${source.id}:${target.id}`, { source, target, damage });
  };
  if (target) for (const attack of report.get(target.id)?.attackers ?? [])
    add(position.pieces.find(piece => piece.id === attack.id), target, attack.damage);
  const selectedPiece = position.pieces.find(piece => piece.id === selectedId);
  if (selectedPiece) for (const enemy of position.pieces.filter(piece => piece.team !== selectedPiece.team)) {
    const attack = report.get(enemy.id)?.attackers.find(attack => attack.id === selectedPiece.id);
    if (attack) add(selectedPiece, enemy, attack.damage);
  }
  return [...arrows.values()];
}
