import { figure, spandrel } from '../geometry.js';
import { cross } from './buildings.js';
import { emit, footprint, insideRing, pathSegments, rectangle } from './mesh.js';
import { hash32, mulberry32 } from '../../../shared/hash.js';
import { visitorCentre } from './wave4-buildings.js';

const tau = Math.PI * 2;
const xyz = ([x, z, y]) => [x, y, z];

function rail(g, points, height, pitch, material = 'basalt') {
  g.chain(material, points.map(([x, z, y]) => [x, y + height - 0.045, z]), 0.09);
  pathSegments(points, pitch, ([x, z, y]) => g.box(material, x, y, z, 0.078, height, 0.078));
}

function water(g, part, material, y) {
  const count = g.group.children.length;
  footprint(g, part, null, material, y, y);
  for (const mesh of g.group.children.slice(count)) mesh.userData.terrainSurface = true;
}

function patchMesh(g, patch, detail, pick, heightAt) {
  const { n, step, heights } = patch;
  const buckets = new Map();
  const stride = detail > 0 ? 1 : 2;
  const point = (i, j) => {
    const x = step * (i - (n - 1) / 2), z = step * (j - (n - 1) / 2);
    return [x, heightAt(x, z, heights[j * n + i]), z];
  };
  function face(a, b, c) {
    const material = pick((a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3, (a[1] + b[1] + c[1]) / 3);
    if (!material) return;
    if (!buckets.has(material)) buckets.set(material, { positions: [], uvs: [] });
    const row = buckets.get(material);
    for (const p of [a, b, c]) {
      row.positions.push(...p);
      row.uvs.push(p[0] / 11, (p[2] + p[1] * 0.55) / 11);
    }
  }
  for (let j = 0; j + stride < n; j += stride) for (let i = 0; i + stride < n; i += stride) {
    const a = point(i, j), b = point(i + stride, j), c = point(i + stride, j + stride), d = point(i, j + stride);
    face(a, d, b);
    face(b, d, c);
  }
  for (const [material, { positions, uvs }] of buckets) {
    const mesh = emit(g, material, positions, uvs);
    mesh.userData.terrainSurface = true;
  }
}

function patchHeight(patch, x, z) {
  const half = (patch.n - 1) / 2;
  const px = Math.max(0, Math.min(patch.n - 1, x / patch.step + half));
  const pz = Math.max(0, Math.min(patch.n - 1, z / patch.step + half));
  const i = Math.min(patch.n - 2, Math.floor(px)), j = Math.min(patch.n - 2, Math.floor(pz));
  const tx = px - i, tz = pz - j;
  const k = j * patch.n + i, a = patch.heights;
  return (a[k] + (a[k + 1] - a[k]) * tx) * (1 - tz) +
    (a[k + patch.n] + (a[k + patch.n + 1] - a[k + patch.n]) * tx) * tz;
}

export function summit(g, { parts, patch }, entry, detail, preview) {
  const [, platform, marker] = parts;
  const crest = 1862 - entry.groundM;
  const crestAt = (x, z, y) => y + (crest - 0.22) * Math.max(0, 1 - Math.hypot(x, z) / 28) ** 2 + 0.07;
  // The gallery has no ground. In the world the tile already includes the
  // crest and sets the model origin there, well above the survey datum.
  if (preview) {
    patchMesh(g, patch, Math.max(1, detail), (x, z) => Math.hypot(x, z) < 29 ? 'basalt' : null, crestAt);
  }
  const platformY = crestAt(platform.x, platform.z, platform.y) + 0.22;
  footprint(g, platform, null, 'basalt', platformY, platformY);
  rail(g, platform.rings[0].map(([x, z]) => [x, z, platformY]), 0.88, 2.4, 'iron');
  const markerY = crestAt(marker.x, marker.z, marker.y);
  g.box('basalt', marker.x, markerY - 0.32, marker.z, 1.06, 0.45, 1.06);
  g.cylinder('white', marker.x, markerY + 0.13, marker.z, 0.23, 0.91, 12, 0.73);
}

export function lookout(g, { parts }, entry, detail) {
  const [, approach] = parts;
  const h = entry.heightM;
  const width = 8.6, depth = 4.7;
  g.box('basalt', 0, -0.84, 0, width, 0.84, depth);
  const rim = [[-4.1, -0.2, 0], [-4.1, 1.7, 0], [-2.7, 2.23, 0],
    [2.7, 2.23, 0], [4.1, 1.7, 0], [4.1, -0.2, 0]];
  g.chain('basalt', rim.map(([x, z]) => [x, 0.22, z]), 0.42, 0.50);
  rail(g, rim.map(([x, z]) => [x, z, 0.46]), h - 0.46, 1.4, 'iron');
  if (detail && approach?.path) {
    for (const point of approach.path.filter((_, i) => i % 2 === 0)) {
      if (Math.hypot(point[0], point[1]) > 5) g.box('basalt', point[0], point[2] - 0.12, point[1], 0.9, 0.18, 0.6);
    }
  }
}

export function statue(g, _layout, { heightM: height }) {
  g.box('basalt', 0, -0.26, 0, 2.58, 0.37, 2.43);
  g.box('basalt', 0, 0.11, 0, 1.96, 0.18, 1.92);
  figure(g, 'bronze', 0, 0.29, -0.14, height - 0.29);
  g.ball('bronze', -0.54, 0.48, 0.45, 0.22);
}

export function oldPier(g, { parts }, entry, detail) {
  const [, arch, ...paths] = parts;
  const first = arch.path[0], last = arch.path.at(-1);
  const dx = last[0] - first[0], dz = last[1] - first[1];
  const length = Math.hypot(dx, dz);
  const x = (last[0] + first[0]) / 2, z = (last[1] + first[1]) / 2;
  const width = 3.8, h = entry.heightM;
  const turn = -Math.atan2(dz, dx);
  spandrel(g, 'basalt', 0, 0.8, 0, length * 0.70, h * 0.55, length, h - 0.42, width);
  // Align the arch's local profile to the surveyed footway.
  const span = g.group.children.at(-1);
  span.position.set(x - width * Math.sin(turn) / 2, 0, z - width * Math.cos(turn) / 2);
  span.rotation.y = turn;
  for (const sign of [-1, 1]) {
    const direction = length * 0.43 * sign;
    g.box('basalt', x + direction * dx / length, -2.5, z + direction * dz / length,
      length * 0.15, 3.3, width, turn);
  }
  g.box('granite', x, h - 0.49, z, length, 0.4, width + 0.26, turn);
  for (const side of [-1, 1]) {
    const offsetX = -dz / length * width * 0.47 * side, offsetZ = dx / length * width * 0.47 * side;
    rail(g, [[first[0] + offsetX, first[1] + offsetZ, h - 0.08],
      [last[0] + offsetX, last[1] + offsetZ, h - 0.08]], 0.96, detail ? 1.9 : 3.6, 'iron');
  }
  for (const part of paths) {
    const top = part.role === 'tip' ? 5.3 : 1.8;
    const points = part.path.map(([x, z, y]) => [x, Math.max(top, y + 0.26), z]);
    g.chain('basalt', points, part.role === 'tip' ? 1.75 : 0.76, 0.85);
  }
}

function beachBoulders(g, part, detail, waterLevel, broad) {
  const random = mulberry32(hash32(part.id));
  const { w, d } = rectangle(part);
  for (const ring of part.rings) {
    const path = [...ring, ring[0]];
    pathSegments(path, broad ? [21, 17, 12, 8][detail] : [13, 9.5, 6.5, 4.7][detail], ([x, z]) => {
      if (broad && random() < 0.71) return;
      const r = Math.min(w * 0.14, d * 0.14, 0.32 + random() * (broad ? 1.65 : 3.1));
      const y = waterLevel + random() * 0.8;
      g.ball('basalt', x, y, z, r, r * 0.63, r * 0.81);
    });
  }
}

export function seixal(g, { parts: [part, harbour], model }, { heightM: h }, detail) {
  const pools = model === 'seixal-pools';
  if (pools) {
    water(g, part, 'water', 1.21);
    const x = part.x, z = part.z - 13;
    for (const side of [-1, 1]) g.cylinder('basalt', x + side * 4.2, -0.8, z, 2.4, h, 7, 0.84);
    g.chain('basalt', [[x - 4.5, h - 1.8, z], [x - 2.4, h - 0.38, z - 0.3],
      [x + 2.1, h - 0.39, z + 0.25], [x + 4.5, h - 1.2, z]], 0.8, 2.5);
  } else {
    // The existing landcover provides the black sand. Edge rock and foam make
    // the sheltered harbour readable without covering its beach with a slab.
    const [rim] = part.rings;
    for (const [x, z] of rim.filter((_, i) => i % (detail ? 2 : 4) === 0)) {
      g.box('foam', x, 0.21, z, 0.93, 0.028, 0.28);
    }
    g.ball('basalt', harbour.x, h * 0.42, harbour.z, 1.94, h * 0.58, 1.55);
  }
  beachBoulders(g, part, detail, pools ? 1.1 : 0.25, !pools);
}

export function stacks(g, _layout, { heightM: h }, detail) {
  const random = mulberry32(hash32(979659443));
  const stack = (x, z, r, top, window = false) => {
    const sides = detail > 0 ? 9 : 6;
    const shoulder = top * (window ? 0.67 : 0.64);
    g.cylinder('basalt', x, -2, z, r, shoulder + 2, sides, 0.58);
    if (window) {
      for (const side of [-1, 1]) {
        g.beam('basalt', [x + side * r * 0.38, shoulder - 0.65, z],
          [x + side * r * 0.29, top * 0.88, z - r * 0.09], r * 0.46, r * 0.48);
      }
      g.cylinder('basalt', x + r * 0.07, top * 0.87, z - r * 0.09, r * 0.48, top * 0.13, sides, 0.26);
    } else {
      g.cylinder('basalt', x + r * 0.14, shoulder - 0.34, z - r * 0.1, r * 0.58, top - shoulder + 0.34, sides, 0.24);
    }
    for (let i = 0; i < (detail ? 13 : 7); i++) {
      const t = i / 13 * tau;
      const at = r * (0.32 + random() * 0.50);
      g.cylinder('basalt', x + Math.cos(t) * at, -0.6, z + Math.sin(t) * at,
        r * (0.15 + random() * 0.16), top * (0.22 + random() * 0.41), 6, 0.57);
    }
  };
  stack(0, 0, 10.1, h, true);
  stack(12, -30, 7.7, 25);
  stack(30, -52, 4.6, 11);
}

function bladeFaces(positions, uvs, corners) {
  for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
    positions.push(...corners[i]);
    uvs.push(i === 1 || i === 2 ? 1 : 0, i < 2 ? 0 : 1);
  }
}

export function mills(g, { parts, model }, { heightM: h }, detail) {
  const positions = [], uvs = [];
  const portela = model === 'portela-mills';
  for (const [index, part] of parts.entries()) {
    const { x, y, z } = part;
    const radius = portela ? 1.68 : 2.05;
    g.cylinder('basalt', x, y - 0.38, z, radius * 1.15, portela ? 0.97 : 1.45, 12, 0.94);
    g.cylinder(portela ? 'red' : 'white', x, y + (portela ? 0.59 : 1.07), z, radius,
      h * 0.59 - (portela ? 0.59 : 1.07), portela ? 8 : 16, portela ? 0.88 : 0.76);
    g.cylinder('red', x, y + h * 0.56, z, radius * 1.01, h * 0.27, 16, 0.015);
    g.box('basalt', x, y + 0.2, z + radius - 0.03, 0.79, 1.87, 0.32);
    g.beam('red', [x, y + h * 0.51, z], [x, y + h * 0.51, z + radius + 0.44], 0.22);
    const hub = [x, y + h * 0.51, z + radius + 0.33];
    for (let vane = 0; vane < 4; vane++) {
      const angle = vane * Math.PI / 2 + (index === 0 ? 0.11 : Math.PI / 4);
      const dx = Math.sin(angle), dy = Math.cos(angle), span = h * 0.493;
      const blade = (t, side) => [hub[0] + dx * span * t - dy * side,
        hub[1] + dy * span * t + dx * side, hub[2]];
      g.beam('red', hub, blade(1, 0), 0.11);
      bladeFaces(positions, uvs, [blade(0.20, 0), blade(0.94, 0), blade(0.89, span * 0.25), blade(0.23, 0.018)]);
      if (detail) {
        for (const t of [0.36, 0.53, 0.70, 0.87]) {
          g.beam('red', blade(t, 0), blade(t, (t - 0.20) * span * 0.34), 0.045);
        }
      }
    }
  }
  emit(g, 'white', positions, uvs);
}

export function turbines(g, { parts }, _entry, detail) {
  const positions = [], uvs = [];
  for (const { id, x, z, y, hub, blade } of parts) {
    const radius = Math.max(1.48, blade / 18);
    g.cylinder('concrete', x, y - 0.42, z, radius * 1.95, 0.7, 12, 0.89);
    g.cylinder('white', x, y - 0.45, z, radius, hub + 0.45, 12, 0.42);
    g.box('white', x, y + hub - 1.63, z - radius * 0.7, radius * 1.25, 2.25, radius * 3.9);
    g.ball('white', x, y + hub, z + radius * 1.42, radius * 0.71, radius * 0.69, radius * 0.75);
    for (let arm = 0; arm < 3; arm++) {
      const angle = arm * tau / 3 + (hash32(id) % 70 - 35) / 430;
      const sin = Math.sin(angle), cos = Math.cos(angle);
      const vertex = (t, side, depth) => [x + sin * blade * t - cos * side,
        y + hub + cos * blade * t + sin * side, z + radius * 1.5 + depth];
      const stations = detail ? [0.02, 0.23, 0.59, 0.85, 1] : [0.02, 0.23, 0.69, 1];
      for (let i = 1; i < stations.length; i++) {
        const panel = t => {
          const chord = blade * (1.04 - t) * (t < 0.25 ? 0.146 : 0.092);
          const sweep = blade * 0.039 * t * t;
          return [vertex(t, sweep - chord * 0.46, -chord * 0.05), vertex(t, sweep + chord * 0.54, chord * 0.10)];
        };
        const a = panel(stations[i - 1]), b = panel(stations[i]);
        bladeFaces(positions, uvs, [a[0], a[1], b[1], b[0]]);
      }
    }
  }
  emit(g, 'white', positions, uvs);
}

export function lakePair(g, { parts }, entry, detail) {
  const [bridge, ...lakes] = parts;
  for (const [i, lake] of lakes.entries()) {
    // Both lakes communicate under the bridge and use the same water datum.
    water(g, lake, i === 0 ? 'blueLake' : 'greenLake', 0.10);
  }
  for (const side of [-1, 1]) {
    const edge = bridge.path.map(([x, z, y], i, points) => {
      const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
      return [x - dz / len * 3.8 * side, z + dx / len * 3.8 * side, y + 5.08];
    });
    rail(g, edge, entry.heightM, detail ? 3.75 : 6.4, 'white');
  }
}

export function islet(g, { parts, patch }, { heightM: h }, detail) {
  const summit = parts.find(part => part.role === 'summit');
  const lagoon = parts.find(part => part.role === 'lagoon');
  const tuff = parts.filter(part => part.role === 'tuff');
  const uplift = h - patchHeight(patch, summit.x, summit.z);
  const corrected = (x, z, y) => y + 0.1 + uplift * Math.max(0, 1 - Math.hypot(x - summit.x, z - summit.z) / 54) ** 1.45;
  patchMesh(g, patch, detail, (x, z, y) => {
    if (y < 0.31) return null;
    if (tuff.some(part => part.rings.some(ring => insideRing(x, z, ring)))) return 'tuff';
    return Math.hypot(x - summit.x, z - summit.z) < 57 ? 'scrub' : null;
  }, corrected);
  g.cylinder('tuff', summit.x, h - 5.9, summit.z, 3.75, 5.9, 8, 0.41);
  water(g, lagoon, 'water', 0.075);
}

export function algar(g, { parts }, entry, detail) {
  const [main, , shaft] = parts;
  visitorCentre(g, main, entry.heightM, 'algar');
  const x = shaft.x, z = shaft.z, y = shaft.y;
  const rim = Array.from({ length: 19 }, (_, i) => {
    const a = i * tau / 18;
    const r = 5.7 + 0.59 * Math.sin(a * 3);
    return [x + r * Math.cos(a), z + r * Math.sin(a), y + 0.24];
  });
  g.chain('basalt', rim.map(xyz), 0.66, 0.61);
  if (detail) rail(g, rim, 0.94, 2.7, 'white');
}

export function furna(g, { parts }, entry, detail) {
  const [entrance, visitor] = parts;
  visitorCentre(g, visitor, visitor.height, 'furna');
  const y = entrance.y + 2.9;
  const lower = y - entry.heightM;
  const radius = 3.55;
  g.lathe('basalt', entrance.x, lower, entrance.z,
    [[3.71, 0], [3.71, entry.heightM - 0.42], [radius + 0.45, entry.heightM - 0.42],
      [radius + 0.45, entry.heightM], [radius - 0.53, entry.heightM],
      [radius - 0.53, 0]], detail ? 28 : 16);
  g.box('basalt', entrance.x, y - 1.2, entrance.z, 4.75, 1.2, 4.75);
  const steps = detail ? 183 : 61;
  for (let i = 0; i < steps; i++) {
    const t = i / steps, angle = t * tau * 6;
    g.box('white', entrance.x + Math.cos(angle) * 1.92, lower + (entry.heightM - 2.1) * t,
      entrance.z + Math.sin(angle) * 1.92, 1.59, 0.16, detail ? 0.91 : 1.75, -angle);
  }
}

export function basaltColumns(g, { cliff }, { heightM: h }, detail) {
  const random = mulberry32(hash32(14081430001));
  const count = detail < 2 ? 3 : 5;
  for (const [x, y, z] of cliff) {
    for (let i = 0; i < count; i++) {
      const radius = detail < 2 ? 0.52 : 0.37;
      const step = 3 / count;
      g.cylinder('basalt', x + i * step, y + random() * 0.9, z + random() * 1.10,
        radius * (0.89 + 0.29 * random()), h * (0.87 + random() * 0.13), 6, 0.94, 0.23);
      if (detail) {
        g.cylinder('tuff', x + i * step, y + h * 0.54, z + 0.34, radius * 0.91, 0.32, 6, 0.96, 0.23);
      }
    }
  }
}

function cascade(g, fall, width, detail) {
  const positions = [], uvs = [];
  const sections = [9, 12, 17, 23][detail];
  const ribs = detail ? 3 : 2;
  const length = Math.hypot(fall.dx, fall.dz) || 1;
  const sideX = -fall.dz / length, sideZ = fall.dx / length;
  const stretch = Math.min(fall.drop * 0.22, length * 0.42);
  const shear = stretch / length;
  const coordinates = (t, lane) => {
    const shift = (lane / ribs - 0.5) * width * (0.72 + 1.7 * t ** 3);
    return [fall.x + fall.dx * t ** 1.42 * shear + shift * sideX,
      fall.y - fall.drop * t, fall.z + fall.dz * t ** 1.42 * shear + shift * sideZ];
  };
  for (let j = 0; j < sections; j++) for (let i = 0; i < ribs; i++) {
    const t = j / sections, next = (j + 1) / sections;
    bladeFaces(positions, uvs, [coordinates(t, i), coordinates(t, i + 1),
      coordinates(next, i + 1), coordinates(next, i)]);
  }
  const mesh = emit(g, 'foam', positions, uvs);
  mesh.userData.terrainSurface = true;
  const [x, y, z] = coordinates(1, ribs / 2);
  g.ball('foam', x, y + 0.18, z, width * 1.48, 0.48, width * 1.17);
}

export function falls(g, { parts, cascades, model }, _entry, detail) {
  const lagoon = parts.find(part => part.role === 'lagoon');
  if (lagoon && model === 'ferreiro') water(g, lagoon, 'water', lagoon.y + 0.10);
  for (const [i, fall] of cascades.entries()) {
    cascade(g, fall, model === 'ferreiro' ? 0.74 + i % 3 * 0.46 : 2.35, detail);
  }
}

export function caldera(g, { parts, patch }, _entry, detail, preview) {
  if (preview) {
    patchMesh(g, patch, detail, (x, z, y) => y > 382 && Math.hypot(x / 1135, z / 980) < 1 ? 'scrub' : null,
      (_x, _z, y) => y);
  }
  for (const lagoon of parts) water(g, lagoon, 'water', lagoon.y + 0.10);
}
