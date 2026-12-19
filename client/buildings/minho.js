import { AREA, STYLE } from '../../shared/enums.js';
import { historicCentreAppearance } from './historic-centres.js';
import { turn } from './polygon.js';

export function minhoTownAppearance(building, tile, ring, area) {
  if (building.style === STYLE.MINHO_GRANITE) return historicCentreAppearance(building, tile, ring, area);
}

const squareNames = new Set(['Largo da Oliveira', 'Praça de São Tiago', 'Praça de Santiago']);
const streetNames = new Set(['Rua de Santa Maria', 'Rua Santa Maria', 'Praça de São Tiago', 'Praça de Santiago']);

function inRing(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ay = ring[j + 1], by = ring[i + 1];
    if ((ay > y) !== (by > y) && x < ring[j] + (ring[i] - ring[j]) * (y - ay) / (by - ay)) inside = !inside;
  }
  return inside;
}

export function sobradoSites(tile, neighbours = []) {
  const squares = [], streets = [];
  for (const source of [tile, ...neighbours]) {
    if (source.zone !== tile.zone || source.level !== 0) continue;
    const dx = source.originX - tile.originX, dy = source.originY - tile.originY;
    if (!Number.isFinite(dx + dy)) continue;
    for (const area of source.areas ?? []) {
      if (area.cls === AREA.PLAZA && squareNames.has(area.name) && area.rings?.[0]?.length >= 6) {
        squares.push({ dx, dy, rings: area.rings });
      }
    }
    for (const road of source.roads ?? []) {
      if (!streetNames.has(road.name)) continue;
      const { pts } = road;
      for (let i = 2; i < pts.length; i += 2) {
        streets.push([dx + pts[i - 2], dy + pts[i - 1], dx + pts[i], dy + pts[i + 1]]);
      }
    }
  }
  return (x, y, nx, ny) => {
    if ([1.5, 3.5, 6].some(distance => squares.some(({ dx, dy, rings }) => {
      const px = x + nx * distance - dx, py = y + ny * distance - dy;
      return inRing(rings[0], px, py) && !rings.slice(1).some(ring => inRing(ring, px, py));
    }))) return true;
    return streets.some(([ax, ay, bx, by]) => {
      const ux = bx - ax, uy = by - ay, lengthSq = ux * ux + uy * uy;
      if (lengthSq < .01) return false;
      const t = Math.max(0, Math.min(1, ((x - ax) * ux + (y - ay) * uy) / lengthSq));
      const dx = ax + t * ux - x, dy = ay + t * uy - y;
      const distance = Math.hypot(dx, dy);
      return distance <= 6.2 && nx * dx + ny * dy > Math.max(1, .63 * distance);
    });
  };
}

export function minhoEdges(ring) {
  return ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return { a, b, len, ux: (b[0] - a[0]) / len, uy: (b[1] - a[1]) / len };
  });
}

export function sobradoFrontage(edges, sites, street, building, ground, storey) {
  if (building.levels < 2 || storey < 2.45) return;
  const candidates = edges.filter(({ a, len, ux, uy }) => len >= 4.1 && len <= 17 &&
    [.25, .75].every(t => sites(a[0] + ux * len * t, a[1] + uy * len * t, uy, -ux)));
  for (const edge of candidates.sort((a, b) => b.len - a.len)) {
    const { a, b, ux, uy, len } = edge;
    if (street.partyRanges(edge, ground, building, 1.1).some(([from, to]) => to - from > .35)) continue;
    const depth = Math.min(.95, len * .17);
    const back = [[a[0] + ux * .38 - uy * depth, a[1] + uy * .38 + ux * depth],
      [b[0] - ux * .38 - uy * depth, b[1] - uy * .38 + ux * depth]];
    const flat = edges.flatMap(({ a }) => a);
    if (!back.every(([x, y]) => inRing(flat, x, y))) continue;
    // A notch or courtyard must not cross the recess or its two returns.
    const bounds = [a, b, back[1], back[0]];
    if (edges.some(other => other !== edge && bounds.some((p, k) => {
      const q = bounds[(k + 1) % bounds.length];
      return turn(p, q, other.a) * turn(p, q, other.b) < -1e-8 &&
        turn(other.a, other.b, p) * turn(other.a, other.b, q) < -1e-8;
    }))) continue;
    return { ...edge, back, depth, ceiling: ground + storey };
  }
}

export function onSobradoEdge(front, a, b) {
  return [a, b].every(p => {
    const dx = p[0] - front.a[0], dy = p[1] - front.a[1];
    const along = dx * front.ux + dy * front.uy;
    return Math.abs(dx * front.uy - dy * front.ux) < .002 && along >= -.002 && along <= front.len + .002;
  });
}
