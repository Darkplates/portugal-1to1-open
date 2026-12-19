import { unproject } from '../../shared/geo.js';
import { coastalLithology } from '../landscape/cliff-lithology.js';
import { groundNoise, smoothstep } from './noise.js';

const mix = (a, b, t) => a + (b - a) * t;
const MAX_SPACING = 5.5;
export const MAX_SEAWARD_EROSION = 0.8;
export const MAX_LANDWARD_EROSION = 2.8;

/** Shift the interior of a directed edge, preserving original junctions. */
export function erodedEdge(edge, east, north) {
  const { x, y, bx, by, ux, uy, length } = edge;
  const count = Math.max(length > 3 ? 2 : 1, Math.ceil(length / MAX_SPACING));
  const offsets = new Float64Array(count + 1);
  const points = [[x, y]];
  const phase = groundNoise((east + x) * 0.087, (north + y) * 0.087);
  for (let i = 1; i < count; i++) {
    const along = i / count;
    const e = mix(x, bx, along), n = mix(y, by, along);
    const noise = groundNoise((east + e) * 0.23 + 15, (north + n) * 0.23 - 9);
    const offset = Math.max(-MAX_SEAWARD_EROSION, Math.min(MAX_LANDWARD_EROSION,
      (noise - 0.35) * 2.15 + ((i + (phase > 0.5 ? 1 : 0)) % 2 ? 0.87 : -0.78)));
    offsets[i] = offset;
    points.push([e - uy * offset, n + ux * offset]);
  }
  points.push([bx, by]);
  return { ...edge, points, offsets };
}

/** Return the correction only in the strip between an original and worn edge. */
export function erodedSide(edges, x, y, originalLand) {
  let nearest = Infinity, land = originalLand;
  for (const edge of edges) {
    const dx = x - edge.x, dy = y - edge.y;
    const along = (dx * edge.ux + dy * edge.uy) / edge.length;
    if (along <= 0 || along >= 1) continue;
    const distance = dy * edge.ux - dx * edge.uy;
    const absolute = Math.abs(distance);
    if (absolute >= nearest || absolute > MAX_LANDWARD_EROSION) continue;
    nearest = absolute;
    const u = along * (edge.offsets.length - 1), i = Math.floor(u);
    const offset = mix(edge.offsets[i], edge.offsets[i + 1], u - i);
    land = originalLand;
    // Keep the vector winding at concave or competing coastal segments.
    if ((distance >= 0) === originalLand) land = distance >= offset;
  }
  return land;
}

// Linear colours corresponding to the Landscape cliff swatches, in CLIFF_ROCK order.
const rockPalette = [
  [0.71, 0.43, 0.21], [0.49, 0.42, 0.32], [0.38, 0.31, 0.25], [0.28, 0.25, 0.23],
  [0.18, 0.16, 0.19], [0.13, 0.12, 0.11], [0.48, 0.25, 0.13],
];

export function platformRockStyle(tile, size) {
  const { zone = 0, originX = 0, originY = 0 } = tile;
  const [lon, lat] = unproject(zone, originX + size / 2, originY + size / 2);
  // Keep the existing sand selector and accept old rock meshes carrying 0.
  return 2 + coastalLithology(zone, lon, lat);
}

export function platformRockPalette(style) {
  return rockPalette[style - 2] ?? rockPalette[1];
}

/** Zone-space bedding, with small step risers and joint-controlled hollows. */
export function platformHeight(x, y, sand) {
  if (sand) return 0.40 + 0.07 * groundNoise(x * 0.095, y * 0.095);
  const warp = groundNoise(x * 0.08, y * 0.08);
  const phase = x * 0.083 + y * 0.146 + 0.62 * warp;
  const ledges = smoothstep(0.10, 0.37, phase - Math.floor(phase));
  const joints = groundNoise(x * 0.24 - y * 0.13, y * 0.36 + x * 0.19);
  return 0.30 + 0.35 * ledges + 0.26 * joints + 0.46 * warp;
}

// The CPU reference and GLSL share the same palette and field coefficients.
const channels = {
  bedding: '0.083 * p.x + 0.146 * p.y',
  joints: 'vec2(0.24 * p.x - 0.13 * p.y, 0.36 * p.y + 0.19 * p.x)',
};
const rgb = values => values.map(value => value.toFixed(3)).join(', ');
export function samplePlatformPigment(x, y, h, style) {
  const warp = groundNoise(x * 0.08, y * 0.08);
  const phase = 0.083 * x + 0.146 * y + 0.62 * warp;
  const ledge = smoothstep(0.10, 0.37, phase - Math.floor(phase));
  const joint = groundNoise(0.24 * x - 0.13 * y, 0.36 * y + 0.19 * x);
  const grain = groundNoise(x * 0.8 + 29, y * 0.8 + 29);
  const wet = 1 - smoothstep(0.37, 1.15, h + 0.34 * (warp - 0.5));
  const pools = wet * smoothstep(0.52, 0.70, joint - 0.21 * ledge);
  const algae = wet * smoothstep(0.40, 0.69, warp * 0.7 + grain * 0.3);
  return { wet, pools, algae, color: platformRockPalette(style).map((value, i) => mix(
    mix(value * (0.66 + 0.30 * ledge + 0.19 * grain) * (1 - 0.62 * wet), [0.083, 0.116, 0.048][i], 0.58 * algae),
    [0.026, 0.063, 0.060][i], 0.8 * pools)) };
}

export const PLATFORM_GLSL = /* glsl */ `
vec3 groundPlatformRock(float style) {
  ${rockPalette.map((values, i) => `if (abs(style - ${i + 2}.0) < 0.5) return vec3(${rgb(values)});`).join('\n  ')}
  return vec3(${rgb(rockPalette[1])});
}
void groundPlatform(vec2 p, float h, float style, float time, out vec3 pigment, out float rough) {
  float sand = 1.0 - step(0.5, abs(style - 1.0));
  float warp = groundFilteredNoise(p * 0.08);
  float phase = ${channels.bedding} + 0.62 * warp;
  float ledge = mix(smoothstep(0.10, 0.37, fract(phase)), 0.65, smoothstep(0.10, 0.45, fwidth(phase)));
  float joint = groundFilteredNoise(${channels.joints});
  float grain = groundFilteredNoise(p * 0.8 + 29.0);
  float wet = 1.0 - smoothstep(0.37, 1.15, h + 0.34 * (warp - 0.5));
  float pools = wet * smoothstep(0.52, 0.70, joint - 0.21 * ledge);
  float algae = wet * smoothstep(0.40, 0.69, warp * 0.7 + grain * 0.3);
  vec3 rock = groundPlatformRock(style) * (0.66 + 0.30 * ledge + 0.19 * grain) * (1.0 - 0.62 * wet);
  rock = mix(rock, vec3(0.083, 0.116, 0.048), 0.58 * algae);
  rock = mix(rock, vec3(0.026, 0.063, 0.060), 0.80 * pools);
  // Thin tongues of broken wash can sit on the lowest ledges. Space and
  // phase vary along bedding, fading before they reach the dry cap.
  float wash = wet * (1.0 - smoothstep(0.50, 0.79, h));
  float foamLace = smoothstep(0.56, 0.81, groundFilteredNoise(p * 1.19 + vec2(time * 0.37, -time * 0.18)));
  float pulse = smoothstep(0.40, 0.95, sin(phase * 2.3 - time * 1.4 + warp * 8.0));
  rock = mix(rock, vec3(0.61, 0.67, 0.61), wash * foamLace * pulse * 0.70);
  pigment = mix(rock, vec3(0.53, 0.39, 0.24) * (0.84 + 0.24 * grain), sand);
  rough = mix(mix(mix(0.93, 0.49, wet), 0.19, pools), 0.89, sand);
}
`;
