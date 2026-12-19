import { battlements } from '../geometry.js';
import { triangulateRings } from '../../ground/polygons.js';
import { cross, dimensions, hipRoof, portal, prism, quad, rose, tower, triangle } from './geometry.js';

// Use the nearest mapped facade segments, each in its own local basis.
export function facades(part) {
  const ring = part.rings[0];
  return ring.flatMap(([x, z], i) => {
    const [nx, nz] = ring[(i + 1) % ring.length];
    const w = Math.hypot(nx - x, nz - z);
    if (w < .08) return [];
    const dx = (nx - x) / w, dz = (nz - z) / w;
    return [{
      w, dx, dz, x: (x + nx) / 2, z: (z + nz) / 2, yaw: Math.atan2(-dz, dx),
      at(u, n = 0) { return [this.x + dx * u - dz * n, this.z + dz * u + dx * n]; },
      box(g, material, u, y, offset, width, height, depth) {
        const [ax, az] = this.at(u, offset);
        g.box(material, ax, y, az, width, height, depth, this.yaw);
      },
    }];
  });
}

export function frontOf(part) {
  const edges = facades(part);
  const { front, d } = dimensions(part.bounds);
  return edges.filter(edge => edge.dx > .65).sort((a, b) => {
    const score = edge => edge.w * edge.dx * (1 - .7 * (front - edge.z) / Math.max(d, 1));
    return score(b) - score(a);
  })[0] ?? edges[0];
}

export function shell(g, part, material, base, eaves, roof, top) {
  prism(g, material, part.rings, base - .3, eaves);
  if (roof && top > eaves) clippedRoof(g, part, material, eaves, roof, top);
}

export function clippedRoof(g, part, material, eaves, roof, top) {
  const { w, d, x: centerX, z: centerZ } = dimensions(part.partBounds);
  const [x, , z] = part.at, yaw = part.yaw * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  // Clip each roof triangle to the two planes of the ridge. Keep both slopes
  // inside the surveyed rings, especially on U-shaped wings and courtyards.
  const span = Math.max(.1, Math.min(w, d) / 2);
  const normal = w > d ? [s, c, centerZ] : [c, -s, centerX];
  const distance = ([px, pz]) => (px - x) * normal[0] + (pz - z) * normal[1] - normal[2];
  const vertex = point => [point[0], eaves + (top - eaves) * Math.max(0, 1 - Math.abs(distance(point)) / span), point[1]];
  const crossing = (a, b, da, db) => {
    const t = da / (da - db);
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  };
  const fascia = (a, b) => {
    const av = vertex(a), bv = vertex(b);
    if (av[1] > eaves || bv[1] > eaves) quad(g, material, [a[0], eaves, a[1]], [b[0], eaves, b[1]], bv, av);
  };
  const shells = [];
  for (const ring of part.rings) {
    const area = ring.reduce((sum, [a, b], i) => {
      const [c, d] = ring[(i + 1) % ring.length];
      return sum + a * d - b * c;
    }, 0);
    if (area < 0 || !shells.length) shells.push([ring]);
    else shells.at(-1).push(ring);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length];
      const da = distance(a), db = distance(b);
      if (da * db < 0) {
        const ridge = crossing(a, b, da, db);
        fascia(a, ridge);
        fascia(ridge, b);
      } else fascia(a, b);
    }
  }
  for (const rings of shells) {
    const { points, indices } = triangulateRings(rings.map(ring => ring.flat()));
    for (let i = 0; i < indices.length; i += 3) {
      const corners = indices.slice(i, i + 3).map(index => points[index]);
      for (const sign of [-1, 1]) {
        const face = [];
        for (let j = 0; j < corners.length; j++) {
          const a = corners[j], b = corners[(j + 1) % corners.length];
          const da = sign * distance(a), db = sign * distance(b);
          if (da >= 0) face.push(vertex(a));
          if (da * db < 0) face.push(vertex(crossing(a, b, da, db)));
        }
        for (let j = 2; j < face.length; j++) triangle(g, roof, face[0], face[j], face[j - 1]);
      }
    }
  }
}

export function facadeWindows(g, edge, base, levels, spacing, floor, frame, pane, options = {}) {
  const { minWidth = 3, relief = .08, opening = .53 } = options;
  if (edge.w < minWidth) return;
  const bays = Math.max(1, Math.round(edge.w / spacing));
  const width = edge.w / bays;
  for (let level = 0; level < levels; level++) {
    const y = base + level * floor;
    for (let bay = 0; bay < bays; bay++) {
      const u = (bay + .5) * width - edge.w / 2;
      edge.box(g, frame, u, y - .12, relief, width * opening + .26, floor * .66 + .24, .24);
      edge.box(g, pane, u, y, relief + .14, width * opening, floor * .66, .12);
      if (g.detail >= 2 && width > 1.4) {
        edge.box(g, frame, u, y, relief + .21, .08, floor * .66, .06);
        edge.box(g, frame, u, y + floor * .38, relief + .21, width * opening, .08, .06);
      }
    }
  }
}

export function frontageBand(g, part, material, y, height, depth = .34) {
  for (const edge of facades(part)) edge.box(g, material, 0, y, depth / 3, edge.w + depth * .25, height, depth);
}

export function templePediment(g, front, material, width, base, rise) {
  const [x, z] = front.at(0, .37);
  g.profile(material, [[-width / 2, base], [0, base + rise], [width / 2, base]], z, .88, front.yaw, x);
  front.box(g, material, 0, base - .3, .46, width + .5, .42, 1.08);
  for (const side of [-1, 1]) {
    const [px, pz] = front.at(side * width / 2, .52);
    const [rx, rz] = front.at(0, .52);
    g.beam(material, [px, base, pz], [rx, base + rise, rz], .27, .39);
  }
}

export function columns(g, front, material, count, width, base, height, radius) {
  for (let i = 0; i < count; i++) {
    const [x, z] = front.at(width * (i / (count - 1) - .5), .7);
    g.box(material, x, base, z, radius * 2.8, .36, radius * 2.8);
    g.cylinder(material, x, base + .35, z, radius, height - .7, g.detail >= 2 ? 12 : 8, .83);
    g.box(material, x, base + height - .35, z, radius * 2.85, .35, radius * 2.85);
  }
}

export function classical(g, part, h, style) {
  const { levels, spacing, columns: count, order, roof = 'tile', walls = 'granite', trim = 'lioz', pane = 'dark',
    frontOnly = false, pediment = true, base = 0, mass = .83, arcade = false } = style;
  const eaves = base + h * mass;
  shell(g, part, walls, base, eaves, roof, base + h);
  const floor = h * mass / (levels + .55);
  const front = frontOf(part);
  const edges = frontOnly ? [front] : facades(part);
  for (const edge of edges) facadeWindows(g, edge, base + floor * .55, levels, spacing, floor, trim, pane);
  frontageBand(g, part, trim, base + .55, .4);
  frontageBand(g, part, trim, base + floor * 1.42, .25);
  frontageBand(g, part, trim, eaves - .3, .58, .54);
  const width = Math.min(front.w * .84, order);
  if (count) columns(g, front, trim, count, width * .81, base + (arcade ? floor * 1.15 : .65),
    arcade ? eaves - base - floor * 1.15 : eaves - base - .85, Math.max(.19, width / 33));
  if (pediment) templePediment(g, front, trim, width, eaves, h * (1 - mass) * .92);
  if (arcade) {
    for (const position of [-.26, 0, .26]) {
      const [x, z] = front.at(width * position, .4);
      portal(g, trim, pane, x, base + .25, z, width * .20, floor * .65, floor * .29);
    }
  }
}

export function church(g, part, h, style) {
  const { w, d, x, z, front } = dimensions(part.bounds);
  const edge = frontOf(part);
  const { walls = 'granite', trim = 'granite', roof = 'tile', pane = 'dark', base = 0, nave = .58,
    towerType = 'hip', towers = [-1, 1], facade = walls, opening = 'arch', statue = false, towerWidth = .23,
    gable = true, porch = false } = style;
  const tw = Math.min(w * towerWidth, 8), ew = Math.max(edge.w, w * .48);
  const eaves = h * nave;
  shell(g, part, walls, base, base + eaves, roof, base + eaves + Math.min(h * .14, w * .23));
  for (const side of facades(part).filter(face => face.w > 7 && Math.abs(face.dx) < .35)) {
    facadeWindows(g, side, base + eaves * .38, 1, 5.2, eaves * .52, trim, pane, { opening: .33 });
  }
  const fx = edge.x, fz = edge.z + .16;
  const bodyW = Math.min(ew, Math.max(w * (towers.length === 2 ? .53 : .72), edge.w * .70));
  edge.box(g, facade, 0, base, .06, bodyW, eaves + .1, .2);
  edge.box(g, trim, 0, base + eaves * .53, .25, bodyW, .28, .42);
  const doorWidth = Math.min(3.2, bodyW * .34);
  portal(g, trim, pane, fx, base, fz + .19, doorWidth, eaves * .21, doorWidth * .42, opening === 'gothic');
  if (opening === 'rose' || opening === 'gothic') rose(g, trim, pane, fx, base + eaves * .77, fz + .12, doorWidth * .56);
  else {
    edge.box(g, trim, 0, base + eaves * .66, .24, doorWidth, eaves * .23, .29);
    edge.box(g, pane, 0, base + eaves * .68, .43, doorWidth * .79, eaves * .19, .12);
  }
  if (gable) {
    const rise = towers.length ? Math.min(eaves * .24, h - eaves - .8) : h - eaves - .65;
    templePediment(g, edge, trim, bodyW, base + eaves, rise);
    cross(g, trim, fx, base + eaves + rise + .68, fz, .68);
  }
  if (statue) for (const side of [-.34, -.17, .17, .34]) {
    const [sx, sz] = edge.at(side * bodyW, .4);
    g.box(trim, sx, base + eaves * .55, sz, .52, .22, .45);
    g.cylinder(trim, sx, base + eaves * .55 + .22, sz, .23, 1.35, 7, .55);
    g.ball(trim, sx, base + eaves * .55 + 1.65, sz, .13);
  }
  if (porch) {
    for (const side of [-1, 1]) {
      const [sx, sz] = edge.at(side * bodyW * .25, 1.32);
      g.box(trim, sx, base, sz, .4, eaves * .29, .45);
    }
    g.box(roof, fx, base + eaves * .29, fz + .65, bodyW * .67, .42, 2.1);
  }
  for (const side of towers) {
    const tx = x + side * (w / 2 - tw * .57), tz = front - tw * .55;
    if (towerType === 'battlements') {
      g.box(walls, tx, base, tz, tw, h - 1.3, tw);
      battlements(g, trim, tx, base + h - 1.45, tz, tw, tw, 2, .95);
      g.box(pane, tx, base + h * .69, tz + tw / 2, tw * .36, h * .13, .16);
    } else {
      tower(g, { stone: walls, dark: pane, roof: towerType === 'dome' ? trim : roof,
        x: tx, z: tz, y: base, w: tw, h: h - (towers.length === 2 && side > 0 ? .25 : 0), crown: towerType });
    }
  }
  if (!gable && !towers.length && d > 0) hipRoof(g, roof, x, base + eaves, z, w * .72, d * .79, h - eaves);
}
