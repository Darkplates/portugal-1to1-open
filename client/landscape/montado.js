import { hash32 } from '../../shared/hash.js';
import { groundNoise } from '../ground/noise.js';

const UINT32 = 4294967296;
const UINT16 = 65536;
const PITCH = 17;
const CLEARANCE = 6.5;
const standX = e => e / 337 + 8.7;
const standY = n => n / 337 - 19.3;
const groveX = (e, n) => (e + n * 0.43) / 157 - 41.3;
const groveY = (e, n) => (n - e * 0.43) / 157 + 27.1;
const intensity = (stand, grove) => 0.12 + 1.76 * (0.72 * stand + 0.28 * grove);

/** Expected density relative to the stand mean, in zone metres. */
export function montadoDensity(e, n) {
  return intensity(groundNoise(standX(e), standY(n)), groundNoise(groveX(e, n), groveY(e, n)));
}

function noiseWindow(left, bottom, right, top) {
  const x0 = Math.floor(left), y0 = Math.floor(bottom);
  const width = Math.floor(right) - x0 + 2, height = Math.floor(top) - y0 + 2;
  const corners = new Float64Array(width * height);
  for (let j = 0; j < height; j++) for (let i = 0; i < width; i++) {
    corners[j * width + i] = groundNoise(x0 + i, y0 + j);
  }
  const mix = (a, b, t) => a + (b - a) * t;
  return (x, y) => {
    const i = Math.floor(x), j = Math.floor(y);
    const u = x - i, v = y - j;
    const s = u * u * (3 - 2 * u), t = v * v * (3 - 2 * v);
    const k = (j - y0) * width + i - x0;
    return mix(mix(corners[k], corners[k + 1], s), mix(corners[k + width], corners[k + width + 1], s), t);
  };
}

/** Reuse the two world noise grids' corners during a dense L0 build. */
export function montadoDensityWindow(west, south, size) {
  const east = west + size, north = south + size;
  const stand = noiseWindow(standX(west), standY(south), standX(east), standY(north));
  const grove = noiseWindow(groveX(west, south), groveY(east, south), groveX(east, north), groveY(west, north));
  return (e, n) => intensity(stand(standX(e), standY(n)), grove(groveX(e, n), groveY(e, n)));
}

/** The same proposals are enumerated regardless of tile traversal or sign. */
export function visitMontado(zone, west, south, size, visit) {
  for (let j = Math.floor(south / PITCH); j * PITCH < south + size; j++) {
    for (let i = Math.floor(west / PITCH); i * PITCH < west + size; i++) {
      const seed = hash32(zone, i, j, 439);
      const offset = hash32(seed, 1);
      const e = (i + (offset & 65535) / UINT16) * PITCH;
      const n = (j + (offset >>> 16) / UINT16) * PITCH;
      if (e < west || e >= west + size || n < south || n >= south + size) continue;
      visit(e, n, seed, (seed & 65535) / UINT16);
    }
  }
}

export function montadoHasRoom(zone, e, n, seed) {
  const maxY = Math.floor((n + CLEARANCE) / PITCH), maxX = Math.floor((e + CLEARANCE) / PITCH);
  const minX = Math.floor((e - CLEARANCE) / PITCH);
  for (let y = Math.floor((n - CLEARANCE) / PITCH); y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const other = hash32(zone, x, y, 439);
      if (other >= seed) continue;
      const offset = hash32(other, 1);
      const u = (x + (offset & 65535) / UINT16) * PITCH;
      const v = (y + (offset >>> 16) / UINT16) * PITCH;
      if ((u - e) ** 2 + (v - n) ** 2 < CLEARANCE ** 2) return false;
    }
  }
  return true;
}

// Keep the Props canopy LOD's number of crowns and scales. Relocate part
// of the population from open pockets to groves of the same cover class.
export function clusterMontadoCanopies(matrices, data, sample) {
  const { side, mask, size, originX, originY, zone, nativeCover } = data;
  const width = nativeCover?.side ?? side, scale = width / size;
  const pixels = nativeCover?.pixels ?? mask, stride = nativeCover ? 1 : 4;
  const coverAt = (x, y) => pixels[stride * (Math.floor(y * scale) * width + Math.floor(x * scale))];
  const coarse = data.level === 2;
  let result;
  for (let i = 0; i < matrices.length; i += 16) {
    const x = matrices[i + 12], y = -matrices[i + 14];
    const e = originX + x, n = originY + y;
    const density = montadoDensity(e, n);
    if (density >= 1.20) continue;
    const seed = hash32(zone, Math.round(e * 100), Math.round(n * 100), 203);
    if (seed / UINT32 < (density - 0.45) / 0.75) continue;
    const cover = coverAt(x, y);
    for (let attempt = 0; attempt < 7; attempt++) {
      const angle = hash32(seed, attempt, 1) / UINT32 * Math.PI * 2;
      const reach = (coarse ? 135 : 90) + hash32(seed, attempt, 2) / UINT32 * (coarse ? 475 : 295);
      const u = x + Math.cos(angle) * reach, v = y + Math.sin(angle) * reach;
      if (u < 0 || u >= size || v < 0 || v >= size || coverAt(u, v) !== cover ||
          montadoDensity(originX + u, originY + v) < 1.24) continue;
      const h = sample(u, v);
      if (!Number.isFinite(h) || h <= 13 || h >= 660 ||
          Math.hypot(sample(u + 8, v) - sample(u - 8, v), sample(u, v + 8) - sample(u, v - 8)) >= 7.68) continue;
      result ??= matrices.slice();
      result[i + 12] = u;
      result[i + 13] = h + matrices[i + 13] - sample(x, y);
      result[i + 14] = -v;
      break;
    }
  }
  return result ?? matrices;
}
