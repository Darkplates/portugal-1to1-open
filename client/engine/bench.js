import { project, zoneForLonLat } from '../../shared/geo.js';

// Stops come from the baked Lisbon place index. Height is above sea level.
export const LISBON_BENCH_PATH = Object.freeze([
  Object.freeze({ lat: 38.71058678, lon: -9.14343807, height: 66, yaw: -1.26, pitch: -0.32 }),
  Object.freeze({ lat: 38.7103298, lon: -9.1405186, height: 63, yaw: -1.93, pitch: -0.38 }),
  Object.freeze({ lat: 38.70761393, lon: -9.13648941, height: 48, yaw: -0.86, pitch: -0.31 }),
  Object.freeze({ lat: 38.7117704, lon: -9.12838, height: 90, yaw: 0.79, pitch: -0.42 }),
]);

export function tileAnchor(player, origin, photo) {
  const { position } = photo?.active ? photo.camera ?? {} : {};
  if (!position || ![position.x, position.y, position.z].every(Number.isFinite)) return [player.e, player.n];
  return origin.absolute(position.x, position.y, position.z).slice(0, 2);
}

export function sampleBenchPath(path = LISBON_BENCH_PATH, framesPerLeg = 60) {
  if (!Array.isArray(path) || path.length < 2 || !Number.isInteger(framesPerLeg) || framesPerLeg < 1) {
    throw new RangeError('A benchmark path requires at least two stops and one frame per leg.');
  }
  const stops = path.map(stop => {
    const { lat, lon, height, yaw, pitch } = stop ?? {};
    if (![lat, lon, height, yaw, pitch].every(Number.isFinite) || Math.abs(lat) > 85 ||
        Math.abs(lon) > 180 || Math.abs(pitch) >= Math.PI / 2) throw new RangeError('Invalid benchmark stop.');
    const zone = zoneForLonLat(lon, lat);
    const [e, n] = project(zone, lon, lat);
    if (![e, n].every(Number.isFinite)) throw new RangeError('Benchmark stop cannot be projected.');
    return { zone, e, n, h: height, yaw, pitch };
  });
  if (stops.some(stop => stop.zone !== stops[0].zone)) throw new RangeError('A benchmark path must stay in one zone.');
  const frames = [];
  for (let leg = 0; leg < stops.length - 1; leg++) {
    const a = stops[leg], b = stops[leg + 1];
    const angle = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
    for (let i = 0; i < framesPerLeg; i++) {
      const t = i / framesPerLeg;
      const lerp = key => a[key] + (b[key] - a[key]) * t;
      frames.push({ zone: a.zone, e: lerp('e'), n: lerp('n'), h: lerp('h'), yaw: a.yaw + angle * t, pitch: lerp('pitch') });
    }
  }
  return [...frames, stops.at(-1)];
}

export function timingSummary(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const at = p => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)];
  return { mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    p50: at(0.5), p95: at(0.95), p99: at(0.99), max: sorted.at(-1) };
}
