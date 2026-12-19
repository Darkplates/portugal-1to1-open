import { join } from 'node:path';
import { clipLine, lineDistances, localPoints } from './geometry.js';
import { readRecords } from './inputs.js';
import { nameOf } from './mappings.js';

const sailingRoles = new Set(['', 'forward', 'backward']);

export async function loadFerryWays(dir) {
  const ways = new Map(), relations = new Set();
  for await (const route of readRecords(join(dir, 'routes.ndjson.gz'), true, true)) {
    if (route?.tags?.route !== 'ferry' || !Number.isSafeInteger(route.id) || route.id >= 0 ||
        !Array.isArray(route.wayIds) || relations.has(route.id)) continue;
    relations.add(route.id);
    for (const [memberIndex, wayId] of route.wayIds.entries()) {
      const role = route.wayRoles?.[memberIndex] ?? '';
      if (!Number.isSafeInteger(wayId) || wayId <= 0) continue;
      if (!ways.has(wayId)) ways.set(wayId, []);
      if (!sailingRoles.has(role)) continue;
      const guide = { relationId: route.id, wayId, memberIndex, role,
        name: nameOf(route.tags.name) || nameOf(route.tags.ref) };
      ways.get(wayId).push(guide);
    }
  }
  return ways;
}

export function ferryLine(feature, ways) {
  const { id: wayId, tags, pts, box } = feature;
  if (wayId <= 0) return null;
  const memberships = ways?.get(wayId);
  if (memberships ? !memberships.length : tags.route !== 'ferry') return null;
  return {
    pts, box, distances: lineDistances(pts),
    memberships: memberships ?? [{ relationId: 0, wayId, memberIndex: 0, role: '', name: nameOf(tags.name) }],
  };
}

export function clipFerryLine(line, box) {
  const { pts, distances, memberships } = line;
  return clipLine(pts, box, distances).flatMap(piece => memberships.map(guide => {
    const reverse = guide.role === 'backward';
    const offset = reverse ? distances.at(-1) - piece.at(-1)[2] : piece[0][2];
    return { ...guide, offset, pts: localPoints(reverse ? piece.toReversed() : piece, box.minX, box.minY) };
  }));
}
