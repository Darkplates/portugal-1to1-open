import { bridgeSpanGrades } from './bridge-span-grade-data.js';
import { suppressedSpanGrades } from './bridge-span-grade-r26-data.js';

const byZone = Array.from({ length: 5 }, () => new Map());

export function spanAxis(points) {
  const stations = new Float64Array(points.length);
  for (let i = 1; i < points.length; i++) {
    stations[i] = stations[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return { points, stations, length: stations.at(-1) };
}

for (const [zone, id, first, last, rise, points, tangent = 0] of bridgeSpanGrades) {
  if (suppressedSpanGrades.has(`${zone}/${id}`)) continue;
  byZone[zone].set(id, { ...spanAxis(points), first, last, rise, tangent });
}

export function bridgeSpanGrade(zone, id) {
  return byZone[zone]?.get(id);
}

export function spanStation(axis, e, n) {
  let best = Infinity, station;
  const { points, stations } = axis;
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1], [ex, ny] = points[i];
    const dx = ex - x, dy = ny - y, length = stations[i] - stations[i - 1];
    if (length < 0.001) continue;
    const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / (length * length)));
    const distance = (e - x - t * dx) ** 2 + (n - y - t * dy) ** 2;
    if (distance < best) {
      best = distance;
      station = stations[i - 1] + length * t;
    }
  }
  return station;
}

export function spanRiseFactor(t, tangent = 0) {
  const u = Math.min(t, 1 - t);
  const rate = 4 / (1 + 2 * tangent);
  const d = Math.max(0, u - tangent);
  return rate * (u - d * d / (1 - 2 * tangent));
}

export function spanHeight(curve, station) {
  const t = Math.max(0, Math.min(1, station / curve.length));
  return curve.first + (curve.last - curve.first) * t + curve.rise * spanRiseFactor(t, curve.tangent);
}
