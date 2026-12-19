import { triangulateRings } from '../../ground/polygons.js';
import { archCurve } from '../geometry.js';
import {
  cross, dimensions, mouldedArch, pointedFront, prism, quad, ringRoof, surfacePart, triangle,
} from './geometry.js';

const boxOf = ring => {
  const xs = ring.map(p => p[0]), zs = ring.map(p => p[1]);
  return dimensions([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)]);
};

function strip(g, material, a, b, low, top) {
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]);
  quad(g, material, [a[0], low, a[1]], [b[0], low, b[1]], [b[0], top, b[1]], [a[0], top, a[1]],
    [[0, 0], [span / 4, 0], [span / 4, (top - low) / 4], [0, (top - low) / 4]]);
}

function walls(g, material, ring, low, top) {
  for (let i = 0; i < ring.length; i++) strip(g, material, ring[i], ring[(i + 1) % ring.length], low, top);
}

function edgeFrame(a, b) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
  return { length, at: (u, offset = 0) => [a[0] + dx * u - dz * offset, a[1] + dz * u + dx * offset] };
}

function sash(g, edge, u, y, w, h, near) {
  strip(g, 'granite', edge.at(u - w / 2 - .15, .035), edge.at(u + w / 2 + .15, .035), y - .12, y + h + .14);
  strip(g, 'dark', edge.at(u - w / 2, .055), edge.at(u + w / 2, .055), y, y + h);
  if (near) {
    strip(g, 'granite', edge.at(u - .028, .075), edge.at(u + .028, .075), y, y + h);
    strip(g, 'granite', edge.at(u - w / 2, .075), edge.at(u + w / 2, .075), y + h * .53, y + h * .53 + .06);
  }
}

function windows(g, ring, floor, storeys, spacing, tier) {
  if (tier === 2) return;
  for (let i = 0; i < ring.length; i++) {
    const edge = edgeFrame(ring[i], ring[(i + 1) % ring.length]);
    const bays = Math.floor(edge.length / spacing);
    for (let bay = 0; bay < bays; bay++) for (const y of storeys) {
      sash(g, edge, edge.length * (bay + .5) / bays, floor + y, 1, 1.65, tier === 0);
    }
  }
}

// Slope each roof down to the actual outer and courtyard eaves. Subdividing
// the same constrained triangles in both directions keeps shared ridges closed.
function courtyardRoof(g, rings, eave, tier) {
  const { points, indices } = triangulateRings(rings.map(ring => ring.flat()));
  const edges = rings.flatMap(ring => ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1];
    return [a[0], a[1], dx, dz, dx * dx + dz * dz];
  }));
  const at = (x, z) => {
    let distance = Infinity;
    for (const [ax, az, dx, dz, lengthSq] of edges) {
      const rx = x - ax, rz = z - az;
      const t = Math.max(0, Math.min(1, (rx * dx + rz * dz) / lengthSq));
      distance = Math.min(distance, (rx - dx * t) ** 2 + (rz - dz * t) ** 2);
    }
    return [x, eave + .10 + Math.min(3.8, .48 * Math.sqrt(distance)), z];
  };
  const subdivisions = tier === 0 ? 3 : 2;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 2], indices[i + 1]].map(j => points[j]);
    const rows = Array.from({ length: subdivisions + 1 }, (_, u) =>
      Array.from({ length: subdivisions - u + 1 }, (_, v) =>
        at(a[0] + ((b[0] - a[0]) * u + (c[0] - a[0]) * v) / subdivisions,
          a[1] + ((b[1] - a[1]) * u + (c[1] - a[1]) * v) / subdivisions)));
    for (let u = 0; u < subdivisions; u++) for (let v = 0; v < subdivisions - u; v++) {
      triangle(g, 'tile', rows[u][v], rows[u + 1][v], rows[u][v + 1]);
      if (v + u < subdivisions - 1) triangle(g, 'tile', rows[u + 1][v], rows[u + 1][v + 1], rows[u][v + 1]);
    }
  }
}

function belfry(g, x, z, width, depth, base, top, tier, bulb) {
  const stage = top - (bulb ? 8.3 : 7.7);
  const cap = stage + 4.1;
  g.box('granite', x, base, z, width, stage - base, depth);
  g.box('granite', x, stage - .40, z, width + .34, .40, depth + .34);
  g.box('granite', x, cap, z, width + .42, .40, depth + .42);
  const reveal = width * .23;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    g.box('granite', x + sx * (width - reveal) / 2, stage, z + sz * (depth - reveal) / 2, reveal, 4.1, reveal);
  }
  for (const [yaw, span, offset] of [[0, width, depth], [Math.PI / 2, depth, width],
    [Math.PI, width, depth], [-Math.PI / 2, depth, width]]) {
    const opening = span - 2 * reveal;
    const head = archCurve(opening, .84, false, [10, 6, 4][tier]);
    const at = ([u, y]) => [x + Math.cos(yaw) * u + Math.sin(yaw) * offset / 2, stage + y,
      z - Math.sin(yaw) * u + Math.cos(yaw) * offset / 2];
    for (let i = 1; i < head.length; i++) {
      const [a, b] = [head[i - 1], head[i]];
      quad(g, 'granite', at([a[0], a[1] + 2.55]), at([b[0], b[1] + 2.55]), at([b[0], 4.1]), at([a[0], 4.1]));
    }
  }
  if (tier < 2) g.lathe('dark', x, stage + 1.3, z, [[.75, 0], [.65, .22], [.43, 1.05], [.18, 1.24]], tier ? 6 : 12);
  const radius = width * .51, dome = cap + .40;
  g.lathe('granite', x, dome, z, bulb ?
    [[radius, 0], [radius * .82, .42], [radius * .89, 1.10], [radius * .60, 2.2], [radius * .25, 2.75], [.09, top - dome - 1]] :
    [[radius, 0], [radius * .77, .44], [radius * .55, 1.05], [radius * .22, 1.85], [.09, top - dome - 1]],
  [12, 8, 6][tier]);
  cross(g, 'granite', x, top, z, 1);
}

function pilaster(g, x, y, z, w, h, tier) {
  g.box('granite', x, y, z, w, h, .24);
  if (tier === 0) {
    g.box('granite', x, y, z + .08, w * 1.32, .25, .34);
    g.box('granite', x, y + h - .30, z + .08, w * 1.32, .30, .34);
  }
}

function chapel(g, part, tier) {
  const ring = part.rings[0], b = boxOf(ring);
  const hexagon = ring.length === 6;
  const top = part.grade + (hexagon ? 4.5 : 2.8);
  walls(g, 'white', ring, part.foot, top);
  if (hexagon) {
    for (let i = 0; i < ring.length; i++) {
      const [a, c] = [ring[i], ring[(i + 1) % ring.length]];
      triangle(g, 'tile', [a[0], top, a[1]], [c[0], top, c[1]], [b.x, top + 1.65, b.z]);
    }
  } else {
    // The small quadrangular chapels use two roof planes and two gables.
    const [a, c, d, e] = ring.map(([x, z]) => [x, top, z]);
    const ridge = (p, q) => [(p[0] + q[0]) / 2, top + .92, (p[2] + q[2]) / 2];
    const u = ridge(a, c), v = ridge(d, e);
    quad(g, 'tile', a, u, v, e);
    quad(g, 'tile', u, c, d, v);
    triangle(g, 'granite', a, c, u);
    triangle(g, 'granite', d, e, v);
  }
  if (tier === 2) return;
  // Both chapel families address the processional lane between them.
  const side = part.at[0] < -1.5 ? 1 : -1;
  const edges = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]);
  const [a, c] = edges.sort((p, q) => side * (p[0][1] - p[1][1] - q[0][1] + q[1][1]))[0];
  const edge = edgeFrame(a, c), [x, z] = edge.at(edge.length / 2, .045);
  const y = part.grade - .35, span = Math.min(edge.length * .54, 2.05);
  if (hexagon) {
    mouldedArch(g, { x, y, z, span, spring: 1.94, rise: .47,
      yaw: Math.atan2(a[1] - c[1], c[0] - a[0]), segments: tier ? 5 : 9 });
    strip(g, 'granite', edge.at(.15, .10), edge.at(edge.length - .15, .10), top - .38, top - .18);
  } else sash(g, edge, edge.length / 2, y, span, 2.12, false);
}

function hostel(g, part, tier) {
  const ring = part.rings[0], b = boxOf(ring);
  const floor = part.grade - .15, top = floor + 7.6;
  walls(g, 'white', ring, part.foot, top);
  const [a, c] = ring.map((a, i) => [a, ring[(i + 1) % ring.length]]).sort((a, b) =>
    edgeFrame(...b).length - edgeFrame(...a).length)[0];
  // The wings are oblique in plan. Use a frame along each actual long edge.
  const { length, at } = edgeFrame(a, c);
  courtyardRoof(g, part.rings, top, tier);
  if (tier < 2 && length > 6) {
    strip(g, 'granite', at(0, .04), at(length, .04), floor, floor + .43);
    windows(g, ring, floor, [1.2, 4.8], 4.7, tier);
    if (tier === 0 && Math.min(b.w, b.d) > 5) {
      g.box('white', b.x, top + 1.5, b.z, .75, 1.6, .77);
      g.box('granite', b.x, top + 3.1, b.z, .91, .21, .94);
    }
  }
}

function routeSurface(g, part, tier) {
  const { profile, steps, width } = part;
  const lift = steps ? .25 : .13;
  const edges = profile.map(([x, z, left, right], i) => {
    const a = profile[Math.max(0, i - 1)], b = profile[Math.min(profile.length - 1, i + 1)];
    const distance = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dx = width * (b[1] - a[1]) / distance / 2, dz = width * (a[0] - b[0]) / distance / 2;
    return [[x - dx, left + lift, z - dz], [x + dx, right + lift, z + dz]];
  });
  for (let i = 1; i < edges.length; i++) {
    const [a, b] = edges[i - 1], [c, d] = edges[i];
    const delta = (c[1] + d[1] - a[1] - b[1]) / 2;
    const count = steps && tier < 2 ? Math.max(1, Math.ceil(Math.abs(delta) / (tier ? .33 : .20))) : 1;
    for (let j = 0; j < count; j++) {
      const flat = count > 1 || (steps && tier === 0);
      const at = (start, end, t, height) => [start[0] + t * (end[0] - start[0]), height, start[2] + t * (end[2] - start[2])];
      const aa = at(a, c, j / count, a[1] + j / count * (c[1] - a[1]));
      const bb = at(b, d, j / count, b[1] + j / count * (d[1] - b[1]));
      const cc = at(a, c, (j + 1) / count, flat ? aa[1] : c[1]);
      const dd = at(b, d, (j + 1) / count, flat ? bb[1] : d[1]);
      quad(g, 'granite', aa, cc, dd, bb);
      if (flat && Math.abs(delta) > .005) {
        const nextL = at(a, c, (j + 1) / count, a[1] + (j + 1) / count * (c[1] - a[1]));
        const nextR = at(b, d, (j + 1) / count, b[1] + (j + 1) / count * (d[1] - b[1]));
        const face = delta < 0 ? [cc, dd, nextR, nextL] : [dd, cc, nextL, nextR];
        quad(g, 'granite', ...face);
      }
    }
  }
  // Straight flights have continuous coping along both sides.
  if (tier < 2 && steps && width > 2.6 && (part.trace?.length ?? 2) <= 3) {
    const [a, b] = edges[0], [c, d] = edges.at(-1);
    for (const [start, end] of [[a, c], [b, d]]) {
      g.beam('granite', [start[0], start[1] + .55, start[2]], [end[0], end[1] + .55, end[2]], .22, .25);
    }
  }
}

function statue(g, x, y, z, scale, tier) {
  g.box('granite', x, y, z, scale * .70, scale * .32, scale * .70);
  g.lathe('granite', x, y + scale * .32, z, [[scale * .26, 0], [scale * .19, scale * .43],
    [scale * .22, scale * .68], [scale * .06, scale * .79], [scale * .1, scale * .91],
    [0, scale]], tier ? 6 : 9);
}

export function penedaSanctuary(g, site, record, tier) {
  const { parts, front: [x, z, y] } = site;
  surfacePart(g, 'Peneda church and twin bell towers', () => {
    const ring = parts.church.rings[0], b = boxOf(ring);
    const eave = y + 13.4;
    prism(g, 'granite', parts.church.rings, parts.church.foot, eave);
    ringRoof(g, ring, 0, b.x, eave, 3.1);
    for (const part of [parts.westTower, parts.eastTower]) {
      const tower = boxOf(part.rings[0]);
      belfry(g, tower.x, tower.z, tower.w, tower.d, part.foot, record.heightM, tier, false);
    }
    const width = 11.4;
    for (const level of [0, 6.4, 12.15]) g.box('granite', x, y + level, z, width + .35, .37, .82);
    pointedFront(g, 'granite', x, y + 12.52, z + .20, width + .35, 3.05, .73);
    // Raking stone mouldings and a deeply shaded upper opening bind the
    // central frontispiece to the twin towers.
    for (const side of [-1,1]) {
      g.beam('granite',[x+side*5.61,y+12.65,z+.54],[x,y+15.51,z+.54],.24);
      g.box('granite',x+side*4.86,y+12.03,z+.38,.73,.60,.37);
    }
    cross(g, 'granite', x, y + 17, z + .18, 1.45);
    mouldedArch(g, { x, y, z: z + .23, span: 2.65, spring: 3.15, rise: .70, segments: tier ? 6 : 12 });
    if (tier < 2) for (const offset of [-5.2, -2.35, 2.35, 5.2]) {
      pilaster(g, x + offset, y + .42, z + .31, .49, 5.93, tier);
      pilaster(g, x + offset * .9, y + 6.8, z + .31, .40, 5.3, tier);
    }
    const edge = edgeFrame([x + 5.4, z + .19], [x - 5.4, z + .19]);
    for (const u of [2.4, 5.4, 8.4]) {
      const central = u === 5.4;
      const span = central ? 1.72 : .82;
      sash(g, edge, u, y + 8.0, span, central ? 2.33 : 2.15, tier === 0);
      strip(g,'granite',edge.at(u-span*.65,.22),edge.at(u+span*.65,.22),y+7.86,y+8.07);
    }
  });
  surfacePart(g, 'Peneda pilgrim hostels', () => {
    for (const [role, part] of Object.entries(parts)) if (role.startsWith('hostel')) hostel(g, part, tier);
  });
  surfacePart(g, 'Peneda twenty Via Sacra chapels', () => {
    for (const [role, part] of Object.entries(parts)) if (role.startsWith('chapel')) chapel(g, part, tier);
  });
  surfacePart(g, 'Peneda Escadório das Virtudes and Via Sacra stair', () => {
    for (const part of Object.values(parts)) if (part.type === 'l') routeSurface(g, part, tier);
    routeSurface(g, { width: 10.4, steps: false, profile: site.apron }, tier);
    for (const id of [1344561725, 1344561736, 1344561744, 1344561748]) {
      const part = parts['upper' + id];
      const [x, z, y] = part.profile[Math.floor(part.profile.length / 2)];
      statue(g, x, y - .08, z - 1.52, .87, tier);
    }
    const { at: [ax, az], grade } = parts.angel;
    g.box('granite', ax, grade - .3, az, 1.6, 1.1, 1.5);
    g.cylinder('granite', ax, grade + .6, az, .31, 2.3, tier ? 6 : 10, .82);
    statue(g, ax, grade + 2.85, az, 1.10, tier);
  });
}

function cloisterArcade(g, ring, y, tier) {
  for (let k = 0; k < ring.length; k++) {
    const edge = edgeFrame(ring[k], ring[(k + 1) % ring.length]);
    const count = Math.max(1, Math.round(edge.length / 4.3)), span = edge.length / count;
    for (let i = 0; i < count; i++) {
      const left = i * span, width = Math.min(.60, span * .24);
      const inside = u => edge.at(u, .04);
      const point = (u, h, back = false) => {
        const [x, z] = back ? edge.at(u, -.30) : inside(u);
        return [x, y + h, z];
      };
      strip(g, 'granite', inside(left), inside(left + width), y, y + 3.45);
      const arch = archCurve(span - width, 1.05, false, tier ? 4 : 6);
      const centre = left + (span + width) / 2;
      for (let j = 1; j < arch.length; j++) {
        const [a, b] = [arch[j - 1], arch[j]], u = centre + a[0], v = centre + b[0];
        quad(g, 'granite', point(u, 2 + a[1]), point(v, 2 + b[1]), point(v, 3.45), point(u, 3.45));
        if (tier === 0) {
          quad(g, 'granite', point(v, 2 + b[1]), point(u, 2 + a[1]), point(u, 2 + a[1], true), point(v, 2 + b[1], true));
        }
      }
    }
    strip(g, 'granite', edge.at(0, .10), edge.at(edge.length, .10), y + 3.42, y + 3.64);
    strip(g, 'white', edge.at(0, -2.35), edge.at(edge.length, -2.35), y, y + 3.51);
    const [a, b, c, d] = [edge.at(0), edge.at(edge.length), edge.at(edge.length, -2.35), edge.at(0, -2.35)];
    const level = y + 3.48;
    quad(g, 'white', [a[0], level, a[1]], [b[0], level, b[1]], [c[0], level, c[1]], [d[0], level, d[1]]);
  }
}

export function tibaesMonastery(g, site, record, tier) {
  const { parts, front: [x, z, y] } = site;
  surfacePart(g, 'Tibães church and Baroque frontispiece', () => {
    const rings = parts.church.rings, b = boxOf(rings[0]);
    const eave = y + 13.8, face = z + .14;
    prism(g, 'white', rings, parts.church.foot, eave);
    ringRoof(g, rings[0], 0, b.x, eave, 5.1);
    // Ember s0-r58: granite-framed upper sash windows along the
    // nave side and rear walls, clear of the frontispiece front
    // (framed at the near tier, plain sashes at the far tier).
    if (tier !== 1) for (let i = 0; i < rings[0].length; i++) {
      const a = rings[0][i], c = rings[0][(i + 1) % rings[0].length];
      if (Math.min(a[1], c[1]) > z - 2) continue;
      const side = edgeFrame(a, c), count = Math.floor(side.length / 6);
      for (let bay = 0; bay < count; bay++)
        sash(g, side, side.length * (bay + .5) / count, y + 6.8, 1.05, 1.9, tier === 0);
    }
    const faceWidth = 12.5;
    g.box('granite', x, y - .24, z - .48, faceWidth, 14.55, 1.22);
    for (const side of [-1, 1]) {
      belfry(g, x + side * 8.0, z - 3.0, 4.7, 5.4, parts.church.foot, record.heightM, tier, true);
      if (tier < 2) {
        const outline = [[x + side * 5.8, y + 13.9], [x + side * 2.4, y + 18],
          [x + side * 2.4, y + 14.1]].sort((a, b) => a[0] - b[0]);
        g.profile('granite', outline, face, .62);
      }
    }
    g.box('granite', x, y + 14.0, face, faceWidth + .55, .50, .79);
    pointedFront(g, 'granite', x, y + 14.5, face, 10.1, 3.7, .68);
    cross(g, 'granite', x, y + 19.8, face, 1.44);
    const edge = edgeFrame([x + 6.25, face + .44], [x - 6.25, face + .44]);
    mouldedArch(g, { x, y, z: face + .43, span: 2.9, spring: 3.45, rise: 1.06, segments: [12, 8, 5][tier] });
    for (const dx of [-3.88, 3.88]) {
      mouldedArch(g, { x: x + dx, y, z: face + .43, span: 2.0, spring: 3.00, rise: .91,
        segments: tier ? 5 : 8, infill: null });
      sash(g, edge, 6.25 + dx, y + 1.65, .76, 1.48, tier === 0);
    }
    if (tier < 2) {
      for (const dx of [-5.85, -2.03, 2.03, 5.85]) pilaster(g, x + dx, y, face + .42, .55, 14, tier);
      g.box('granite', x, y + 5.23, face + .31, faceWidth, .45, .54);
      for (const u of [2.0, 6.25, 10.5]) {
        sash(g, edge, u, y + 8.0, 1.20, 2.18, tier === 0);
        pointedFront(g, 'granite', x + 6.25 - u, y + 10.5, face + .51, 1.7, .45, .22);
        // Ember r6: projecting granite sill under each upper light.
        strip(g,'granite',edge.at(u-.85,.1),edge.at(u+.85,.1),y+7.78,y+8.02);
      }
      // Ember r6: portal threshold step and corner finials crowning
      // the frontispiece (finials at the near tier only).
      g.box('granite', x, y - .25, face + .55, 3.4, .3, .7);
      if (!tier) for (const side of [-1, 1]) {
        g.box('granite', x + side * 5.85, y + 13.9, face + .2, .62, 2.6, .62);
        g.box('granite', x + side * 5.85, y + 16.5, face + .2, .85, .28, .85);
      }
    }
    const steps = partSteps(site);
    routeSurface(g, steps, tier);
  });
  surfacePart(g, 'Tibães convent ranges and courtyard gallery roofs', () => {
    const { convent } = parts, roof = convent.grade + 9.0;
    for (const [i, ring] of convent.rings.entries()) {
      const fountain = i === 1 ? parts.cemeteryFountain : i === 3 ? parts.refectoryFountain : null;
      walls(g, 'white', ring, fountain && tier < 2 ? fountain.grade + 3.57 : convent.foot, roof + .1);
    }
    courtyardRoof(g, convent.rings, roof, tier);
    windows(g, convent.rings[0], convent.grade, [1.15, 5.07], 4.4, tier);
    // Ember r6: granite chimney stacks with stone caps on the long
    // convent ranges, seated on the same roof-height field as the
    // courtyard roof (near tier only).
    if (!tier) {
      const roofEdges = convent.rings.flatMap(ring => ring.map((a, i) => {
        const b = ring[(i + 1) % ring.length];
        return [a[0], a[1], b[0] - a[0], b[1] - a[1], (b[0] - a[0]) ** 2 + (b[1] - a[1]) ** 2];
      }));
      const roofAt = (px, pz) => {
        let distance = Infinity;
        for (const [ax, az, dx, dz, lengthSq] of roofEdges) {
          const rx = px - ax, rz = pz - az;
          const t = Math.max(0, Math.min(1, (rx * dx + rz * dz) / lengthSq));
          distance = Math.min(distance, (rx - dx * t) ** 2 + (rz - dz * t) ** 2);
        }
        return roof + .10 + Math.min(3.8, .48 * Math.sqrt(distance));
      };
      const outerRing = convent.rings[0];
      for (let i = 0; i < outerRing.length; i++) {
        const edge = edgeFrame(outerRing[i], outerRing[(i + 1) % outerRing.length]);
        if (edge.length < 18) continue;
        const [px, pz] = edge.at(edge.length / 2, -4);
        const base = roofAt(px, pz) - .6;
        g.box('granite', px, base, pz, .95, 2.6, .95);
        g.box('granite', px, base + 2.6, pz, 1.25, .25, 1.25);
      }
    }
    // The austere north range is punctuated by upper iron balconies
    // and a continuous rendered eaves course along the public facade.
    const outer=convent.rings[0];
    for (let i=0;i<outer.length;i++) {
      const a=outer[i], b=outer[(i+1)%outer.length], edge=edgeFrame(a,b);
      if (edge.length<6 || Math.min(a[1],b[1]) < z-15) continue;
      strip(g,'white',edge.at(.04,.025),edge.at(edge.length-.04,.025),roof-.36,roof+.07);
      // Ember s0-r58: granite dentil row under the eaves course
      // on the public facade (near tier).
      if (!tier) {
        const dn = Math.floor(edge.length / 2.6);
        for (let d = 0; d < dn; d++) {
          const u = edge.length * (d + .5) / dn;
          strip(g, 'granite', edge.at(u - .17, .06), edge.at(u + .17, .06), roof - .72, roof - .42);
        }
      }
      if (tier===2) continue;
      // Ember r6: granite plinth course along the public facade.
      strip(g,'granite',edge.at(.04,.055),edge.at(edge.length-.04,.055),convent.grade,convent.grade+.55);
      const count=Math.floor(edge.length/4.4);
      for (let bay=0;bay<count;bay++) {
        const u=edge.length*(bay+.5)/count;
        const p=edge.at(u-.8,-.028), q=edge.at(u+.8,-.028);
        const r=edge.at(u+.8,.077), s=edge.at(u-.8,.077), sill=convent.grade+5.0;
        quad(g,'granite',[p[0],sill,p[1]],[s[0],sill,s[1]],[r[0],sill,r[1]],[q[0],sill,q[1]]);
        strip(g,'granite',s,r,sill-.16,sill);
        strip(g,'dark',s,r,sill+.84,sill+.91);
        for (const offset of [-.71,0,.71]) {
          strip(g,'dark',edge.at(u+offset-.036,.077),edge.at(u+offset+.036,.077),sill,sill+.84);
        }
        // Ember r6: granite ledge sill under each ground-floor light
        // (its horizontal top surface at the near tier only).
        const lowSill=convent.grade+1.02;
        const lp=edge.at(u-.75,-.03), lq=edge.at(u+.75,-.03);
        const lr=edge.at(u+.75,.13), ls=edge.at(u-.75,.13);
        if (!tier) quad(g,'granite',[lp[0],lowSill,lp[1]],[ls[0],lowSill,ls[1]],[lr[0],lowSill,lr[1]],[lq[0],lowSill,lq[1]]);
        strip(g,'granite',ls,lr,lowSill-.14,lowSill);
      }
    }
    if (tier < 2) for (const hole of convent.rings.slice(1)) windows(g, hole, convent.grade, [5.05], 4.6, tier);
  });
  surfacePart(g, 'Tibães Cemetery and Refectory cloisters', () => {
    for (const [i, role] of [[1, 'cemeteryFountain'], [3, 'refectoryFountain']]) {
      const { at: [x, z], grade } = parts[role];
      if (tier < 2) cloisterArcade(g, parts.convent.rings[i], grade + .12, tier);
      g.lathe('granite', x, grade - .05, z,
        [[1.38, 0], [1.48, .24], [1.42, .43], [.34, .34], [.25, .86], [.57, 1.12], [0, 1.18]], tier ? 10 : 16);
    }
  });
}

function partSteps({ front: [x, z, y], entry }) {
  return { width: 7.4, steps: true, profile: [[x, z + 6.4, entry[0], entry[1]], [x, z + .02, y - .25, y - .25]] };
}
