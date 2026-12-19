import { AREA, LC, RF, ROAD, SURF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { roadWidth } from '../ground/styles.js';
import { terrainSampler } from '../ground/terrain.js';
import { contains, ringBounds, waterFootprint } from '../ground/water-footprint.js';
import { HARBOUR_WATER_IDS } from '../ocean/regions.js';
import { BOAT_DIMENSIONS, BOAT_STRIDE } from './fishing-grounds.js';
import { MARINA_BOAT_DIMENSIONS } from './marina-geometry.js';

const CHANNEL = 15;
const CELL = 16;
const MIN_PONTOON = 27;
const INLAND_DATUM = 5; // Ignore the DEM mean of coastal marina polygons.
const LAND_AREAS = new Set([AREA.PIER, AREA.ROAD_AREA, AREA.FOOTWAY_AREA, AREA.PLAZA,
  AREA.PARKING, AREA.BEACH, AREA.SWIMMING_POOL, AREA.INDUSTRIAL_YARD]);
const random = (seed, salt) => hash32(seed, salt) / 0x100000000;
const gridKey = (x, y) => x + y * 65536;

function rectangle(x, y, de, dn, halfLength, halfBeam) {
  const dx = Math.abs(de) * halfLength + Math.abs(dn) * halfBeam;
  const dy = Math.abs(dn) * halfLength + Math.abs(de) * halfBeam;
  return { x, y, de, dn, halfLength, halfBeam, west: x - dx, east: x + dx, south: y - dy, north: y + dy };
}

function overlaps(a, b) {
  return a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;
}

function segmentHits(box, { ax, ay, bx, by, margin = 0 }) {
  const a = (ax - box.x) * box.de + (ay - box.y) * box.dn;
  const b = (bx - box.x) * box.de + (by - box.y) * box.dn;
  const c = (ay - box.y) * box.de - (ax - box.x) * box.dn;
  const d = (by - box.y) * box.de - (bx - box.x) * box.dn;
  const u = box.halfLength + margin, v = box.halfBeam + margin;
  return Math.min(a, b) <= u && Math.max(a, b) >= -u &&
    Math.min(c, d) <= v && Math.max(c, d) >= -v &&
    Math.abs(a * d - b * c) <= u * Math.abs(d - c) + v * Math.abs(b - a);
}

function separated(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const dot = Math.abs(a.de * b.de + a.dn * b.dn);
  const cross = Math.abs(a.de * b.dn - a.dn * b.de);
  return Math.abs(dx * a.de + dy * a.dn) > a.halfLength + dot * b.halfLength + cross * b.halfBeam ||
    Math.abs(dy * a.de - dx * a.dn) > a.halfBeam + dot * b.halfBeam + cross * b.halfLength;
}

const hullsMeet = (a, b) => overlaps(a, b) && !separated(a, b) && !separated(b, a);

function segment(ax, ay, bx, by, margin = 0) {
  return { ax, ay, bx, by, margin, west: Math.min(ax, bx) - margin, east: Math.max(ax, bx) + margin,
    south: Math.min(ay, by) - margin, north: Math.max(ay, by) + margin };
}

function shape(rings, bounds = ringBounds(rings)) {
  if (!bounds) return;
  const edges = [];
  for (const ring of rings) for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    edges.push(segment(ring[j], ring[j + 1], ring[i], ring[i + 1]));
  }
  return { ...bounds, rings, edges };
}

const edgeHits = (box, edge) => overlaps(box, edge) && segmentHits(box, edge);
const within = (box, basin) => contains(basin, box.x, box.y) && !basin.edges.some(edge => edgeHits(box, edge));
const withinTile = (box, size) => box.west > .02 && box.south > .02 && box.east < size - .02 && box.north < size - .02;

function indexBlockers(tile, bounds, fishingBoats) {
  const bins = new Map();
  function cells(box, visit) {
    for (let y = Math.floor(box.south / CELL); y <= Math.floor(box.north / CELL); y++) {
      for (let x = Math.floor(box.west / CELL); x <= Math.floor(box.east / CELL); x++) {
        if (visit(gridKey(x, y))) return true;
      }
    }
    return false;
  }
  function insert(item, collides) {
    if (!overlaps(item, bounds)) return;
    const entry = { item, collides };
    cells(item, key => {
      if (!bins.has(key)) bins.set(key, []);
      bins.get(key).push(entry);
    });
  }
  const centreOnLand = (box, polygon) => contains(polygon, box.x, box.y);
  const hits = (box, skipChannels = false) => cells(box, key =>
    bins.get(key)?.some(({ item, collides }) => (!skipChannels || collides !== channelHits) && collides(box, item)));
  const channelHits = (box, corridor) => hullsMeet(box, corridor);
  function landShape(rings) {
    const extent = ringBounds(rings);
    if (!extent || !overlaps(extent, bounds)) return;
    const polygon = shape(rings, extent);
    for (const edge of polygon.edges) insert(edge, edgeHits);
    insert(polygon, centreOnLand);
  }
  for (const area of tile.areas) if (LAND_AREAS.has(area.cls)) landShape(area.rings);
  for (const building of tile.buildings ?? []) landShape([building.ring, ...(building.holes ?? [])]);
  for (const road of tile.roads ?? []) {
    if (!(road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.LINK ||
      road.cls === ROAD.WALL || road.cls === ROAD.CITY_WALL) || road.flags & (RF.TUNNEL | RF.AREA_EDGE)) continue;
    const { pts } = road;
    const margin = (road.cls >= ROAD.WALL ? Math.max(.6, road.width || 0) : roadWidth(road, 'road')) / 2;
    for (let i = 2; i < (pts?.length ?? 0); i += 2) {
      if (Number.isFinite(pts[i - 2] + pts[i - 1] + pts[i] + pts[i + 1])) {
        insert(segment(pts[i - 2], pts[i - 1], pts[i], pts[i + 1], margin), edgeHits);
      }
    }
  }
  for (let i = 0; i < (fishingBoats?.length ?? 0); i += BOAT_STRIDE) {
    const [x, y, , yaw, scale, type] = fishingBoats.subarray(i, i + BOAT_STRIDE);
    const { length, beam } = BOAT_DIMENSIONS[type];
    insert(rectangle(x, y, -Math.sin(yaw), Math.cos(yaw), length * scale / 2 + .35,
      beam * scale / 2 + .28), hullsMeet);
  }
  return {
    clear(hull, channel) {
      return !hits(hull) && !hits(channel, true);
    },
    accept(hull, channel) {
      insert(hull, hullsMeet);
      insert(channel, channelHits);
    },
  };
}

function centreline(road) {
  if (road.flags & (RF.TUNNEL | RF.AREA_EDGE) || !(road.pts?.length >= 4)) return false;
  const { tags } = road;
  return (road.cls === ROAD.FOOTWAY || road.cls === ROAD.PATH) && road.surface === SURF.WOOD ||
    tags?.man_made === 'pier' || tags?.man_made === 'pontoon' || road.pontoon === true ||
    tags?.['seamark:type'] === 'berth';
}

function onTileEdge(edge, size) {
  return edge.ax === edge.bx && (edge.ax === 0 || edge.ax === size) ||
    edge.ay === edge.by && (edge.ay === 0 || edge.ay === size);
}

function pontoons(tile, bounds) {
  const lines = [];
  for (const road of tile.roads ?? []) {
    if (!centreline(road)) continue;
    const { pts, id } = road, segments = [];
    let length = 0;
    for (let i = 2; i < pts.length; i += 2) {
      const edge = segment(pts[i - 2], pts[i - 1], pts[i], pts[i + 1]);
      const span = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
      if (!(span > 0) || !Number.isFinite(span)) continue;
      segments.push({ ...edge, span });
      length += span;
    }
    const halfWidth = roadWidth(road, 'road') / 2;
    if (length >= MIN_PONTOON && halfWidth <= 3 && segments.some(edge => overlaps(edge, bounds))) {
      lines.push({ id, segments, length, halfWidth, sides: [1, -1] });
    }
  }
  // Polygon quays and pontoons expose their real outer long sides. Try both
  // normals against the water and obstacle masks, which rejects the deck side.
  for (const area of tile.areas) {
    if (area.cls !== AREA.PIER || !area.rings?.[0]) continue;
    const outer = area.rings[0];
    for (let i = 0, j = outer.length - 2; i < outer.length; j = i, i += 2) {
      const edge = segment(outer[j], outer[j + 1], outer[i], outer[i + 1]);
      const span = Math.hypot(edge.bx - edge.ax, edge.by - edge.ay);
      if (!(span >= MIN_PONTOON / 2) || !overlaps(edge, bounds) || onTileEdge(edge, tile.size)) continue;
      lines.push({ id: area.id, segments: [{ ...edge, span }], length: span, halfWidth: 0, sides: [1, -1] });
    }
  }
  return lines.sort((a, b) => b.length - a.length || a.id - b.id ||
    a.segments[0].ax - b.segments[0].ax || a.segments[0].ay - b.segments[0].ay);
}

function waterSupport(tile, heightAt, datum = 0) {
  const { n, cls } = tile.landcover ?? {};
  if (!n || !cls) return () => false;
  const cell = tile.size / n, scale = 1 / cell;
  const { n: terrainN, heights } = tile.terrain ?? {};
  const aligned = heights && terrainN === n + 1;
  const samples = aligned ? new Uint8Array(n * n) : undefined;
  const ceiling = datum + .85;
  if (!aligned) heightAt ??= terrainSampler(tile);
  return box => {
    const projection = (Math.abs(box.de) + Math.abs(box.dn)) * cell / 2;
    for (let row = Math.floor(box.south * scale); row <= Math.floor(box.north * scale); row++) {
      for (let column = Math.floor(box.west * scale); column <= Math.floor(box.east * scale); column++) {
        const index = row * n + column, cover = cls[index];
        let wet = cover === LC.SEA || cover === LC.WATER;
        if (wet && samples) {
          let state = samples[index];
          if (!state) {
            const i = row * terrainN + column;
            state = Math.max(heights[i], heights[i + 1], heights[i + terrainN], heights[i + terrainN + 1]) <= ceiling ? 1 : 2;
            samples[index] = state;
          }
          wet = state === 1;
        }
        if (wet) continue;
        const x = (column + .5) * cell - box.x, y = (row + .5) * cell - box.y;
        if (Math.abs(x * box.de + y * box.dn) <= box.halfLength + projection &&
            Math.abs(y * box.de - x * box.dn) <= box.halfBeam + projection) return false;
      }
    }
    return !heightAt || lowEnvelope(box, heightAt, ceiling);
  };
}

function lowEnvelope(box, heightAt, ceiling) {
  const steps = Math.ceil(box.halfLength);
  for (let i = -steps; i <= steps; i++) {
    const along = i * box.halfLength / steps;
    const x = box.x + box.de * along, y = box.y + box.dn * along;
    for (let side = -1; side <= 1; side++) {
      const across = side * box.halfBeam;
      if (!(heightAt(x - box.dn * across, y + box.de * across) <= ceiling)) return false;
    }
  }
  return true;
}

function candidate(x, y, de, dn, offset, type, seed) {
  const dim = MARINA_BOAT_DIMENSIONS[type];
  const length = dim.min + (dim.max - dim.min) * random(seed, 3);
  const beam = dim.beam * (.82 + .25 * random(seed, 4));
  const halfLength = length / 2 + .24, halfBeam = beam / 2 + .28;
  offset += halfLength + .48;
  const hull = rectangle(x + de * offset, y + dn * offset, de, dn, halfLength, halfBeam);
  const ahead = offset + halfLength + CHANNEL / 2;
  const channel = rectangle(x + de * ahead, y + dn * ahead, de, dn, CHANNEL / 2, .65);
  return { hull, channel, length, beam, type, seed };
}

/** Place only fully supported hulls with a reserved aisle ahead of the bow.
 * The optional summary receives eligible slots and selected boats per basin. */
export function planMarinaBoats(tile, heightAt, fishingBoats, summary) {
  if (tile.level !== 0 || tile.sea) return;
  const basins = (tile.areas ?? []).filter(a => a.cls === AREA.MARINA ||
    a.cls === AREA.WATER && HARBOUR_WATER_IDS.has(a.id));
  if (!basins.length) return;
  const waters = basins.flatMap(area => {
    const polygon = shape(area.rings);
    const marina = area.cls === AREA.MARINA;
    return polygon ? [{ ...polygon, id: area.id, priority: Number(marina), inland: marina && area.z >= INLAND_DATUM }] : [];
  }).sort((a, b) => b.priority - a.priority || a.id - b.id);
  if (!waters.length) return;
  const bounds = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
  for (const basin of waters) {
    bounds.west = Math.min(bounds.west, basin.west);
    bounds.east = Math.max(bounds.east, basin.east);
    bounds.south = Math.min(bounds.south, basin.south);
    bounds.north = Math.max(bounds.north, basin.north);
  }
  const lines = pontoons(tile, bounds);
  if (!lines.length) return;
  const water = waterSupport(tile, heightAt);
  let inlandWater, supportByLevel;
  const groups = new Map();
  let blockers;
  for (const line of lines) {
    const count = Math.max(Math.ceil(line.length / 5), Math.floor(line.length / 4.25));
    const pitch = line.length / count;
    let start = 0, station = 0;
    for (const edge of line.segments) {
      const end = start + edge.span;
      const ux = (edge.bx - edge.ax) / edge.span, uy = (edge.by - edge.ay) / edge.span;
      for (; station < count && (station + .5) * pitch < end; station++) {
        const along = (station + .5) * pitch - start;
        const x = edge.ax + along * ux, y = edge.ay + along * uy;
        for (const side of line.sides) {
          const de = -uy * side, dn = ux * side;
          const seed = hash32(tile.zone, tile.x, tile.y, line.id, Math.round(x * 10), Math.round(y * 10), side) & 0x00ffffff;
          const mix = random(seed, 1), type = mix < .64 ? 0 : mix < .91 ? 1 : 2;
          for (const kind of type === 2 ? [2] : [type, 2]) {
            const berth = candidate(x, y, de, dn, line.halfWidth, kind, seed);
            const { hull, channel } = berth;
            if (!withinTile(hull, tile.size) || !withinTile(channel, tile.size)) continue;
            const basin = waters.find(w => within(hull, w) && within(channel, w));
            if (!basin) continue;
            blockers ??= indexBlockers(tile, bounds, fishingBoats);
            if (!blockers.clear(hull, channel)) continue;
            let support = water, datum = 0;
            if (basin.inland) {
              inlandWater ??= waterFootprint(tile)?.level;
              datum = inlandWater?.(hull.x, hull.y);
              if (!Number.isFinite(datum) || datum < INLAND_DATUM) continue;
              supportByLevel ??= new Map();
              if (!supportByLevel.has(datum)) supportByLevel.set(datum, waterSupport(tile, heightAt, datum));
              support = supportByLevel.get(datum);
            }
            if (!support(hull) || !support(channel)) continue;
            blockers.accept(hull, channel);
            if (!groups.has(basin.id)) groups.set(basin.id, []);
            berth.datum = datum;
            berth.rank = hash32(seed, 7);
            groups.get(basin.id).push(berth);
            break;
          }
        }
      }
      start = end;
    }
  }
  const result = [];
  for (const [id, berths] of groups) {
    const target = .78 + .06 * random(hash32(tile.zone, id), 17);
    const count = Math.round(berths.length * target);
    berths.sort((a, b) => a.rank - b.rank);
    summary?.push({ id, eligible: berths.length, occupied: count });
    for (let i = 0; i < count; i++) {
      const { hull, type, length, beam, seed, datum } = berths[i];
      result.push(hull.x, hull.y, datum, Math.atan2(-hull.de, hull.dn), length, beam, type, seed);
    }
  }
  if (result.length) return new Float32Array(result);
}
