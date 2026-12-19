import { ARCH, AREA, BF, MAT, PT, RF, ROAD, ROOF } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { roadWidth } from '../ground/styles.js';
import { terrainSampler } from '../ground/terrain.js';
import { cleanRing, containsPoint, EPS, signedArea, turn } from './polygon.js';

const WALL_CLEARANCE = .5;
const MAX_SPAN = 12;
const FUEL_REACH = 8;
const DECK_AREA = 500;
const profiles = {
  fuel: { widths: [.32, .36, .40, .44], colors: [0xd0d2cf, 0xbfc4c4, 0xe0ded6], spacing: 8 },
  carport: { widths: [.10, .12, .14, .15], colors: [0x69716f, 0x7f8280, 0xa2a39b], spacing: 4 },
  timber: { widths: [.14, .17, .20, .22], colors: [0x624b38, 0x795b43, 0x8a6e53], spacing: 4 },
  masonry: { widths: [.30, .34, .38, .42], colors: [0xc2b7a3, 0xd5ccba, 0xa9a08e], spacing: 4 },
  shelter: { widths: [.18, .20, .24, .26], colors: [0x777e7a, 0x9ca39e, 0xbfc2ba], spacing: 6 },
  deck: { widths: [.24, .28, .32, .36], colors: [0x777e7a, 0x9ca39e, 0xbfc2ba] },
};

function bounds(ring, box = {}) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  if (typeof ring[0] === 'number') {
    for (let i = 0; i < ring.length; i += 2) {
      const x = ring[i], y = ring[i + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  } else {
    for (const [x, y] of ring) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    }
  }
  box.minX = minX; box.minY = minY; box.maxX = maxX; box.maxY = maxY;
  return box;
}

function overlaps(a, b, x, y, pad) {
  return a.minX - pad <= b.maxX + x && a.maxX + pad >= b.minX + x &&
    a.minY - pad <= b.maxY + y && a.maxY + pad >= b.minY + y;
}

function nearSegment(x, y, ax, ay, bx, by, pad, pad2) {
  if (x + pad < Math.min(ax, bx) || x - pad > Math.max(ax, bx) ||
      y + pad < Math.min(ay, by) || y - pad > Math.max(ay, by)) return false;
  const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
  const t = length2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2)) : 0;
  const u = x - ax - t * dx, v = y - ay - t * dy;
  return u * u + v * v <= pad2;
}

function nearRing(ring, x, y, distance) {
  const distance2 = distance * distance;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[j], [bx, by] = ring[i];
    if (nearSegment(x, y, ax, ay, bx, by, distance, distance2)) return true;
  }
  return false;
}

function contains(outer, holes, x, y) {
  return containsPoint(outer, x, y) && !holes.some(hole => containsPoint(hole, x, y));
}

function conflicts(outer, holes, x, y, pad) {
  return contains(outer, holes, x, y) || nearRing(outer, x, y, pad) ||
    holes.some(hole => nearRing(hole, x, y, pad));
}

function nearBounds({ minX, minY, maxX, maxY }, x, y, pad) {
  return x + pad >= minX && x - pad <= maxX && y + pad >= minY && y - pad <= maxY;
}

function entersBand(points, axis, min, max) {
  const first = points[axis];
  if (first < min) {
    for (let i = axis + 2; i < points.length; i += 2) if (points[i] >= min) return true;
    return false;
  }
  if (first > max) {
    for (let i = axis + 2; i < points.length; i += 2) if (points[i] <= max) return true;
    return false;
  }
  return true;
}

function clearanceRoad(road) {
  const { cls, flags, pts } = road;
  return !(flags & (RF.TUNNEL | RF.AREA_EDGE)) && pts?.length >= 4 &&
    (cls >= ROAD.MOTORWAY && cls <= ROAD.SERVICE || cls === ROAD.LINK || cls === ROAD.TRACK ||
      cls >= ROAD.RAIL && cls <= ROAD.SUBWAY || cls === ROAD.RUNWAY || cls === ROAD.TAXIWAY);
}

function prepareContext(sources, extent) {
  const walls = [], roads = [], areas = [], fuel = [];
  const box = {};
  for (const { tile, ox, oy, buildings } of sources) {
    const minX = extent.minX - ox, maxX = extent.maxX - ox;
    const minY = extent.minY - oy, maxY = extent.maxY - oy;
    for (const other of buildings) {
      if (other.archetype === ARCH.ROOF_ONLY || other.flags & (BF.UNDERGROUND | BF.OUTLINE_HAS_PARTS) ||
          !other.ring?.length) continue;
      if (typeof other.ring[0] === 'number' &&
          (!entersBand(other.ring, 0, minX - WALL_CLEARANCE, maxX + WALL_CLEARANCE) ||
           !entersBand(other.ring, 1, minY - WALL_CLEARANCE, maxY + WALL_CLEARANCE))) continue;
      const base = other.minHeight > .02 ? other.groundZ + other.minHeight : other.baseZ - .5;
      const top = other.groundZ + other.height;
      if (!(top > base)) continue;
      bounds(other.ring, box);
      if (!overlaps(extent, box, ox, oy, WALL_CLEARANCE)) continue;
      walls.push({ id: other.id, outer: other.ring, inner: other.holes ?? [], box: { ...box }, ox, oy, base, top });
    }
    // PTT1 clips roads and road areas to their tile and assigns fuel points
    // to their owner. Road widths can still reach over the boundary.
    const gap = Number.isFinite(tile.size) ? Math.max(extent.minX - ox - tile.size, ox - extent.maxX,
      extent.minY - oy - tile.size, oy - extent.maxY) : 0;
    const minRoadWidth = (gap - WALL_CLEARANCE) * 2;
    for (const road of tile.roads ?? []) {
      // 35 m is the largest fallback width (an unmeasured runway).
      if (minRoadWidth > 35 && !(road.width >= minRoadWidth)) continue;
      if (!clearanceRoad(road)) continue;
      const pad = roadWidth(road, road.cls >= ROAD.RUNWAY ? 'runway' :
        road.cls >= ROAD.RAIL ? 'rail' : 'road') / 2;
      if (gap > pad + WALL_CLEARANCE) continue;
      const reach = pad + WALL_CLEARANCE;
      if (!entersBand(road.pts, 0, minX - reach, maxX + reach) ||
          !entersBand(road.pts, 1, minY - reach, maxY + reach)) continue;
      bounds(road.pts, box);
      if (overlaps(extent, box, ox, oy, reach)) roads.push({ pts: road.pts, box: { ...box }, ox, oy, pad });
    }
    for (const area of gap <= WALL_CLEARANCE ? tile.areas ?? [] : []) {
      if (area.cls !== AREA.ROAD_AREA || !area.rings?.[0]?.length) continue;
      bounds(area.rings[0], box);
      if (!overlaps(extent, box, ox, oy, WALL_CLEARANCE)) continue;
      const ring = cleanRing(area.rings[0]);
      if (!ring) continue;
      const holes = area.rings.slice(1).map(hole => cleanRing(hole, true)).filter(Boolean);
      areas.push({ ring, holes, box: { ...box }, ox, oy });
    }
    for (const point of gap <= FUEL_REACH ? tile.points ?? [] : []) {
      if (point.kind !== PT.FUEL) continue;
      const x = ox + point.x, y = oy + point.y;
      if (x >= extent.minX - FUEL_REACH && x <= extent.maxX + FUEL_REACH &&
          y >= extent.minY - FUEL_REACH && y <= extent.maxY + FUEL_REACH) fuel.push([x, y]);
    }
  }
  return { walls, roads, areas, fuel };
}

function canopyExtent(buildings) {
  const extent = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const building of buildings) {
    if (building.archetype !== ARCH.ROOF_ONLY || !building.ring?.length) continue;
    const box = bounds(building.ring);
    if (!Number.isFinite(box.minX + box.minY + box.maxX + box.maxY)) continue;
    extent.minX = Math.min(extent.minX, box.minX); extent.maxX = Math.max(extent.maxX, box.maxX);
    extent.minY = Math.min(extent.minY, box.minY); extent.maxY = Math.max(extent.maxY, box.maxY);
  }
  return extent;
}

function supportProfile(building, outer, holes, fuel, clearance, deck, tileRoof) {
  const tags = building.tags;
  const roofMaterial = tags?.['roof:material'] ?? '';
  const wood = building.material === MAT.WOOD || tags?.['building:material'] === 'wood';
  const flat = building.roofShape === ROOF.FLAT;
  if (tags?.amenity === 'fuel' || flat && !tileRoof && fuel.some(([x, y]) => contains(outer, holes, x, y) ||
      clearance >= 3 && nearRing(outer, x, y, FUEL_REACH))) return profiles.fuel;
  if (deck) return tileRoof ? profiles.masonry : profiles.deck;
  if (tags?.building === 'carport' || tags?.['building:part'] === 'carport') {
    return wood ? { ...profiles.carport, colors: profiles.timber.colors } : profiles.carport;
  }
  if (wood || /wood|thatch/i.test(roofMaterial)) return profiles.timber;
  if ([MAT.BRICK, MAT.GRANITE, MAT.LIMESTONE, MAT.STONE].includes(building.material) ||
      (building.appearanceEra?.match(/^(pre-|1755|1880)/) && !/metal|steel|glass/i.test(roofMaterial))) return profiles.masonry;
  if (tileRoof || !flat && !/metal|steel|glass/i.test(roofMaterial) && building.material !== MAT.METAL) {
    return profiles.masonry;
  }
  if (flat && clearance <= 2.8) return profiles.carport;
  return profiles.shelter;
}

function hitsCarriageway({ pts, box, ox, oy, pad }, x, y, radius) {
  const u = x - ox, v = y - oy, distance = pad + radius;
  if (!nearBounds(box, u, v, distance)) return false;
  const distance2 = distance * distance;
  for (let i = 2; i < pts.length; i += 2) {
    if (nearSegment(u, v, pts[i - 2], pts[i - 1], pts[i], pts[i + 1], distance, distance2)) return true;
  }
  return false;
}

function polygonAt({ ring, holes, box, ox, oy }, x, y, pad) {
  const u = x - ox, v = y - oy;
  return nearBounds(box, u, v, pad) && conflicts(ring, holes, u, v, pad);
}

function longestEdge(ring) {
  let ux = 1, uy = 0, longest = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i], [nx, ny] = ring[(i + 1) % ring.length];
    const length = Math.hypot(nx - x, ny - y);
    if (length <= longest) continue;
    ux = (nx - x) / length;
    uy = (ny - y) / length;
    longest = length;
  }
  return [ux, uy];
}

function hasWallParent(building, outer, walls, underside) {
  return (building.flags & BF.PART) && walls.some(wall =>
    wall.top >= underside - WALL_CLEARANCE && outer.every(([x, y]) => polygonAt(wall, x, y, .025)));
}

function edgePosts(contour, inset, spacing, place, cornersOnly = false) {
  for (let i = 0; i < contour.length; i++) {
    const a = contour[i], b = contour[(i + 1) % contour.length], c = contour[(i + contour.length - 1) % contour.length];
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    const nx = -dy / length, ny = dx / length;
    const bend = turn(c, a, b);
    if (bend > EPS) {
      const px = a[0] - c[0], py = a[1] - c[1], previous = Math.hypot(px, py);
      const mx = -py / previous, my = px / previous;
      const scale = inset / (1 + nx * mx + ny * my);
      const x = (mx + nx) * scale, y = (my + ny) * scale;
      // Avoid treating digitisation kinks on long straight runs as corners.
      const realCorner = !cornersOnly || bend > previous * length * .26 || px * dx + py * dy < 0;
      if (realCorner && x * x + y * y <= spacing * spacing / 4) place(a[0] + x, a[1] + y, ...a);
    }
    if (cornersOnly) continue;
    const sections = Math.ceil(length / spacing);
    for (let j = 1; j < sections; j++) {
      const x = a[0] + dx * j / sections, y = a[1] + dy * j / sections;
      place(x + nx * inset, y + ny * inset, x, y);
    }
  }
}

function roofFrame(outer, ux, uy) {
  let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
  for (const [x, y] of outer) {
    const u = x * ux + y * uy, v = y * ux - x * uy;
    u0 = Math.min(u0, u); u1 = Math.max(u1, u);
    v0 = Math.min(v0, v); v1 = Math.max(v1, v);
  }
  return { u0, v0, u1, v1 };
}

function interiorPosts({ u0, v0, u1, v1 }, ux, uy, inset, place) {
  u0 += inset; u1 -= inset; v0 += inset; v1 -= inset;
  const columns = Math.ceil((u1 - u0) / MAX_SPAN), rows = Math.ceil((v1 - v0) / MAX_SPAN);
  for (let i = 1; i < columns; i++) for (let j = 1; j < rows; j++) {
    const a = u0 + (u1 - u0) * i / columns, b = v0 + (v1 - v0) * j / rows;
    place(a * ux - b * uy, a * uy + b * ux);
  }
}

function deckRows(outer, holes, { u0, u1 }, ux, uy, inset, slots, place) {
  // Clip each station to the polygon in its longitudinal frame. Each arm of
  // a comb-shaped platform gets its own medial row, including across tile seams.
  const edges = [];
  for (const ring of [outer, ...holes]) {
    const [x, y] = ring.at(-1);
    let au = x * ux + y * uy, av = y * ux - x * uy;
    for (const [bx, by] of ring) {
      const bu = bx * ux + by * uy, bv = by * ux - bx * uy;
      if (au !== bu) edges.push(Math.min(au, bu), Math.max(au, bu), au < bu ? av : bv, (bv - av) / (bu - au));
      au = bu; av = bv;
    }
  }
  const length = u1 - u0;
  const columns = Math.max(1, Math.ceil(length / MAX_SPAN));
  const step = length / columns;
  const candidates = [];
  const crossings = [];
  for (let i = 0; i < columns; i++) {
    const u = u0 + (i + .5) * step;
    crossings.length = 0;
    for (let j = 0; j < edges.length; j += 4) {
      if (edges[j] <= u && u < edges[j + 1]) crossings.push(edges[j + 2] + edges[j + 3] * (u - edges[j]));
    }
    if (crossings.length > 2) crossings.sort((a, b) => a - b);
    for (let j = 1; j < crossings.length; j += 2) {
      const left = crossings[j - 1], right = crossings[j];
      const a = Math.min(left, right), span = Math.abs(right - left);
      if (span < inset * 2) continue;
      const rows = Math.ceil(span / (MAX_SPAN + EPS));
      for (let k = 0; k < rows; k++) candidates.push(u, a + span * (k + .5) / rows);
    }
  }
  // Thin evenly across the deck when a complex perimeter leaves fewer slots.
  const available = candidates.length / 2;
  const count = Math.min(slots, available);
  for (let i = 0; i < count; i++) {
    const index = Math.floor((i + .5) * available / count) * 2;
    const u = candidates[index], v = candidates[index + 1];
    const x = u * ux - v * uy, y = u * uy + v * ux;
    place(x, y, x, y, true);
  }
}

/** Plan L0 support posts in the owner's local metre frame, using the existing soffit elevation. */
export function canopySupportPlanner(tile, neighbours = [], ownerBuildings = tile.buildings ?? [], ownerSample) {
  const sources = [{ tile, buildings: ownerBuildings, ox: 0, oy: 0, sample: ownerSample }];
  for (const other of neighbours) {
    if (other.zone !== tile.zone || other.level !== tile.level || other.size !== tile.size ||
        Math.abs(other.x - tile.x) > 1 || Math.abs(other.y - tile.y) > 1) continue;
    const ox = other.originX - tile.originX, oy = other.originY - tile.originY;
    if (ox || oy) sources.push({ tile: other, buildings: other.buildings ?? [], ox, oy });
  }
  const size = tile.size;
  const validTerrain = ({ terrain }) => terrain?.n >= 2 && terrain.heights?.length === terrain.n ** 2;
  const ownerTerrain = ownerSample || validTerrain(tile);
  let neighbourTerrain;
  function grade(x, y, fallback) {
    if (x < 0 || y < 0 || x > size || y > size) {
      neighbourTerrain ??= sources.slice(1).filter(source => validTerrain(source.tile));
      for (const source of neighbourTerrain) {
        const u = x - source.ox, v = y - source.oy;
        if (u < 0 || v < 0 || u > size || v > size) continue;
        source.sample ??= terrainSampler(source.tile);
        return source.sample(u, v);
      }
    }
    if (ownerTerrain) {
      sources[0].sample ??= terrainSampler(tile);
      return sources[0].sample(x, y);
    }
    return fallback;
  }

  const ownerExtent = canopyExtent(ownerBuildings);
  const context = prepareContext(sources, ownerExtent);
  return (building, outer, holes, underside) => {
    const extent = bounds(outer);
    const nearby = nearBounds(ownerExtent, extent.minX, extent.minY, 0) &&
      nearBounds(ownerExtent, extent.maxX, extent.maxY, 0) ? context : prepareContext(sources, extent);
    const walls = nearby.walls.filter(wall => wall.base < underside &&
      (building.id === undefined || wall.id !== building.id) && overlaps(extent, wall.box, wall.ox, wall.oy, WALL_CLEARANCE) &&
      (wall.ring ??= cleanRing(wall.outer)));
    for (const wall of walls) wall.holes ??= wall.inner.map(hole => cleanRing(hole, true)).filter(Boolean);
    const roads = nearby.roads.filter(road => overlaps(extent, road.box, road.ox, road.oy, road.pad + WALL_CLEARANCE));
    const areas = nearby.areas.filter(area => overlaps(extent, area.box, area.ox, area.oy, WALL_CLEARANCE));
    const fuel = nearby.fuel.filter(([x, y]) => nearBounds(extent, x, y, FUEL_REACH));
    if (hasWallParent(building, outer, walls, underside)) return [];
    const [ux, uy] = longestEdge(outer);
    const frame = roofFrame(outer, ux, uy);
    const length = frame.u1 - frame.u0, span = frame.v1 - frame.v0;
    const tileRoof = /tile|terracotta|clay/i.test(building.tags?.['roof:material'] ?? '');
    const area = signedArea(outer) + holes.reduce((sum, hole) => sum + signedArea(hole), 0);
    const carport = building.tags?.building === 'carport' || building.tags?.['building:part'] === 'carport';
    const deck = area >= DECK_AREA || !tileRoof && !carport &&
      length >= 24 && span <= 24 && length >= 3 * span;
    const profile = supportProfile(building, outer, holes, fuel, underside - building.groundZ, deck, tileRoof);
    const seed = hash32(building.seed ?? building.id ?? 0, 0x706f7374);
    const width = profile.widths[seed % profile.widths.length], color = profile.colors[(seed >>> 8) % profile.colors.length];
    const radius = width * Math.SQRT1_2, inset = radius + .08;
    const separation = deck ? 2 : 2 * radius + .10;
    const separation2 = separation * separation;
    const posts = [];
    const buckets = deck ? new Map() : null;
    const stride = buckets && Math.ceil((extent.maxX - extent.minX) / separation) + 3;
    let lastRoad, lastWall;
    function onCarriageway(x, y) {
      if (lastRoad && hitsCarriageway(lastRoad, x, y, radius)) return true;
      for (const road of roads) {
        if (road !== lastRoad && hitsCarriageway(road, x, y, radius)) {
          lastRoad = road;
          return true;
        }
      }
      return false;
    }
    function hitsWall(wall, x, y, base, edgeX, edgeY) {
      return wall.top > base && (polygonAt(wall, x, y, radius) || wall.top >= underside - WALL_CLEARANCE &&
        polygonAt(wall, edgeX, edgeY, WALL_CLEARANCE));
    }
    function wallAt(x, y, base, edgeX, edgeY) {
      for (const wall of walls) {
        if (wall !== lastWall && hitsWall(wall, x, y, base, edgeX, edgeY)) {
          lastWall = wall;
          return true;
        }
      }
      return false;
    }
    function place(x, y, edgeX = x, edgeY = y, inside = false) {
      if (!inside && !contains(outer, holes, x, y)) return;
      const base = grade(x, y, building.baseZ ?? building.groundZ);
      if (!Number.isFinite(base) || underside - base < .10 ||
          lastWall && hitsWall(lastWall, x, y, base, edgeX, edgeY) ||
          nearRing(outer, x, y, radius) || holes.some(hole => nearRing(hole, x, y, radius)) ||
          areas.some(area => polygonAt(area, x, y, radius)) || onCarriageway(x, y) ||
          wallAt(x, y, base, edgeX, edgeY)) return;
      let key;
      const tooClose = post => post && (post.x - x) ** 2 + (post.y - y) ** 2 < separation2;
      if (buckets) {
        key = Math.floor((x - extent.minX) / separation) + stride * Math.floor((y - extent.minY) / separation);
        for (let row = key - stride; row <= key + stride; row += stride) {
          if (buckets.get(row - 1)?.some(tooClose) || buckets.get(row)?.some(tooClose) ||
              buckets.get(row + 1)?.some(tooClose)) return;
        }
      } else if (posts.some(tooClose)) return;
      const post = { x, y, base, top: underside, ux, uy, width, color };
      posts.push(post);
      if (buckets) {
        const bucket = buckets.get(key);
        if (bucket) bucket.push(post);
        else buckets.set(key, [post]);
      }
    }
    if (deck) {
      edgePosts(outer, inset, MAX_SPAN, place, true);
      const cap = Math.max(4 + Math.ceil(length / MAX_SPAN), Math.ceil(area / 60), posts.length);
      if (posts.length < cap) deckRows(outer, holes, frame, ux, uy, inset, cap - posts.length, place);
    } else {
      for (const contour of [outer, ...holes]) edgePosts(contour, inset, profile.spacing, place);
      interiorPosts(frame, ux, uy, inset, place);
    }
    return posts;
  };
}
