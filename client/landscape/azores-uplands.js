import { LC, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { smoothstep } from '../ground/noise.js';
import { BIOME, COVER } from './biomes.js';

// Keep the same effective elevation in the worker and the terrain shader.
// Slope is 1 - normal.y, exposure is the south-facing normal component.
export function uplandWeights(height, slope, exposure, noise) {
  const altitude = height + 235 * slope + 85 * exposure + 200 * (noise - 0.5);
  const lava = smoothstep(1500, 1860, altitude);
  return { heath: smoothstep(760, 1040, altitude) * (1 - lava), lava };
}

// Grass and scrub have no row direction. Store local concavity in blue
// and reserve alpha zero for pasture without a mapped parcel.
export function markUpland(mask, offset, field, sample, x, y, size, cell) {
  const kind = mask[offset + 1];
  if (kind !== COVER.GRASS && kind !== COVER.SCRUB) return;
  const h = sample(x, y);
  if (h < 160) return;
  const mapped = field && (field.lc === LC.GRASS || field.lc === LC.FARMLAND);
  mask[offset + 3] = mapped ? 1 + field.phaseByte : 0;
  const r = Math.max(16, cell);
  mask[offset + 2] = 0;
  if (h > 1100 || Math.min(x, y, size - x, size - y) < r) return;
  const bowl = (sample(x - r, y) + sample(x + r, y) + sample(x, y - r) + sample(x, y + r)) / 4 - h;
  mask[offset + 2] = Math.round(255 * smoothstep(0.008, 0.085, bowl / r));
}

export function scatterUpland(models, add, sample, mask, k, x, y, seed, rand) {
  const kind = mask[4 * k + 1];
  if (kind !== COVER.GRASS && kind !== COVER.SCRUB && kind !== COVER.ROCK) return false;
  const gradient = [0, 0];
  const h = sample(x, y, gradient);
  if (h < 160) return false;
  const up = 1 / Math.hypot(1, ...gradient);
  const angle = rand * Math.PI * 2;
  const noise = hash32(seed, 339) / 4294967296;
  const { heath, lava } = uplandWeights(h, 1 - up, gradient[1] * up, noise);
  if (h <= 1100 && kind !== COVER.ROCK && up > 0.97 && rand < mask[k * 4 + 2] / 430) {
    add(models.GRASS, x, y, h, angle, 1.2, 0.44 + noise * 0.42, 0.95, 1);
    return true;
  }
  if (h < 710 || rand >= heath + lava) return false;
  if (up < 0.56) return true;
  const roll = hash32(seed, 340) / 4294967296;
  const stone = Math.max(kind === COVER.ROCK ? 0.26 : 0, lava * 0.33);
  if (roll < stone) {
    const w = 0.42 + 1.55 * noise ** 2;
    add(models.BOULDER, x, y, h - 0.18 * w, angle, w, w * 0.56, w * 0.77, 2);
  } else if (roll < stone + (kind === COVER.ROCK ? 0.14 : 0.63) * (1 - lava)) {
    const w = (1.25 + 1.3 * noise) * (1 - 0.52 * smoothstep(1100, 1750, h));
    add(models.SCRUB, x, y, h - 0.06, angle, w, w * 0.32, w * 0.78, 4);
  } else if (roll > 0.975 && lava > 0.5) {
    add(models.GRASS, x, y, h, angle, 0.51, 0.18, 0.43, 1);
  }
  return true;
}

// Only supplement mapped stone walls. Props owns roadside flowering
// hydrangeas and the procedural enclosure network.
export function wallHedge(id, x, y, u, v, sample, coverAt, add, models) {
  const length = Math.hypot(u - x, v - y);
  if (!(length >= 1 && length <= 1024)) return;
  const seed = hash32(id, 339);
  if (seed % 4 === 0) return;
  const windbreak = seed % 7 === 0;
  const pieces = Math.ceil(length / (windbreak ? 4.6 : 2.8));
  const yaw = Math.atan2(v - y, u - x);
  const offset = (seed & 1 ? 1 : -1) * (windbreak ? 1.9 : 0.86);
  for (let i = 0; i < pieces; i++) {
    const t = (i + 0.5) / pieces;
    const a = x + (u - x) * t - offset * Math.sin(yaw);
    const b = y + (v - y) * t + offset * Math.cos(yaw);
    if (coverAt(a, b) !== COVER.GRASS) continue;
    const h = sample(a, b);
    if (h < 160 || h > 920) continue;
    const noise = hash32(seed, i, Math.round(x), Math.round(y)) / 4294967296;
    if (windbreak) add(models.CRYPTOMERIA, a, b, h - 0.15, yaw, 3.6, 6 + 4 * noise, 3.4, 0);
    else add(models.SCRUB, a, b, h - 0.08, yaw, length / pieces + 0.38, 1.42 + noise * 0.62, 1.74, 3);
  }
}

// The engine can show a base-only payload before its cover mask arrives.
// Ground owns a distinct terrainEffects object per tile. Preserve the old
// frame across hide/show and the subsequent full plugin attachment.
export function bindUplandFrame(material, tile) {
  const { zone, originX, originY, size } = tile;
  const frame = material?.terrainEffects?.landscape?.lsTile;
  if (!frame || tile.sea || zone < ZONE.AZORES_W || zone > ZONE.AZORES_E ||
      !Number.isInteger(zone) || !Number.isFinite(originX + originY + size) || size <= 0) return;
  const previous = frame.value;
  frame.value = [originX, originY, size, BIOME.AZORES];
  return () => { frame.value = previous; };
}

// Use the measured summit as an approximate centre for the 550 m crater.
// No dependency on the landmark LOD or the observer's floating origin.
const pico = project(ZONE.AZORES_C, -28.399276689, 38.46872491);

export const AZORES_VERTEX = /* glsl */`
uniform vec4 lsTile;
uniform float lsWet;
vec4 lsUplandVertex() {
  vec2 p = lsTile.xy + lsGround.xy;
  float patchiness = lsNoise(p / 183.0);
  float grain = lsNoise(p / 44.0);
  float altitude = lsGround.z + 235.0 * lsSlope + 85.0 * lsExposure +
    200.0 * (mix(patchiness, grain, 0.35) - 0.5);
  float heath = smoothstep(720.0, 1000.0, altitude);
  float lava = smoothstep(1500.0, 1710.0, altitude);
  vec3 scrub = mix(vec3(0.022, 0.034, 0.011), vec3(0.094, 0.105, 0.029), grain);
  vec3 basalt = mix(vec3(0.022, 0.018, 0.016), vec3(0.132, 0.048, 0.021),
    smoothstep(0.48, 0.89, patchiness * 0.68 + grain * 0.32));
  vec3 pigment = mix(scrub, basalt, lava);
  if (lsGround.z > 1000.0) {
    vec2 delta = p - vec2(${pico[0].toFixed(2)}, ${pico[1].toFixed(2)});
    float radius = length(delta);
    // Sample along radial sectors so drainage streaks follow the cone.
    // The upper crater tapers them off. Widen its rim on the 256 m L2 grid.
    vec2 ray = delta / max(1.0, radius);
    float cut = lsNoise(ray * 14.0 + 0.54 * patchiness);
    float gully = (1.0 - smoothstep(0.04, 0.37, abs(cut - 0.43))) *
      smoothstep(340.0, 780.0, radius) * smoothstep(1000.0, 1350.0, lsGround.z);
    float rimWidth = clamp(lsTile.z / 45.0, 48.0, 200.0);
    float rim = 1.0 - smoothstep(0.0, rimWidth, abs(radius - 275.0 + 36.0 * (grain - 0.5)));
    pigment *= 1.0 - 0.55 * gully - 0.69 * rim;
  }
  return vec4(pigment * (1.0 - 0.16 * lsWet), heath);
}
`;

// Apply after the L1/L2 filter, using native cover at the fragment.
export const AZORES_GLSL = /* glsl */`
vec4 lsIslandCover() {
  int side = lsNativeSide > 0.0 ? int(lsNativeSide) : textureSize(lsMask, 0).x;
  return lsCoverTexel(ivec2(floor(lsGround.xy * float(side) / lsTile.z)), side);
}
void lsAzores(inout vec3 color) {
  vec4 c = lsIslandCover();
  if (round(c.g * 255.0) == C_GRASS) {
    vec2 p = lsTile.xy + lsGround.xy;
    float t = c.a > 0.0 ? c.a : lsHash(floor(mat2(0.94,0.342,-0.342,0.94) * p / vec2(124.0,79.0)));
    vec3 turf = mix(vec3(0.054,0.134,0.039),vec3(0.301,0.315,0.094),vec3(t*t,t,t));
    color = mix(color, turf * (1.0 - 0.64*c.b), 0.67 * (1.0-smoothstep(0.02,0.13,lsSlope)));
  }
}
`;
