import { LC, ZONE } from '../../shared/enums.js';
import { ESTRELA_GRANITE } from './rock-surface.js';
import { groundNoise, smoothstep } from './noise.js';

const [E, N, WIDTH, DEPTH] = ESTRELA_GRANITE;
const OPEN_COVER = new Set([LC.DEFAULT, LC.GRASS, LC.SCRUB, LC.ROCK]);
const lerp = (a, b, t) => a + (b - a) * t;
const granite = [0.35, 0.34, 0.32], dryGrass = [0.35, 0.31, 0.15], juniper = [0.094, 0.114, 0.054];

/** Unlit linear RGB reference using the same continuous fields as the terrain material. */
export function sampleAlpineGround({ zone, x, y, h, slope, convexity = 0, coverage = 1, base, footprint = 0 }) {
  const region = 1 - smoothstep(0.76, 1, Math.hypot((x - E) / WIDTH, (y - N) / DEPTH));
  const weight = zone === ZONE.MAINLAND ? region * smoothstep(1610, 1740, h) * coverage : 0;
  if (weight <= 0) return { color: base, weight, rock: 0 };
  const noise = (u, v, filter) => lerp(groundNoise(u, v), 0.5, smoothstep(0.35, 1, footprint * filter));
  const patch = noise(x * 0.047, y * 0.047, 0.047);
  const grain = noise(x * 0.32 + 13, y * 0.32 + 13, 0.32);
  const scrub = smoothstep(0.52, 0.79, 0.65 * patch + 0.35 * grain);
  const rock = smoothstep(0.30, 0.74, 0.79 * (1 - patch) + 1.7 * slope + convexity * 0.32);
  const color = base.map((value, i) => lerp(value,
    lerp(lerp(dryGrass[i], juniper[i], scrub), granite[i], rock) * (0.78 + 0.29 * grain), weight));
  return { color, weight, rock };
}

/** Only elevated mainland tiles in the mapped granite massif carry this vertex attribute. */
export function alpineAttributes(tile, size, step, positions, normals, sample) {
  const { zone, originX: east, originY: north } = tile;
  if (zone !== ZONE.MAINLAND || !Number.isFinite(east + north) ||
      east > E + WIDTH || east + size < E - WIDTH || north > N + DEPTH || north + size < N - DEPTH ||
      !tile.terrain?.heights?.some(h => h > 1610)) return;
  const { cls, n } = tile.landcover ?? {};
  const output = new Float32Array(positions.length / 3 * 4);
  const coverCell = p => Math.min(n - 1, Math.max(0, Math.floor(p / size * n)));
  for (let p = 0, a = 0; p < positions.length; p += 3, a += 4) {
    output[a] = east;
    output[a + 1] = north;
    const x = positions[p], y = -positions[p + 2], h = positions[p + 1];
    if (normals[p + 1] <= 0 || !OPEN_COVER.has(cls?.[coverCell(y) * n + coverCell(x)] ?? LC.DEFAULT)) continue;
    // Measure positive local curvature away from tile edges, where the sampler clamps.
    const d = Math.min(step, x, y, size - x, size - y);
    output[a + 2] = d > 0 ? Math.max(0, Math.min(1,
      (h - 0.25 * (sample(x - d, y) + sample(x + d, y) + sample(x, y - d) + sample(x, y + d))) / d * 4)) : 0;
    output[a + 3] = 1;
  }
  return output;
}

const rgb = value => value.map(x => x.toFixed(3)).join(', ');
export const ALPINE_GLSL = /* glsl */ `
varying vec4 vGroundAlpine;
void groundAlpine(inout vec3 albedo) {
  vec2 p = vGroundAlpine.xy;
  float region = 1.0 - smoothstep(0.76, 1.0, length((p - vec2(${E}.0, ${N}.0)) / vec2(${WIDTH}.0, ${DEPTH}.0)));
  float weight = region * smoothstep(1610.0, 1740.0, vGroundElevation) * vGroundAlpine.w;
  vec2 pixel = fwidth(p);
  if (weight <= 0.0) return;
  float footprint = max(pixel.x, pixel.y);
  float coverPatch = mix(groundNoise(p * 0.047, 0.0), 0.5, smoothstep(0.35, 1.0, footprint * 0.047));
  float grain = mix(groundNoise(p * 0.32 + 13.0, 0.0), 0.5, smoothstep(0.35, 1.0, footprint * 0.32));
  float scrub = smoothstep(0.52, 0.79, 0.65 * coverPatch + 0.35 * grain);
  float rock = smoothstep(0.30, 0.74, 0.79 * (1.0 - coverPatch) + 1.7 * vGroundSlope + 0.32 * vGroundAlpine.z);
  vec3 vegetation = mix(vec3(${rgb(dryGrass)}), vec3(${rgb(juniper)}), scrub);
  vec3 summit = mix(vegetation, vec3(${rgb(granite)}), rock) * (0.78 + 0.29 * grain);
  albedo = mix(albedo, summit, weight);
}
`;
