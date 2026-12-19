import { smoothstep } from '../../client/ground/noise.js';
import { VOLCANIC_SLOPE } from '../../client/landscape/cliff-lithology.js';
import { triangleNormal, unitNormal } from '../../client/landscape/rock-geometry.js';

export const upAtGrade = grade => 1 / Math.hypot(1, grade);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const lerp = (a, b, t) => a + (b - a) * t;

export function groundNormals({ positions, indices, normals }) {
  if (normals) return normals;
  const result = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const normal = triangleNormal(positions, a, positions, b, positions, c);
    for (const vertex of [a, b, c]) for (let axis = 0; axis < 3; axis++) result[vertex + axis] += normal[axis];
  }
  for (let i = 0; i < result.length; i += 3) result.set(unitNormal(result[i], result[i + 1], result[i + 2]), i);
  return result;
}

export function interpolatedUp(normals, a, b, c) {
  return unitNormal(normals[a] + normals[b] + normals[c],
    normals[a + 1] + normals[b + 1] + normals[c + 1], normals[a + 2] + normals[b + 2] + normals[c + 2])[1];
}

function hash(x, y) {
  let value = Math.imul(x, 1597334677) ^ Math.imul(y, 3812015801);
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  return ((value ^ (value >>> 16)) >>> 8) / 16777216;
}

function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y);
  const u = smoothstep(0, 1, x - i), v = smoothstep(0, 1, y - j);
  return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

// Model the shader's zone-metre UV warp and clamp-to-edge linear sampling.
export function coverAt({ side, pixels }, tile, x, y) {
  const e = (tile.originX + x) * 0.072, z = -(tile.originY + y) * 0.072;
  const u = clamp(x * side / tile.size - 0.5 + 0.65 * (noise(e, z) - 0.5), 0, side - 1);
  const v = clamp(y * side / tile.size - 0.5 + 0.65 * (noise(e + 21, z + 21) - 0.5), 0, side - 1);
  const i = Math.floor(u), j = Math.floor(v), a = Math.min(i + 1, side - 1), b = Math.min(j + 1, side - 1);
  const sample = (x, y, channel) => pixels[4 * (y * side + x) + channel] / 255;
  return [0, 1, 2, 3].map(channel => lerp(
    lerp(sample(i, j, channel), sample(a, j, channel), u - i),
    lerp(sample(i, b, channel), sample(a, b, channel), u - i), v - j));
}

export function marineScars(tile, x, y, h, footprint = [0, 0]) {
  const e = tile.originX + x, z = -(tile.originY + y);
  const bands = lerp(noise((e + 0.58 * z) * 0.021, (h + 0.07 * z) * 0.108), 0.5,
    smoothstep(0.36, 1.05, Math.max(Math.abs(footprint[0]), Math.abs(footprint[1]))));
  return 0.18 + 0.82 * smoothstep(0.41, 0.71, bands);
}

export function volcanicWeights(up, height, faceUp, [green, bare, protectedCover, inverseShore = 1],
  { marine = false, scars = 0, legacy = false } = {}) {
  const ramp = ([start, full], value = up) => 1 - smoothstep(upAtGrade(full), upAtGrade(start), value);
  const dry = 1 - protectedCover, shore = 1 - inverseShore;
  const mapped = legacy ? bare : Math.min(1, bare / Math.max(dry, 0.001));
  const fringe = marine || legacy ? 0 : shore * (1 - mapped);
  const plants = legacy ? green : Math.max(fringe, Math.min(1, green / Math.max(dry, 0.001)));
  const exposure = lerp(ramp(VOLCANIC_SLOPE.exposed), ramp(VOLCANIC_SLOPE.vegetated), smoothstep(0.12, 0.9, plants));
  const surface = smoothstep(VOLCANIC_SLOPE.toe, VOLCANIC_SLOPE.dry, height) * Number(faceUp >= 0.00001);
  const inland = Math.max(mapped, exposure) * (legacy ? dry : smoothstep(0.35, 0.93, dry) * (1 - 0.78 * fringe));
  const marineRock = marine ? dry * shore * (1 - smoothstep(480, 710, height)) * ramp(VOLCANIC_SLOPE.seaCliff) * scars : 0;
  const basalt = surface * Math.max(inland, marineRock);
  const soils = surface * dry * Math.max(ramp(VOLCANIC_SLOPE.soil), ramp(VOLCANIC_SLOPE.faceSoil, faceUp));
  return { basalt, soil: soils, total: basalt + soils * (1 - basalt) };
}
