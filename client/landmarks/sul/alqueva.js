import { powerhouse } from './w345-r20.js';
import { ALQUEVA, alquevaFoundation, alquevaSection, alquevaStations } from './alqueva-site.js';
import { surface } from './structures.js';

const concrete = 'damConcrete', asphalt = 'crestAsphalt', steel = 'spillwaySteel';
const crest = ALQUEVA.crest, halfWidth = ALQUEVA.halfWidth;

function crossSection(station) {
  const [x, z, nx, nz] = alquevaSection(station);
  return (offset, y) => [x + nx * offset, y, z + nz * offset];
}

function archFace(g, path, side, vertical) {
  const positions = [], colors = [], indices = [];
  const rows = vertical + 1;
  for (let i = 0; i < path.length; i++) {
    const station = path[i];
    const point = crossSection(station);
    const base = alquevaFoundation(station);
    const span = 1 - (Math.abs(station) / ALQUEVA.halfLength) ** 2;
    for (let j = 0; j < rows; j++) {
      const t = j / vertical, depth = 1 - t;
      // The sections thicken toward the toe, and bow out in both axes.
      // Preserve the same crest, springings and toe in every tier.
      const bulge = (side > 0 ? 17 : 10) * depth ** 1.65 + 6 * depth * t;
      const offset = side * (halfWidth + span * bulge) + 2.8 * span * depth * t;
      positions.push(...point(offset, base + (crest - base) * t));
      const stains = .046 * Math.sin(station * .091 + .5 * depth) + .026 * Math.sin(station * .264);
      const shade = .98 - .14 * depth ** 1.6 + stains * (.4 + .6 * depth);
      colors.push(shade, shade, shade * (.99 + .01 * t));
      if (!i || !j) continue;
      const d = i * rows + j, b = d - 1, c = d - rows, a = c - 1;
      if (side > 0) indices.push(a, b, d, a, d, c);
      else indices.push(a, d, b, a, c, d);
    }
  }
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  g.mesh('damArch', geometry).name = side > 0 ? 'Downstream arch' : 'Upstream arch';
}

function strip(g, material, name, profiles) {
  const positions = [], uvs = [];
  for (let i = 1; i < profiles.length; i++) {
    const [a, b] = profiles[i - 1], [c, d] = profiles[i];
    for (const point of [a, b, d, a, d, c]) {
      positions.push(...point);
      uvs.push(point[0] / 8, point[2] / 8);
    }
  }
  const mesh = surface(g, material, positions, uvs);
  if (name) mesh.name = name;
}

function crestDetails(g, path, tier) {
  const profiles = path.map(crossSection);
  strip(g, asphalt, 'Crest road', profiles.map(point => [point(-halfWidth, crest), point(halfWidth, crest)]));
  for (const side of [-1, 1]) {
    const inner = side * (halfWidth - .26), outer = side * halfWidth;
    const rail = crest + 1.05;
    strip(g, concrete, '', profiles.map(point => [
      point(Math.min(inner, outer), rail), point(Math.max(inner, outer), rail),
    ]));
    for (const offset of [inner, outer]) {
      const downstream = offset === Math.max(inner, outer);
      strip(g, concrete, '', profiles.map(point => {
        const face = [point(offset, rail), point(offset, crest - .01)];
        return downstream ? face : face.reverse();
      }));
    }
  }
  if (tier === 2) return;
  for (let station = -221; station <= 221; station += 12) {
    const [x, z, nx, nz] = alquevaSection(station);
    g.box(concrete, x, crest + .072, z, 3.8, .009, .13, -Math.atan2(-nx, nz));
  }
}

function closeAbutments(g) {
  const { halfLength } = ALQUEVA;
  for (const s of [-halfLength, halfLength]) {
    const point = crossSection(s), base = alquevaFoundation(s);
    const profiles = [-halfWidth, halfWidth].map(offset => [point(offset, base), point(offset, crest)]);
    strip(g, concrete, '', s < 0 ? profiles.reverse() : profiles);
  }
}

function spillway(g, part, tier) {
  const [start, bend] = part.rings[0];
  const angle = Math.atan2(bend[0] - start[0], bend[1] - start[1]);
  const dx = Math.sin(angle), dz = Math.cos(angle);
  const point = (side, run, y) => [start[0] + dz * side + dx * run, y, start[1] - dx * side + dz * run];
  const sill = 139, mouth = 8.45;
  const levels = tier === 0 ? [[0, sill], [10, 136], [22, 130], [40, 121], [54, 114]]
    : [[0, sill], [22, 130], [54, 114]];
  strip(g, concrete, '', levels.map(([run, y]) => [point(mouth, run, y), point(-mouth, run, y)]));
  for (const side of [-1, 1]) {
    const edge = mouth * side;
    strip(g, concrete, '', levels.map(([run, y]) => {
      const wall = [point(edge, run, y), point(edge, run, y + 3.2)];
      return side > 0 ? wall.reverse() : wall;
    }));
    const [px, , pz] = point(edge, 0, sill);
    g.box(concrete, px, sill - 2, pz, 1.45, 17.8, 8.4, angle);
  }
  g.box(steel, start[0], sill, start[1], 15.3, 11.6, 1.4, angle);
  const [x, , z] = point(0, 1.2, 0);
  g.box(concrete, x, 151.1, z, 17.5, 1.5, 2.8, angle);
  if (tier === 0) for (const y of [142, 145, 148]) {
    g.box(steel, x, y, z, 15.35, .29, .55, angle);
  }
}


export function alqueva(g, { powerhouse: plant, westChute, eastChute }, tier = 0) {
  const path = alquevaStations([6, 16, 36][tier] * [1.4, 1.2, 1, .83][g.detail], [0]);
  const vertical = [8, 4, 2][tier];
  archFace(g, path, 1, vertical);
  archFace(g, path, -1, vertical);
  closeAbutments(g);
  crestDetails(g, path, tier);
  for (const chute of [westChute, eastChute]) spillway(g, chute, tier);
  powerhouse(g, plant, tier);
}
