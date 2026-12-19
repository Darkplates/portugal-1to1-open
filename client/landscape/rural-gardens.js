import { AREA, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { triangulateRings } from '../ground/polygons.js';

// v10 keeps OSM area IDs but merges landuse=flowerbed into AREA.GRASS.
// Restore only verified tags from the local feature shards. The larger garden
// areas supply planting bounds without being treated as exposed soil.
const flowerbeds = new Map([
  [ZONE.MAINLAND, new Set([1303727349])], // Jardim da Estrela
  [ZONE.AZORES_E, new Set([1297416871])], // Roseiral, Jardim José do Canto
]);
const ornamentalGardens = new Set([
  -13137989, -13137976, -13137462, -13137302, 211382701, 242427419, // Parque Eduardo VII
  1148199783, // Jardim da Estrela
  481451415, 481879042, // Roseiral and Parterre Lateral, Serralves
  1169655361, // Jardim Sensorial, Coimbra
]);

export function mappedGarden(area, zone) {
  if ((area.cls === AREA.GRASS || area.cls === AREA.GARDEN) && flowerbeds.get(zone)?.has(area.id)) {
    // The named Roseiral contains paths and mature trees. Its boundary is
    // a planting limit, while only a small, single bed gets a soil surface.
    return area.cls === AREA.GARDEN ? 3 : 2;
  }
  if (zone === ZONE.MAINLAND && area.cls === AREA.GARDEN && ornamentalGardens.has(area.id)) return 1;
  return 0;
}

// Mesh records match the other greenery shapes. Keep an irregular soil
// surface inside the outline and give the kerb its own low bevel and pigment.
export function gardenSurface(tiles, eye, baseY = 0) {
  const values = [];
  const soil = [.184, .115, .067], stone = [.36, .324, .262];
  for (const tile of tiles) {
    if (tile.zone !== eye.zone) continue;
    const { originX, originY, size } = tile;
    if (eye.e + 76 < originX || eye.e - 76 > originX + size ||
        eye.n + 76 < originY || eye.n - 76 > originY + size) continue;
    const vertex = (p, lift) => [originX + p[0] - eye.e, tile.sample(...p) + lift - baseY, eye.n - originY - p[1]];
    for (const { id, rings } of tile.beds) {
      const centre = rings[0];
      if (!centre.length || !Array.from({ length: centre.length / 2 }, (_, i) =>
        (originX + centre[i * 2] - eye.e) ** 2 + (originY + centre[i * 2 + 1] - eye.n) ** 2).some(d => d < 72 ** 2)) continue;
      const { points, indices } = triangulateRings(rings);
      const mid = (a, b) => [(a[0] + b[0]) * .5, (a[1] + b[1]) * .5];
      function spread(a, b, c, depth = 0) {
        const edges = [[a, b, c], [b, c, a], [c, a, b]];
        const measure = ([p, q]) => (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2;
        edges.sort((p, q) => measure(q) - measure(p));
        if (depth < 8 && measure(edges[0]) > 1.65 ** 2) {
          const [p, q, r] = edges[0], m = mid(p, q);
          spread(p, m, r, depth + 1);
          spread(m, q, r, depth + 1);
          return;
        }
        const shade = .94 + .12 * (hash32(id, Math.floor((a[0] + b[0] + c[0]) * 2),
          Math.floor((a[1] + b[1] + c[1]) * 2)) / 4294967296);
        triangle(vertex(a, .045), vertex(b, .045), vertex(c, .045), soil, shade);
      }
      for (let i = 0; i < indices.length; i += 3) spread(...indices.slice(i, i + 3).map(k => points[k]));
      for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const a = [ring[j], ring[j + 1]], b = [ring[i], ring[i + 1]];
        // An edge created by tile clipping is not a physical kerb.
        if ([0, 1].some(k => a[k] === b[k] && (a[k] === 0 || a[k] === size))) continue;
        const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
        if (!length) continue;
        const count = Math.ceil(length / .64), nx = -dy / length, ny = dx / length;
        for (let slot = 0; slot < count; slot++) {
          const rand = hash32(id, i, slot) / 4294967296;
          const tint = .84 + .24 * rand, width = .048 + .019 * rand;
          const ends = [(slot + .019) / count, (slot + .981) / count];
          const ringAt = (offset, h) => ends.map(t => vertex([a[0] + dx * t + nx * offset, a[1] + dy * t + ny * offset], h));
          const [p, q] = ringAt(-width, .018), [r, s] = ringAt(width, .025);
          const height = .09 + .032 * rand;
          const [u, v] = ringAt(-width * .67, height), [w, z] = ringAt(width * .67, height);
          for (const [A, B, C, D] of [[p, q, v, u], [u, v, z, w], [w, z, s, r], [p, u, w, r], [v, q, s, z]]) {
            triangle(A, B, C, stone, tint);
            triangle(A, C, D, stone, tint);
          }
        }
      }
    }
  }
  return Float32Array.from(values);

  function triangle(a, b, c, colour, tint) {
    const u = b.map((p, i) => p - a[i]), v = c.map((p, i) => p - a[i]);
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const length = Math.hypot(...n);
    if (!length) return;
    const normal = n.map(t => t / length), rgb = colour.map(t => t * tint);
    for (const p of [a, b, c]) values.push(...p, ...normal, ...rgb, 0);
  }
}
