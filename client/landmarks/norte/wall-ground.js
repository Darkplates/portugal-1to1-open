import { project } from '../../../shared/geo.js';
import { WALL_GRADES } from './w343-wall-grades.js';

const controls = new Map();
const step = 4;
// Paved waterfront and urban plinths can meet the surface closely.
const shallowBeds = new Set(['alfandega-do-porto', 'caves-de-gaia', 'santo-ildefonso', 'hospital-de-santo-antonio']);

/** Reconstruct the triangle of the streamed L0 terrain below a survey point. */
export function wallGround(record, datum) {
  const { id, lat, lon, rotationDeg } = record;
  const runs = WALL_GRADES[id];
  if (!runs || !Number.isFinite(datum)) return undefined;
  const [e, n] = project(0, lon, lat);
  const i0 = Math.floor(e / step), j0 = Math.floor(n / step);
  if (!controls.has(id)) {
    const rows = new Map();
    for (const [j, start, ...heights] of runs) {
      if (!rows.has(j)) rows.set(j, new Map());
      const row = rows.get(j);
      heights.forEach((value, i) => row.set(start + i, value / 100));
    }
    controls.set(id, rows);
  }
  const rows = controls.get(id);
  const angle = -(rotationDeg ?? 0) * Math.PI / 180;
  const co = Math.cos(angle), si = Math.sin(angle);
  const ground = (x, z) => {
    const east = (e + x * co + z * si) / step - i0;
    const north = (n + x * si - z * co) / step - j0;
    const i = Math.floor(east), j = Math.floor(north);
    const u = east - i, v = north - j;
    const sw = rows.get(j)?.get(i), se = rows.get(j)?.get(i + 1);
    const nw = rows.get(j + 1)?.get(i), ne = rows.get(j + 1)?.get(i + 1);
    const height = u + v <= 1
      ? sw * (1 - u - v) + se * u + nw * v
      : ne * (u + v - 1) + se * (1 - v) + nw * (1 - u);
    return Number.isFinite(height) ? height - datum : undefined;
  };
  ground.bedDepth = shallowBeds.has(id) ? .06 : .55;
  ground.stations = (a, b) => {
    const toGrid = ([x,,z]) => [(e+x*co+z*si)/step,(n+x*si-z*co)/step];
    const [x,y]=toGrid(a), [u,v]=toGrid(b);
    const stops = new Set([0,1]);
    for (const [low,high] of [[x,u],[y,v],[x+y,u+v]]) {
      if (Math.abs(high-low)<1e-10) continue;
      for (let k=Math.floor(Math.min(low,high))+1;k<Math.max(low,high);k++) {
        stops.add((k-low)/(high-low));
      }
    }
    return [...stops].sort((a,b)=>a-b);
  };
  return ground;
}

/** Fit masonry founded on soil. Keep the highest possible buried top intact. */
export function wallFoot(g, x, z, surveyed, top = Infinity) {
  const soil = g.wallGround?.(x, z);
  return Number.isFinite(soil) ? Math.min(top - .15, soil - g.wallGround.bedDepth) : surveyed;
}

/** Register designed contacts for the CPU terrain audit. */
export function wallBase(g, a, b) {
  g.wallBase?.(a, b);
}

/**
 * Apply the terrain datum at a builder's named foundation course. Bands,
 * thresholds, roof tops and genuine arched openings keep their own heights.
 * The callback emits the same surface topology as its ungraded equivalent.
 */
export function withWallFoot(g, base, top, emit) {
  if (!g.wallGround) return emit();
  const starts = new Map(Array.from(g.surfaces, ([key, value]) => [key, value.positions.length]));
  const result = emit();
  for (const [key, { positions }] of g.surfaces) {
    for (let i = starts.get(key) ?? 0; i < positions.length; i += 3) {
      if (Math.abs(positions[i + 1] - base) > 1e-7) continue;
      positions[i + 1] = wallFoot(g, positions[i], positions[i + 2], base, top);
    }
  }
  return result;
}
