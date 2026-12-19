import { createPath, createService } from './transit.js';

// Keep the catalogue identifiers stable for audio and the timetable. The
// paired OSM relations can share the same sailing way in opposite directions.
const catalogueRoutes = new Map([
  [-18019610, 'Cacilhas'], [-18019646, 'Cacilhas'],
  [-18020952, 'Seixal'], [-18020953, 'Seixal'],
  [-18021083, 'Barreiro'], [-18021084, 'Barreiro'],
  [-18021163, 'Trafaria'], [-18021164, 'Trafaria'],
]);
export const GUIDE_MATCH_DISTANCE = 120;
const BLEND_DISTANCE = 45;
const JOIN_TOLERANCE = 0.05;
const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= JOIN_TOLERANCE;

export function isFerry(model) {
  return model === 'ferry' || model === 'catamaran';
}

function guidePiece(guide, { originX, originY, size }) {
  const { pts, role, relationId, wayId, memberIndex, offset } = guide;
  if (!Number.isSafeInteger(relationId) || relationId >= 0 || !Number.isSafeInteger(wayId) || wayId <= 0 ||
      !Number.isInteger(memberIndex) || memberIndex < 0 || !Number.isFinite(offset) || offset < 0 ||
      !['', 'forward', 'backward'].includes(role) || !pts || pts.length < 4 || pts.length % 2) return undefined;
  const points = [];
  let length = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
    const e = originX + x, n = originY + y;
    const previous = points.at(-1), step = previous ? Math.hypot(e - previous[0], n - previous[1]) : 0;
    if (previous && step === 0) continue;
    length += step;
    const edge = Math.min(x, y, size - x, size - y) <= JOIN_TOLERANCE;
    points.push([e, n, length, edge]);
  }
  if (length <= JOIN_TOLERANCE) return undefined;
  return { ...guide, points, length, start: points[0], end: points.at(-1) };
}

function joinFragments(pieces) {
  // Keep clip order within each way. A gap means some sailing geometry is
  // absent, so a schedule must wait for more tiles.
  const ordered = [...pieces].sort((a, b) => a.memberIndex - b.memberIndex || a.offset - b.offset);
  const ways = [];
  for (const piece of ordered) {
    const way = ways.at(-1);
    if (way?.memberIndex === piece.memberIndex) {
      if (!near(way.points.at(-1), piece.start)) return undefined;
      way.points.push(...piece.points.slice(1));
    } else {
      ways.push({ memberIndex: piece.memberIndex, role: piece.role, points: [...piece.points] });
    }
  }
  function join(reverseFirst) {
    const points = reverseFirst ? ways[0].points.toReversed() : [...ways[0].points];
    for (const way of ways.slice(1)) {
      const last = points.at(-1);
      if (near(last, way.points[0])) points.push(...way.points.slice(1));
      else if (!way.role && near(last, way.points.at(-1))) points.push(...way.points.toReversed().slice(1));
      else return undefined;
    }
    return points;
  }
  const points = join(false) ?? (!ways[0].role ? join(true) : undefined);
  if (!points || points[0][3] || points.at(-1)[3]) return undefined;
  return points;
}

function terminalNames(name = '') {
  const names = name.split(/\s*(?:→|=>)\s*/u);
  if (names.length < 2) return [];
  return [names[0].replace(/^.*:\s*/u, '').trim(), names.at(-1).trim()];
}

function mappedServices(candidates) {
  const seen = new Map(), services = [];
  // Use any explicit role as the orientation reference for the reverse run.
  candidates.sort((a, b) => Number(b.directed) - Number(a.directed) || b.relationId - a.relationId);
  for (const { zone, name, relationId, points, directed } of candidates) {
    let ordered = points;
    const [from, to] = terminalNames(name);
    if (from && to && from !== to) {
      const reverse = seen.get(JSON.stringify([zone, to, from]));
      if (!directed && reverse && near(points[0], reverse[0]) && near(points.at(-1), reverse.at(-1))) {
        ordered = points.toReversed();
      }
      seen.set(JSON.stringify([zone, from, to]), ordered);
    }
    const path = createPath(new Float64Array(ordered.flatMap(([e, n]) => [e, n, 0])));
    const isLong = path.length >= 3500;
    const id = `osm-ferry-${-relationId}`;
    services.push(createService({ id, routeName: name || id, zone, water: true, model: isLong ? 'catamaran' : 'ferry',
      speed: isLong ? 9 : 6, every: isLong ? 60 : 30, hours: [6, 23], dwell: 0 }, [path]));
  }
  return services;
}

export class FerryGuides {
  tiles = new Map();
  routes = new Map();
  services = [];
  dirty = false;

  add(key, data) {
    this.remove(key);
    if (!data?.ferryGuides?.length) return;
    this.tiles.set(key, data);
    this.dirty = true;
  }

  remove(key) {
    if (this.tiles.delete(key)) this.dirty = true;
  }

  refresh() {
    if (!this.dirty) return;
    this.dirty = false;
    this.routes.clear();
    const relations = new Map(), mapped = [];
    for (const [, data] of [...this.tiles].sort(([a], [b]) => a.localeCompare(b))) {
      for (const guide of data.ferryGuides) {
        const piece = guidePiece(guide, data);
        if (!piece) continue;
        const groupKey = `${data.zone}/${guide.relationId}`;
        if (!relations.has(groupKey)) relations.set(groupKey, { zone: data.zone, pieces: new Map() });
        const key = `${guide.memberIndex}/${guide.wayId}/${guide.offset}`;
        relations.get(groupKey).pieces.set(key, piece);
      }
    }
    for (const { zone, pieces: fragments } of relations.values()) {
      const pieces = [...fragments.values()];
      const { name, relationId } = pieces[0], route = catalogueRoutes.get(relationId);
      if (route) {
        const key = `${zone}/${route}`;
        if (!this.routes.has(key)) this.routes.set(key, []);
        this.routes.get(key).push(...pieces);
        for (const piece of pieces) {
          piece.joinStart = pieces.some(other => other !== piece && (near(piece.start, other.end) || near(piece.start, other.start)));
          piece.joinEnd = pieces.some(other => other !== piece && (near(piece.end, other.start) || near(piece.end, other.end)));
        }
        continue;
      }
      const points = joinFragments(pieces);
      if (points) mapped.push({ zone, name, relationId, points, directed: pieces.some(piece => piece.role) });
    }
    this.services = mappedServices(mapped);
  }

  follow(pose, zone) {
    const pieces = this.routes.get(`${zone}/${pose.route}`);
    if (!pieces) return pose;
    const { at } = pose;
    let best, limit = GUIDE_MATCH_DISTANCE ** 2;
    for (const piece of pieces) {
      const { points, length } = piece;
      for (let i = 1; i < points.length; i++) {
        const [ae, an, start] = points[i - 1], [be, bn, end] = points[i];
        const span = end - start, de = (be - ae) / span, dn = (bn - an) / span;
        const alignment = at.de * de + at.dn * dn;
        if (Math.abs(alignment) < 0.5) continue;
        const along = (at.e - ae) * de + (at.n - an) * dn;
        const clamped = Math.min(span, Math.max(0, along));
        const e = ae + de * clamped, n = an + dn * clamped;
        const distance2 = (e - at.e) ** 2 + (n - at.n) ** 2;
        if (distance2 >= limit) continue;
        const s = start + clamped;
        const fade = Math.min(1, piece.joinStart ? 1 : s / BLEND_DISTANCE,
          piece.joinEnd ? 1 : (length - s) / BLEND_DISTANCE);
        if (fade <= 0) continue;
        const weight = fade * (1 - distance2 / (GUIDE_MATCH_DISTANCE ** 2));
        limit = distance2;
        best = { e, n, de: de * Math.sign(alignment), dn: dn * Math.sign(alignment), weight };
      }
    }
    if (!best) return pose;
    const { weight } = best;
    const e = at.e + (best.e - at.e) * weight, n = at.n + (best.n - at.n) * weight;
    const de = at.de + (best.de - at.de) * weight, dn = at.dn + (best.dn - at.dn) * weight;
    const norm = Math.hypot(de, dn) || 1;
    return { ...pose, at: { ...at, e, n, de: de / norm, dn: dn / norm }, yaw: Math.atan2(-de, dn) };
  }
}
