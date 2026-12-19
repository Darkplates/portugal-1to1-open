import { plaza } from './w345-r21.js';
export { bejaLoggia } from './w345-r17.js';
import { archCurve, finial, hipRoof } from '../geometry.js';
import { archBay, cross, outline, surface } from './structures.js';
import { archedDoor, roof, shell, window } from './wave4-geometry.js';

const TAU = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
const near = (g, tier) => tier === 0 && g.detail >= 2;
const frontOf = ({ front: [a, b] }) => ({ left: a[0], right: b[0], z: a[1],
  ground: x => mix(a[2], b[2], (x - a[0]) / (b[0] - a[0])) });
const frontFrame = { x: 0, z: 0, y: 0, yaw: 0 };

function balcony(g, x, y, z, width, detailed, stone = 'lioz') {
  g.box(stone, x, y - .18, z + .22, width, .16, .63);
  g.box('dark', x, y + .81, z + .515, width, .06, .07);
  const posts = detailed ? 7 : 3;
  for (let i = 0; i < posts; i++) {
    g.box('dark', x + (i / (posts - 1) - .5) * (width - .07), y - .02, z + .515, .035, .86, .045);
  }
  if (detailed) for (const sign of [-1, 1]) {
    g.box('dark', x + sign * (width / 2 - .04), y + .81, z + .27, .045, .06, .51);
  }
}

export function lagosSquare(g, { parts: { hall, sebastiao, square } }, tier) {
  plaza(g,square,'Lagos',tier);
  const { left, right, z, ground } = frontOf(hall);
  const width = right - left, middle = (left + right) / 2;
  const eaves = 10.6;
  shell(g, 'townOchre', hall, eaves);
  hipRoof(g, 'tile', middle, eaves, 0, width + .25, hall.depth + .3, 2.45, .49);
  g.box('townOchre', middle, eaves - .28, z + .1, width + .3, .31, .45);
  g.box('townOchre', middle, 4.33, z + .08, width, .27, .3);
  for (const sign of [-1, 1]) {
    const edge = middle + sign * (width / 2 - .27);
    g.box('townOchre', edge, -.43, z + .1, .52, 10.95, .38);
    if (near(g, tier)) for (let y = .8; y < 10.4; y += .72) {
      g.box('townOchre', edge, y, z + .25, .6, .35, .15);
    }
  }
  for (let i = 0; i < 5; i++) {
    const x = middle + (i - 2) * (width / 5.3);
    if (tier < 2) {
      archedDoor(g, 'townOchre', 'dark', frontFrame, x, 5.08, z + .04, 1.53, 2.0, .69);
      balcony(g, x, 5.08, z + .08, i === 2 ? 2.25 : 1.93, near(g, tier), 'townOchre');
      window(g, 'townOchre', 'dark', frontFrame, x, 8.67, z + .04, 1.11, 1.08);
    } else g.box('dark', x, 5.12, z + .05, 1.58, 2.6, .12);
    if (i || tier < 2) {
      archedDoor(g, 'townOchre', 'dark', frontFrame, x, ground(x), z + .05, i === 2 ? 2.04 : 1.45, 2.16, .55);
    }
  }
  const [x, south, base] = sebastiao.center;
  g.cylinder('dark', x, base - .17, south, 2.28, .32, tier === 0 ? 32 : 16);
  g.cylinder('townOchre', x, base + .13, south, 1.11, .26, tier === 0 ? 24 : 12);
  // A sculptural silhouette in joined stone volumes, with the tall flared coat,
  // upturned face and offset legs readable against the light square.
  g.beam('townOchre', [x - .35, base + .40, south + .24], [x - .20, base + 1.54, south], .33, .38);
  g.beam('townOchre', [x + .29, base + .40, south - .22], [x + .23, base + 1.50, south], .31, .33);
  g.cylinder('townOchre', x, base + 1.21, south, .61, 1.22, tier === 2 ? 6 : 10, .72);
  g.ball('townOchre', x - .12, base + 2.67, south + .09, .27, .36, .29);
  if (tier < 2) {
    g.beam('townOchre', [x - .36, base + 2.30, south], [x - .68, base + 1.70, south + .26], .23, .28);
    g.beam('townOchre', [x + .37, base + 2.28, south], [x + .57, base + 1.81, south - .22], .22, .23);
  }
}

export { gilEanes } from './w345-r19.js';

function archRim(g, material, x, z, spring, span, rise, tier) {
  const segments = tier === 0 ? 12 : 7;
  g.chain(material, archCurve(span, rise, false, segments).map(([u, v]) => [x + u, spring + v, z]), .25, .20);
}

export function bejaPillory(g, { parts: { pillory } }, tier) {
  const [x, z, y] = pillory.center;
  // The stepped plinth and stem also envelope the old generic Heritage
  // representation when a previously baked tile still supplies that point.
  for (let i = 0; i < 4; i++) {
    g.cylinder('lioz', x, y - .16 + .22 * i, z, 1.30 - .16 * i, .23, 8, 1, Math.PI / 8);
  }
  const stages = [[.51, .71], [.51, .92], [.39, 1.05], [.33, 1.26], [.29, 1.4],
    [.31, 2.92], [.36, 3.04], [.43, 3.12], [.45, 3.65], [.33, 3.80], [.29, 3.94], [.18, 4.26], [.095, 4.49]];
  g.lathe('lioz', x, y, z, stages, tier === 0 ? 18 : 8);
  if (tier < 2) {
    g.chain('lioz', Array.from({ length: 19 }, (_, i) => {
      const a = i * Math.PI / 4, r = mix(.34, .095, i / 18);
      return [x + r * Math.cos(a), y + 3.80 + i * .041, z + r * Math.sin(a)];
    }), .066, .066, true);
  }
  const radius = .22, cy = y + 4.65;
  if (tier === 2) g.ball('dark', x, cy, z, radius);
  else for (const axis of [0, 1, 2]) {
    g.chain('dark', Array.from({ length: 13 }, (_, i) => {
      const a = i * TAU / 12, u = radius * Math.cos(a), v = radius * Math.sin(a);
      return axis === 0 ? [x + u, cy + v, z] : axis === 1 ? [x, cy + u, z + v] : [x + u, cy, z + v];
    }), .032, .032, true);
  }
  cross(g, 'dark', x, y + 4.86, z, .40);
}

function cutBehind(ring, z) {
  const result = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    if (a[1] <= z) result.push(a);
    if ((a[1] < z && b[1] > z) || (a[1] > z && b[1] < z)) {
      const t = (z - a[1]) / (b[1] - a[1]);
      result.push([mix(a[0], b[0], t), z, mix(a[2], b[2], t)]);
    }
  }
  return result;
}

export function taviraSquare(g, { parts: { hall, memorial, square } }, tier) {
  plaza(g,square,'Tavira',tier);
  const { left, right, z, ground } = frontOf(hall);
  const width = right - left, eaves = 8.52, upper = 4.36;
  const inner = z - 3.8, lower = Math.min(...hall.rings[0].map(point => point[2])) - .23;
  outline(g, 'white', { rings: [cutBehind(hall.rings[0], inner)] }, lower, upper - lower + .02);
  outline(g, 'white', hall, upper, eaves - upper);
  roof(g, 'tile', hall, eaves, 2.6);
  g.box('lioz', (left + right) / 2, upper - .13, z, width, .21, .47);
  g.box('lioz', (left + right) / 2, eaves - .28, z, width, .27, .45);
  const count = 9, bay = width / count;
  for (let i = 0; i < count; i++) {
    const x = left + (i + .5) * bay, base = ground(x) - .21;
    const span = Math.min(3.12, bay * .68), rise = span * .47;
    const crown = Math.min(upper - .44, base + 4.05), spring = crown - rise;
    archBay(g, 'white', { x, z: z - .44, base, span, width: bay + .01, depth: .88,
      spring: spring - base, rise, top: upper - base + .02 });
    if (tier < 2) archRim(g, 'lioz', x, z + .04, spring, span + .24, rise + .12, tier);
    g.box('lioz', x - bay / 2 + .12, base, z - .18, .66, .39, .87);
    window(g, 'lioz', 'dark', frontFrame, x, 5.1, z + .09, 1.25, 2.34);
    if (tier < 2) balcony(g, x, 5.13, z + .11, 1.95, near(g, tier));
    if (tier === 0) window(g, 'lioz', 'dark', frontFrame, x, base + .68, inner + .02, 1.30, 1.96);
  }
  for (const x of [left + .37, right - .36]) {
    g.box('white', x, ground(x) - .25, (inner + z) / 2, .75, upper - ground(x) + .27, z - inner);
  }
  g.box('lioz', (left + right) / 2, 7.8, z + .15, 1.34, .81, .38);
  const [x, mz, y] = memorial.center;
  for (let i = 0; i < 3; i++) g.box('lioz', x, y - .18 + .19 * i, mz, 3.26 - .44 * i, .23, 3.0 - .41 * i);
  g.box('lioz', x, y + .39, mz, 1.47, 1.02, 1.28);
  g.cylinder('lioz', x, y + 1.42, mz, .61, 2.45, 4, .57, Math.PI / 4);
  if (tier < 2) g.box('dark', x, y + .76, mz + .652, .58, .36, .019);
}

function columnedBandstand(g, part, tier, style) {
  const [x, z, y] = part.center;
  const r = Math.min(part.width, part.depth) / 2;
  const { plinth, skirt, roof: canopy, post, rail, stage, stair } = style;
  const floor = y + stage, eaves = floor + 2.87;
  const sides = 8, angle = Math.PI / 8;
  const point = (i, radius, h) => [x + Math.sin(i * TAU / sides + angle) * radius, h,
    z + Math.cos(i * TAU / sides + angle) * radius];
  g.cylinder(plinth, x, y - .28, z, r * .88, stage + .28, sides, 1, angle);
  g.cylinder(skirt, x, floor - .16, z, r * .93, .17, sides, 1, angle);
  g.cylinder(skirt, x, eaves - .13, z, r, .23, sides, 1, angle);
  g.cylinder(canopy, x, eaves + .1, z, r, .27, sides, .97, angle);
  g.cylinder(canopy, x, eaves + .37, z, r * .97, r * .46, sides, .31, angle);
  g.cylinder(canopy, x, eaves + .37 + r * .46, z, r * .31, r * .20, sides, .045, angle);
  finial(g, post, x, eaves + .37 + r * .66, z, .52, .080);
  for (let i = 0; i < sides; i++) {
    const [px, , pz] = point(i, r * .78, floor);
    g.cylinder(post, px, floor, pz, .084, eaves - floor, tier === 0 ? 10 : 6, .78);
    if (tier < 2) {
      g.cylinder(skirt, px, floor, pz, .135, .23, 8);
      g.cylinder(skirt, px, eaves - .31, pz, .14, .21, 8, 1.23);
      if (near(g, tier)) g.beam(post, point(i, r * .78, eaves - .60), point(i + .26, r * .71, eaves - .06), .065);
    }
    if (i === stair) continue;
    const a = point(i, r * .78, floor + .84), b = point(i + 1, r * .78, floor + .84);
    g.beam(rail, a, b, .065);
    if (tier === 2) continue;
    g.beam(rail, [a[0], floor + .17, a[2]], [b[0], floor + .17, b[2]], .045);
    const bars = near(g, tier) ? 10 : 3;
    for (let j = 1; j <= bars; j++) {
      const t = j / (bars + 1), bx = mix(a[0], b[0], t), bz = mix(a[2], b[2], t);
      g.box(rail, bx, floor + .16, bz, .028, .69, .03);
    }
  }
  const steps = Math.ceil(stage / .195), a = (stair + 1) * TAU / sides;
  const radial = [.92 * r * Math.sin(a), .92 * r * Math.cos(a)];
  for (let i = 0; i < steps; i++) {
    const t = i * .23;
    g.box(plinth, x + radial[0] + t * Math.sin(a), y - .18, z + radial[1] + t * Math.cos(a),
      1.39, .18 + stage * (1 - i / steps), .48, a);
  }
}

export function faroBandstand(g, { parts: { bandstand } }, tier) {
  columnedBandstand(g, bandstand, tier, { plinth: 'brick', skirt: 'white', roof: 'red', post: 'red', rail: 'iron', stage: 1.05, stair: 3 });
}

function quayWalls(g, rows, groundM, tier) {
  const vertices = [], uvs = [];
  const bottom = -groundM - .56;
  const vertex = (x, y, z, u) => {
    vertices.push(x, y, z);
    uvs.push(u * .31, y * .50);
  };
  for (const points of rows) {
    const path = points.filter((_, i) => i % (tier + 1) === 0 || i === points.length - 1);
    const cap = path.map(([x, z, h], i) => {
      const a = path[Math.max(0, i - 1)], b = path[Math.min(i + 1, path.length - 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      return [[x + dz * .43 / length, h + .13, z - dx * .43 / length],
        [x - dz * .43 / length, h + .13, z + dx * .43 / length]];
    });
    let station = 0;
    for (let i = 1; i < path.length; i++) {
      const [x, z, h] = path[i - 1], [ex, ez, eh] = path[i];
      const end = station + Math.hypot(ex - x, ez - z);
      vertex(x, bottom, z, station); vertex(ex, bottom, ez, end); vertex(ex, eh, ez, end);
      vertex(x, bottom, z, station); vertex(ex, eh, ez, end); vertex(x, h, z, station);
      vertex(x, bottom, z, station); vertex(ex, eh, ez, end); vertex(ex, bottom, ez, end);
      vertex(x, bottom, z, station); vertex(x, h, z, station); vertex(ex, eh, ez, end);
      const [water, land] = cap[i - 1], [endWater, endLand] = cap[i];
      vertex(...water, station); vertex(...land, station); vertex(...endLand, end);
      vertex(...water, station); vertex(...endLand, end); vertex(...endWater, end);
      station = end;
    }
    if (tier < 2) g.chain('iron', path.map(([x, z, y]) => [x, y + .9, z]), .055, .055);
    if (tier === 0) for (const [x, z, y] of path) g.box('iron', x, y + .1, z, .07, .81, .07);
  }
  surface(g, 'lioz', vertices, uvs);
}

function hedge(g, beds, tier) {
  const vertices = [], uv = [];
  for (const [x, z, y, length] of beds) {
    const count = Math.ceil(length / (near(g, tier) ? .65 : 1.8));
    function slice(i) {
      const px = x + (i / count - .5) * (length - .34);
      const h = .60 + .13 * Math.sin(i * 1.59 + x) + .064 * Math.cos(i * 3.9 + z);
      const width = .77 + .10 * Math.cos(i * 1.3 + z);
      return [[px, y + .09, z + width], [px, y + h * .65, z + width], [px, y + h, z + width * .45],
        [px, y + h - .03, z - width * .43], [px, y + h * .67, z - width], [px, y + .09, z - width]];
    }
    let a = slice(0);
    for (let i = 1; i <= count; i++) {
      const b = slice(i);
      for (let edge = 0; edge < 5; edge++) {
        for (const p of [a[edge], b[edge], b[edge + 1], a[edge], b[edge + 1], a[edge + 1]]) {
          vertices.push(...p);
          uv.push(p[0] * .7, (p[1] + p[2]) * .7);
        }
      }
      for (const end of [i === 1 ? a : null, i === count ? b : null]) if (end) {
        for (let j = 1; j < 5; j++) for (const p of [end[0], end[end === a ? j : j + 1], end[end === a ? j + 1 : j]]) {
          vertices.push(...p);
          uv.push(p[2], p[1]);
        }
      }
      a = b;
    }
  }
  surface(g, 'gardenLeaf', vertices, uv);
}

export function taviraGarden(g, { parts: { bandstand, basin }, quays, groundM }, tier) {
  columnedBandstand(g, bandstand, tier, { plinth: 'lioz', skirt: 'lioz', roof: 'tile', post: 'iron', rail: 'iron', stage: 1.18, stair: 6 });
  const ring = basin.rings[0].filter((_, i) => i % (2 + tier) === 0);
  // Retain the pool floor and water from Ground; supply a coping on its mapped edge.
  g.chain('lioz', [...ring, ring[0]].map(([x, z, h]) => [x, h + .07, z]), .29, .20);
  quayWalls(g, quays, groundM, tier);
  const beds = [[-36, -4.7, .39, 16], [-35, 7.6, .68, 16],
    [26, -6.0, .32, 18], [27, 7.75, .61, 18], [48, 5.9, .65, 12], [-62, 7.8, .81, 13]];
  for (const [x, z, y, length] of beds) {
    g.box('lioz', x, y - .22, z, length, .40, 2.1);
    if (tier === 2) g.box('gardenLeaf', x, y + .08, z, length - .26, .4, 1.79);
  }
  if (tier < 2) hedge(g, beds, tier);
  // Ember R1: benches by the beds, lioz valance blocks under the
  // bandstand eaves and lamp heads on the quay posts (near tier).
  // All reuse existing instanced material/kind batches.
  if (tier < 2) {
    for (const [x, z, y] of beds) {
      const bz = z + (z >= 0 ? -2.0 : 2.0);
      g.box('lioz', x, y + .28, bz, 2.2, .12, .55);
      for (const s of [-1, 1]) g.box('iron', x + s * .95, y, bz, .09, .28, .45);
    }
    const [bx, bz2, by] = bandstand.center;
    const br = Math.min(bandstand.width, bandstand.depth) / 2;
    const valance = tier === 0 ? 16 : 8;
    for (let i = 0; i < valance; i++) {
      const a = (i + .5) * TAU / valance + Math.PI / 8;
      const px = bx + Math.sin(a) * br * .99, pz = bz2 + Math.cos(a) * br * .99;
      g.box('lioz', px, by + 1.18 + 2.87 - .42, pz, .55, .24, .07, Math.atan2(Math.sin(a), Math.cos(a)));
    }
    if (tier === 0) {
      let post = 0;
      for (const path of quays) for (const [x, z, h] of path) {
        if (post++ % 4) continue;
        g.box('lioz', x, h + .91, z, .22, .26, .22);
        g.box('lioz', x, h + 1.17, z, .3, .07, .3);
      }
    }
  }
}
