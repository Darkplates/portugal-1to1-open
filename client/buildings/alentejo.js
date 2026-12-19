import { AREA, RF, ROAD } from '../../shared/enums.js';
import { containsPoint, intersectsSegments, turn } from './polygon.js';
import { minhoEdges } from './minho.js';

const giraldoNames = new Set(['Praça de Giraldo', 'Praça do Giraldo']);

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1];
    if ((ay > y) !== (by > y) && x < ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function townPlazas(tile, neighbours = [], names) {
  const areas = [];
  for (const source of [tile, ...neighbours]) {
    if (source.zone !== tile.zone || source.level !== 0) continue;
    const dx = source === tile ? 0 : source.originX - tile.originX;
    const dy = source === tile ? 0 : source.originY - tile.originY;
    if (!Number.isFinite(dx + dy)) continue;
    for (const area of source.areas ?? []) {
      if (area.cls === AREA.PLAZA && area.rings?.[0]?.length >= 6 && (!names || names.has(area.name))) {
        areas.push({ dx, dy, rings: area.rings });
      }
    }
  }
  return (x, y) => areas.some(({ dx, dy, rings }) =>
    inRing(rings[0], x - dx, y - dy) && !rings.slice(1).some(ring => inRing(ring, x - dx, y - dy)));
}

export function facesPlaza(edge, plaza) {
  const { a, ux, uy, len } = edge;
  return len >= 4.4 && [.25, .75].some(t => {
    const x = a[0] + ux * len * t, y = a[1] + uy * len * t;
    return [3, 7, 11].some(distance => plaza(x + uy * distance, y - ux * distance));
  });
}

export function townArcade(edge, plaza, townStreet, ground, building) {
  if (!facesPlaza(edge, plaza)) return false;
  const { len } = edge;
  return !townStreet().partyRanges(edge, ground, building).some(([from, to]) => to - from > len * .24);
}

export function arcadePaths(tile, neighbours = [], giraldoOnly = false) {
  const paths = [];
  for (const source of [tile, ...neighbours]) {
    if (source.zone !== tile.zone || source.level !== 0) continue;
    const dx = source.originX - tile.originX, dy = source.originY - tile.originY;
    if (!Number.isFinite(dx + dy)) continue;
    for (const { name, pts, cls, flags, layer } of source.roads ?? []) {
      const covered = /\barcad(?:a|as|e|es)\b/i.test(name ?? '') ||
        layer < 0 && !(flags & RF.TUNNEL) && (cls === ROAD.FOOTWAY || cls === ROAD.PEDESTRIAN);
      if (giraldoOnly ? name !== 'Arcadas' : !covered) continue;
      for (let i = 2; i < (pts?.length ?? 0); i += 2) {
        const x = pts[i - 2] + dx, y = pts[i - 1] + dy;
        const vx = pts[i] + dx - x, vy = pts[i + 1] + dy - y;
        const length = Math.hypot(vx, vy);
        if (length > .02) paths.push({ x, y, ux: vx / length, uy: vy / length, length,
          minX: x + Math.min(0, vx) - 1.75, maxX: x + Math.max(0, vx) + 1.75,
          minY: y + Math.min(0, vy) - 1.75, maxY: y + Math.max(0, vy) + 1.75 });
      }
    }
  }
  if (!paths.length) return null;
  return {
    covers({ a, ux, uy, len }) {
      return [.25, .75].every(fraction => {
        const x = a[0] + ux * len * fraction, y = a[1] + uy * len * fraction;
        return paths.some(path => {
          if (x < path.minX || x > path.maxX || y < path.minY || y > path.maxY ||
              Math.abs(ux * path.ux + uy * path.uy) < .86) return false;
          const dx = x - path.x, dy = y - path.y;
          const along = Math.max(0, Math.min(path.length, dx * path.ux + dy * path.uy));
          return Math.hypot(dx - along * path.ux, dy - along * path.uy) <= 1.75;
        });
      });
    },
    near(ring) {
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const flat = typeof ring?.[0] === 'number';
      for (let i = 0; i < (ring?.length ?? 0); i += flat ? 2 : 1) {
        const x = flat ? ring[i] : ring[i]?.[0], y = flat ? ring[i + 1] : ring[i]?.[1];
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      return paths.some(path => path.maxX >= minX && path.minX <= maxX && path.maxY >= minY && path.minY <= maxY);
    },
  };
}

export function giraldoSites(tile, neighbours = []) {
  return { plaza: townPlazas(tile, neighbours, giraldoNames), covered: arcadePaths(tile, neighbours, true)?.covers };
}

export function galleryBack(edge, edges, ring, holes, depth, insets = [.18, .5, .95, 1.4]) {
  const { a, b, ux, uy, len } = edge;
  for (const inset of insets) {
    if (len - 2 * inset < 2.5) break;
    const back = [[a[0] + ux * inset - uy * depth, a[1] + uy * inset + ux * depth],
      [b[0] - ux * inset - uy * depth, b[1] - uy * inset + ux * depth]];
    if (!back.every(point => containsPoint(ring, ...point))) continue;
    // Omit the endpoints shared by the frontage and its neighbouring walls.
    const justInside = [a, b].map(([x, y], i) => [x + (back[i][0] - x) * .001, y + (back[i][1] - y) * .001]);
    const cut = [[justInside[0], back[0]], back, [back[1], justInside[1]]];
    if (edges.some(other => other !== edge && cut.some(([p, q]) => intersectsSegments(p, q, other.a, other.b)))) continue;
    const gallery = [a, b, back[1], back[0]];
    if (holes.some(hole => containsPoint(gallery, ...hole[0]) || hole.some((p, i) =>
      gallery.some((q, j) => intersectsSegments(p, hole[(i + 1) % hole.length], q, gallery[(j + 1) % gallery.length]))))) continue;
    return back;
  }
}

export function galleryGrade({ a, ux, uy, len }, depth, bays, ground, sampleGround) {
  let grade = -Infinity;
  for (let i = 0; i <= 2 * bays; i++) {
    const along = i * len / (2 * bays);
    for (const offset of [-.14, depth * .5, depth - .16]) {
      const h = sampleGround?.(a[0] + ux * along - uy * offset, a[1] + uy * along + ux * offset);
      grade = Math.max(grade, Number.isFinite(h) ? h : ground);
    }
  }
  return grade;
}

export function giraldoGallery(ring, holes, sites, street, building, ground, storey, eave, sampleGround) {
  if (building.levels < 2 || storey < 2.45) return;
  const edges = minhoEdges(ring);
  const candidates = edges.filter(edge => sites.covered?.(edge) && facesPlaza(edge, sites.plaza))
    .sort((a, b) => b.len - a.len);
  for (const edge of candidates) {
    if (!townArcade(edge, sites.plaza, street, ground, building)) continue;
    const { len } = edge;
    const bays = Math.max(1, Math.round(len / 3.15)), span = len / bays;
    const pier = Math.min(.60, span * .22);
    for (const depth of [3.1, 2.8, 2.5]) {
      const back = galleryBack(edge, edges, ring, holes, depth);
      if (!back) continue;
      const grade = galleryGrade(edge, depth, bays, ground, sampleGround);
      const ceiling = Math.min(eave - 1.55, Math.max(ground + storey, grade + 2.92));
      const rise = Math.min(1.05, (span - pier) * .39, ceiling - grade - 2.31);
      if (rise < .35) continue;
      return { ...edge, back, depth, ceiling, bays, span, pier, rise, spring: ceiling - .24 - rise, reveal: .32 };
    }
  }
}

export function chimneySite(ring, holes, { points, indices }) {
  // Triangle interiors provide valid candidates in wings and around courts.
  const candidates = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = points[indices[i]], b = points[indices[i + 1]], c = points[indices[i + 2]];
    const area = turn(a, b, c);
    if (area > 1.45) candidates.push({ area, x: (a[0] + b[0] + c[0]) / 3, y: (a[1] + b[1] + c[1]) / 3 });
  }
  candidates.sort((a, b) => b.area - a.area);
  const contours = [ring, ...holes];
  return candidates.slice(0, 6).find(({ x, y }) => contours.every(contour => contour.every(([ax, ay], i) => {
    const [bx, by] = contour[(i + 1) % contour.length];
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
    return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 > .76 ** 2;
  })));
}
