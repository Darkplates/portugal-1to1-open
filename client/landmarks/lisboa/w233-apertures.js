import { project } from '../../../shared/geo.js';
import { W233_SURVEY } from './w233-data.js';
import { circularRing } from './w233-geometry.js';
import { WELL_RADIUS, WELL_SIDES } from './w233-regaleira.js';

const regaleira = W233_SURVEY['quinta-da-regaleira'];
const [anchorE, anchorN] = project(0, regaleira.lon, regaleira.lat);
const wells = regaleira.parts.filter(part => WELL_RADIUS[part.role]).map(({ at, role }) =>
  ({ e: anchorE + at[0], n: anchorN - at[1], radius: WELL_RADIUS[role] }));

export function tileApertures({ zone, level, originX, originY, size }) {
  if (zone !== 0 || level !== 0) return [];
  return wells.filter(({ e, n, radius }) =>
    e + radius > originX && e - radius < originX + size &&
    n + radius > originY && n - radius < originY + size)
    .map(({ e, n, radius }) => ({ x: e - originX, z: originY - n, radius }));
}

function subtract(polygon, edges) {
  const outside = [];
  for (const distance of edges) {
    if (!polygon.length) break;
    const side = polygon.map(([x, z]) => distance(x, z));
    if (side.every(d => d >= 0)) continue;
    if (side.every(d => d <= 0)) return [...outside, polygon];
    const inner = [], outer = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const da = side[i], db = side[(i + 1) % polygon.length];
      if (da >= 0) inner.push(a);
      if (da <= 0) outer.push(a);
      if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
        const t = da / (da - db);
        const split = a.map((v, j) => v + (b[j] - v) * t);
        inner.push(split);
        outer.push(split);
      }
    }
    if (outer.length >= 3) outside.push(outer);
    polygon = inner;
  }
  return outside;
}

/** Cut a hole in the live terrain mesh while preserving interpolated vertex data. */
export function cutTerrainApertures(THREE, geometry, apertures) {
  const position = geometry.attributes.position;
  const source = geometry.index?.array;
  if (!position || !source || !apertures.length) return undefined;
  const cuts = apertures.map(({ x, z, radius }) => {
    const ring = circularRing(x, z, radius, WELL_SIDES);
    const edges = ring.map(([ax, az], i) => {
      const [bx, bz] = ring[(i + 1) % ring.length];
      return (px, pz) => (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    });
    return { x, z, radius, edges };
  });
  const xyz = position.array, extra = [], edits = [];
  const north = Math.min(...cuts.map(({ z, radius }) => z - radius));
  const south = Math.max(...cuts.map(({ z, radius }) => z + radius));
  let length = source.length;
  for (let i = 0; i < source.length; i += 3) {
    const a = source[i], b = source[i + 1], c = source[i + 2];
    const z0 = Math.min(xyz[a * 3 + 2], xyz[b * 3 + 2], xyz[c * 3 + 2]);
    const z1 = Math.max(xyz[a * 3 + 2], xyz[b * 3 + 2], xyz[c * 3 + 2]);
    if (z1 <= north || z0 >= south) continue;
    const x0 = Math.min(xyz[a * 3], xyz[b * 3], xyz[c * 3]);
    const x1 = Math.max(xyz[a * 3], xyz[b * 3], xyz[c * 3]);
    let polys;
    for (const { x, z, radius, edges } of cuts) {
      if (x + radius <= x0 || x - radius >= x1 || z + radius <= z0 || z - radius >= z1) continue;
      polys ??= [[[xyz[a * 3], xyz[a * 3 + 2], 1, 0],
        [xyz[b * 3], xyz[b * 3 + 2], 0, 1], [xyz[c * 3], xyz[c * 3 + 2], 0, 0]]];
      polys = polys.flatMap(poly => subtract(poly, edges));
    }
    if (!polys) continue;
    const adjusted = [];
    for (const poly of polys) {
      const indices = poly.map(([, , wa, wb]) => {
        if (wa === 1) return a;
        if (wb === 1) return b;
        if (wa === 0 && wb === 0) return c;
        extra.push([a, b, c, wa, wb]);
        return position.count + extra.length - 1;
      });
      for (let j = 2; j < indices.length; j++) {
        const [px, pz] = poly[0], [qx, qz] = poly[j - 1], [rx, rz] = poly[j];
        if (Math.abs((qx - px) * (rz - pz) - (qz - pz) * (rx - px)) > 1e-8) {
          adjusted.push(indices[0], indices[j - 1], indices[j]);
        }
      }
    }
    edits.push({ i, adjusted });
    length += adjusted.length - 3;
  }
  if (!edits.length) return undefined;
  const IndexArray = position.count + extra.length > 65535 ? Uint32Array : Uint16Array;
  const index = new IndexArray(length);
  let cursor = 0, start = 0;
  for (const { i, adjusted } of edits) {
    index.set(source.subarray(start, i), cursor);
    cursor += i - start;
    index.set(adjusted, cursor);
    cursor += adjusted.length;
    start = i + 3;
  }
  index.set(source.subarray(start), cursor);
  const mesh = new THREE.BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(geometry.attributes)) {
    const values = new array.constructor(array.length + itemSize * extra.length);
    const integer = !(array instanceof Float32Array || array instanceof Float64Array);
    values.set(array);
    for (const [i, [a, b, c, wa, wb]] of extra.entries()) {
      for (let k = 0; k < itemSize; k++) {
        const value = array[a * itemSize + k] * wa + array[b * itemSize + k] * wb +
          array[c * itemSize + k] * (1 - wa - wb);
        values[array.length + i * itemSize + k] = integer ? Math.round(value) : value;
      }
    }
    mesh.setAttribute(name, new THREE.BufferAttribute(values, itemSize, normalized));
  }
  mesh.setIndex(new THREE.BufferAttribute(index, 1));
  mesh.boundingBox = geometry.boundingBox;
  mesh.boundingSphere = geometry.boundingSphere;
  return mesh;
}
