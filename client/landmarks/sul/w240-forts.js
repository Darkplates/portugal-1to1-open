import { battery, casemates, silvesTower } from './w345-r18.js';
import { archCurve } from '../geometry.js';
import { distance, inset, Masonry, mix, ordered } from './w240-masonry.js';

const ringOf = part => part.rings[0];
const floor = point => point[2] - .8;
const pointAt = (a, b, point) => {
  const len = distance(a, b);
  return ((point[0] - a[0]) * (b[0] - a[0]) + (point[1] - a[1]) * (b[1] - a[1])) / len ** 2;
};

function ruinedLoop(stone, trace, detail, tier) {
  const ring = ordered(trace), back = inset(ring, .95);
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const a = ring[i], b = ring[j], c = back[i], d = back[j];
    const len = distance(a, b);
    const count = tier > 0 ? 1 : Math.max(1, Math.ceil(len / (detail > 1 ? 2 : 3.2)));
    for (let k = 0; k < count; k++) {
      const t0 = k / count, t1 = (k + 1) / count;
      const p = mix(a, b, t0), q = mix(a, b, t1);
      const height = t => .45 + 2.45 * (.5 + .5 * Math.sin(i * 2.37 + t * 7.3)) ** 1.65;
      // The short segments on the east remain only as low foundations.
      const scale = i % 7 === 0 ? .25 : 1;
      stone.builder.traceFoundation?.({
        role: 'ruined curtain', a: [p[0], floor(p), p[1]], b: [q[0], floor(q), q[1]],
      });
      stone.course('sandstone', p, q, mix(c, d, t0), mix(c, d, t1),
        floor(p), floor(q), p[2] + scale * height(t0), q[2] + scale * height(t1), true);
    }
  }
}

export function santoAlberto(g, plan, tier) {
  const stone = new Masonry(g);
  ruinedLoop(stone, ringOf(plan.parts.fort), g.detail, tier);
  casemates(stone,tier);
  // The tile retains the islet's plateau. Only reinforce rocky coastline reaches
  // where the surveyed coast is backed by a measured rise within ten metres.
  const coastline = ringOf(plan.parts.coast);
  const winding = ordered(coastline) === coastline ? 1 : -1;
  for (const [edge, count, section, ground, left, right] of plan.shelfProfiles) {
    const start = coastline[edge], end = coastline[(edge + 1) % coastline.length];
    const len = distance(start, end), nx = (start[1] - end[1]) / len * winding,
      nz = (end[0] - start[0]) / len * winding;
    const centre = (section + .5) / count, span = .44 / count;
    const top = Math.min(1.35, Math.max(.38, ground + .44));
    const point = (t, inset, y) => [start[0] + (end[0] - start[0]) * t + nx * inset,
      y, start[1] + (end[1] - start[1]) * t + nz * inset];
    const a = point(centre - span, .2, -.55 - plan.groundM), b = point(centre + span, .2, -.55 - plan.groundM);
    const c = point(centre - span, 1.45, .8 * top - plan.groundM);
    const d = point(centre + span, 1.45, top - plan.groundM);
    const e = point(centre - span * .8, 6, left - .18), f = point(centre + span * .8, 6, right - .18);
    stone.quad('strata', a, c, d, b);
    stone.quad('strata', c, e, f, d);
    if (tier === 0) {
      stone.triangle('strata', a, e, c);
      stone.triangle('strata', b, d, f);
    }
  }
  stone.finish();
}

export function queimada(g, { parts }, tier) {
  const stone = new Masonry(g), wall = ordered(ringOf(parts.fort));
  const entryA = wall.find(p => p[0] > -10 && p[0] < -7 && p[1] > 12 && p[1] < 14);
  const entryB = wall.find(p => p[0] > 9 && p[0] < 11 && p[1] > 12 && p[1] < 14);
  const isEntry = (a, b) => [a, b].includes(entryA) && [a, b].includes(entryB);
  const [a, b] = wall.some((p, i) => p === entryA && wall[(i + 1) % wall.length] === entryB)
    ? [entryA, entryB] : [entryB, entryA];
  const walk = 4.7;
  stone.wall('sandstone', wall, { width: .72, bottom: floor, top: () => walk + .92, omit: isEntry });
  const mapped = ringOf(parts.fort);
  const bastions = [[2, 3, 4, 5, 6], [7, 8, 9, 10, 11]];
  for (const indices of bastions) {
    const trace = indices.map(i => mapped[i]);
    // The bastion platform and its exterior parapet meet along the mapped trace.
    stone.slab('sandstone', trace, walk);
  }
  const front = stone.gate('sandstone', [a, b], {
    width: 3.05, base: .72, spring: 2.43, rise: .8, top: walk + .92,
    depth: 2.2, segments: [12, 8, 4][tier],
  });
  const portal = archCurve(3.21, .84, false, [12, 8, 4][tier]).map(([x, y]) => front(x, 3.14 + y, -.12));
  g.chain('lioz', [front(-1.605, .75, -.12), ...portal, front(1.605, .75, -.12)], .22);

  battery(stone,tier);
  stone.wall('sandstone', ringOf(parts.ditch), {
    width: .8, bottom: p => p[2] - .95, top: p => p[2] + .46,
    omit: (p, q) => Math.min(p[1], q[1]) > 25 && p[0] * q[0] < 0,
  });
  g.box('paleTimber', .87, .64, 18.8, 3.45, .22, 10.8);
  for (const x of [-.78, 2.5]) {
    g.box('paleTimber', x, 1.62, 18.8, .13, .14, 10.8);
    for (const z of [14.2, 17.4, 20.6, 23.8]) {
      g.box('paleTimber', x, .84, z, .15, .95, .15);
    }
  }
  stone.finish();
}

const mappedTowers = ['women', 'albarranSouth', 'middle', 'albarranNorth', 'keep', 'secret'];
// The remaining projections are recorded in way 55470193 but are not building ways.
const curtainTowers = [[11, 12, 13, 14, 15, 16], [48, 49, 50, 51], [64, 65, 66, 67], [68, 69, 70, 71]];

export function silvesCastle(g, { parts }, tier) {
  const wall = ringOf(parts.outer), stone = new Masonry(g);
  const walkHeight = point => 6.85 + .34 * Math.max(-3, point[2]);
  const towers = [
    ...mappedTowers.map(role => ({ role, trace: ringOf(parts[role]) })),
    ...curtainTowers.map(indices => ({ trace: indices.map(i => wall[i]) })),
  ];
  const gateA = wall[5], gateB = wall[8], gate = ringOf(parts.gate)[0];
  const gateOrder = ordered(wall).indexOf(gateA) < ordered(wall).indexOf(gateB)
    ? [gateA, gateB] : [gateB, gateA];
  const inGate = point => [5, 6, 7, 8].some(index => wall[index] === point);
  const key = ([x, z]) => x + '/' + z;
  const towerVertices = new Map();
  for (const [i, { trace }] of towers.entries()) for (const point of trace) {
    const vertex = key(point);
    towerVertices.set(vertex, (towerVertices.get(vertex) ?? 0) | 1 << i);
  }
  const onTower = (a, b) => Boolean(towerVertices.get(key(a)) & towerVertices.get(key(b)));
  stone.wall('redStone', wall, { width: 2.65, bottom: floor, top: walkHeight,
    omit: (a, b) => (inGate(a) && inGate(b)) || onTower(a, b), crenels: [2.4, 3.25, 0][tier] });
  const gateFront = stone.gate('redStone', gateOrder, {
    fraction: pointAt(...gateOrder, gate), width: 2.7, base: gate[2] + .05,
    spring: 2.48, rise: 1.04, top: 9.5, depth: 4.3, segments: [12, 8, 4][tier], pointed: true,
  });
  if (tier < 2) {
    const trim = archCurve(2.85, 1.06, true, tier === 0 ? 12 : 8)
      .map(([x, y]) => gateFront(x, gate[2] + 2.53 + y, -.11));
    g.chain('redStone', trim, .28);
  }
  for (const { role, trace } of towers) {
    const top = role === 'keep' ? 12.35 : role?.startsWith('albarran') ? 8.4 : 9.15;
    if (role) {
      silvesTower(stone,trace,top,role,tier);
      continue;
    }
    const parapet = tier === 2 ? .72 : .5;
    const ring = ordered(trace);
    const back = inset(ring, .56);
    stone.slab('redStone', ring, top - .015);
    ring.forEach((a, i) => {
      const j = (i + 1) % ring.length, b = ring[j];
      stone.course('redStone', a, b, back[i], back[j], floor(a), floor(b), top + parapet, top + parapet);
      if (tier < 2) stone.merlons('redStone', a, b, top + parapet, top + parapet, 2.65, 1.23 - parapet);
    });
  }
  // The mapped roofs are the small exposed heads of the underground cisterns.
  for (const role of ['moura', 'dogs']) {
    const trace = ringOf(parts[role]), top = Math.max(...trace.map(p => p[2])) + (role === 'moura' ? .4 : .84);
    stone.solid('redStone', trace, floor, top, 'sandstone');
  }
  if (tier < 2) ruinedLoop(stone, ringOf(parts.palace), g.detail, 1);
  else stone.wall('sandstone', ringOf(parts.palace), { width: .6, bottom: floor, top: p => p[2] + .48 });
  stone.finish();
}
