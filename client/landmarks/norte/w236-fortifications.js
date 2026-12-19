import { archCurve } from '../geometry.js';
import { prism, quad, surfacePart, triangle } from './geometry.js';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function wall(g, points, width, height, material = 'granite', lift = 0, depth = .65) {
  const normal = (a, b) => {
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
    return [-dz / length, dx / length];
  };
  const joints = points.map(([x, z, y], i) => {
    const p = points[i];
    const a = i ? normal(points[i - 1], p) : normal(p, points[1]);
    const b = i < points.length - 1 ? normal(p, points[i + 1]) : a;
    const scale = width / (2 * Math.max(.60, 1 + a[0] * b[0] + a[1] * b[1]));
    const u = (a[0] + b[0]) * scale, v = (a[1] + b[1]) * scale;
    return [[x + u, y + lift - depth, z + v], [x - u, y + lift - depth, z - v],
      [x - u, y + lift + height, z - v], [x + u, y + lift + height, z + v]];
  });
  quad(g, material, ...joints[0].slice().reverse());
  for (let i = 1; i < joints.length; i++) {
    for (const [a, b] of [[0, 3], [3, 2], [2, 1]]) {
      quad(g, material, joints[i - 1][a], joints[i][a], joints[i][b], joints[i - 1][b]);
    }
  }
  quad(g, material, ...joints.at(-1));
}

function crenels(g, trace, width, interval, height, tier) {
  if (tier === 2) return;
  let distance = 0, next = .8;
  for (let i = 1; i < trace.length; i++) {
    const a = trace[i - 1], b = trace[i];
    const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length <= 0) continue;
    for (; next < distance + length; next += interval) {
      const [x, z, y] = mix(a, b, (next - distance) / length);
      g.box('granite', x, y + height - .04, z, interval * .47, .83, width, Math.atan2(-dz, dx));
    }
    distance += length;
  }
}

function gates(g, { gateWall, gate }, tier) {
  const i = gateWall.profile.findIndex(p => Math.hypot(p[0] - gate.at[0], p[1] - gate.at[1]) < .02);
  const a = gateWall.profile[i - 1], p = gateWall.profile[i], b = gateWall.profile[i + 1];
  const sideA = mix(p, a, .65), sideB = mix(p, b, .65);
  wall(g, [...gateWall.profile.slice(0, i), sideA], 1.1, 3.15);
  wall(g, [sideB, ...gateWall.profile.slice(i + 1)], 1.1, 3.15);
  const [x, z, y] = p;
  const dx = sideB[0] - sideA[0], dz = sideB[1] - sideA[1];
  const yaw = Math.atan2(-dz, dx);
  const width = Math.hypot(dx, dz) + .56;
  const span = width - .82;
  const at = (u, v) => [x + Math.cos(yaw) * u, v, z - Math.sin(yaw) * u];
  const aperture = archCurve(span, .86, false, [12, 8, 4][tier]).map(([u, v]) => [u, y + 2.12 + v]);
  g.profile('granite', [[-width / 2, y - .55], [-span / 2, y - .55], ...aperture,
    [span / 2, y - .55], [width / 2, y - .55], [width / 2, y + 4.65], [-width / 2, y + 4.65]], z, 1.25, yaw, x)
    .name = 'Open barbican arch';
  for (const side of [-1, 1]) {
    const [u, , v] = at(side * (width / 2 + .31), y);
    g.box('granite', u, y - .55, v, .88, 5.2, 1.6, yaw);
    g.box('granite', u, y + 4.65, v, 1.05, .6, 1.78, yaw);
  }
  if (tier === 0) {
    const front = (u, v) => [x + Math.cos(yaw) * u + Math.sin(yaw) * .67,
      v, z - Math.sin(yaw) * u + Math.cos(yaw) * .67];
    g.chain('granite', aperture.map(([u, v]) => front(u, v)), .15);
    const [sx, sy, sz] = front(0, y + 3.25);
    g.box('dark', sx, sy, sz, .36, .44, .08, yaw);
  }
}

export function feiraCastle(g, { parts }, _, tier) {
  const { keep, curtain, tenaille, barbican, palaceRuin, ruinWall, ruinReturn } = parts;
  surfacePart(g, 'Keep and roof terrace', () => prism(g, 'granite', keep.rings, keep.foot, 15.9));
  const parapet = [...keep.rings[0], keep.rings[0][0]].map(([x, z]) => [x * .985, z * .985, 15.7]);
  wall(g, parapet, .51, .86);
  crenels(g, parapet, .58, 1.42, .86, tier);
  for (const role of ['turretNE', 'turretNW', 'turretSW', 'turretSE']) {
    const p = parts[role], [x, z] = p.at;
    surfacePart(g, role + ' shaft', () => prism(g, 'granite', p.rings, p.foot, 18.85));
    g.cylinder('granite', x, 18.25, z, 1.69, .65, [16, 10, 6][tier], .96);
    g.cylinder('granite', x, 18.9, z, 1.62, 5.1, [16, 10, 6][tier], .02);
    if (tier < 2) {
      g.box('dark', x, 16.8, z + 1.65, .18, 1.04, .055);
      if (tier === 0) g.cylinder('granite', x, 19.46, z, 1.45, .16, 16, .97);
    }
  }
  for (const p of [parts.casemate, parts.wellTower]) {
    const top = p.at[2] + 6.7;
    prism(g, 'granite', p.rings, p.foot, top);
    const ring = [...p.rings[0], p.rings[0][0]].map(([x, z]) => [x, z, top]);
    crenels(g, ring, .62, 1.48, 0, tier);
  }
  surfacePart(g, 'Hill curtain and tenaille', () => {
    for (const [p, width, h] of [[curtain, 1.66, 4.8], [tenaille, 1.65, 3.62], [barbican, 1.14, 3.15]]) {
      wall(g, p.profile, width, h);
      crenels(g, p.profile, width * .7, 2.02, h, tier);
    }
    for (const p of [ruinWall, ruinReturn]) wall(g, p.profile, .76, .9);
    const ring = palaceRuin.rings[0];
    wall(g, [...ring, ring[0]].map(([x, z], i) => [x, z, palaceRuin.edgeGrades[0][i % ring.length]]), .7, .66);
  });
  gates(g, parts, tier);
  if (tier < 2) {
    for (const side of [-1, 1]) {
      for (const y of [5.1, 10.1]) {
        g.box('dark', side * 6.51, y, -.4, .065, 1.34, .24);
        g.box('dark', 1.3, y + .5, side * 9.41, .25, 1.24, .06);
      }
    }
  }
}

function roundFoundations(g, dwellings, tier) {
  const count = [16, 8, 4][tier], stride = tier === 2 ? 3 : 1;
  const centres = Math.ceil(dwellings.length / stride);
  const vertices = new Float32Array(centres * count * 6 * 3);
  const uvs = new Float32Array(centres * count * 6 * 2);
  const indices = [];
  const angles = Array.from({ length: count }, (_, i) => {
    const a = i * 2 * Math.PI / count;
    return [Math.cos(a), Math.sin(a), a];
  });
  let vertex = 0;
  const put = (x, y, z) => {
    vertices[vertex * 3] = x;
    vertices[vertex * 3 + 1] = y;
    vertices[vertex * 3 + 2] = z;
    uvs[vertex * 2] = (x + z) / 4;
    uvs[vertex * 2 + 1] = (x - z + 2 * y) / 8;
    vertex++;
  };
  const face = (a, b, c, d) => indices.push(a, b, c, a, c, d);
  for (let i = 0; i < dwellings.length; i += stride) {
    const [x, z, r, seed, grades] = dwellings[i];
    const width = .53 + (seed % 4) * .05, base = vertex;
    for (let j = 0; j < count; j++) {
      const [c, s, a] = angles[j];
      const radius = r * (1 + .048 * Math.sin(j * 5 + seed));
      const inner = radius - width;
      const low = grades[j * 16 / count];
      const high = low + .53 + (seed % 8) * .045 + .08 * Math.cos(seed + a * 4);
      put(x + c * radius, low - .24, z + s * radius);
      put(x + c * radius, high, z + s * radius);
      put(x + c * radius, high, z + s * radius);
      put(x + c * inner, high - .04, z + s * inner);
      put(x + c * inner, high - .04, z + s * inner);
      put(x + c * inner, low - .2, z + s * inner);
    }
    for (let j = 0; j < count; j++) {
      const a = base + j * 6, b = base + ((j + 1) % count) * 6;
      if (tier < 2 && j === seed % count) {
        face(a, a + 1, a + 4, a + 5);
        face(b + 5, b + 4, b + 1, b);
      } else {
        for (let k = 0; k < 6; k += 2) face(a + k + 1, b + k + 1, b + k, a + k);
      }
    }
  }
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  g.mesh('granite', geometry).name = 'Excavated round foundations';
}

function roundHouse(g, part, tier, name) {
  const [x, z, y] = part.at;
  const eave = y + 2.42;
  const radius = Math.max(...part.rings[0].map(([u, v]) => Math.hypot(u - x, v - z))) + .15;
  const ring = part.rings[0];
  const n = ring.length;
  const door = ring.map((a, i) => (a[1] + ring[(i + 1) % n][1]) / 2)
    .reduce((best, value, i, all) => value > all[best] ? i : best, 0);
  surfacePart(g, name + ' masonry and doorway', () => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = [ring[i][0], part.foot, ring[i][1]], b = [ring[j][0], part.foot, ring[j][1]];
      const high = (p, h) => [p[0], h, p[2]];
      if (i === door) {
        const c = mix(a, b, .29), d = mix(a, b, .71);
        quad(g, 'granite', a, c, high(c, eave), high(a, eave));
        quad(g, 'granite', d, b, high(b, eave), high(d, eave));
        quad(g, 'granite', high(c, y + 1.81), high(d, y + 1.81), high(d, eave), high(c, eave));
        const recessed = ([u, v, w]) => [u + (x - u) * .09, v, w + (z - w) * .09];
        quad(g, 'dark', recessed(c), recessed(d), recessed(high(d, y + 1.81)), recessed(high(c, y + 1.81)));
      } else {
        quad(g, 'granite', a, b, high(b, eave), high(a, eave));
      }
    }
  });
  surfacePart(g, name + ' conical thatch', () => {
    const sectors = [24, 12, 8][tier];
    const profile = tier === 0 ? [[1.04, -.13], [1, .07], [.77, .77], [.50, 1.72], [.23, 2.59], [.05, 3.45]]
      : [[1.04, -.13], [.97, .18], [.48, 1.77], [.05, 3.45]];
    const at = (i, [r, h]) => {
      const angle = 2 * Math.PI * i / sectors;
      const edge = 1 + .023 * Math.sin(i * 12.35);
      return [x + Math.cos(angle) * r * radius * edge, eave + h, z + Math.sin(angle) * r * radius * edge];
    };
    for (let i = 0; i < sectors; i++) {
      for (let k = 1; k < profile.length; k++) {
        const a = profile[k - 1], b = profile[k];
        quad(g, k === 1 ? 'dark' : 'sandstone', at(i + 1, a), at(i, a), at(i, b), at(i + 1, b));
        if (tier === 0 && k > 1) {
          const lip = [a[0] - .012, a[1] + .043];
          quad(g, 'sandstone', at(i + 1, a), at(i, a), at(i, lip), at(i + 1, lip));
        }
      }
      triangle(g, 'sandstone', at(i + 1, profile.at(-1)), at(i, profile.at(-1)), [x, eave + 3.55, z]);
    }
  });
}

export function briteiros(g, { parts, dwellings }, _, tier) {
  surfacePart(g, 'Mapped concentric ramparts', () => {
    for (const [role, w, h] of [['innerWall', 2.55, 1.58], ['middleWall', 2.18, 1.23], ['outerWall', 1.65, .84]]) {
      wall(g, parts[role].profile, w, h);
    }
  });
  if (tier < 2) surfacePart(g, 'Slab-paved lanes', () => {
    for (const role of ['ascent', 'ridgeLane', 'westLane', 'northLane', 'eastLane', 'lowerLane']) {
      const profile = parts[role].profile;
      // Short dressed sections follow the baked road surface without sealing
      // the existing drains or burying the lane under one flat terrace.
      wall(g, profile, role === 'ridgeLane' ? 1.3 : .94, .055, 'sandstone', .16, .11);
      if (tier !== 0) continue;
      for (let i = 1; i < profile.length; i++) {
        const a = profile[i - 1], b = profile[i];
        const dx = b[0] - a[0], dz = b[1] - a[1];
        const length = Math.hypot(dx, dz);
        if (length < .25) continue;
        const tx = dx / length, tz = dz / length;
        for (let s = .32; s + .18 < length; s += .47) {
          const [x, z, y] = mix(a, b, s / length);
          const d = .19 + .025 * Math.sin(i + s), w = .24 + .03 * Math.cos(i * s);
          const at = (u, v) => [x + tx * u - tz * v, y + .226 + (b[2] - a[2]) * u / length,
            z + tz * u + tx * v];
          quad(g, 'granite', at(-d, w), at(d, w), at(d, -w), at(-d, -w));
        }
      }
    }
  });
  roundFoundations(g, dwellings, tier);
  roundHouse(g, parts.houseWest, tier, 'West reconstruction');
  roundHouse(g, parts.houseEast, tier, 'East reconstruction');
}
