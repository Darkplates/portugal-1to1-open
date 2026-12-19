import { archCurve } from './geometry.js';
import { along, facade, outerWalls, planVolume } from './icon-geometry.js';

export const STONE = 'limestone';
export const WEATHERED = 'weatheredLimestone';

export function volume(g, name, stone, rings, low, high) {
  planVolume(g, stone, rings[0], low, high, rings.slice(1));
  g.group.children.at(-1).name = name;
}

export function terrace(g, name, ring, low, high, detail, pierced = true) {
  volume(g, name, STONE, [ring], low, high - .18);
  volume(g, name + ' coping', WEATHERED, [ring], high - .18, high);
  if (pierced) outerWalls(g, ring).forEach(wall => balustrade(wall, high, detail));
}

export function balustrade(wall, height, detail, width = wall.width, stone = STONE, cap = WEATHERED) {
  wall.box(stone, 0, height, 0, width + .19, .23, .42);
  if (detail === 2) return;
  wall.box(cap, 0, height + 1.03, 0, width + .19, .22, .45);
  const count = Math.max(1, Math.round(width / (detail ? 3.5 : 1.55)));
  const step = width / count;
  for (let i = 0; i < count; i++) {
    const x = step * (i + .5) - width / 2;
    wall.box(stone, x, height + .23, 0, .23, .82, .25);
    if (detail === 0) {
      wall.beam(stone, [x, height + .44, 0], [x - step * .49, height + .97, 0], .115, .18);
      wall.beam(stone, [x, height + .44, 0], [x + step * .49, height + .97, 0], .115, .18);
    }
  }
}

export function pinnacle(g, x, y, z, h, detail, radius = .6) {
  const key = 'gothic-pinnacle-tip';
  if (!g.primitives.has(key)) {
    const tip = new g.THREE.CylinderGeometry(.04, 1, 1, 4);
    tip.name = key;
    g.primitives.set(key, tip);
  }
  const top = detail ? h : h * .61;
  g.instance(WEATHERED, key, [x, y + h - top / 2, z], [radius, top, radius], Math.PI / 4);
  if (detail) return;
  g.box(STONE, x, y, z, radius * 2.2, h * .33, radius * 2.2);
  g.box(WEATHERED, x, y + h * .30, z, radius * 2.5, h * .09, radius * 2.5);
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const t of [.5, .65, .8]) {
      const base = [x + dx * radius * (1.17 - t), y + h * t, z + dz * radius * (1.17 - t)];
      const tip = [base[0] + dx * radius * .31, base[1] + h * .10, base[2] + dz * radius * .31];
      g.beam(WEATHERED, base, tip, radius * .21, radius * .25);
    }
  }
}

export function lancetFace(g, wall, { y, width, spring, rise, depth = .17, detail, lights = 3 }) {
  const height = spring + rise;
  const ratio = rise / height > .34 ? .39 : .27;
  const key = `lancet-${ratio}-${detail}`;
  if (!g.primitives.has(key)) {
    const points = archCurve(1, .80, true, detail ? 6 : 12).map(([x, h]) => [x, h * (ratio / .80) + 1 - ratio]);
    g.primitives.set(key, g.extrude([[-.5, 0], ...points, [.5, 0]], 1));
  }
  const a = wall.point(0, 0), b = wall.point(1, 0);
  const yaw = -Math.atan2(b[2] - a[2], b[0] - a[0]);
  // Both layers use the same normalized cutting profile, across every bay width.
  g.instance(STONE, key, wall.point(0, y - .12, depth - .13), [width * 1.18, height + .33, .18], yaw);
  g.instance('dark', key, wall.point(0, y, depth + .051), [width, height, .025], yaw);
  if (detail === 2) return;
  const z = depth + width * .06;
  for (let i = 1; i < lights; i++) {
    const x = width * (i / lights - .5);
    wall.beam(STONE, [x, y+.10, z], [x, y+spring+rise*.33, z], width * .045);
    if (detail) continue;
    const direction = Math.sign(x);
    wall.beam(STONE, [x, y+spring+rise*.19, z], [x - direction * width * .19, y+spring+rise*.44, z], width*.036);
    wall.beam(STONE, [x, y+spring+rise*.33, z], [x*1.35, y+spring+rise*.55, z], width*.036);
    wall.beam(STONE, [x*1.35, y+spring+rise*.55, z], [x*.43, y+spring+rise*.76, z], width*.036);
  }
  wall.box(WEATHERED, 0, y - .18, z, width * 1.23, .22, .36);
}

// Shared unit head scaled along the arcade, so unequal bays still batch.
export function arcade(g, a, b, { base, height, bays, detail, pointed = true, depth = .8, stone = STONE,
  screen = false }) {
  const wall = along(g, a, b);
  const step = wall.width / bays;
  const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
  const spring = height * (pointed ? .58 : .65);
  const key = `arcade-${pointed}-${detail}`;
  if (!g.primitives.has(key)) {
    const gap = .81, rise = pointed ? .30 : .24;
    const curveRise = pointed ? .66 : rise;
    const curve = archCurve(gap, curveRise, pointed, detail ? 4 : 10)
      .map(([x, y]) => [x, y * (rise / curveRise)]);
    g.primitives.set(key, g.extrude([[-.5, 0], ...curve, [.5, 0], [.5, .38], [-.5, .38]], 1));
  }
  for (let i = 0; i < bays; i++) {
    const x = step * (i + .5) - wall.width / 2;
    const archRange = height - spring;
    // The arch geometry uses normalized rise and crown values independently of spring height.
    g.instance(stone, key, wall.point(x, base + spring, -depth / 2), [step, archRange / .38, depth], yaw);
    wall.box(stone, x - step / 2, base, 0, step * .19, spring, depth);
    if (screen && !detail) {
      wall.box(stone, x - step * .135, base + .85, 0, step * .035, spring * .72, .24);
      wall.box(stone, x + step * .135, base + .85, 0, step * .035, spring * .72, .24);
      wall.box(stone, x, base + .78, 0, step * .81, .21, .29);
      wall.beam(stone, [x - step * .135, base + spring*.7, 0], [x, base + spring * 1.1, 0], .17);
      wall.beam(stone, [x + step * .135, base + spring*.7, 0], [x, base + spring * 1.1, 0], .17);
    }
  }
  wall.box(stone, wall.width / 2, base, 0, step * .19, spring, depth);
}

export function buttress(g, x, z, base, top, yaw, stone = STONE) {
  const f = facade(g, x, z, yaw);
  const h = top - base;
  f.box(stone, 0, base, .30, 1.62, h*.49, 1.75);
  f.box(stone, 0, base+h*.47, .12, 1.29, h*.33, 1.40);
  f.box(stone, 0, base+h*.78, -.05, .96, h*.22, 1.04);
  f.box(stone, 0, base+h*.46, .22, 1.66, .32, 1.72);
  return f;
}
