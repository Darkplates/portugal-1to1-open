import { project, tileOf } from '../../../shared/geo.js';
import { plans } from './w287-plans.js';
import { Masonry } from './w287-masonry.js';
import { surface } from './structures.js';

export const vilaFormosaId = 'ponte-romana-de-vila-formosa';
const { entry, parts } = plans[vilaFormosaId];
export const vilaFormosaDeck = Object.freeze({ length: 116.5, width: 6.7, level: 140.4,
  archWidth: 8.95, archCentres: Object.freeze([-35.75, -21.45, -7.15, 7.15, 21.45, 35.75]) });
const [e, n] = project(0, entry.lon, entry.lat);
const radians = entry.rotationDeg * Math.PI / 180;
const c = Math.cos(radians), s = Math.sin(radians);
const [tx, ty] = tileOf(0, e, n);
const maskLength = Math.max(...parts.axis.rings[0].map(([x]) => Math.abs(x))) + .15;
const foundation = 131.05;
const faceTop = vilaFormosaDeck.level - .54;
const reliefCentres = vilaFormosaDeck.archCentres.slice(1).map((x, i) => (x + vilaFormosaDeck.archCentres[i]) / 2);

function bridgeFaces(g, openings, bottom, top, half, end) {
  const positions = [], uvs = [], arch = new Masonry(g);
  function quad(a, b, c, d) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (const [x, y, z] of [a, b, c, a, c, d]) uvs.push((x + z) / 3, y / 3);
  }
  function faces(x, low, u, high, ceiling = top) {
    quad([x, low, half], [u, high, half], [u, ceiling, half], [x, ceiling, half]);
    quad([u, high, -half], [x, low, -half], [x, ceiling, -half], [u, ceiling, -half]);
  }
  for (const [i, { x, span, base, spring, rise, steps }] of openings.entries()) {
    const radius = span / 2, left = x - radius, right = x + radius;
    const previous = openings[i - 1], next = openings[i + 1];
    const lo = previous ? (previous.x + previous.span / 2 + left) / 2 : -end;
    const hi = next ? (right + next.x - next.span / 2) / 2 : end;
    faces(lo, bottom, left, bottom);
    faces(right, bottom, hi, bottom);
    if (base > bottom) {
      faces(left, bottom, right, bottom, base);
      quad([left, base, -half], [left, base, half], [right, base, half], [right, base, -half]);
    }
    quad([left, base, half], [left, base, -half], [left, spring, -half], [left, spring, half]);
    quad([right, base, -half], [right, base, half], [right, spring, half], [right, spring, -half]);
    // The jambs retain their original span. Two concentric courses
    // step back into the vault, within the surveyed deck width.
    const band = span > 2 ? .54 : .24;
    const back = half - band * .66;
    let a = left, b = spring;
    for (let j = 1; j <= steps; j++) {
      const angle = j * Math.PI / steps;
      const u = x - radius * Math.cos(angle), v = spring + rise * Math.sin(angle);
      const key = j === Math.ceil(steps / 2);
      faces(a, b + band, u, v + band);
      quad([a, b, back], [a, b, -back], [u, v, -back], [u, v, back]);
      for (const sign of [-1, 1]) {
        const panel = (mat, p, q, r, s) => arch.quad(mat, ...(sign > 0 ? [p,q,r,s] : [s,r,q,p]));
        const z = sign * half, d = sign * back;
        const lip = band * .26;
        const stone = j % 3 === 0 || key ? 'evoraAshlar' : 'granite';
        panel(stone, [a,b,d], [u,v,d], [u,v+lip,z], [a,b+lip,z]);
        panel(stone, [a,b+lip,z], [u,v+lip,z], [u,v+band,z], [a,b+band,z]);
        if (j === 1) arch.triangle(stone, [a,b,d], [a,b+lip,z], [a,b,z]);
        if (j === steps) arch.triangle(stone, [u,v,d], [u,v,z], [u,v+lip,z]);
      }
      a = u;
      b = v;
    }
  }
  surface(g, 'evoraAshlar', positions, uvs);
  arch.finish();
}

export function vilaFormosa(g, _plan, tier) {
  const { width, length, archWidth, archCentres } = vilaFormosaDeck;
  const openings = archCentres.map(x => ({ x, span: archWidth, base: foundation, spring: 134.62,
    rise: archWidth / 2, steps: [20, 12, 8][tier] }));
  openings.push(...reliefCentres.map(x => ({ x, span: 1.21, base: 136.48, spring: 138.20,
    rise: .605, steps: [10, 6, 4][tier] })));
  openings.sort((a, b) => a.x - b.x);
  bridgeFaces(g, openings, foundation, faceTop, width / 2, length / 2);
}

// Keep the level deck and cutwaters mounted once across all three vault meshes.
export function vilaFormosaFixed(g) {
  const m = new Masonry(g), { width, length, level } = vilaFormosaDeck;
  const stone = 'evoraAshlar', half = width / 2, end = length / 2;
  g.box('bridgePaving', 0, faceTop, 0, length, level - faceTop, width);
  for (const side of [-1, 1]) {
    const z = side * (half - .14);
    g.box(stone, 0, level, z, length, .76, .28);
    g.box('granite', 0, level + .76, z, length, .14, .43);
    g.box('granite', 0, faceTop - .19, side * (half + .034), length, .15, .16);
  }
  for (const x of [-end, end]) {
    g.box(stone, x, foundation, 0, .04, faceTop - foundation, width);
  }
  for (const x of reliefCentres) {
    for (const side of [-1, 1]) {
      const z = side * half;
      const plan = [[x - 1.93, z - side * .15], [x + 1.93, z - side * .15], [x, z + side * 2.25]];
      m.solid('granite', plan, () => foundation, 135.94);
      const [a, b, d] = plan;
      const tip = [x, 136.65, z - side * .12];
      for (const [u, v] of [[a, b], [b, d], [d, a]]) {
        const face = [[u[0], 135.94, u[1]], [v[0], 135.94, v[1]], tip];
        m.triangle('granite', ...(side > 0 ? face.toReversed() : face));
      }
    }
  }
  m.finish();
}

export function isVilaFormosaTile(tile) {
  return tile.zone === 0 && tile.level === 0 && tile.x === tx && tile.y === ty;
}

// Use the southern live-index mask, as at Alqueva. Both way endpoints
// are in the anchor tile. Stay inside its deck, leaving approach roads,
// the modern crossing and the river intact.
export function vilaFormosaRoadIndices(tile, key, positions, indices) {
  if (!isVilaFormosaTile(tile) || (key !== 'gnd.asphalt' && key !== 'gnd.kerb' && key !== 'gnd.calcada')) return indices;
  const dx = tile.originX - e, dz = n - tile.originY;
  const inside = new Uint8Array(positions.length / 3);
  for (let i = 0; i < inside.length; i++) {
    const x = positions[i * 3] + dx, z = positions[i * 3 + 2] + dz;
    inside[i] = Math.abs(x * c + z * s) <= maskLength && Math.abs(z * c - x * s) <= 4.68;
  }
  const kept = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], d = indices[i + 2];
    if (!(inside[a] && inside[b] && inside[d])) kept.push(a, b, d);
  }
  return kept.length === indices.length ? indices : indices.constructor.from(kept);
}
