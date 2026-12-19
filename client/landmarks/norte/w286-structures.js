import { triangulateRings } from '../../ground/polygons.js';
import { archCurve } from '../geometry.js';
import { abbey, nave } from './w343-harbour.js';
import { planStrip, quad, ringRoof } from './geometry.js';
import { SurfaceStrips } from './w286-strips.js';

const mix = (a, b, t) => a + (b - a) * t;
const pointBetween = (a, b, t) => a.map((v, i) => mix(v, b[i], t));

function interpolate(rows, x, column) {
  let lo = 1, hi = rows.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (x <= rows[mid][0]) hi = mid;
    else lo = mid + 1;
  }
  const a = rows[lo - 1], b = rows[lo];
  return mix(a[column], b[column], Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0]))));
}

export function funicularGrade(site, x) {
  const [start, end] = site.viaduct;
  const span = Math.max(0, Math.min(1, (x - start) / (end - start)));
  const approach = Math.max(0, Math.min(1, (x - (funicularUpperEnd(site) - 25)) / 25));
  return interpolate(site.railbed, x, 2) + mix(.55, .14, approach) + 1.65 * Math.sin(Math.PI * span);
}

export const funicularUpperEnd = site => site.railbed.at(-1)[0] - 4.5;

function trackOffset(track, x, middle, sign) {
  const t = Math.abs(x - middle) / 22;
  const widening = t < 1 ? .35 * Math.cos(t * Math.PI / 2) ** 2 : 0;
  return interpolate(track, x, 1) + sign * widening;
}

function railStrip(strips, path, gauge, width) {
  const left = gauge - width / 2, right = gauge + width / 2;
  strips.ribbon(path, 0, left, 0, right);
  strips.ribbon(path, 0, left, -.075, left, true);
  strips.ribbon(path, 0, right, -.075, right);
}

function sleeper(strips, x, y, z) {
  const a = [x - .13, y, z - .95], b = [x - .13, y, z + .95];
  const c = [x + .13, y, z + .95], d = [x + .13, y, z - .95];
  strips.panel(a, b, c, d);
  strips.panel(a, [a[0], y - .13, a[2]], [b[0], y - .13, b[2]], b);
  strips.panel(d, c, [c[0], y - .13, c[2]], [d[0], y - .13, d[2]]);
}

function car(g, x, y, z, tier) {
  // The chassis follows the incline; the three passenger floors remain level.
  g.beam('iron', [x - 3.32, y - .92, z], [x + 3.32, y + .95, z], 1.68, .26);
  for (const [i, dx] of [-2.2, 0, 2.2].entries()) {
    const floor = y + (i - 1) * .64 + .40;
    g.box('iron', x + dx, floor - .36, z, 2.19, .36, 1.94);
    for (const side of [-1, 1]) {
      g.box('carCream', x + dx, floor, z + side * .92, 2.19, .72, .12);
      g.box('carRed', x + dx, floor, z + side * .987, 2.19, .12, .028);
      g.box('carRed', x + dx, floor + .58, z + side * .982, 2.17, .09, .044);
    }
    if (i === 1) {
      g.box('carRed', x, floor + 1.68, z, 2.37, .12, 2.12);
      for (const side of [-1, 1]) {
        g.box('glass', x, floor + .72, z + side * .94, 2.18, .96, .045);
        g.box('carCream', x, floor + 1.34, z + side * .96, 2.18, .072, .07);
        for (const bay of [-1.03, 0, 1.03]) g.box('carCream', x + bay, floor + .69, z + side * .96, .095, 1, .07);
      }
      for (const v of [-1.05, 1.05]) g.box('glass', x + v, floor + .74, z, .043, .94, 1.74);
    } else {
      for (const side of [-1, 1]) {
        g.box('iron', x + dx, floor + .98, z + side, 2.14, .065, .065);
        if (tier === 0) for (const post of [-.97, -.32, .32, .97]) {
          g.box('iron', x + dx + post, floor + .74, z + side, .044, .24, .044);
        }
      }
    }
  }
}

function lowerStation(g, site, tier) {
  const { station, railbed } = site;
  const ring = station.rings[0], base = railbed[0][1] - .12, eave = base + 6.7;
  const canopy = [[-90.57,-8.367],[-77.26,-8.22],[-77.26,12.02],[-90.84,11.91]];
  const frontX = -77.29;
  for (let i = 0; i < ring.length; i++) {
    const [x0, z0] = ring[i], [x1, z1] = ring[(i + 1) % ring.length];
    // Both track portals stay open at the uphill throat.
    if ((z0 + z1) / 2 > -1.35 && (z0 + z1) / 2 < 4.85 && x0 > -78 && x1 > -78) continue;
    g.box('white', (x0 + x1) / 2, station.foot, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0),
      eave - station.foot, .48, Math.atan2(z0 - z1, x1 - x0));
  }
  g.box('granite', frontX, eave - 1.15, 1.74, .48, 1.15, 10.77);
  g.box('granite', frontX - .01, eave - .53, 1.74, .52, .23, 10.77);
  for (const z of [-1.37, 1.71, 4.85]) g.box('granite', frontX, base, z, .55, 5.57, .38);
  g.box('white', -83.99, base, -4.65, 12.5, 5.82, 6.0);
  g.box('white', -84.06, base, 8.15, 12.5, 5.82, 5.65);
  ringRoof(g, canopy, 0, -84, eave, 2.15);
  for (const z of [-6.1, 7.8, 10.1]) {
    g.box('granite', -90.81, base + 1.3, z, .22, 2.2, 1.33);
    g.box('iron', -90.94, base + 1.47, z, .09, 1.88, 1.04);
    g.box('granite', -90.90, base + 1.26, z, .30, .22, 1.52);
    g.box('granite', -90.90, base + 3.46, z, .29, .20, 1.48);
    if (tier < 2) g.box('white', -90.985, base + 2.76, z, .048, .11, 1.04);
  }
}

function upperStation(g, site, end) {
  const platforms = new SurfaceStrips(), railings = new SurfaceStrips();
  const trackEnd = site.tracks.map(track => interpolate(track, end, 1));
  const [left, right] = [Math.min(...trackEnd) - 1.19, Math.max(...trackEnd) + 1.19];
  for (const [z, out] of [[left, -.85], [right, .85]]) {
    const path = Array.from({ length: 7 }, (_, i) => {
      const x = end - 12 + i * 2;
      return [x, interpolate(site.railbed, x, 1), z];
    });
    const edge = out < 0 ? out : 0, far = out < 0 ? 0 : out;
    platforms.ribbon(path, .18, edge, .18, far);
    platforms.ribbon(path, -.6, 0, .18, 0, out < 0);
    platforms.ribbon(path, -.45, out, .18, out, out > 0);
    railings.ribbon(path, 1.16, out - .034, 1.16, out + .034);
    railings.ribbon(path, 1.16, out, 1.10, out, out > 0);
    for (const [x, y] of path) g.box('iron', x, y + .18, z + out, .064, .98, .064);
  }
  const y = interpolate(site.railbed, end, 1);
  g.box('granite', end + .21, y - .5, (left + right) / 2, .40, .78, right - left);
  for (const z of trackEnd) g.box('iron', end - .08, y + .25, z, .32, .35, 1.66);
  platforms.add(g, 'granite', 'Upper station platforms');
  railings.add(g, 'iron', 'Upper station railings');
}

function viaductArch(stone, site, x, spring, width, segments) {
  const left = 1.65 - 2.65, right = 1.65 + 2.65;
  let previous;
  for (const [offset, height] of archCurve(width, 1.20, false, segments)) {
    const station = x + offset, bottom = spring + height, top = funicularGrade(site, station) - .12;
    const a = stone.vertex(station, bottom, left);
    stone.vertex(station, top, left);
    stone.vertex(station, top, right);
    stone.vertex(station, bottom, right);
    if (previous !== undefined) {
      stone.quad(previous, previous + 1, a + 1, a);
      stone.quad(previous + 1, previous + 2, a + 2, a + 1);
      stone.quad(previous + 2, previous + 3, a + 3, a + 2);
      stone.quad(previous + 3, previous, a, a + 3);
    }
    previous = a;
  }
}

export function bomJesusFunicular(g, site, _record, tier = 0) {
  const { tracks, railbed, viaduct } = site;
  const start = railbed[0][0], end = funicularUpperEnd(site), middle = (start + railbed.at(-1)[0]) / 2;
  const step = [4, 6, 9][tier];
  const count = Math.ceil((end - start) / step);
  const stations = Array.from({ length: count + 1 }, (_, i) => {
    const x = mix(start, end, i / count);
    return [x, funicularGrade(site, x)];
  });
  const rails = new SurfaceStrips(), sleepers = new SurfaceStrips(), cutting = new SurfaceStrips();
  for (const [index, track] of tracks.entries()) {
    const offset = x => trackOffset(track, x, middle, index ? -1 : 1);
    const path = stations.map(([x, y]) => [x, y, offset(x)]);
    for (const rail of [-.7175, .7175]) railStrip(rails, path, rail, .09);
    for (let x = start + 1; x < end; x += [2.4, 4.8, 9][tier]) {
      sleeper(sleepers, x, funicularGrade(site, x) - .04, offset(x));
    }
    if (tier < 2) railStrip(rails, path, 0, .032);
    const x = index ? start + 4.2 : end - 3.55;
    car(g, x, funicularGrade(site, x), offset(x), tier);
  }
  const centre = (tracks[0][0][1] + tracks[1][0][1]) / 2;
  const bed = stations.map(([x, y]) => [x, y - .17, centre]);
  cutting.ribbon(bed, 0, -2.72, 0, 2.72);
  cutting.ribbon(bed, -.54, -2.72, 0, -2.72);
  cutting.ribbon(bed, -.54, 2.72, 0, 2.72, true);
  for (const side of [-1, 1]) {
    const z = centre + side * 2.93;
    for (const [a, b] of [[start + 12, viaduct[0]], [viaduct[1], end - 7]]) {
      const path = stations.filter(([x]) => x > a && x < b).map(([x, y]) => [x, y, z]);
      cutting.ribbon(path, -.8, -.21, .14, -.21);
      cutting.ribbon(path, .14, -.21, .14, .21);
      cutting.ribbon(path, .14, .21, -.8, .21);
    }
  }
  const [a, b] = viaduct, spans = 3, width = (b - a) / spans;
  for (let i = 0; i < spans; i++) {
    const x = a + width * (i + .5);
    viaductArch(cutting, site, x, funicularGrade(site, x) - 2.05, width - .68, [10, 7, 4][tier]);
    const pier = a + i * width;
    const foot = interpolate(railbed, pier, 1) - 1.25;
    g.box('granite', pier, foot, 1.65, .71, funicularGrade(site, pier) - foot - .19, 5.3);
  }
  const endFoot = interpolate(railbed, b, 1) - .9;
  g.box('granite', b, endFoot, 1.65, .72, funicularGrade(site, b) - endFoot - .12, 5.3);
  lowerStation(g, site, tier);
  upperStation(g, site, end);
  rails.add(g, 'iron', 'Funicular rails');
  sleepers.add(g, 'dark', 'Funicular sleepers');
  cutting.add(g, 'granite', 'Funicular cutting and viaduct');
}

export const AROUCA_DECK_WIDTH = 1.2;
export const AROUCA_DECK_SAG = 23.4;
const pylonRise = 35.5, pylonHead = 17.2;

export function aroucaDeckPoint(site, t) {
  const [x, y, z] = pointBetween(site.ends[0], site.ends[1], t);
  return [x, y + .14 - 4 * AROUCA_DECK_SAG * t * (1 - t), z];
}

export function bridgeViewDistance(site, mountedGround) {
  const [a, b] = site.ends, dx = b[0] - a[0], dz = b[2] - a[2];
  const length2 = dx * dx + dz * dz;
  const angle = site.rotationDeg * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
  const height = mountedGround - site.groundM - .14;
  return (east, up, south) => {
    const x = c * east + s * south, z = -s * east + c * south;
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[2]) * dz) / length2));
    const y = mix(a[1], b[1], t) - 4 * AROUCA_DECK_SAG * t * (1 - t);
    return Math.hypot(x - a[0] - t * dx, up + height - y, z - a[2] - t * dz);
  };
}

function cablePoint(site, t, side) {
  const [x, y, z] = pointBetween(site.ends[0], site.ends[1], t);
  const bow = (Math.cosh(.45) - Math.cosh(.45 * (2 * t - 1))) / (Math.cosh(.45) - 1);
  return [x, y + pylonRise - (pylonRise + AROUCA_DECK_SAG - 2.49) * bow,
    z + side * mix(pylonHead, 1.12, bow)];
}

function bridgeDeck(g, site, tier) {
  const count = [127, 64, 32][tier];
  const deck = Array.from({ length: count + 1 }, (_, i) => aroucaDeckPoint(site, i / count));
  const start = deck[0], end = deck[count], spanX = end[0] - start[0], spanZ = end[2] - start[2];
  const span = Math.hypot(spanX, spanZ), nx = -spanZ / span, nz = spanX / span;
  const steel = new SurfaceStrips(), half = AROUCA_DECK_WIDTH / 2;
  const offset = ([x, y, z], dy, dz) => [x + nx * dz, y + dy, z + nz * dz];
  const run = (y0, z0, y1, z1, reverse = false) => steel.ribbon(deck, y0, z0, y1, z1, reverse, nx, nz);

  // Both top edge bars reuse the very same joint vertices across trays.
  // Every section is plumb and perpendicular to the horizontal bridge axis.
  const edge = half - .10;
  run(0, -half, 0, -edge);
  run(0, edge, 0, half);
  const grate = new SurfaceStrips();
  grate.ribbon(deck, 0, -edge, 0, edge, false, nx, nz);
  grate.add(g, 'bridgeGrate', 'Arouca 516 grating', {
    mapUV: (x, _y, z) => [(x * nz - z * nx) / .16, (x * nx + z * nz) / .09], bounds: true,
  });
  // The lowest tier adds a silhouette under the physical 1.20 m floor.
  // 3.2 m projects to 1.74 pixels at 1 km (720p, vertical FOV 67 degrees).
  const [depth, profile] = [[.22, half], [.74, .83], [3.2, 1.6]][tier];
  run(-depth, profile, -depth, -profile);
  if (tier === 2) run(-.035, -profile, -.035, profile);
  for (const side of [-1, 1]) {
    const rim = side * (half + .13), z = side * half;
    const rail = tier === 0 ? .065 : .105;
    run(-depth, side * profile, -.035, side * profile, side > 0);
    run(1.23 - rail, rim, 1.23, rim, side > 0);
    run(1.23, rim, 1.23, rim - side * rail, side > 0);
    if (tier < 2) run(.57, side * (half + .09), .62, side * (half + .09), side > 0);
    for (let i = 0; i < count; i += tier === 0 ? 2 : 3) {
      const a = deck[i], b = pointBetween(a, deck[i + 1], .068 / (span / count));
      steel.panel(offset(a, 0, z), offset(b, 0, z), offset(b, 1.15, rim), offset(a, 1.15, rim), side < 0);
      steel.panel(offset(a, 0, z), offset(a, 1.15, rim),
        offset(a, 1.15, rim - side * .058), offset(a, 0, z - side * .058), side > 0);
    }
  }
  if (tier < 2) for (let i = 0; i < count; i++) {
    const a = deck[i], b = pointBetween(a, deck[i + 1], .14 / (span / count));
    steel.panel(offset(a, -.009, -half), offset(a, -.009, half),
      offset(b, -.009, half), offset(b, -.009, -half));
    steel.panel(offset(a, 0, -half), offset(a, -.058, -half), offset(a, -.058, half), offset(a, 0, half));
  }
  steel.add(g, 'cable', 'Arouca 516 deck', { bounds: true });
  return deck;
}

export function aroucaBridge(g, site, _record, tier = 0) {
  const deck = bridgeDeck(g, site, tier), deckCount = deck.length - 1;
  for (const [i, end] of site.ends.entries()) {
    const [x, y, z] = end, top = y + pylonRise;
    for (const [j, side] of [-1, 1].entries()) {
      const grade = site.abutments[i].feet[j];
      g.box('concrete', x, grade - 1.05, z + side * 7, 4.65, 1.8, 4.5);
      g.beam('concrete', [x, grade - .35, z + side * 7], [x, top - .45, z + side * pylonHead], 2.22, 2.36);
      const anchor = site.abutments[i].anchors[j];
      g.box('concrete', anchor[0], anchor[1] - .9, anchor[2], 5.4, 2.45, 4.3);
      g.beam('cable', [x, top, z + side * pylonHead], [anchor[0], anchor[1] + 1.5, anchor[2]], [.19, .45, 1.9][tier]);
    }
    g.box('concrete', x, top - 1.83, z, 2.12, 1.83, 2 * pylonHead + 1);
    g.box('concrete', x, y - .9, z, 2.85, 1.04, 2.2);
  }
  const rigging = new SurfaceStrips();
  for (const side of [-1, 1]) {
    const samples = [32, 20, 12][tier], radius = [.086, .40, 1.60][tier];
    const cable = Array.from({ length: samples + 1 }, (_, i) => {
      const point = cablePoint(site, i / samples, side);
      if (tier === 2 && (i === 0 || i === samples)) point[1] -= radius;
      return point;
    });
    rigging.ribbon(cable, radius, -radius, radius, radius);
    rigging.ribbon(cable, -radius, radius, -radius, -radius);
    rigging.ribbon(cable, -radius, -radius, radius, -radius);
    rigging.ribbon(cable, radius, radius, -radius, radius);
    const interval = [4, 4, 5][tier];
    for (let i = interval; i < deckCount; i += interval) {
      const [x, y, z] = deck[i];
      const station = i / deckCount * samples, segment = Math.floor(station);
      const [cx, cy, cz] = pointBetween(cable[segment], cable[segment + 1], station - segment);
      const width = [.065, .13, .33][tier];
      const drop = (h, offset) => rigging.panel([x, y + h, z + offset], [x + width, y + h, z + offset],
        [cx + width, cy, cz], [cx, cy, cz], side > 0);
      drop(1.19, side * .72);
      if (tier === 0 && i % (interval * 3) === 0) {
        drop(1.19, side * -.72);
      }
    }
  }
  rigging.add(g, 'cable', 'Arouca 516 rigging', { bounds: true });
}

function roofDistances(rings) {
  const edges = [];
  for (const ring of rings) for (const [i, [x, z]] of ring.entries()) {
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - x, dz = b[1] - z, length2 = dx * dx + dz * dz;
    if (length2) edges.push(x, z, dx, dz, 1 / length2);
  }
  return (x, z) => {
    let best = 7.7 ** 2;
    for (let i = 0; i < edges.length; i += 5) {
      const u = x - edges[i], v = z - edges[i + 1], dx = edges[i + 2], dz = edges[i + 3];
      const t = Math.max(0, Math.min(1, (u * dx + v * dz) * edges[i + 4]));
      const px = u - t * dx, pz = v - t * dz;
      best = Math.min(best, px * px + pz * pz);
    }
    return Math.sqrt(best);
  };
}

function cloisterRoof(g, rings, eave, tier) {
  const { points, indices } = triangulateRings(rings.map(ring => ring.flat()));
  const distance = roofDistances(rings);
  const roof = new SurfaceStrips(), vertices = new Map();
  const vertex = ([x, z]) => {
    // Clip intersections from adjacent faces agree to sub-millimetre precision.
    const key = Math.round(x * 1000) * 1_000_000 + Math.round(z * 1000);
    let index = vertices.get(key);
    if (index === undefined) {
      index = roof.vertex(x, eave + .61 * distance(x, z), z);
      vertices.set(key, index);
    }
    return index;
  };
  const step = [8, 12, 21][tier];
  // Use one roof grid across all incident polygons so the roof meets at
  // identical heights. Clip it against the triangulated plan and its courts.
  for (let i = 0; i < indices.length; i += 3) {
    const face = indices.slice(i, i + 3).map(index => points[index]);
    const east = face.map(p => p[0]), south = face.map(p => p[1]);
    const endX = Math.max(...east), endZ = Math.max(...south);
    for (let x = Math.floor(Math.min(...east) / step) * step; x < endX; x += step) {
      const strip = planStrip(face, 0, x, x + step);
      if (strip.length < 3) continue;
      for (let z = Math.floor(Math.min(...south) / step) * step; z < endZ; z += step) {
        const patch = planStrip(strip, 1, z, z + step);
        if (patch.length < 3) continue;
        const first = vertex(patch[0]);
        let previous = vertex(patch[1]);
        for (let j = 2; j < patch.length; j++) {
          const next = vertex(patch[j]);
          if (first !== previous && first !== next && previous !== next) roof.indices.push(first, next, previous);
          previous = next;
        }
      }
    }
  }
  roof.add(g, 'tile', 'Arouca monastery cloister roofs', { mapUV: (x, _y, z) => [x / 4, z / 4] });
}

export function aroucaMonastery(g, { body }, record, tier = 0) {
  abbey(g,body,tier);
  cloisterRoof(g,body.rings,9.25,tier);
  const church=planStrip(planStrip(body.rings[0],0,9.4,70),1,-46,-22.075);
  nave(g,church,record.heightM,tier);
  ringRoof(g,church,1,-34.15,14.85,5.7);
}
