import { ModelBuilder } from '../geometry.js';
import { hash32, mulberry32 } from '../../../shared/hash.js';
import { footprint, insideRing } from './mesh.js';
import { emitSurface, heightOn, offsetLine, polygonSurface, quad, rail, rim, surface } from './w248-surfaces.js';

function boxFor(part) {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (const [x, z] of part.rings[0]) {
    minX = Math.min(minX, x); minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x); maxZ = Math.max(maxZ, z);
  }
  return { ...part, x: 0, z: 0, box: [minX, minZ, maxX, maxZ] };
}

function window(g, x, y, z, width, height, yaw) {
  g.box('white', x, y, z, width + .25, height + .16, .15, yaw);
  const [dx, dz] = [Math.sin(yaw) * .10, Math.cos(yaw) * .10];
  g.box('dark', x + dx, y + .06, z + dz, width, height, .09, yaw);
}

function gardenGate(g, [x, z, y], yaw, tier) {
  const portal = new ModelBuilder(g.THREE, g.materials, 'Oriental gate');
  portal.group.position.set(x, y, z);
  portal.group.rotation.y = yaw;
  for (const dx of [-1.48, 1.48]) portal.box('red', dx, 0, 0, .26, 2.9, .28);
  portal.box('red', 0, 2.21, 0, 3.52, .18, .24);
  portal.box('tile', 0, 2.99, 0, 4.05, .18, .54);
  if (tier < 2) {
    const silhouette = [[-2.45, 3.29, 0], [-1.72, 3.11, 0], [1.72, 3.11, 0], [2.45, 3.29, 0]];
    portal.chain('tile', silhouette, .14, .54);
    portal.box('dark', 0, 2.60, .12, .70, .31, .12);
  }
  g.group.add(portal.finish());
}

function gardenBridge(g, part, tier, makeGate) {
  const a = part.line[0], b = part.line.at(-1), line = [];
  const steps = [10, 5, 2][tier];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    line.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t,
      a[2] + (b[2] - a[2]) * t + .14 + Math.sin(Math.PI * t) * (makeGate ? .28 : .54)]);
  }
  // Ground owns the walking surface. The two arch ribs and parapets leave it clear.
  for (const side of [-.99, .99]) {
    const parapet = offsetLine(line, side, .03);
    g.chain('basalt', offsetLine(line, side, -.12), .24, .24);
    rail(g, 'red', parapet, .77, tier === 0 ? 1.32 : 2.8, tier === 0);
  }
  if (makeGate) gardenGate(g, line[tier ? 1 : 2], Math.atan2(b[0] - a[0], b[1] - a[1]), tier);
}

export function monteGarden(g, { parts }, entry, tier, ctx) {
  const palace = boxFor(parts.palace);
  footprint(g, palace, 'white', 'tile', palace.foot, 13.62, 3.55, 1);
  g.group.children[0].name = 'Surveyed palace walls';
  if (ctx.w248Bootstrap) {
    const walks = [parts.bridge, parts.northBridge, parts.eastBridge];
    holdGardenBounds(g.group.children[0].geometry,
      walks.flatMap(walk => walk.line),
      parts.lake.rings[0].map(([x, z]) => [x, z, parts.lake.level]));
    return;
  }
  // Projecting south-facing balconies and the end bays of the former hotel.
  for (const z of [-7.58, 7.61]) {
    const yaw = z < 0 ? Math.PI : 0;
    for (const floor of tier === 2 ? [3.65, 9.91] : [1.35, 4.39, 7.47, 10.53]) {
      for (const x of tier === 2 ? [-8.1, 0, 8.1] : [-9.9, -6.7, -3.4, 0, 3.4, 6.7, 9.9]) {
        window(g, x, floor, z, 1.06, 1.47, yaw);
      }
    }
  }
  for (const y of tier === 0 ? [4.23, 7.31, 10.37] : [7.31]) {
    g.box('basalt', 0, y, 7.96, 13.5, .24, 1.3);
    rail(g, 'dark', [[-6.55, y + .24, 8.55], [6.55, y + .24, 8.55]], .79, tier === 0 ? .98 : 2.8);
  }
  for (const x of [-11.15, 11.15]) {
    g.box('basalt', x, 12.52, -1.15, .95, 4.96, .91);
    g.box('basalt', x, 17.48, -1.15, 1.11, .26, 1.04);
  }
  const lake = surface(), retaining = surface();
  const water = parts.lake.level + .055;
  polygonSurface(lake, parts.lake.rings, () => water);
  rim(retaining, parts.lake.rings[0], () => water + .11, () => water - .65);
  emitSurface(g, 'water', lake, 'Central lake');
  emitSurface(g, 'basalt', retaining, 'Lake retaining edge');
  for (const [part, gate] of [[parts.bridge, true], [parts.northBridge, false], [parts.eastBridge, true]]) {
    gardenBridge(g, part, tier, gate);
  }
  const { at: [x, z, y] } = parts.cascade;
  g.box('basalt', x, y - .12, z, 2.35, Math.max(.3, water - y + .15), .8);
  for (const part of [parts.panelWest, parts.panelEast]) {
    const [x, z, y] = part.at;
    const yaw = -.53;
    g.box('white', x, y - .24, z, 2.50, 1.82, .33, yaw);
    for (const side of [-1, 1]) {
      g.box('azulejo', x + side * .17 * Math.sin(yaw), y + .11, z + side * .17 * Math.cos(yaw),
        2.24, 1.18, .055, yaw);
    }
    g.box('basalt', x, y + 1.56, z, 2.63, .18, .46, yaw);
  }
}

// Each swath is clipped against the mapped parcel in its own row frame. The
// curved plan is reconstructed at run time, with terrain sampled at every rib.
export function teaRows(part, grid, angle, tier) {
  const random = mulberry32(hash32(part.id));
  const c = Math.cos(angle), s = Math.sin(angle), ring = part.rings[0];
  const local = ([x, z]) => [x * c + z * s, -x * s + z * c];
  const world = (u, v) => [u * c - v * s, u * s + v * c];
  const strip = ring.map(local), ordinates = strip.map(p => p[1]);
  const spacing = 2.48, run = [9.5, 13, 36][tier], rows = [];
  const min = Math.ceil(Math.min(...ordinates) / spacing), max = Math.floor(Math.max(...ordinates) / spacing);
  for (let row = min; row <= max; row++) {
    const v = (row + .10 + .10 * Math.sin(row * .54)) * spacing;
    if ((row - min) % (tier + 1)) continue;
    const cuts = [];
    for (let i = 0; i < strip.length; i++) {
      const [a, b] = [strip[i], strip[(i + 1) % strip.length]];
      if ((a[1] > v) === (b[1] > v)) continue;
      cuts.push(a[0] + (b[0] - a[0]) * (v - a[1]) / (b[1] - a[1]));
    }
    cuts.sort((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const start = cuts[i] + 1.05, end = cuts[i + 1] - 1.05;
      if (end - start < 2.2) continue;
      const count = Math.ceil((end - start) / run), points = [];
      for (let j = 0; j <= count; j++) {
        const t = j / count, u = start + (end - start) * t;
        const bend = Math.min(2.15, (end - start) * .034);
        const cv = v + bend * Math.sin(Math.PI * t) * Math.sin(u * .018 + row * .055);
        const [x, z] = world(u, cv);
        const width = (.61 + random() * .07) * (tier === 2 ? 1.18 : 1);
        const left = world(u, cv + width), right = world(u, cv - width);
        if (![left, [x, z], right].every(([px, pz]) => insideRing(px, pz, ring))) {
          if (points.length > 1) rows.push(points.splice(0));
          points.length = 0;
          continue;
        }
        points.push({ left, right, x, z, y: heightOn(grid, x, z), height: .61 + random() * .19 });
      }
      if (points.length > 1) rows.push(points);
    }
  }
  return rows;
}

function teaMesh(g, parts, tier) {
  const side = surface(), crown = surface();
  const parcels = [[parts.westField, -.82], [parts.smallField, -.36], [parts.eastField, .37]];
  const rib = ({ left, right, x, z, y, height }) => {
    const top = ([a, b]) => [x + (a - x) * .74, y + height, z + (b - z) * .74];
    const foot = ([a, b]) => [a, heightOn(parts.grid, a, b) - .22, b];
    return [foot(left), top(left), top(right), foot(right)];
  };
  for (const [parcel, angle] of parcels) {
    for (const row of teaRows(parcel, parts.grid, angle, tier)) {
      let a = rib(row[0]);
      quad(side, a[0], a[1], a[2], a[3]);
      for (const station of row.slice(1)) {
        const b = rib(station);
        quad(side, a[0], b[0], b[1], a[1]);
        quad(crown, a[1], b[1], b[2], a[2]);
        quad(side, a[2], b[2], b[3], a[3]);
        a = b;
      }
      quad(side, a[3], a[2], a[1], a[0]);
    }
  }
  emitSurface(g, 'vine', side, 'Clipped Camellia hedge skirts');
  emitSurface(g, 'scrub', crown, 'Clipped Camellia hedge crowns');
}

const letters = {
  C: [[1, 1], [0, 1], [0, 0], [1, 0]],
  H: [[0, 0], [0, 1], [0, .5], [1, .5], [1, 1], [1, 0]],
  A: [[0, 0], [.45, 1], [.55, 1], [1, 0], [.76, .48], [.24, .48]],
  G: [[1, 1], [0, 1], [0, 0], [1, 0], [1, .48], [.57, .48]],
  O: [[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]],
  R: [[0, 0], [0, 1], [1, 1], [1, .50], [0, .50], [1, 0]],
  E: [[1, 1], [0, 1], [0, 0], [1, 0], [0, 0], [0, .52], [.83, .52]],
  N: [[0, 0], [0, 1], [1, 0], [1, 1]],
};

function factorySign(g) {
  for (const [i, char] of [...'CHA GORREANA'].entries()) {
    if (char === ' ') continue;
    g.chain('red', letters[char].map(([x, y]) => [9.6 - i * 1.60 - x * 1.15, 3.87 + y * .92, -22.10]), .12);
  }
  g.beam('red', [6.0, 4.98, -22.10], [5.64, 5.19, -22.10], .10);
}

export function gorreana(g, { parts }, entry, tier, ctx) {
  const factory = boxFor(parts.factory);
  footprint(g, factory, 'white', 'tile', factory.foot, 5.12, 3.31, 0);
  g.group.children[0].name = 'Surveyed factory walls';
  if (ctx.w248Bootstrap) {
    const grid = parts.grid, heights = grid.values;
    holdGardenBounds(g.group.children[0].geometry, [
      [grid.x, grid.z, Math.min(...heights) / 100],
      [grid.x + grid.step * (grid.w - 1), grid.z + grid.step * (grid.h - 1), Math.max(...heights) / 100],
    ]);
    return;
  }
  for (const x of tier === 2 ? [-7.5, 0, 7.5] : [-14.0, -9.0, -4.5, 0, 4.5, 9.0, 14.0]) {
    g.box('dark', x, 1.15, -22.05, 1.3, 1.64, .18);
  }
  if (tier < 2) factorySign(g);
  teaMesh(g, parts, tier);
}

// The engine estimates the tile's culling box before mounting the idle tiers.
// Include surveyed extents on the initial body so a view from an adjacent
// tile can still see the gardens or the fields after their detail arrives.
function holdGardenBounds(geometry, ...controls) {
  geometry.computeBoundingBox?.();
  const box = geometry.boundingBox;
  if (!box) return;
  for (const points of controls) for (const [x, z, y] of points) {
    box.min.x = Math.min(box.min.x, x - 3);
    box.min.y = Math.min(box.min.y, y - 1);
    box.min.z = Math.min(box.min.z, z - 3);
    box.max.x = Math.max(box.max.x, x + 3);
    box.max.y = Math.max(box.max.y, y + 4);
    box.max.z = Math.max(box.max.z, z + 3);
  }
}
