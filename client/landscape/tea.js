import { LC, ZONE } from '../../shared/enums.js';
import { visitContours } from './fields.js';

// Bounds of the mapped plantations in PT zone metres. Each row lists the
// crop-tagged OSM areas in that extent, including small independent parcels.
const estates = [
  [-437, 28696, -15, 29838, [175015442, 228056654, 228056656, 228061051, 228061061, 281003195, 488757216]],
  [-2245, 29502, -2051, 29652, [228066817]],
  [-1951, 28891, -1811, 29218, [229199886]],
  [-2547, 30090, -2453, 30209, [238055763]],
];
const teaIds = new Set(estates.flatMap(estate => estate[4]));
// The Gorreana landmark (W248) builds its own surveyed hedges in these three
// parcels, so generic hedges there would double them.
export const LANDMARK_TEA_FIELDS = new Set([175015442, 228056654, 228056656]);
const isTeaField = field => field && (teaIds.has(field.id) ||
  /\b(?:tea(?:[_ ]plants?)?|camellia sinensis|plantacao de cha)\b/.test(field.hint));

export const TEA = Object.freeze({ rise: 1.12, northGrade: -0.055, northAnchor: 29500,
  maxLength: 9, width: 1.35, height: 1.02, limit: 1250 });

function overlapsEstate({ originX, originY, size }, [west, south, east, north], margin) {
  return originX < east + margin && originX + size > west - margin &&
    originY < north + margin && originY + size > south - margin;
}

export function intersectsTeaEstate(tile, margin = 0) {
  return tile.zone === ZONE.AZORES_E && estates.some(estate => overlapsEstate(tile, estate, margin));
}

export function teaCoverage(tile, fields) {
  if (tile.zone !== ZONE.AZORES_E) return undefined;
  const { originX, originY } = tile;
  const exact = fields.some(isTeaField);
  const boxes = estates.filter(estate => overlapsEstate(tile, estate, 0));
  if (!exact && !boxes.length) return undefined;
  return (x, y, lc, field) => {
    if (lc !== LC.ORCHARD && lc !== LC.FARMLAND && lc !== LC.GRASS) return false;
    if (field) return !LANDMARK_TEA_FIELDS.has(field.id) && isTeaField(field);
    if (exact) return false;
    const east = originX + x, north = originY + y;
    return boxes.some(([w, s, e, n]) => east >= w && east < e && north >= s && north < n);
  };
}

// A cell whose centre is in a parcel is entirely inside unless a ring edge
// crosses the cell. Mark a conservative set of cells once per parcel.
export function teaParcelEdges(fields, side, cell) {
  const mask = new Uint8Array(side ** 2);
  for (const { rings } of fields) for (const ring of rings) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const west = Math.max(0, Math.floor((Math.min(ring[i], ring[j]) - 0.001) / cell));
      const east = Math.min(side - 1, Math.floor((Math.max(ring[i], ring[j]) + 0.001) / cell));
      const south = Math.max(0, Math.floor((Math.min(ring[i + 1], ring[j + 1]) - 0.001) / cell));
      const north = Math.min(side - 1, Math.floor((Math.max(ring[i + 1], ring[j + 1]) + 0.001) / cell));
      if (west > east) continue;
      for (let y = south; y <= north; y++) mask.fill(1, y * side + west, y * side + east + 1);
    }
  }
  return mask;
}

// Trace the baked terrain facets. The gentle northward drift keeps rows in
// shallow areas; the DEM controls their direction across the steeper slopes.
export function visitTeaHedges(tile, sample, inside, visit) {
  const nodes = new Map(), edges = [];
  function node(x, y) {
    const key = `${Math.round(x * 1000)},${Math.round(y * 1000)}`;
    if (!nodes.has(key)) nodes.set(key, { x, y, edges: [] });
    return nodes.get(key);
  }
  const margin = TEA.width * 0.53;
  function fits(a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.hypot(dx, dy), count = Math.ceil(length);
    if (!count) return false;
    const ox = -dy / length * margin, oy = dx / length * margin;
    for (let i = 0; i <= count; i++) {
      const x = a.x + dx * i / count, y = a.y + dy * i / count;
      if (!inside(x, y) || !inside(x + ox, y + oy) || !inside(x - ox, y - oy)) return false;
    }
    return true;
  }
  function edge(x, y, u, v) {
    const a = node(x, y), b = node(u, v);
    if (!fits(a, b)) return;
    const section = { a, b, walked: false };
    a.edges.push(section);
    b.edges.push(section);
    edges.push(section);
  }
  visitContours(tile, inside, edge, TEA.rise, {
    northGrade: TEA.northGrade, northAnchor: TEA.northAnchor, minGrade: 0.005, orient: false,
  });
  const bins = Array.from({ length: 64 }, () => []);
  const binWidth = tile.size / 8;
  function emit(a, b) {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 0.16 || !fits(a, b)) return;
    const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    const ha = sample(a.x, a.y), hb = sample(b.x, b.y);
    const i = Math.min(7, Math.floor(x / binWidth)), j = Math.min(7, Math.floor(y / binWidth));
    bins[j * 8 + i].push([x, y, (ha + hb) / 2 - 0.10, Math.atan2(b.y - a.y, b.x - a.x),
      length, TEA.width, TEA.height, (hb - ha) / length]);
  }
  function trace(start, next) {
    let a = start, b = start;
    const bends = [];
    while (next && !next.walked) {
      const c = next.a === b ? next.b : next.a;
      const dx = c.x - a.x, dy = c.y - a.y, length = Math.hypot(dx, dy);
      if (bends.length && (length > TEA.maxLength ||
          bends.some(p => Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) > 0.27 * length) ||
          !fits(a, c))) {
        emit(a, b);
        a = b;
        bends.length = 0;
      }
      next.walked = true;
      bends.push(c);
      b = c;
      next = b.edges.length === 2 ? b.edges.find(section => !section.walked) : undefined;
    }
    emit(a, b);
  }
  // Open contours start at their endpoints. Closed contours have no endpoints.
  for (const point of nodes.values()) {
    if (point.edges.length !== 2) for (const section of point.edges) if (!section.walked) trace(point, section);
  }
  for (const section of edges) if (!section.walked) trace(section.a, section);
  // Sample an overfull tile evenly across the plantation.
  const longest = Math.max(...bins.map(bin => bin.length));
  let emitted = 0;
  for (let i = 0; i < longest && emitted < TEA.limit; i++) {
    for (const bin of bins) {
      if (bin[i] && visit(...bin[i]) && ++emitted === TEA.limit) break;
    }
  }
}
