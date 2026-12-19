import { casino } from './w344-round6.js';
import { station } from './w344-round4.js';
import { withRanges } from './w344-faces.js';
import { battlements, figure, finial, hipRoof, portal, series } from '../geometry.js';
import { at, footprint, gable, patternedFacade, rows } from './geometry.js';

function house(g, p, design = {}) {
  const { w, d, h } = p;
  const f = at(g, p), eaves = h * 0.76;
  footprint(g, p, design.wall ?? 'stone', eaves, 'roof');
  gable(f, 'roof', 0, eaves - 0.02, 0, w * 0.99, d * 0.98, h - eaves,
    design.frontGable || d >= w);
  const z = d / 2 + 0.03;
  const frontWidth = Math.min(w * 0.85, 8.7);
  if (design.rural) {
    f.box('detail', -frontWidth * 0.22, 0.02, z, Math.min(1.05, frontWidth * 0.24), eaves * 0.46, 0.16);
  } else {
    f.box('trim', 0, 0, z, Math.min(1.55, frontWidth * 0.41), eaves * 0.51, 0.22);
    f.box('detail', 0, 0, z + 0.09, Math.min(1.16, frontWidth * 0.35), eaves * 0.46, 0.13);
  }
  rows(f, frontWidth, z, { lower: eaves * 0.55, floors: 1, spacing: eaves * 0.59, bay: 2.45 });
  if (g.quality > 0) f.box(design.wall ?? 'stone', w * 0.28, h * 0.73, -d * 0.30,
    Math.min(0.7, w * 0.16), h * 0.27, Math.min(0.62, d * 0.16));
}

function miniature(g, p) {
  house(g, p, { frontGable: true });
  const f = at(g, p);
  if (p.role === 'mini-palace') {
    const tower = Math.min(p.w * 0.24, 2.4);
    for (const side of [-1, 1]) {
      const x = side * p.w * 0.32;
      f.box('stone', x, 0, p.d * 0.40, tower, p.h * 0.90, tower);
      battlements(f, 'trim', x, p.h * 0.90, p.d * 0.40, tower, tower, 0.64, 0.4);
    }
  } else if (p.role === 'mini-church') {
    f.box('stone', -p.w * 0.32, 0, p.d * 0.37, 1.65, p.h * 0.93, 1.7);
    f.box('detail', -p.w * 0.32, p.h * 0.72, p.d * 0.37 + 0.89, 0.52, 0.74, 0.14);
    finial(f, 'trim', -p.w * 0.32, p.h * 0.91, p.d * 0.37, 0.8, 0.35);
  } else if (p.role === 'mini-tower') {
    f.cylinder('stone', 0, 0, 0, p.w * 0.49, p.h * 0.81, 10, 0.9);
    f.cylinder('roof', 0, p.h * 0.81, 0, p.w * 0.52, p.h * 0.19, 10, 0.04);
  }
}

function arteNova(g, p) {
  const f = at(g, p), { w, d, h } = p, z = d / 2;
  footprint(g, p, 'stone', h * 0.84, 'trim');
  f.profile('trim', [[-w * 0.49, h * 0.79], [-w * 0.39, h * 0.88], [-w * 0.23, h * 0.90],
    [0, h], [w * 0.23, h * 0.90], [w * 0.39, h * 0.88], [w * 0.49, h * 0.79]], z - 0.12, 0.6);
  portal(f, 'trim', 'detail', 0, 0.25, z + 0.08, w * 0.52, 2.5, 1.0, false, 0.23);
  // Ember R2: lioz corner pilasters with caps, azulejo panels flanking the
  // door, sills below the piano-nobile lights, iron balconies under the
  // upper windows and a finial closing the curved Arte Nova pediment.
  for (const side of [-1, 1]) {
    f.box('trim', side * (w / 2 - 0.3), 0, z - 0.1, 0.55, h * 0.84, 0.22);
    f.box('trim', side * (w / 2 - 0.3), h * 0.8, z - 0.08, 0.78, 0.3, 0.3);
    f.box('trim', side * (w / 2 - 0.3), 0, z - 0.08, 0.78, 0.42, 0.3);
    const panelX = side * w * 0.4;
    f.box('trim', panelX, 0.9, z - 0.04, w * 0.13 + 0.3, 2.0, 0.16);
    f.box('detail', panelX, 1.05, z - 0.01, w * 0.13, 1.7, 0.14);
    f.box('trim', panelX, 1.85, z + 0.02, w * 0.13, 0.12, 0.18);
  }
  f.box('trim', 0, h - 0.32, z - 0.12, 0.24, 0.62, 0.34);
  f.box('trim', 0, h - 0.12, z - 0.12, 0.62, 0.14, 0.34);
  f.box('trim', 0, 0.02, z + 0.16, w * 0.58, 0.2, 0.5);
  f.box('trim', -w * 0.27, h * 0.84, -d * 0.28, 0.72, 1.5, 0.72);
  f.box('trim', -w * 0.27, h * 0.84 + 1.5, -d * 0.28, 0.96, 0.18, 0.96);
  for (const side of [-1, 1]) {
    const x = side * w * 0.27;
    portal(f, 'trim', 'detail', x, 5.2, z + 0.10, w * 0.24, 1.8, 0.85, false, 0.16);
    portal(f, 'trim', 'detail', x * 0.77, 9.2, z + 0.1, w * 0.20, 1.25, 0.58, false, 0.14);
    f.box('trim', x, 5.02, z + 0.08, w * 0.24 + 0.4, 0.18, 0.3);
    // Iron balcony under the upper side window, clear of the stucco swags.
    const bx = x * 0.77;
    f.box('trim', bx, 8.98, z + 0.3, w * 0.2 + 0.5, 0.16, 0.62);
    f.box('detail', bx, 9.14, z + 0.56, w * 0.2 + 0.5, 0.09, 0.09);
    for (let i = 0; i < 5; i++) {
      const u = bx + (i / 4 - 0.5) * (w * 0.2 + 0.36);
      f.box('detail', u, 9.14, z + 0.56, 0.07, 0.85, 0.07);
    }
    for (const t of [0.0, 0.25, 0.5, 0.75]) {
      const px = x + side * t * w * 0.6;
      f.chain('trim', [[x, 7.7, z + 0.21], [px, 8.25 + t * 0.42, z + 0.26],
        [px - side * 0.19, 8.7 + t, z + 0.26]], 0.10);
    }
  }
  f.box('trim', 0, 4.77, z + 0.3, w * 0.86, 0.26, 0.75);
  for (const x of series(15, -w * 0.40, w * 0.8 / 14)) {
    f.chain('detail', [[x, 4.95, z + 0.64], [x + 0.13, 5.4, z + 0.66], [x, 5.77, z + 0.65]], 0.045);
  }
  // Ember s0 r70: a wider lower threshold step, dressed jambs and a
  // keystone at the portal, corbel brackets carrying the balcony slab,
  // quoins on the corner pilasters, keystones over the upper lights
  // and an azulejo frieze below the curved Arte Nova pediment.
  f.box('trim', 0, 0.0, z + 0.22, w * 0.66, 0.11, 0.62);
  f.box('trim', 0, 3.5, z + 0.06, 0.34, 0.54, 0.24);
  for (const side of [-1, 1]) {
    f.box('trim', side * (w * 0.26 + 0.16), 0.25, z + 0.06, 0.28, 2.55, 0.22);
    f.box('trim', side * w * 0.27 * 0.77, 10.72, z + 0.06, 0.24, 0.42, 0.2);
    for (const y of [1.9, 4.2, 6.4, 8.6])
      f.box('trim', side * (w / 2 - 0.3), y, z - 0.04, 0.66, 0.38, 0.26);
  }
  for (const x of series(7, -w * 0.36, w * 0.72 / 6))
    f.box('trim', x, 4.45, z + 0.12, 0.18, 0.34, 0.26);
  f.box('trim', 0, h * 0.74, z - 0.1, w * 0.9, 0.2, 0.22);
  f.box('detail', 0, h * 0.76, z + 0.01, w * 0.8, 0.32, 0.12);
}

function canalHouse(g, p) {
  footprint(g, p, 'stone', p.h * 0.88, 'trim');
  const f = at(g, p);
  hipRoof(f, 'trim', 0, p.h * 0.88, 0, p.w * 0.90, p.d * 0.85, p.h * 0.12);
  patternedFacade(g, p, p.h * 0.88, p.h > 13 ? 3 : 2);
  // Ember R2: lioz corner piers and a continuous sill course give the
  // canal houses the dressed frontage the patterned rows sit behind.
  const z = p.d / 2;
  for (const side of [-1, 1]) {
    f.box('trim', side * (p.w / 2 - 0.32), 0, z - 0.1, 0.56, p.h * 0.88, 0.22);
    f.box('trim', side * (p.w / 2 - 0.32), p.h * 0.82, z - 0.08, 0.8, 0.3, 0.3);
  }
  f.box('trim', 0, p.h * 0.88 - 0.42, z - 0.06, p.w * 0.92, 0.24, 0.2);
  f.box('trim', 0, 1.78, z - 0.04, p.w * 0.9, 0.18, 0.18);
  f.box('trim', p.w * 0.26, p.h * 0.9, 0, 0.72, 1.35, 0.72);
  f.box('trim', p.w * 0.26, p.h * 0.9 + 1.35, 0, 0.98, 0.18, 0.98);
  // Ember s0 r70: follow the surveyed edges so the dressed plinth,
  // first-floor string course, iron balconies under the upper sash row
  // and canal-front corbels sit on every elevation of the skewed canal
  // houses and hotel, not only the local +z face.
  const ring = p.rings[0];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 4) continue;
    const nz = dx / len;
    const yaw = Math.atan2(dz, dx) * 180 / Math.PI;
    const view = at(g, { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, y: p.y, yaw });
    view.box('trim', 0, 0.28, 0.06, len - 0.7, 0.3, 0.16);
    if (len >= 6) view.box('trim', 0, 4.62, 0.05, len - 0.6, 0.22, 0.16);
    if (len >= 9) {
      const count = Math.max(1, Math.floor(len / 6));
      for (let j = 0; j < count; j++) {
        const x = (j + 0.5) * len / count - len / 2;
        view.box('trim', x, 4.98, 0.26, 2.2, 0.14, 0.48);
        view.box('detail', x, 5.12, 0.48, 2.2, 0.08, 0.08);
        view.box('detail', x, 5.12, 0.48, 0.07, 0.86, 0.07);
      }
    }
    if (nz > 0.3) {
      const count = Math.max(1, Math.floor(len / 7));
      for (let j = 0; j < count; j++) {
        const x = (j + 0.5) * len / count - len / 2;
        view.box('trim', x, p.h * 0.88 - 0.6, 0.06, 0.4, 0.3, 0.16);
      }
    }
  }
}

function closestOnCanal(p, path) {
  let best;
  for (let i = 1; i < path.length; i++) {
    const [x, y, z] = path[i - 1], [e, n, s] = path[i];
    const dx = e - x, dz = s - z;
    const t = Math.max(0, Math.min(1, ((p.x - x) * dx + (p.z - z) * dz) / (dx * dx + dz * dz)));
    const at = [x + t * dx, y + t * (n - y), z + t * dz];
    const distance = Math.hypot(at[0] - p.x, at[2] - p.z);
    if (!best || distance < best.distance) best = { at, distance, yaw: Math.atan2(dz, dx) * 180 / Math.PI };
  }
  return best;
}

function moliceiro(g, p, hullColor) {
  const f = at(g, p);
  const sections = [[-7.5, 0.13, 2.48], [-6.65, 0.36, 1.77], [-5.2, 0.8, 0.72], [-2.6, 1.13, 0.44],
    [0, 1.22, 0.37], [2.7, 1.07, 0.46], [5.0, 0.62, 0.71], [6.8, 0.25, 1.8], [7.6, 0.10, 2.87]];
  const band = [0.78, 0.53, 0.065];
  for (const side of [-1, 1]) for (let i = 1; i < sections.length; i++) {
    const [xa, ra, ya] = sections[i - 1], [xb, rb, yb] = sections[i];
    const a = f.pos([xa, -0.22 + ya * 0.58, side * ra * 0.45]);
    const b = f.pos([xb, -0.22 + yb * 0.58, side * rb * 0.45]);
    const c = f.pos([xb, yb, side * rb]), d = f.pos([xa, ya, side * ra]);
    const tint = i < 3 || i > 6 ? band : hullColor;
    g.quad('roof', ...(side > 0 ? [a, b, c, d] : [b, a, d, c]), undefined, tint);
    g.beam('detail', c, d, 0.082);
  }
  f.box('trim', 0, -0.04, 0, 9.4, 0.11, 1.75);
  for (const x of [-3.6, -1.6, 0.7, 2.8]) f.box('trim', x, 0.2, 0, 0.34, 0.12, 1.75);
  for (const side of [-1, 1]) {
    f.beam('detail', [side * 5.8, 1, 0.15], [side * 7.48, 2.48, 0.09], 0.11);
    f.box('trim', side * 5.37, 0.73, 0, 1.3, 0.17, 0.92);
  }
}

export function canalFront(g, parts) {
  const axis = parts.find(p => p.role === 'canal-axis').path;
  const paints = [[0.60, 0.075, 0.043], [0.044, 0.32, 0.21], [0.055, 0.22, 0.48]];
  let index = 0;
  for (const p of parts) {
    if (p.role === 'arte-nova') arteNova(g, p);
    if (p.role === 'canal-house' || p.role === 'canal-hotel') canalHouse(g, p);
    if (p.role !== 'boats') continue;
    const { at: center, yaw } = closestOnCanal(p, axis);
    const x = center[0] * 0.66 + p.x * 0.34, z = center[2] * 0.66 + p.z * 0.34;
    moliceiro(g, { x, z, y: center[1] + 0.08, yaw }, paints[index++]);
  }
}

function rock(g, p) {
  const f = at(g, p);
  const count = g.quality > 1 ? 12 : 7;
  for (let i = 0; i < count; i++) {
    const a = i * Math.PI * 2 / count;
    f.ball('stone', Math.cos(a) * p.w * 0.22, p.h * 0.20, Math.sin(a) * p.d * 0.27,
      p.w * (0.09 + i % 3 * 0.017), p.h * (0.40 + i % 3 * 0.08), p.d * 0.13);
  }
}

function boulderHouse(g, p) {
  house(g, p, { rural: true });
  const f = at(g, p);
  f.ball('stone', -p.w * 0.57, p.h * 0.37, p.d * 0.18, p.w * 0.34, p.h * 0.41, p.d * 0.52);
  f.ball('stone', p.w * 0.53, p.h * 0.31, -p.d * 0.4, p.w * 0.29, p.h * 0.35, p.d * 0.43);
}

function summit(g, p) {
  const f = at(g, p), r = Math.min(p.w, p.d) / 2;
  f.cylinder('stone', 0, 0, 0, r, 0.63, 12, 0.91);
  for (const h of [0.63, 1.16, 1.69]) f.cylinder('stone', 0, h, 0, r * (0.97 - h * 0.075), 0.54, 12, 0.95);
  f.cylinder('stone', 0, 2.21, 0, r * 0.71, p.h - 2.21, 16, 0.81);
  f.box('detail', 0, 0.9, r * 0.69, 0.79, 1.96, 0.11);
}

function radome(g, p) {
  const f = at(g, p), r = Math.min(p.w, p.d) * 0.48, drum = p.h * 0.37;
  f.cylinder('stone', 0, 0, 0, r, drum, 24);
  const dome = series(10, 0, Math.PI / 18).map(a => [r * Math.cos(a), (p.h - drum) * Math.sin(a)]);
  f.lathe('trim', 0, drum, 0, dome, [16, 20, 32, 48][g.quality]);
  for (const a of series(12, 0, Math.PI / 6)) {
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    f.box('detail', x, drum * 0.44, z, 0.67, 1.21, 0.16, a);
  }
}

function garden(g, p) {
  const f = at(g, p), w = p.w * 0.87, d = p.d * 0.79;
  const terraceY = p.h * 0.68, stairD = d * 0.22;
  f.box('stone', 0, -0.1, -d * 0.30, w, terraceY, d * 0.39);
  // Coursed bands cross the terrace front between the stairs, and
  // granite piers with lioz caps mark its lower corners.
  for (const y of [terraceY * 0.34, terraceY * 0.67]) {
    f.box('trim', 0, y, -d * 0.105 + 0.07, w * 0.96, 0.3, 0.14);
  }
  for (const side of [-1, 1]) {
    f.box('stone', side * (w / 2 - 0.45), -0.1, -d * 0.105, 0.9, terraceY + 0.1, 0.9);
    f.box('trim', side * (w / 2 - 0.45), terraceY, -d * 0.105, 1.2, 0.24, 1.2);
  }
  // Ember s0-r61: granite pier strips divide the terrace front
  // between the stairs, a plinth course grounds it, and corbels
  // carry the coping course along the whole front.
  for (const x of [-w * 0.45, -w * 0.15, w * 0.15, w * 0.45]) {
    f.box('stone', x, 0, -d * 0.105 + 0.07, 0.85, terraceY, 0.5);
    f.box('trim', x, terraceY - 0.3, -d * 0.105 + 0.07, 1.15, 0.3, 0.6);
  }
  f.box('stone', 0, 0, -d * 0.105 + 0.07, w * 0.96, 0.5, 0.5);
  for (let x = -w * 0.44; x <= w * 0.44; x += 3.2)
    f.box('trim', x, terraceY - 0.85, -d * 0.105 + 0.07, 0.55, 0.5, 0.45);
  // Ember s0-r62: a finer dentil row runs above the corbels,
  // below the coping of the terrace front.
  for (let x = -w * 0.44; x <= w * 0.44; x += 1.6)
    f.box('trim', x, terraceY - 0.42, -d * 0.105 + 0.07, 0.42, 0.3, 0.42);
  for (const x of [-w * 0.30, 0, w * 0.30]) {
    for (let j = 0; j < 23; j++) {
      f.box('trim', x, 0, -d * 0.09 - j * stairD / 23, 3.5, terraceY * (j + 1) / 23, stairD / 20);
      // Ember s0-r61: a lioz nosing caps the front edge of each tread.
      f.box('trim', x, terraceY * (j + 1) / 23 - 0.2, -d * 0.09 - j * stairD / 23 + stairD / 46,
        3.5, 0.2, stairD / 20 + 0.18);
      // Stepped cheek walls follow each stair slope outside the posts.
      for (const side of [-1, 1]) {
        f.box('trim', x + side * 2.2, 0, -d * 0.09 - j * stairD / 23, 0.42,
          terraceY * (j + 1) / 23 + 0.5, stairD / 20 + 0.12);
      }
    }
    for (const side of [-1, 1]) {
      for (let j = 0; j < 8; j++) {
        const t = j / 8;
        const y = terraceY * t;
        f.box('stone', x + side * 1.95, y, -d * 0.09 - t * stairD, 0.65, 0.77, 0.65);
        // Ember s0-r61: a cap slab overhangs each stair post top.
        f.box('trim', x + side * 1.95, y + 0.68, -d * 0.09 - t * stairD, 0.92, 0.18, 0.92);
        // Ember s0-r62: a plinth grounds the foot of each lower post.
        if (j < 4) f.box('trim', x + side * 1.95, y, -d * 0.09 - t * stairD, 0.92, 0.22, 0.92);
        figure(f, 'trim', x + side * 1.95, y + 0.77, -d * 0.09 - t * stairD, 1.04 + (j % 3) * 0.12, side);
      }
    }
  }
  for (const x of [-w * 0.34, -w * 0.14, w * 0.14, w * 0.34]) {
    const z = d * 0.23;
    for (const side of [-1, 1]) {
      f.box('roof', x + side * w * 0.068, 0.02, z, 0.76, 0.67, d * 0.28);
      f.box('roof', x, 0.02, z + side * d * 0.14, w * 0.14, 0.67, 0.76);
      // Lioz edging frames each parterre bed on its outer sides.
      f.box('trim', x + side * (w * 0.068 + 0.55), 0.02, z, 0.24, 0.8, d * 0.28 + 1.4);
      f.box('trim', x, 0.02, z + side * (d * 0.14 + 0.55), w * 0.14 + 1.4, 0.8, 0.24);
      // Ember s0-r62: lioz cap strips finish the hedge tops.
      f.box('trim', x + side * w * 0.068, 0.67, z, 0.9, 0.12, d * 0.28 + 0.3);
      f.box('trim', x, 0.67, z + side * d * 0.14, w * 0.14 + 0.3, 0.12, 0.9);
    }
    // Ember s0-r61: corner blocks cap the parterre edging junctions.
    for (const sx of [-1, 1]) for (const sz of [-1, 1])
      f.box('trim', x + sx * (w * 0.068 + 0.55), 0.02, z + sz * (d * 0.14 + 0.55), 0.72, 0.98, 0.72);
    f.cylinder('roof', x, 0.03, z, 1.4, 0.66, 12);
  }
  f.cylinder('stone', 0, 0.02, d * 0.24, 4.7, 0.65, 24);
  f.cylinder('detail', 0, 0.68, d * 0.24, 4.3, 0.06, 24);
  f.cylinder('trim', 0, 0.66, d * 0.24, 1.52, 1.6, 16, 0.44);
  // Ember s0-r62: a plinth ring grounds the fountain stem, an
  // inner rim finishes the basin and volute blocks brace the stem.
  f.cylinder('stone', 0, 0.02, d * 0.24, 2.2, 0.3, 24);
  f.cylinder('trim', 0, 0.6, d * 0.24, 4.45, 0.16, 16);
  for (const a of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4])
    f.box('trim', 1.95 * Math.sin(a), 0.3, d * 0.24 + 1.95 * Math.cos(a), 0.55, 0.5, 0.55, a);
  // Segmented coping blocks rim the fountain basin.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    f.box('trim', 4.55 * Math.sin(a), 0.62, d * 0.24 + 4.55 * Math.cos(a), 1.7, 0.22, 0.55, a);
  }
  for (let i = -10; i <= 10; i++) {
    const x = i * w / 23;
    // Ember s0-r61: a plinth block grounds each upper baluster.
    f.box('trim', x, terraceY - 0.22, -d * 0.47, 0.95, 0.22, 0.9);
    f.box('stone', x, terraceY, -d * 0.47, 0.67, 0.73, 0.61);
    figure(f, 'trim', x, terraceY + 0.73, -d * 0.47, 1.65, i % 2 ? 1 : -1);
  }
  // A continuous rail links the upper balusters.
  f.box('trim', 0, terraceY + 1.5, -d * 0.47, w * 0.92, 0.18, 0.28);
  // Ember s0-r62: a lower rail ties the balusters and four
  // newel posts, aligned with the terrace piers, break the
  // rail into bays under wider cap slabs.
  f.box('trim', 0, terraceY + 0.32, -d * 0.47, w * 0.92, 0.14, 0.2);
  for (const x of [-w * 0.44, -w * 0.15, w * 0.15, w * 0.44]) {
    f.box('stone', x, terraceY, -d * 0.47, 0.85, 1.5, 0.8);
    f.box('trim', x, terraceY + 1.5, -d * 0.47, 1.1, 0.18, 1.05);
  }
  f.cylinder('trim', 0, terraceY, -d * 0.34, 3.1, 0.45, 16);
  finial(f, 'trim', 0, terraceY + 0.45, -d * 0.34, p.h - terraceY - 0.45, 0.64);
}

export const SETTLEMENT_MODELS = {
  'mini-palace': miniature, 'mini-tower': miniature, 'mini-church': miniature, 'mini-house': miniature,
  casino: withRanges(casino), station: withRanges(station), rock, radome, garden,
  'granite-house': (g, p) => house(g, p, { rural: true }),
  'boulder-house': boulderHouse,
  'schist-house': (g, p) => house(g, p, { rural: true }),
  'summit-tower': summit,
};
