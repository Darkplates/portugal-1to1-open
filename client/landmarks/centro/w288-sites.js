import { archCurve } from '../geometry.js';
import { at, footprint } from './geometry.js';
import { edgeFrame, insetFromEdge, pitched, slab } from './w237-geometry.js';
import { crenellate, gate, openedShell, ribbon, splitAtGates } from './w288-masonry.js';
import { centumDetail, centumTower } from './centum-tower.js';

const flat = (g, part, height, wall = 'stone', roof = 'trim') =>
  footprint(g, { ...part, y: part.foot }, wall, part.y + height - part.foot, roof);

function facing(ring, x, z) {
  let best = -Infinity, selected = 0;
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const score = (-dz * x + dx * z) / Math.hypot(dx, dz);
    if (score > best) [best, selected] = [score, i];
  }
  return selected;
}

function facade(g, ring, i, y = 0) {
  return edgeFrame(g, ring[i], ring[(i + 1) % ring.length], y);
}

export function centum(g, site, tier) {
  const [tower, ...rooms] = site.parts;
  if (tier !== undefined) return centumDetail(g, tower, tier);
  centumTower(g, tower);
  for (const room of rooms) {
    ribbon(g, room.perimeter, .66, (p, i) => .45 + .22 * Math.sin(i * 1.8), 'trim');
  }
  const east = rooms[0].perimeter;
  for (const [i, j] of [[4, 39], [9, 35], [12, 33], [15, 30], [18, 24]]) {
    ribbon(g, [east[i], east[j]], .49, .43, 'trim');
  }
}

function manuelineWindow(f, tier) {
  const bottom = 9.25, width = 1.62;
  f.box('trim', 0, bottom - .37, .22, 2.65, .25, .92);
  f.box('stone', 0, bottom - .12, .55, 2.65, .27, .23);
  for (const side of [-1, 1]) {
    f.box('stone', side * 1.23, bottom - .12, .26, .21, .29, .69);
    f.beam('trim', [side * .87, bottom - .95, .03], [side * .87, bottom - .30, .58], .27, .28);
    const points = archCurve(.78, .62, true, tier === 0 ? 10 : 6)
      .map(([x, h]) => [x + side * .423, bottom + 1.25 + h, .13]);
    f.chain('trim', [[side * .423 - .39, bottom, .13], ...points,
      [side * .423 + .39, bottom, .13]], .115, .105);
  }
  f.chain('trim', archCurve(width + .30, 1.08, true, tier === 0 ? 12 : 6)
    .map(([x, y]) => [x, bottom + 1.22 + y, .115]), .13, .14);
  if (tier === 0) {
    f.beam('trim', [0, bottom + 1.65, .17], [0, bottom + 2.49, .20], .105, .11);
    for (const side of [-1, 1]) f.ball('trim', side * .95, bottom + 1.30, .17, .15, .12, .12);
  }
  // Ember R9 (Pinhel keep south window): a deeper dressed sill
  // below the Manueline window at near and middle range.
  if (tier < 2) f.box('trim', 0, bottom - .62, .18, 2.9, .22, .4);
}

function clockTower(g, tower) {
  // The mapped trig station gives 19.87 m. The 1805 clock tower has a stone
  // spire and a west-facing clock, distinct from the castellated citadel towers.
  const body = 15.11, ring = tower.rings[0].slice(0, 4), [x, z] = tower.at;
  const west = facing(ring, -1, 0);
  openedShell(g, ring, tower.foot, ring.map(() => tower.y + body), .73,
    Object.fromEntries(ring.map((_, i) => [i, [[.5, 1.18, tower.y + 12.30, tower.y + 14.19]]])));
  const f = facade(g, ring, west, tower.y);
  f.profile('trim', Array.from({ length: 16 }, (_, i) =>
    [.60 * Math.cos(i * Math.PI / 8), 11.15 + .60 * Math.sin(i * Math.PI / 8)]), .065, .11);
  f.beam('detail', [0, 11.15, .13], [.21, 11.53, .13], .063);
  f.beam('detail', [0, 11.15, .13], [-.30, 11.03, .13], .063);
  // Ember R9 (Pinhel clock tower west face): a sill under the
  // clock and flanking pilaster strips.
  f.box('trim', 0, 10.3, .08, 1.8, .2, .25);
  for (const s of [-1, 1]) f.box('trim', s * .95, 10.4, .06, .24, 1.5, .2);
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length], side = facade(g, ring, i, tower.y);
    const span = Math.hypot(a[0] - b[0], a[1] - b[1]);
    side.box('trim', 0, body - .19, 0, span, .29, .33);
    side.chain('trim', archCurve(1.19, .40, false, 6)
      .map(([u, v]) => [u, 13.81 + v, .03]), .15);
    // Ember R9: a sill under each belfry opening and corner strips
    // grounded at the foot of the clock tower shaft.
    side.box('trim', 0, 12.05, .06, 1.9, .2, .3);
    for (const s of [-1, 1]) side.box('trim', s * (span / 2 - .3), -.6, .02, .36, 14.2, .3);
    // Ember R9: a shaft course at mid-height breaks the plain
    // clock tower faces.
    side.box('trim', 0, 7.6, .04, span, .28, .3);
    const cornerX = a[0] + (x - a[0]) * .10, cornerZ = a[1] + (z - a[1]) * .10;
    g.cylinder('trim', cornerX, tower.y + body, cornerZ, .30, .98, 4, .11);
  }
  g.cylinder('stone', x, tower.y + body, z, 1.41, 3.65, 6, .16);
  g.ball('trim', x, tower.y + 18.81, z, .20);
  const frame = at(g, { x, z, y: tower.y, yaw: 0 });
  frame.beam('detail', [0, 18.8, 0], [0, 19.87, 0], .05);
  frame.profile('detail', [[-.39, 19.50], [-.23, 19.77], [-.10, 19.62], [.13, 19.64],
    [.27, 19.81], [.38, 19.75], [.25, 19.51], [.05, 19.45]], 0, .034);
}

export function pinhel(g, site, tier) {
  const [keep, prison, clock] = site.parts;
  const ring = keep.rings[0], south = facing(ring, 0, 1);
  if (tier !== undefined) {
    manuelineWindow(facade(g, ring, south), tier);
    if (tier < 2) {
      for (const i of [facing(ring, -1, 0), facing(ring, 1, 0)]) {
        const f = facade(g, ring, i);
        f.box('stone', 0, 17.0, .35, 1.9, .88, .92);
        for (const x of [-.64, .64]) f.beam('trim', [x, 16.05, 0], [x, 17, .66], .23);
        f.box('detail', -.78, 5.45, .035, .22, 1.38, .09);
        // Ember R9 (Pinhel keep east/west faces): a sill under the
        // high stone light and pilaster strips linking it to the
        // lower slit.
        f.box('trim', 0, 16.68, .4, 2.3, .2, .95);
        for (const x of [-.95, .95]) f.box('stone', x, 3.9, .3, .28, 12.6, .5);
      }
    }
    return;
  }
  openedShell(g, ring, keep.foot, ring.map(() => 19.65), 1.35,
    { [south]: [[.5, 1.64, 9.25, 11.21], [.80, .30, 4.3, 5.88]] });
  // Ember R9 (Pinhel keep south face, common shell): a ledge below
  // the offset slit door and corner strips closing the front below
  // the terrace slab.
  {
    const a = ring[south], b = ring[(south + 1) % ring.length];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const f = facade(g, ring, south);
    f.box('trim', .3 * span, 3.95, .25, 1.5, .22, .5);
    for (const s of [-1, 1]) f.box('trim', s * (span / 2 - .35), .4, .05, .4, 17.8, .3);
    for (const s of [-1, 1]) f.box('trim', .3 * span + s * .6, 4.3, .15, .3, 1.6, .3);
  }
  // Ember R9: a projecting band below the keep terrace on every
  // face, closing the silhouette above the Manueline window.
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    facade(g, ring, i).box('trim', 0, 17.95, .05, span, .35, .35);
  }
  const terrace = ring.map(point => point.map(v => v * .90));
  slab(g, 'trim', [terrace], () => 18.45);
  crenellate(g, ring, 19.65, tier);
  flat(g, prison, 17.2);
  crenellate(g, prison.rings[0], prison.y + 17.2, tier);
  const prisonFront = facade(g, prison.rings[0], 1, prison.y);
  prisonFront.profile('detail', [[-.42, 7.7], [.42, 7.7], [.42, 9.1], [0, 9.76], [-.42, 9.1]], .045, .12);
  // Ember R9 (Pinhel prison front): a sill under and a lintel over
  // the pointed light, with flanking granite strips grounded at
  // the foot of the prison block.
  prisonFront.box('trim', 0, 7.42, .12, 1.35, .2, .3);
  prisonFront.box('trim', 0, 10.02, .1, 1.15, .18, .26);
  for (const s of [-1, 1]) prisonFront.box('trim', s * .85, -1.2, .08, .3, 8.6, .22);
  // Ember R9: a trim band below the prison parapet on every face.
  for (let i = 0; i < prison.rings[0].length; i++) {
    const a = prison.rings[0][i], b = prison.rings[0][(i + 1) % prison.rings[0].length];
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
    facade(g, prison.rings[0], i, prison.y).box('trim', 0, 16.55, .05, span, .35, .35);
  }
  clockTower(g, clock);

  const [curtain, clockApproach] = site.paths;
  const { walls, gates } = splitAtGates(curtain.points, site.entrances, 5.3);
  for (const wall of walls) ribbon(g, wall, 1.17, 2.75);
  for (const entry of gates) gate(g, entry.a, entry.b, entry.at[2], 3.28, 2.35, 1.30,
    4.27, 1.19, entry.ref !== 9135467250, tier);
  ribbon(g, clockApproach.points, 1.17, 2.75);
}

export function dornes(g, site, tier) {
  const [tower, church, museum] = site.parts;
  // OSM has an additional vertex where the external stair meets its wall.
  const ring = tower.rings[0].filter((_, i) => i !== 1);
  const north = facing(ring, 0, -1), west = facing(ring, -1, 0);
  const body = church.rings[0];
  if (tier !== undefined) {
    if (tier < 2) {
      const bell = facade(g, ring, west);
      bell.cylinder('detail', -.1, 13.72, -.33, .35, 1.03, tier === 0 ? 10 : 6, .58);
    }
    if (tier === 0) {
      const front = facade(g, body, 0, church.y);
      for (const x of [-.61, .61]) front.ball('trim', x, 2.96, .18, .16, .27, .15);
      const entry = facade(g, ring, north);
      for (const x of [-.43, -.10]) entry.ball('stone', x, 4.26, .152, .10, .09, .034);
    }
    return;
  }
  openedShell(g, ring, tower.foot, ring.map(() => 17.35), 1.16,
    { [north]: [[.46, 1.02, 2.01, 4.12]], [west]: [[.47, 1.04, 13.44, 15.42]] });
  for (const [i, [x, z]] of ring.entries()) {
    g.box('trim', x * .985, tower.foot, z * .985, .31, 17.32 - tower.foot, .31, i * .43);
    const u = ring[(i + 1) % ring.length];
    // The pentagonal limestone frieze and cornice are continuous at the
    // corners. Keep the lip under the existing eaves and surveyed summit.
    facade(g, ring, i).box('trim',0,16.95,.015,Math.hypot(u[0]-x,u[1]-z),.29,.21);
    g.triangle('roof', [x * 1.03, 17.28, z * 1.03], [u[0] * 1.03, 17.28, u[1] * 1.03], [0, 19.78, -.30]);
  }
  const entry = facade(g, ring, north);
  const [northX,northZ] = ring[north], [nextX,nextZ] = ring[(north + 1) % ring.length];
  const doorX = (0.46 - 0.5) * Math.hypot(nextX - northX, nextZ - northZ);
  for (const side of [-1, 1]) entry.box('trim', doorX + side * .595, 2.01, .02, .17, 2.11, .26);
  entry.box('trim', doorX, 4.10, .02, 1.39, .24, .26);
  const steps = 10;
  for (let i = 0; i < steps; i++) {
    const high = 2.03 * (i + 1) / steps;
    entry.box('trim', -.22, -.26, 3.8 - 3.55 * (i + .5) / steps, 1.21, high + .26, 3.55 / steps + .018);
  }
  entry.box('trim', -.28, 4.12, .02, 1.40, .27, .25);
  const naveAngle = -0.162;
  // The museum is mapped as a part of the church. Split the shell along the
  // shared mapped seam, keeping its lower roof outside the main nave.
  const seam = museum.rings[0].slice(0, 5).reverse();
  const nave = [...body.slice(0, 10), ...seam, ...body.slice(17)];
  pitched(g, { ...church, rings: [nave] }, 'plaster', 'roof', church.foot, church.y + 6.72, 2.72, naveAngle);
  pitched(g, museum, 'plaster', 'roof',
    museum.foot, church.y + 4.82, 1.20, naveAngle);
  const front = facade(g, body, 0, church.y);
  front.box('detail', 0, -.03, .04, 1.45, 2.55, .13);
  for (const x of [-.84, .84]) front.box('trim', x, -.09, .12, .24, 2.8, .28);
  front.box('trim', 0, 2.51, .15, 2.25, .25, .38);
  front.box('trim', 1.52, 1.63, .065, .48, .71, .12);
  front.box('detail', -.08, 4.78, .045, .48, .76, .11);
  ribbon(g, site.adro.slice(3, 7), .32, .43);
}

function pillory(g, part, detail = false) {
  const [x, z] = part.at, y = part.y;
  if (!detail) {
    flat(g, part, .23, 'stone');
    // Ember s0-r51: two dressed steps widen the pillory foot.
    g.box('trim', x, y + .02, z, 3.3, .2, 3.3);
    g.box('trim', x, y + .2, z, 2.2, .18, 2.2);
    // A 7 m octagonal column, open cage and forked weather vane.
    for (const [index, radius] of [1.32, 1.10, .89, .65].entries()) {
      g.cylinder('stone', x, y + .20 + index * .22, z, radius, .225, 8, 1, Math.PI / 8);
    }
    g.cylinder('stone', x, y + 1.06, z, .225, 4.09, 8, .84);
    g.cylinder('trim', x, y + 5.12, z, .28, .42, 8, 1.57);
    g.cylinder('stone', x, y + 5.49, z, .46, .10, 8);
    g.cylinder('stone', x, y + 6.33, z, .42, .34, 8, .28);
  }
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4;
    const p = (r, h, spin) => [x + r * Math.cos(angle + spin), y + h, z + r * Math.sin(angle + spin)];
    if (detail) g.chain('trim', [p(.40, 5.58, 0), p(.46, 5.88, .15),
      p(.44, 6.13, -.15), p(.36, 6.36, 0)], .045, .045, true);
    else g.beam('trim', p(.40, 5.58, 0), p(.36, 6.36, 0), .056);
  }
  if (detail) {
    // Ember s0-r51: corbel blocks ring the cage foot at near range.
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4 + Math.PI / 8;
      g.box('stone', x + Math.cos(a) * .5, y + 4.95, z + Math.sin(a) * .5, .18, .3, .18);
    }
    return;
  }
  g.beam('detail', [x, y + 6.55, z], [x, y + 7, z], .05);
  const flag = at(g, { x, z, y, yaw: 33 });
  flag.profile('detail', [[0, 6.79], [.38, 6.76], [.28, 6.86], [.42, 6.96], [0, 6.97]], 0, .03);
}

// Two wall traces meet the Porta do Sol. Leave both approaches open,
// but put the stone arch on the outer trace only.
const MENDO_GATE_WALLS = new Map([
  [625681935, new Set([5908983928, 5908983916])],
  [625681949, new Set([5908983915])],
  [625681955, new Set([5908983929])],
  [625732319, new Set([5908983916])],
]);

export function mendo(g, site, tier) {
  const [chapel, column, north] = site.parts;
  const path = id => site.paths.find(p => p.ref === id).points;
  const [, , gateY] = site.entrances[0].at;
  const [left, right] = [[39.83, -210.15], [45.52, -208.97]];
  const f = edgeFrame(g, left, right, gateY);
  if (tier !== undefined) {
    if (tier < 2) for (const side of [-1, 1]) for (const leg of [-.36, .34]) {
      f.box('stone', side * 2.58, (side < 0 ? -.66 : -.12) - .12, -2.78 + leg, .53, .36, .27);
    }
    if (tier === 0) pillory(g, column, true);
    return;
  }
  const northRing = [[41.74, -220.64], [35.73, -223.95], [30.94, -220.24],
    [30.98, -215.07], left, [43.14, -212.96], [45.53, -216.78]];
  flat(g, { ...north, rings: [northRing] }, 8.0, 'stone', 'stone');
  const southPath = path(625681944), southRing = southPath.map(p => p.slice(0, 2));
  flat(g, { rings: [southRing], y: gateY, foot: Math.min(...southPath.map(p => p[2])) - .65 },
    7.5, 'stone', 'stone');
  gate(g, left, right, gateY, 3.43, 2.17, 1.83, 6.7, 2.0, true, tier);
  f.profile('trim', [[-.40, 4.89], [.40, 4.89], [.32, 5.58], [0, 5.80], [-.32, 5.58]], -1.07, .13);
  for (const side of [-1, 1]) {
    const x = side * 2.58, y = side < 0 ? -.66 : -.12, z = -2.78;
    f.box('stone', x, y - .43, z, .88, .32, 1.58, side * .18);
    f.ball('stone', x, y + .32, z, .38, .30, .69);
    f.box('stone', x, y + .11, z - .53, .41, .40, .32, side * .17);
    // Ember s0-r51: dressed base and cap slabs on the berrão pedestals.
    f.box('trim', x, y - .52, z, 1.04, .16, 1.74, side * .18);
    f.box('trim', x, y - .14, z, 1.02, .15, 1.72, side * .18);
  }
  // Ember s0-r51: threshold steps before the Porta do Sol, dressed
  // jamb strips with capitals, voussoir blocks and a keystone on the
  // arch front, and corbels carrying the shield panel above it.
  f.box('trim', 0, -.55, -3.3, 4.2, .22, 1.0);
  f.box('trim', 0, -.38, -2.95, 3.4, .2, .75);
  for (const side of [-1, 1]) {
    f.box('trim', side * 1.98, -.55, -1.06, .34, 3.4, .16);
    f.box('trim', side * 1.98, 2.86, -1.08, .52, .3, .2);
    f.box('trim', side * 1.98, -.55, -1.08, .5, .28, .2);
  }
  for (const [vx, vh] of archCurve(3.43, 1.83, true, 12).filter((_, i) => i % 2 === 0))
    f.box('trim', vx, 2.07 + vh, -1.12, .38, .5, .16);
  f.box('trim', 0, 3.8, -1.14, .42, .7, .18);
  for (const cx of [-1.1, -.55, .55, 1.1]) f.box('trim', cx, 4.55, -1.1, .3, .32, .18);

  const keepTrace = path(625689147);
  ribbon(g, keepTrace, 1.15, (_, i) => 1.15 + .63 * Math.sin(i * 1.9) ** 2);
  const [a, b] = [keepTrace[0], keepTrace.at(-1)];
  ribbon(g, [b, a], .85, .66);
  const chapelPath = chapel.rings[0].map(([x, z]) => [x, z, chapel.y]);
  ribbon(g, [...chapelPath, chapelPath[0]], .67, (_, i) => 1.3 + .82 * Math.sin(i * .83) ** 2);
  for (const { ref, points } of site.paths) {
    if ([625689147, 625681944].includes(ref)) continue;
    const summit = ref === 625681935 || ref === 625681949;
    const gateIds = MENDO_GATE_WALLS.get(ref);
    if (!gateIds) {
      ribbon(g, points, .81, 2.32);
      continue;
    }
    const { walls, gates } = splitAtGates(points, site.entrances.filter(entry => gateIds.has(entry.ref)), 4.15);
    for (const wall of walls) ribbon(g, wall, summit ? .94 : .81, summit ? 1.38 : 2.32);
    for (const entry of gates) {
      if (summit && entry.ref === 5908983916) continue;
      gate(g, entry.a, entry.b, entry.at[2], 2.40, 1.53, 1.20, 3.26, 1.02, entry.ref !== 5908983915, tier);
    }
  }
  pillory(g, column);
}
