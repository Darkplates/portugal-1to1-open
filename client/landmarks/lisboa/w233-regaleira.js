import { archCurve } from '../geometry.js';
import { quad, triangle } from './geometry.js';
import { frontOf } from './wave8-geometry.js';
import { circularRing, edgeBetween, footing, frontAt, grade, pitched } from './w233-geometry.js';

export const WELL_SIDES = 24;
export const WELL_RADIUS = { well: 4.27, well2: 2.49 };

function pinnacle(g, x, y, z, height, width) {
  g.box('lioz', x, y, z, width, height * .38, width);
  g.cylinder('marble', x, y + height * .34, z, width * .72, height * .66, 4, 0, Math.PI / 4);
  if (g.detail === 2) {
    g.box('marble', x, y + .33 * height, z, width * 1.24, .12, width * 1.24);
    g.cylinder('marble', x, y + height * .69, z, width * .30, .15, 4, 1, Math.PI / 4);
  }
}

function stoneStroke(g, project, x, y, xx, yy, width, offset) {
  const length = Math.hypot(xx - x, yy - y);
  if (length < 1e-4) return;
  const dx = (yy - y) * width / length, dy = (x - xx) * width / length;
  quad(g, 'marble', project(x + dx, y + dy, offset), project(xx + dx, yy + dy, offset),
    project(xx - dx, yy - dy, offset), project(x - dx, y - dy, offset));
}

function lancet(g, front, u, base, span, spring, rise, { tracery = false, offset = .07 } = {}) {
  const arch = archCurve(span, rise, true, g.detail === 2 ? 10 : 6);
  const foreground = (x, y, step = 0) => front.point(u + x, base + y, offset + step);
  const outline = [[-span / 2, 0], ...arch.map(([x, y]) => [x, y + spring]), [span / 2, 0]];
  const centre = foreground(0, spring * .55);
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    triangle(g, 'dark', centre, foreground(...b), foreground(...a));
  }
  const width = span > 1.8 ? .10 : .065;
  for (let i = 1; i < outline.length; i++) {
    const [x, y] = outline[i - 1], [xx, yy] = outline[i];
    stoneStroke(g, foreground, x, y, xx, yy, width, .07);
  }
  if (tracery) {
    stoneStroke(g, foreground, 0, 0, 0, spring + .60 * rise, .055, .084);
    for (const sign of [-1, 1]) {
      stoneStroke(g, foreground, 0, spring + .18 * rise, sign * span * .32, spring + .12, .043, .084);
      if (g.detail === 2) {
        stoneStroke(g, foreground, sign * span * .45, spring * .66, sign * span * .37, spring, .035, .16);
        stoneStroke(g, foreground, sign * span * .37, spring, 0, spring + .55 * rise, .035, .16);
      }
    }
  }
}

function crest(g, front, x, y, width, height) {
  const shape = [[-width / 2, 0], [-width * .29, height * .22], [0, height],
    [width * .29, height * .22], [width / 2, 0]].map(([u, v]) => front.point(x + u, y + v, .12));
  triangle(g, 'lioz', shape[0], shape[4], shape[2]);
  g.chain('marble', shape, .23);
  if (g.detail === 2) {
    for (const side of [-1, 1]) for (const fraction of [.24, .43, .62]) {
      const u = x + side * width * (.50 - .32 * fraction);
      g.beam('marble', front.point(u, y + height * fraction, .14),
        front.point(u + side * .17, y + height * fraction + .20, .31), .14);
    }
  }
  const [px, py, pz] = shape[2];
  pinnacle(g, px, py - .12, pz, 1, .30);
}

function octagonalTurret(g, x, y, z) {
  g.cylinder('lioz', x, y - 2.5, z, 2.10, 4.55, 8, 1, Math.PI / 8);
  g.cylinder('marble', x, y + 1.98, z, 2.28, .36, 8, 1, Math.PI / 8);
  g.cylinder('lioz', x, y + 2.32, z, 2.03, 1.98, 8, 1, Math.PI / 8);
  g.cylinder('marble', x, y + 4.26, z, 2.24, .23, 8, 1, Math.PI / 8);
  g.cylinder('tile', x, y + 4.48, z, 2.07, 2.24, 8, .26, Math.PI / 8);
  g.cylinder('marble', x, y + 6.72, z, .56, .28, 8, .20, Math.PI / 8);
  if (!g.detail) return;
  for (let i = 0; i < 8; i++) {
    const angle = i * Math.PI / 4, c = Math.cos(angle), s = Math.sin(angle);
    g.box('dark', x + s * 1.888, y + 2.59, z + c * 1.888, .63, 1.15, .12, angle);
    if (g.detail === 2) {
      const vertex = angle + Math.PI / 8;
      pinnacle(g, x + Math.sin(vertex) * 2.01, y + 4.22, z + Math.cos(vertex) * 2.01, 1.20, .26);
    }
  }
}

function palace(g, part) {
  const y = grade(g, part), ring = part.points[0];
  pitched(g, part, 'lioz', 'tile', footing(g, part), y + 14.35, 3.25);
  // The garden elevation follows both nearly collinear west edges. The
  // angular corner turret is a separate skyline volume rather than a second keep.
  const edge = edgeBetween(ring[0], ring[3]);
  const front = frontOf(g, part, edge);
  const [tx, , tz] = front.point(-5.95, 0, -2.0);
  octagonalTurret(g, tx, y + 16, tz);
  const north = frontAt(g, part, 5);
  const east = frontAt(g, part, 3);
  for (const elevation of [front, north, east, frontAt(g, part, 4)]) {
    elevation.box('marble', 0, y + 13.95, elevation.w + .08, .39, .46);
    if (!g.detail) continue;
    elevation.box('marble', 0, y + 5.34, elevation.w, .24, .32);
    elevation.box('marble', 0, y + 10.1, elevation.w, .28, .38);
    const width = Math.min(elevation.w, 20);
    const count = g.detail === 2 ? Math.max(2, Math.floor(width / 3.7)) : 3;
    for (let i = 0; i < count; i++) {
      const u = (i - (count - 1) / 2) * width / count;
      lancet(g, elevation, u, y + 10.54, 1.16, 1.18, .64, { tracery: g.detail === 2 });
      if (g.detail === 2 && (elevation !== front || Math.abs(u) > 2.6)) {
        lancet(g, elevation, u, y + 6.12, 1.38, 1.75, .70, { tracery: elevation === front || elevation === east });
      }
    }
  }
  for (const u of [-8, -4.1, .8, 4.9, 8.3]) {
    const [x, h, z] = front.point(u, y + 14.25, .16);
    pinnacle(g, x, h, z, u === .8 ? 4.25 : 2.44, .54);
  }
  crest(g, front, 2.95, y + 14.05, 4.8, 3.0);
  if (!g.detail) return;
  const threshold = g.geographicElevation ? part.entryY + .14 : y + .64;
  const balcony = Math.max(y + 5.92, threshold + 4.47);
  lancet(g, front, 1.0, threshold, 2.55, 2.44, .97, { offset: .31 });
  crest(g, front, 1.0, threshold + 3.46, 3.9, balcony - threshold - 3.28);
  front.box('lioz', 1.0, balcony, 6.45, .35, 1.43, .62);
  front.box('marble', 1.0, balcony + .30, 6.43, .18, 1.42, .65);
  front.box('marble', 1.0, balcony + 1.15, 6.38, .15, .14, 1.33);
  if (g.detail === 2) {
    for (let i = 0; i < 12; i++) front.box('marble', -1.94 + i * .53, balcony + .47, .12, .68, .14, 1.31);
    for (const u of [-2.35, 4.35]) {
      const [x, h, z] = front.point(u, threshold - .30, .46);
      g.cylinder('marble', x, h, z, .18, balcony - h + .02, 8);
    }
  }
}

function chapel(g, part) {
  const y = grade(g, part), ring = part.points[0];
  const edge = edgeBetween(ring.at(-1), ring[0]);
  const front = frontOf(g, part, edge);
  pitched(g, part, 'marble', 'tile', footing(g, part), y + 7.18, 2.28, Math.PI / 2 - edge.yaw);
  for (const u of [-edge.w * .44, edge.w * .44]) {
    const [x, h, z] = front.point(u, y + 6.88, .04);
    pinnacle(g, x, h, z, 2.56, .47);
    if (g.detail) front.box('lioz', u, y - .2, .53, 7.35, .50, .26);
  }
  crest(g, front, 0, y + 7.45, edge.w, 2.22);
  const [bx, by, bz] = front.point(edge.w * .37, y + 8.39, -2.36);
  g.box('lioz', bx, by - .45, bz, 1.13, 2.22, 1.10);
  pinnacle(g, bx, by + 1.68, bz, 3.45, .88);
  if (!g.detail) return;
  const threshold = g.geographicElevation ? part.entryY + .12 : y + .29;
  lancet(g, front, 0, threshold, 1.69, 2.27, .88, { offset: .20 });
  lancet(g, front, 0, y + 4.36, 1.42, 1.20, .71, { tracery: true, offset: .21 });
  if (g.detail === 2) {
    for (const u of [-1.22, 1.22]) {
      lancet(g, front, u, y + 1.49, .48, .68, .26, { offset: .2 });
      const [x, h, z] = front.point(u, y + 2.64, .29);
      pinnacle(g, x, h, z, .73, .24);
    }
    const flank = frontAt(g, part, 0);
    for (const u of [-3.1, .5, 3.5]) lancet(g, flank, u, y + 2.68, .88, 2.0, .48, { tracery: true });
  }
}

function well(g, part) {
  const main = part.role === 'well', [x, z] = part.at;
  const rim = g.geographicElevation ? part.rim : .9;
  const depth = main ? 27 : 9, floor = (g.geographicElevation ? part.y : 0) - depth;
  const radius = WELL_RADIUS[part.role], outer = radius + .68;
  const innerRing = circularRing(x, z, radius, WELL_SIDES);
  const outerRing = circularRing(x, z, outer, WELL_SIDES);
  const at = ([px, pz], y) => [px, y, pz];
  for (let i = 0; i < WELL_SIDES; i++) {
    const j = (i + 1) % WELL_SIDES;
    const a = innerRing[i], b = innerRing[j], c = outerRing[j], d = outerRing[i];
    quad(g, 'lioz', at(a, floor), at(b, floor), at(b, rim), at(a, rim));
    quad(g, 'marble', at(a, rim), at(b, rim), at(c, rim), at(d, rim));
    quad(g, 'lioz', at(d, rim - 2.3), at(d, rim), at(c, rim), at(c, rim - 2.3));
    triangle(g, 'dark', [x, floor, z], at(b, floor), at(a, floor));
  }
  if (main) {
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      const distance = i % 2 ? .82 : 1.52;
      const y = floor + .012, tip = [x + c * distance, y, z + s * distance];
      triangle(g, 'lioz', [x, y, z], [x + c * .26 - s * .19, y, z + s * .26 + c * .19], tip);
      triangle(g, 'marble', [x, y, z], tip, [x + c * .26 + s * .19, y, z + s * .26 - c * .19]);
    }
  }
  const treads = (main ? 144 : 36) >> (2 - g.detail);
  const turn = main ? 2.32 : .87, start = .60, end = start + 2 * Math.PI * turn;
  const stairTop = rim - .48, inner = radius - (main ? 1.22 : .86);
  // Keep the outside tread tips behind the faceted shaft wall.
  const tread = (a, r, h) => [x + r * Math.cos(a), h, z + r * Math.sin(a)];
  for (let i = 0; i < treads; i++) {
    const a = start + (end - start) * i / treads, b = start + (end - start) * (i + 1) / treads;
    const y = floor + (stairTop - floor) * (i + 1) / treads;
    const lower = floor + (stairTop - floor) * i / treads;
    const ia = tread(a, inner, y), ib = tread(b, inner, y);
    const oa = tread(a, outer - .23, y), ob = tread(b, outer - .23, y);
    quad(g, 'marble', ia, ib, ob, oa);
    quad(g, 'lioz', tread(a, inner, lower), ia, oa, tread(a, outer - .23, lower));
    quad(g, 'lioz', tread(a, inner, lower), tread(b, inner, lower), ib, ia);
    if (main && g.detail === 2 && i % 6 === 0 && i < treads - 12) {
      g.cylinder('lioz', ia[0], y, ia[2], .092, .91, 6);
      const next = Math.min(treads, i + 6);
      const endAngle = start + (end - start) * next / treads;
      const endHeight = floor + (stairTop - floor) * next / treads;
      const top = tread(a, inner, y + .91), other = tread(endAngle, inner, endHeight + .91);
      const mid = tread((a + endAngle) / 2, inner, (y + endHeight) / 2 + 1.22);
      g.chain('lioz', [top, mid, other], .12);
    }
  }
}

export function regaleira(g, parts) {
  palace(g, parts[0]);
  for (const part of parts.slice(1)) {
    switch (part.role) {
      case 'chapel':
        chapel(g, part);
        break;
      case 'well':
      case 'well2':
        well(g, part);
        break;
      case 'tower': {
        const [x, z] = part.at, y = grade(g, part);
        const height = part.id === 138591895 ? 8.8 : 6.1;
        pitched(g, part, 'lioz', 'lioz', footing(g, part), y + height, 0);
        if (g.detail) {
          for (const [px, pz] of part.points[0]) pinnacle(g, px, y + height - .10, pz, 1.15, .32);
        }
        g.cylinder('tile', x, y + height - .04, z, 1.65, 2.35, 8, .13);
        break;
      }
      default: {
        const y = grade(g, part);
        pitched(g, part, 'lioz', 'tile', footing(g, part), y + 5.85, 1.42);
      }
    }
  }
}
