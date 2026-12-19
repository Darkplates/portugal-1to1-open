import { AREA, ROAD } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { LANDMARKS, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { offsetPolyline, lateralX, lateralY } from '../../client/ground/lines.js';
import { SIDEWALK_WIDTH } from '../../client/ground/roads.js';
import { hasSidewalk, roadKind, roadWidth } from '../../client/ground/styles.js';
import { signedArea, triangulatePolygon, turn } from '../../client/buildings/polygon.js';

function box(points) {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

function separated(a, b) {
  return a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1];
}

export function points(ring, dx = 0, dy = 0) {
  return Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2] + dx, ring[i * 2 + 1] + dy]);
}

function surface(ring, holes, kind) {
  const { points, indices } = triangulatePolygon(ring, holes) ?? {};
  if (!points) return null;
  const triangles = [];
  for (let i = 0; i < indices.length; i += 3) {
    triangles.push([points[indices[i]], points[indices[i + 1]], points[indices[i + 2]]]);
  }
  return { bounds: box(points), triangles, kind };
}

function areaInHouse(triangle, house) {
  let polygon = triangle;
  for (let i = 0; i < house.length && polygon.length; i++) {
    const a = house[i], b = house[(i + 1) % house.length];
    const input = polygon;
    polygon = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j], q = input[(j + 1) % input.length];
      const dp = turn(a, b, p), dq = turn(a, b, q);
      if (dp >= 0) polygon.push(p);
      if ((dp >= 0) !== (dq >= 0)) {
        const t = dp / (dp - dq);
        polygon.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
  }
  return Math.abs(signedArea(polygon));
}

export function countConflicts(additions, surfaces) {
  const counts = {};
  for (const { tile, building } of additions) {
    const house = points(building.ring, tile.originX, tile.originY), bounds = box(house);
    for (const { bounds: other, kind, triangles } of surfaces) {
      if (separated(bounds, other)) continue;
      if (triangles.some(triangle => areaInHouse(triangle, house) > 1e-5)) counts[kind] = (counts[kind] ?? 0) + 1;
    }
  }
  return counts;
}

export function mappedSurfaces(tiles) {
  const surfaces = [];
  for (const t of tiles) {
    const xy = ring => points(ring, t.originX, t.originY);
    for (const b of t.buildings) {
      surfaces.push(surface(xy(b.ring), (b.holes ?? []).map(xy), b.landmark ? 'landmark' : 'building'));
    }
    for (const { cls, rings } of t.areas) {
      if ([AREA.WATER, AREA.ROAD_AREA, AREA.SWIMMING_POOL].includes(cls)) {
        surfaces.push(surface(xy(rings[0]), rings.slice(1).map(xy), cls === AREA.ROAD_AREA ? 'road' : 'water'));
      }
    }
    for (const road of t.roads) {
      const kind = roadKind(road);
      if (!kind && road.cls !== ROAD.WALL && road.cls !== ROAD.CITY_WALL && !road.landmarkId) continue;
      const half = roadWidth(road, kind) / 2 + (kind === 'tram' || kind === 'rail' ? .48 : 0);
      const left = half + (hasSidewalk(road, 1) ? SIDEWALK_WIDTH : 0);
      const right = -half - (hasSidewalk(road, -1) ? SIDEWALK_WIDTH : 0);
      const { sections } = offsetPolyline(road.pts, road.z, Math.max(left, -right));
      for (let i = 1; i < sections.length; i++) {
        const a = sections[i - 1], b = sections[i];
        const p = (s, offset) => [t.originX + lateralX(s, offset), t.originY + lateralY(s, offset)];
        const corners = [p(a, right), p(b, right), p(b, left), p(a, left)];
        surfaces.push({ bounds: box(corners), triangles: [corners.slice(0, 3), [corners[0], corners[2], corners[3]]],
          kind: road.landmarkId ? 'landmark' : kind === 'water' ? 'water' : 'road' });
      }
    }
  }
  return surfaces.filter(Boolean);
}

export function surveySurfaces(window) {
  const { e, n, radius } = window;
  const surfaces = [];
  for (const landmark of LANDMARKS) {
    if (landmark.mode !== 'replace') continue;
    const [x, y] = project(0, landmark.lon, landmark.lat);
    // Include parts near the test tile window even when their anchor is outside the disk.
    if (Math.hypot(x - e, y - n) > radius + 740 + landmark.radius) continue;
    const angle = landmark.rotationDeg * Math.PI / 180;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const projectRing = ring => ring.map(([a, b]) => [x + a * cos - b * sin, y - a * sin - b * cos]);
    for (const part of getLandmarkParts(landmark.id) ?? []) {
      if (!part.rings?.length || part.type || part.role === 'reference') continue;
      surfaces.push(surface(projectRing(part.rings[0]), part.rings.slice(1).map(projectRing), 'surveyed landmark'));
    }
  }
  return surfaces.filter(Boolean);
}
