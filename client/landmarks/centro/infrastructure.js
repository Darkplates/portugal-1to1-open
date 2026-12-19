import { withRanges } from './w344-faces.js';
import { terminus } from './w344-legacy14.js';
import { series } from '../geometry.js';
import { arcade, at, pathLength, polylinePosition } from './geometry.js';
import { bridgeDeckHeight, bridgeGradeProfile } from '../bridge-decks.js';

const mix = (a, b, t) => a + (b - a) * t;
const vertical = ([x, , z], y) => [x, y, z];

function footbridge(g, p) {
  const length = pathLength(p.path);
  const segments = 48;
  const colors = [[0.18, 0.53, 0.66], [0.27, 0.49, 0.32], [0.70, 0.52, 0.13],
    [0.56, 0.17, 0.22], [0.52, 0.32, 0.55], [0.19, 0.37, 0.60]];
  const edges = [];
  const grades = bridgeGradeProfile('ponte-pedro-e-ines');
  const deckHeight = t => bridgeDeckHeight(grades, polylinePosition(p.path, length * t)[0]) - 16.5;
  // Sample the actual turns and the ends of the flare. A chord between
  // uniform stations alone would overshoot the four metre approaches.
  const stations=series(segments+1,0,1/segments);
  stations.push(.49-1/11,.49+1/11);
  for(let i=2;i<p.path.length;i++) stations.push(pathLength(p.path.slice(0,i))/length);
  stations.sort((a,b)=>a-b);
  for (const [i,t] of stations.entries()) {
    const q = polylinePosition(p.path, length * t);
    const a = polylinePosition(p.path, Math.max(0, length * t - 0.25));
    const b = polylinePosition(p.path, Math.min(length, length * t + 0.25));
    const dx = b[0] - a[0], dz = b[2] - a[2], run = Math.hypot(dx, dz) || 1;
    const y = deckHeight(t);
    const width = 4 + 4 * Math.max(0, 1 - Math.abs(t - 0.49) * 11);
    const offset = side => [q[0] + side * dz * width / (2 * run), y, q[2] - side * dx * width / (2 * run)];
    edges.push([offset(-1), offset(1)]);
    if (t===.5 || t===1 || i % 2 === 0 || g.quality > 1) for (const point of edges.at(-1)) {
      g.beam('stone', point, vertical(point, point[1] + 1.34), 0.065);
    }
  }
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = edges[i - 1], [c, d] = edges[i];
    g.quad('trim', a, c, d, b);
    // Close the soffit across the changing width of the central plaza.
    const bottom=p=>vertical(p,p[1]-.46);
    g.quad('stone',bottom(a),bottom(b),bottom(d),bottom(c));
    g.ranges[1].beam('stone',bottom(c),bottom(d),.16,.22);
    for (const [u, v] of [[a, c], [d, b]]) {
      g.quad('stone', vertical(u, u[1] - 0.46), vertical(v, v[1] - 0.46), v, u);
      const highU = vertical(u, u[1] + 1.26), highV = vertical(v, v[1] + 1.26);
      const lowU = vertical(u, u[1] + 0.24), lowV = vertical(v, v[1] + 0.24);
      // Individual coloured panes lie on the surveyed rail line.
      const pane=(a,b,t)=>a.map((n,k)=>mix(n,b[k],t));
      for(let j=0;j<3;j++){
        const color=colors[(i+2*j+(i%5===0?1:0))%colors.length];
        const p=pane(lowU,lowV,j/3), q=pane(highU,highV,j/3);
        const r=pane(highU,highV,(j+1)/3), s=pane(lowU,lowV,(j+1)/3);
        g.quad('roof',p,q,r,s,undefined,color);
        g.quad('roof',s,r,q,p,undefined,color);
        if(j) g.ranges[0].beam('stone',p,q,.056);
      }
      g.ranges[1].beam('stone',lowU,lowV,.083);
      g.beam('stone', highU, highV, 0.06);
    }
  }
  const centerStation = length / 2;
  for (const side of [-1, 1]) {
    const segments = g.quality > 1 ? 24 : 16;
    const stations = series(segments + 1, centerStation - 55, 110 / segments);
    const rib = stations.map(station => {
      const [x, , z] = polylinePosition(p.path, station);
      const y = deckHeight(station / length) - 0.91 - 10 * ((station - centerStation) / 55) ** 2;
      return [x, y, z + side * 0.9];
    });
    g.chain('stone', rib, 1.35, 1.8);
    if(side===1) for(const [x,y,z] of rib)
      g.ranges[1].beam('stone',[x,y,z-1.8],[x,y,z],.33,.27);
    for (let i = 0; i < rib.length; i += 3) {
      const [x, , z] = rib[i];
      g.beam('stone', rib[i], [x, deckHeight(stations[i] / length) - 0.42, z], 0.25, 0.31);
    }
  }
  for (const t of [0.045, 0.24, 0.30, 0.70, 0.78, 0.95]) {
    const [x, y, z] = polylinePosition(p.path, length * t);
    // Cap each pier below the deck instead of crossing the footway.
    const top=deckHeight(t), base=y-.65;
    g.box('detail',x,base,z,2.1,top-base-.59,1.72);
    g.box('stone',x,top-.69,z,2.6,.33,3.54);
    for(const s of [-1,1]) {
      g.beam('stone',[x,base+.43,z+s*.55],[x,top-.59,z+s*1.52],.49,.38);
      g.ranges[0].box('trim',x,top-.77,z+s*1.48,1.95,.13,.31);
    }
  }
}

function aqueduct(g, p, design) {
  const length = pathLength(p.path);
  const count = Math.max(1, Math.round(length / design.bay));
  const points = series(count + 1, 0, length / count).map(t => polylinePosition(p.path, t));
  const terrainMax = Math.max(...points.map(p => p[1]));
  const line = point => design.fixed
    ? terrainMax + design.rise + 0.7 : point[1] + design.rise;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const top = (line(a) + line(b)) / 2;
    const opening = top - Math.max(a[1], b[1]);
    const spring = top - Math.min(opening * 0.72, design.bay * 0.47) - 0.75;
    const pierTop = design.double && opening > 17 ? top - 8.3 : spring;
    g.box('stone', a[0], a[1] - 0.45, a[2], design.width * 0.64,
      Math.max(0.55, pierTop - a[1] + 0.45), design.width);
    if (pierTop !== spring) {
      const lowerSpring = Math.max(a[1], b[1]) + (opening - 8.3) * 0.47;
      arcade(g, a, b, pierTop, lowerSpring, design.width + 0.65, 'stone', true);
      g.box('stone', a[0], pierTop - 0.1, a[2], design.width * 0.58, spring - pierTop + 0.1, design.width);
    }
    arcade(g, a, b, top, spring, design.width, 'stone');
    g.beam('trim', vertical(a, line(a)), vertical(b, line(b)), 0.37, design.width + 0.18);
  }
  const end = points.at(-1);
  g.box('stone', end[0], end[1] - 0.45, end[2], design.width, line(end) - end[1] + 0.4, design.width);
  if (design.double) for (const end of [points[0], points.at(-1)]) {
    const [x, y, z] = end;
    g.cylinder('stone', x, y, z, 2.2, 4.5, 16);
    g.lathe('trim', x, y + 4.5, z, series(7, 0, Math.PI / 12).map(a => [2.28 * Math.cos(a), 1.3 * Math.sin(a)]), 16);
  }
}

function funicular(g, p, grade, cabin = false) {
  const path = p.path.map(point => vertical(point, grade(point)));
  const run = pathLength(path);
  const rails = [-0.48, 0.48];
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
    if (length < 0.05) continue;
    const offset = (q, side) => [q[0] + dz / length * side, q[1] + 0.15, q[2] - dx / length * side];
    g.beam('stone', a, b, 2.05, 0.3);
    for (const side of rails) g.beam('detail', offset(a, side), offset(b, side), 0.065);
    if (g.quality > 0) for (let distance = 0.4; distance < length; distance += g.quality > 1 ? 0.73 : 1.1) {
      const center = a.map((v, j) => mix(v, b[j], distance / length));
      g.beam('detail', offset(center, -0.78), offset(center, 0.78), 0.13, 0.095);
    }
  }
  if (!cabin) return;
  const [x, y0, z] = polylinePosition(path, run * 0.61);
  const a = path[0], b = path.at(-1), y = y0 + 0.3;
  const f = at(g, { x, y, z, yaw: Math.atan2(b[2] - a[2], b[0] - a[0]) * 180 / Math.PI });
  f.profile('trim', [[-3.1, 0.38], [3.1, -0.36], [3.1, 2.25], [-3.1, 2.25]], 0, 1.88);
  for (const side of [-1, 1]) for (const px of [-2.20, -0.73, 0.73, 2.20]) {
    f.box('detail', px, 1.17, side * 0.95, 1.16, 0.82, 0.06);
  }
  f.box('roof', 0, 2.25, 0, 6.35, 0.23, 1.98);
}

export function ascensor(g, parts) {
  const lower = parts.find(p => p.role === 'lower-station');
  const upper = parts.find(p => p.role === 'upper-station');
  const length = Math.hypot(upper.x - lower.x, upper.z - lower.z);
  const grade = ([x, y, z]) => {
    if (upper.worldGrade) return y + 0.22;
    const t = ((x - lower.x) * (upper.x - lower.x) + (z - lower.z) * (upper.z - lower.z)) / (length * length);
    return lower.y + Math.max(0, Math.min(t, 1)) * 90 + 0.22;
  };
  for (const p of parts) {
    if (p.role === 'funicular-loop' || p.role === 'funicular-track') funicular(g, p, grade, p.role === 'funicular-loop');
  }
  terminus(g, lower);
  terminus(g, upper.worldGrade ? upper : { ...upper, y: lower.y + 90 });
  // The mapped covered approaches remain hidden by the station or hillside.
}

export const INFRASTRUCTURE_MODELS = {
  footbridge: withRanges(footbridge),
  'garden-aqueduct': (g, p) => aqueduct(g, p, { bay: 15.4, width: 2.05, rise: 4.7, fixed: true }),
  'usseira-aqueduct': (g, p) => aqueduct(g, p, { bay: 8.7, width: 2.15, rise: 9.0 }),
  'pegoes-aqueduct': (g, p) => aqueduct(g, p, { bay: 10.1, width: 2.23, rise: 7.2, fixed: true, double: true }),
};
