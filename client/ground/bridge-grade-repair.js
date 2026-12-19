import { RF } from '../../shared/enums.js';
import { surveyedBridgeRepairs } from './bridge-grade-repair-data.js';
import { abutmentRepairs } from './bridge-abutment-repair-data.js';
import { remainingAbutmentRepairs } from './bridge-abutment-r21-data.js';
import { corridorRepairs } from './bridge-abutment-r22-data.js';
import { saoPedroRepairs } from './sao-pedro-dam.js';
import { bridgeSpanGrade, spanHeight, spanStation } from './bridge-span-grade.js';
import { railBridgeProfiles } from './rail-bridge-grades-data.js';
import { nativeBridgeGrades, pairedAbutmentGrades } from './bridge-span-grade-r26-data.js';

const repairs = Array.from({ length: 5 }, () => new Map());
const approaches = Array.from({ length: 5 }, () => new Map());
for (const repair of [...surveyedBridgeRepairs, ...abutmentRepairs, ...saoPedroRepairs, ...remainingAbutmentRepairs,
  ...corridorRepairs, ...railBridgeProfiles]) {
  if (nativeBridgeGrades.has(`${repair.zone}/${repair.id}`)) continue;
  repairs[repair.zone].set(repair.id, repair);
  for (const approach of repair.approaches) {
    const zone = approaches[repair.zone];
    if (!zone.has(approach.id)) zone.set(approach.id, []);
    zone.get(approach.id).push(approach);
  }
}
for (const repair of pairedAbutmentGrades) repairs[repair.zone].set(repair.id, repair);
for (const name of nativeBridgeGrades) {
  const [zone, id] = name.split('/').map(Number);
  approaches[zone].delete(id);
}

export function hasBridgeGradeRepair(zone, id) {
  return repairs[zone]?.has(id) || approaches[zone]?.has(id) || Boolean(bridgeSpanGrade(zone, id));
}

function gradeAt(points, e, n, limit, bounded = false) {
  let distance = Infinity, height;
  for (let i = 1; i < points.length; i++) {
    const [x, y, h] = points[i - 1], [ex, ny, end] = points[i];
    const dx = ex - x, dy = ny - y, span = dx * dx + dy * dy;
    if (span < 1e-8) continue;
    const along = ((e - x) * dx + (n - y) * dy) / span;
    if (bounded && (i === 1 && along < -0.02 || i === points.length - 1 && along > 1.02)) continue;
    const t = Math.max(0, Math.min(1, along));
    const d = (e - x - dx * t) ** 2 + (n - y - dy * t) ** 2;
    if (d >= distance) continue;
    distance = d;
    height = h + (end - h) * t;
  }
  return distance <= limit ? height : undefined;
}

export function bridgeGradeRepair(tile, road) {
  const record = repairs[tile.zone]?.get(road.id);
  const bridge = record && (road.flags & RF.BRIDGE || record.crest || record.approachProfile) ? record : undefined;
  const curve = !bridge?.corridor && road.flags & RF.BRIDGE && bridgeSpanGrade(tile.zone, road.id);
  const joins = approaches[tile.zone]?.get(road.id);
  if ((!bridge && !joins && !curve) || road.flags & RF.TUNNEL || road.z?.length < 2) return;
  const ox = tile.originX, oy = tile.originY;
  if (bridge) {
    const [west, south, east, north] = bridge.bounds;
    if (east < ox - 1 || north < oy - 1 || west > ox + tile.size + 1 || south > oy + tile.size + 1) return;
  }
  let changed = false;
  const pts = [], z = [], ramp = [];
  for (let i = 1; i < road.z.length; i++) {
    const j = 2 * i - 2, x = road.pts[j], y = road.pts[j + 1];
    const dx = road.pts[j + 2] - x, dy = road.pts[j + 3] - y, dh = road.z[i] - road.z[i - 1];
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (bridge?.sampleStep ?? 4)));
    for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
      const t = k / steps, localX = x + dx * t, localY = y + dy * t;
      const baked = road.z[i - 1] + dh * t;
      const e = ox + localX, n = oy + localY;
      let h = bridge ? gradeAt(bridge.points, e, n, bridge.corridor ? 0.49 : bridge.approachProfile ? 0.0025 : 1,
        Boolean(bridge.corridor && bridge.approachProfile)) : undefined;
      if (typeof h !== 'number') h = baked;
      for (const { x, y, lift, reach } of joins ?? []) {
        const remaining = 1 - Math.hypot(e - x, n - y) / reach;
        if (remaining > 0) h += lift * remaining * remaining * (3 - 2 * remaining);
      }
      if (curve) h = spanHeight(curve, spanStation(curve, e, n));
      pts.push(localX, localY);
      z.push(h);
      const active = Math.abs(h - baked) > 0.001 || bridge?.sharedRail || bridge?.sharedRoad;
      ramp.push(active);
      changed ||= active;
    }
  }
  if (!changed) return;
  const line = { ...road, pts, z,
    ...(bridge?.width !== undefined && { width: bridge.width, surface: bridge.surface }),
    ...(bridge?.corridor && { railCorridor: bridge.corridor }),
    ...(bridge?.sharedRail && { sharedRail: bridge.sharedRail }),
    ...(bridge?.sharedRoad && { sharedRoad: true }),
    ...(bridge?.crest && { saoPedroCrest: true }) };
  if (curve || bridge && !bridge.crest && !bridge.approachProfile) return { road: line, parts: [{ road: line, graded: true }] };
  const parts = [];
  let from = 0, active = ramp[0] || ramp[1];
  for (let i = 1; i < z.length; i++) {
    const end = i === z.length - 1;
    const next = !end && (ramp[i] || ramp[i + 1]);
    if (!end && next === active) continue;
    const part = !from && end ? line : { ...line, pts: pts.slice(from * 2, i * 2 + 2), z: z.slice(from, i + 1) };
    parts.push({ road: part, graded: active });
    from = i;
    active = next;
  }
  return { road: line, parts };
}
