import { cadaval, flor } from './w345-r18.js';
import { archCurve } from '../geometry.js';
import { cross, merlonWall } from './structures.js';
import { Masonry, band, edgeFrame, window } from './w287-masonry.js';
import { addRochaRock, rochaPlateau, rochaWestStairs } from './w287-rocha.js';

const floor = point => point[2] - 1.15;

function stair(g, path, width, tier, rail = true) {
  for (let i = 1; i < path.length; i++) {
    const [x, z, y] = path[i - 1], [u, v, h] = path[i];
    const length = Math.hypot(u - x, v - z);
    const yaw = -Math.atan2(v - z, u - x);
    const count = Math.max(1, Math.ceil(Math.abs(h - y) / [.21, .42, .90][tier]));
    for (let j = 0; j < count; j++) {
      const t = (j + .5) / count, level = y + (h - y) * t;
      g.box('sandstone', x + (u - x) * t, level - .61, z + (v - z) * t, length / count + .025, .61, width, yaw);
    }
    if (rail && tier < 2) {
      const offsetX = -(v - z) * width * .44 / length, offsetZ = (u - x) * width * .44 / length;
      g.beam('sandstone', [x + offsetX, y + .67, z + offsetZ], [u + offsetX, h + .67, v + offsetZ], .18);
      for (let j = 0; j <= count; j += Math.max(1, Math.ceil(count / 5))) {
        const t = j / count;
        g.box('sandstone', x + (u - x) * t + offsetX, y + (h - y) * t, z + (v - z) * t + offsetZ, .16, .69, .16);
      }
    }
  }
}

export function rocha(g, { parts }, tier) {
  const m = new Masonry(g), y = rochaPlateau;
  const { ground, eastStairs } = addRochaRock(g, tier);

  const ring = parts.chapel.rings[0];
  const [a, b] = [ring[9], ring[8]];
  const front = edgeFrame(a, b), porchDepth = 3.65, porchTop = y + 3.08;
  const framePoint = (u, depth) => {
    const [x, , z] = front.at(u, 0, depth);
    return [x, z, y];
  };
  const bay = front.length / 3;
  for (let j = 0; j < 3; j++) {
    const first = framePoint(j * bay, 0), last = framePoint((j + 1) * bay, 0);
    const span = bay - .46;
    m.gate('white', [first, last], { width: span, base: y, spring: 1.66, rise: .82,
      top: porchTop, depth: .34, segments: [16, 10, 6][tier], seat: 'modelled headland' });
    if (tier < 2) band(m, 'sandstone', front, (j + .5) * bay, y + .10, span, 1.56, .82, .13, 10);
  }
  const [porchX, , porchZ] = front.at(front.length / 2, 0, porchDepth / 2);
  g.box('white', porchX, y - .12, porchZ, front.length, .15, porchDepth, front.yaw);
  for (const u of [.16, front.length - .16]) {
    g.box('white', ...front.at(u, y, porchDepth / 2), .34, 3.08, porchDepth, front.yaw);
  }
  for (const u of [bay, 2 * bay]) {
    const [x, , z] = front.at(u, 0, -.09);
    g.cylinder('sandstone', x, y + .10, z, .24, .24, 8);
    g.cylinder('sandstone', x, y + .30, z, .14, 1.31, 8, .83);
    g.cylinder('sandstone', x, y + 1.58, z, .14, .26, 6, 1.68);
    if (tier === 0) {
      for (let i = 0; i < 6; i++) {
        const a = i * Math.PI / 3;
        g.box('sandstone', x + Math.cos(a) * .16, y + 1.68, z + Math.sin(a) * .16, .12, .13, .12);
      }
    }
  }
  g.box('tile', ...front.at(front.length / 2, porchTop, porchDepth / 2), front.length + .18, .16, porchDepth + .15, front.yaw);
  const back = [framePoint(0, porchDepth), framePoint(front.length, porchDepth)];
  const chapel = [back[0], back[1], [4.1, -.2], [1.7, .8], [1.2, 3.3], [-3.6, 3.9], [-4.25, 1.4]];
  m.solid('white', chapel, () => y - .95, y + 4.05);
  m.hip('tile', -.28, y + 4.05, -.74, 8.18, 8.65, 1.17, .45);
  const door = edgeFrame(back[0], back[1]);
  window(g, door, door.length * .50, y + .11, 1.35, 2.22, 'sandstone', 'tile');
  m.solid('white', [[1.7, 3.65], [3.47, 4.85], [3.3, 9.84], [-1.12, 11.12], [-2.02, 5.52]],
    () => y - .95, y + 3.37, 'tile');
  g.lathe('white', -.67, y + 4.90, 2.02, [[1.56, 0], [1.47, .28], [1.12, 1.02], [.72, 1.44], [.06, 1.68]], 8);
  g.lathe('white', 2.36, y + 3.37, 7.3, [[.50, 0], [.45, .28], [.34, 1.95], [.39, 2.03], [.36, 2.21], [.03, 3.62]], 6);
  cross(g, 'sandstone', -.67, y + 6.53, 2.02, .72);

  // The mapped perimeter marks the public route. Model the two low surviving
  // neck returns with a gap at the access, not a continuous defensive curtain.
  const fort = parts.fort.rings[0];
  for (const trace of [fort.slice(16, 20), fort.slice(22, 26), fort.slice(4, 8), fort.slice(30, 34)]) {
    const seated = trace.map(([x, z]) => [x * .66, z, ground(x * .66, z)]).filter(p => p[2] !== undefined);
    merlonWall(g, 'sandstone', seated, { height: .63, thickness: .46, crenels: false, relief: 1, seat: 'modelled headland' });
  }
  stair(g, eastStairs, 1.62, tier, false);
  stair(g, rochaWestStairs, 1.44, tier);
  m.finish();
}

function tiledGable(m, a, b, z0, z1, base, ridge) {
  const x = (a + b) / 2;
  m.quad('tile', [a, base, z0], [a, base, z1], [x, ridge, z1], [x, ridge, z0]);
  m.quad('tile', [x, ridge, z0], [x, ridge, z1], [b, base, z1], [b, base, z0]);
  m.triangle('white', [a, base, z1], [b, base, z1], [x, ridge, z1]);
  m.triangle('white', [b, base, z0], [a, base, z0], [x, ridge, z0]);
}

export function loios(g, { parts }, tier) {
  const m = new Masonry(g), stone = 'evoraAshlar', trim = 'lioz';
  const ring = parts.church.rings[0];
  const [a, b] = [ring[16], ring[15]];
  const f = edgeFrame(a, b), porched = (u, d, h = .60) => {
    const [x, , z] = f.at(u, 0, d);
    return [x, z, h];
  };
  const recess = 3.15, setback = [porched(0, recess), porched(f.length, recess)];
  const nave = [ring[0], ...ring.slice(1, 15), setback[1], setback[0], ring[17]];
  m.solid('white', nave, floor, 10.33, 'tile');
  tiledGable(m, -5.05, 6.60, -13.49, 16.65, 10.33, 12.73);
  m.hip('tile', 1.25, 10.33, -17.90, 8.3, 10.1, 2.1, .52);

  const centre = f.length / 2, porchTop = 9.94, gableTop = 12.87;
  const steps = [18, 12, 8][tier];
  m.gate('white', [porched(0, 0), porched(f.length, 0)], {
    width: 4.62, base: .62, spring: 2.48, rise: 1.08, top: porchTop, depth: .72, segments: steps,
  });
  band(m, trim, f, centre, .62, 4.62, 2.48, 1.08, .22, steps);
  g.box('white', ...f.at(.32, -.3, recess / 2), .64, porchTop + .3, recess, f.yaw);
  g.box('white', ...f.at(f.length - .32, -.3, recess / 2), .64, porchTop + .3, recess, f.yaw);
  g.box('white', ...f.at(centre, 4.39, recess / 2), f.length, porchTop - 4.39, recess, f.yaw);
  g.box(trim, ...f.at(centre, .49, recess / 2), f.length - .36, .14, recess + .12, f.yaw);
  window(g, f, centre, 5.85, 1.43, 2.02, trim);
  g.box(trim, ...f.at(centre, 8.10, -.10), 2.12, .21, .29, f.yaw);
  const pediment = [f.at(1.05, porchTop, -.025), f.at(centre, gableTop, -.025),
    f.at(f.length - 1.05, porchTop, -.025)];
  m.triangle('white', ...pediment);
  m.triangle('white', f.at(1.05, porchTop, .52), f.at(f.length - 1.05, porchTop, .52), f.at(centre, gableTop, .52));
  for (const outer of [pediment[0], pediment[2]]) {
    g.beam(trim, outer, pediment[1], .23, .62);
  }
  g.box(trim, ...f.at(centre, porchTop - .19, -.10), f.length - 1.42, .20, .33, f.yaw);
  g.box(trim, ...f.at(centre, 10.39, -.06), .92, .67, .18, f.yaw);
  cross(g, trim, ...f.at(centre, gableTop - .02, .10), .78);
  for (const u of [.86, f.length - .86]) {
    g.box(trim, ...f.at(u, -.18, -.07), .70, 9.95, .63, f.yaw);
    g.box(trim, ...f.at(u, 9.68, -.12), .96, .29, .76, f.yaw);
    g.cylinder(trim, ...f.at(u, 9.96, -.13), .34, .82, 4, .14);
  }

  // The compact bell bay sits beside the nave roof and above the porch cornice.
  const bellU = f.length - 1.72, bellDepth = 4.40, bellBase = 11.48, bellTop = 14.48;
  g.box('white', ...f.at(bellU, 9.71, bellDepth + .42), 2.26, bellBase - 9.71, 1.36, f.yaw);
  m.gate('white', [porched(bellU - 1.13, bellDepth), porched(bellU + 1.13, bellDepth)], {
    width: 1.19, base: bellBase, spring: 1.19, rise: .55, top: bellTop - .51, depth: .71, segments: steps,
    seat: 'porch cornice',
  });
  const bellFront = edgeFrame(porched(bellU - 1.13, bellDepth), porched(bellU + 1.13, bellDepth));
  band(m, trim, bellFront, bellFront.length / 2, bellBase, 1.19, 1.19, .55, .13, steps);
  g.box(trim, ...f.at(bellU, bellTop - .54, bellDepth + .30), 2.50, .24, 1.30, f.yaw);
  m.hip('tile', ...f.at(bellU, bellTop - .30, bellDepth + .30), 2.54, 1.38, .51, .28);
  g.lathe('dark', ...f.at(bellU, bellBase + .43, bellDepth + .31),
    [[.32, 0], [.31, .07], [.21, .21], [.16, .47], [.10, .54], [.08, .66]], tier === 0 ? 10 : 8);

  const portal = edgeFrame(...setback), portalCentre = portal.length / 2;
  const u = portalCentre, base = .66, spring = 1.90, rise = 1.14, span = 1.91;
  // Recessed pointed door leaf and five stepped archivolts.
  g.box('dark', ...portal.at(u, base, -.09), span, spring, .14, portal.yaw);
  const opening = archCurve(span, rise, true, steps);
  for (let j = 1; j < opening.length; j++) {
    const [a, b] = [opening[j - 1], opening[j]];
    m.triangle('dark', portal.at(u, base + spring, -.164), portal.at(u + a[0], base + spring + a[1], -.164),
      portal.at(u + b[0], base + spring + b[1], -.164));
  }
  for (let j = [0, 0, 2][tier]; j < 5; j++) {
    band(m, trim, portal, u, base - .012 * j, span + .23 * j, spring, rise + .115 * j,
      .12, steps, true, -.18 - .063 * j);
  }
  if (tier < 2) {
    for (const side of [-1, 1]) {
      const shaft = u + side * 1.48;
      g.cylinder('white', ...portal.at(shaft, base + .12, -.46), .091, 1.65, 6);
      g.cylinder(trim, ...portal.at(shaft, base + 1.77, -.46), .14, .18, 6, 1.19);
    }
  }
  for (const i of [1, 3, 4, 6, 9, 11]) {
    const [x, z, y] = ring[i];
    g.box(stone, x, y - .35, z, .76, 8.31, .76);
    if (tier < 2) g.cylinder(stone, x, y + 7.96, z, .53, 1.19, 4, .05);
  }
  cadaval(m,parts,tier);
  m.finish();
}

export function florDaRosa(g, { parts }, tier) {
  const m = new Masonry(g);
  flor(m,parts,tier);
  m.finish();
}
