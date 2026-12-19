import { mulberry32 } from '../../../shared/hash.js';
import { position } from './wave4-geometry.js';
import { surface } from './structures.js';
import { coastalAppearance } from './coastal-finish.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { triangleNormal, unitNormal } from '../../landscape/rock-geometry.js';

const TAU = Math.PI * 2;

export function quad(target, a, b, c, d) {
  target.push(...a, ...b, ...c, ...a, ...c, ...d);
}

export function coastalSurface(g, label, positions, smooth = false, exposure) {
  const uv = [], colors = [];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    coastalAppearance(x, y, z, uv, colors);
    if (exposure) {
      const scale = exposure(x, y, z);
      for (let j = i; j < i + 3; j++) colors[j] *= scale;
    }
  }
  const mesh = surface(g, 'coastalStone', positions, uv);
  mesh.geometry.setAttribute('color', new g.THREE.Float32BufferAttribute(colors, 3));
  if (smooth) mesh.geometry.setAttribute('normal', new g.THREE.Float32BufferAttribute(smoothNormals(positions), 3));
  mesh.name = label;
}

function smoothNormals(positions) {
  const welded = new Map(), vertexSums = [];
  for (let i = 0; i < positions.length; i += 9) {
    const normal = triangleNormal(positions, i, positions, i + 3, positions, i + 6);
    for (let offset = i; offset < i + 9; offset += 3) {
      const key = positions.slice(offset, offset + 3).join();
      if (!welded.has(key)) welded.set(key, [0, 0, 0]);
      const sum = welded.get(key);
      for (let axis = 0; axis < 3; axis++) sum[axis] += normal[axis];
      vertexSums.push(sum);
    }
  }
  for (const sum of welded.values()) {
    const [x, y, z] = unitNormal(...sum);
    sum[0] = x;
    sum[1] = y;
    sum[2] = z;
  }
  return vertexSums.flat();
}

export function rockStack(g, part, height, { base = -1.6, taper = 0.78, cover = 4 } = {}) {
  const [x, z] = part.center;
  const cap = triangulatePolygon(part.rings[0]);
  if (!cap) return;
  const { points: edge, indices } = cap;
  const count = edge.length;
  const phase = Math.abs(part.osm[1]) % 127 * 0.25;
  const rows = g.detail === 0 ? [0, 0.18, 0.52, 1] : [0, 0.13, 0.34, 0.69, 1];
  const rings = rows.map(t => edge.map(([u, v], i) => {
    const fissure = 0.5 + 0.5 * Math.cos(i * 2.37 + phase);
    const recess = t === 0.13 || t === 0.18 ? 0.04 + 0.10 * fissure :
      t === 0.34 ? 0.035 * fissure : 0;
    const scale = 1 - (1 - taper) * t - recess;
    const relief = (0.55 + 0.45 * Math.sin(i * 1.77 + phase)) * Math.min(height * 0.055, 0.85);
    const y = base + (height - base) * t - relief * t;
    return [x + (u - x) * scale + t * part.depth * 0.06 * Math.cos(phase), y,
      z + (v - z) * scale + t * part.depth * 0.05 * Math.sin(phase)];
  }));
  const triangles = [];
  for (let j = 1; j < rings.length; j++) {
    for (let i = 0; i < count; i++) {
      const k = (i + 1) % count;
      quad(triangles, rings[j - 1][i], rings[j][i], rings[j][k], rings[j - 1][k]);
    }
  }
  const top = rings.at(-1);
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3);
    triangles.push(...top[a], ...top[c], ...top[b], ...rings[0][a], ...rings[0][b], ...rings[0][c]);
  }
  coastalSurface(g, 'OSM stack ' + part.osm[1], triangles);
  const summit = [x + part.depth * 0.06 * Math.cos(phase), height - 0.38, z + part.depth * 0.05 * Math.sin(phase)];
  scrub(g, summit, top, part.osm[1], cover);
}

export function scrub(g, summit, edge, seed, cover) {
  const random = mulberry32(seed >>> 0);
  for (let i = 0; i < cover + (g.detail >= 2 && cover > 0 ? 2 : 0); i++) {
    const rim = edge[Math.floor(random() * edge.length)];
    const location = 0.27 + 0.56 * random();
    const [x, y, z] = summit.map((value, axis) => value + (rim[axis] - value) * location);
    const size = 0.36 + random() * 0.53;
    g.ball('coastalScrub', x, y + 0.01, z, size, size * 0.32, size * 0.64);
  }
}

// Loft a curved ring from the left submerged footing to the right one.
// Each section spans the intrados, two uneven side walls and the outer
// crown. The resulting volume has an unobstructed through-opening.
export function seaArch(g, label, frame, {
  width, depth, height, opening, spring, rise, base = -1.6, phase = 0, scrubCount = 3, smooth = false,
  irregularity = 1, bedded = false,
}) {
  const archSteps = [10, 12, 15, 20][g.detail];
  const sides = [8, 8, 8, 10][g.detail];
  const crownY = spring + rise;
  const sections = [];
  // Scale about each pier axis, leaving the feet and the arch span fixed.
  const beds = bedded ? [[base, 1], [-0.45, 0.93], [0.86, 0.70], [1.75, 1.03],
    [spring * 0.63, 0.98], [spring * 0.75, 0.84], [spring * 0.84, 1.04]] :
    [0, 0.29, 0.56, 0.82].map(t => [base + (spring - base) * t, 1, t]);
  function pier(side, [y, scale, t]) {
    sections.push([side, 0, y, t ?? (y - base) / (spring - base), side, scale]);
  }
  for (const bed of beds) pier(-1, bed);
  for (let j = 0; j <= archSteps; j++) {
    const a = Math.PI * (1 - j / archSteps);
    sections.push([Math.cos(a), Math.sin(a), spring + rise * Math.sin(a), 1, Math.cos(a)]);
  }
  for (const bed of beds.reverse()) pier(1, bed);
  const rings = sections.map(([nx, ny, y, leg, direction, scale], index) => {
    const inner = direction * (opening * 0.5 + (1 - leg) * 0.82);
    const thickness = (width - opening) * 0.5 * (1 + 0.13 * (1 - ny));
    return Array.from({ length: sides }, (_, i) => {
      const a = TAU * i / sides, sine = Math.sin(a);
      const side = Math.sign(sine) * Math.abs(sine) ** 0.6;
      const fraction = (1 + Math.cos(a)) / 2;
      // Keep the original arc samples when extra beds are inserted.
      const extra = beds.length - 4;
      const arcIndex = y === base ? (direction < 0 ? 0 : index - 2 * extra) : index - extra;
      const facet = Math.sin(phase + i * 2.14 + arcIndex * 0.71) * irregularity;
      if (bedded && scale !== undefined && y > base) {
        const joint = Math.sin(phase + direction + i * 2.14);
        const radial = scale * (0.96 + 0.095 * joint);
        const u = inner + nx * thickness * (0.5 + (fraction - 0.5) * radial);
        const v = side * depth * 0.5 * radial + 0.71 * Math.sin(direction * 2 + phase) * leg * irregularity;
        return position(frame, u, v, y + 0.18 * joint * leg);
      }
      const shell = fraction * (1 + 0.06 * facet);
      const x = inner + nx * thickness * shell + 0.35 * facet * Math.abs(side);
      const outerY = (height - crownY) * ny * shell;
      const outerZ = side * depth * 0.5 * (0.92 + 0.09 * facet);
      const shapedY = y + outerY + 0.4 * leg * facet * Math.abs(side);
      return position(frame, x, outerZ + 0.71 * Math.sin(direction * 2 + phase) * leg * irregularity, shapedY);
    });
  });
  const triangles = [];
  for (let j = 1; j < rings.length; j++) {
    for (let i = 0; i < sides; i++) {
      const k = (i + 1) % sides;
      quad(triangles, rings[j - 1][i], rings[j - 1][k], rings[j][k], rings[j][i]);
    }
  }
  for (const [ring, reverse] of [[rings[0], true], [rings.at(-1), false]]) {
    for (let i = 2; i < ring.length; i++) {
      triangles.push(...ring[0], ...ring[reverse ? i : i - 1], ...ring[reverse ? i - 1 : i]);
    }
  }
  coastalSurface(g, label, triangles, smooth, bedded ? (_, y) =>
    1 - 0.22 * Math.max(0, 1 - Math.abs(y - 0.86)) -
    0.16 * Math.max(0, 1 - Math.abs(y / spring - 0.75) * 9) : undefined);
  const center = rings[Math.floor(rings.length / 2)][0];
  const rim = rings.slice(Math.floor(rings.length / 2) - 2, Math.floor(rings.length / 2) + 3)
    .map(ring => ring[1]);
  scrub(g, center, rim, Math.floor(phase * 1000), scrubCount);
}
