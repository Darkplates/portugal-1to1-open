import { ARCH, AREA, BF, LC, MAT, PT, RF, ROAD } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { contains, tileEdge } from './fields.js';
import { graniteClearance } from './monsanto.js';

const RURAL = new Set([ARCH.RURAL_HOUSE, ARCH.DETACHED_HOUSE, ARCH.AGRICULTURAL, ARCH.GENERIC]);
const VILLAGE = new Set([...RURAL, ARCH.TERRACED_HOUSE, ARCH.HISTORIC_TOWNHOUSE]);
const SKIP_BUILDING = BF.LANDMARK | BF.PART | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const FARM_OPEN = new Set([LC.GRASS, LC.FARMLAND, LC.DEFAULT]);

// Footprint centroid and area, using tile-local coordinates.
function buildingSite({ ring }) {
  if (!ring || ring.length < 6 || ring.length % 2) return undefined;
  let twiceArea = 0, e = 0, n = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[j] * ring[i + 1] - ring[i] * ring[j + 1];
    twiceArea += a;
    e += (ring[j] + ring[i]) * a;
    n += (ring[j + 1] + ring[i + 1]) * a;
  }
  if (!(Math.abs(twiceArea) >= 2 && Number.isFinite(twiceArea))) return undefined;
  return { x: e / (3 * twiceArea), y: n / (3 * twiceArea), area: Math.abs(twiceArea) / 2 };
}

function vineyardAt(tile, parcels, x, y) {
  if (parcels.some(rings => contains(rings, x, y))) return true;
  const { landcover, size } = tile;
  if (parcels.length || !landcover || !(x >= 0 && x < size && y >= 0 && y < size)) return false;
  const { n, cls } = landcover;
  return cls[Math.floor(y * n / size) * n + Math.floor(x * n / size)] === LC.VINEYARD;
}

/** Match estate buildings to a vineyard parcel, retaining the existing name-based rule. */
export function quintaSites(tile) {
  const parcels = (tile.areas ?? []).filter(area => area.cls === AREA.VINEYARD && area.rings?.[0]?.length >= 6)
    .map(area => area.rings);
  const sites = [];
  for (const building of tile.buildings ?? []) {
    if (!RURAL.has(building.archetype) || building.flags & SKIP_BUILDING) continue;
    const name = typeof building.name === 'string' ? building.name.trim() : '';
    const named = /^quinta\b/i.test(name);
    const site = buildingSite(building);
    const estate = site && site.area >= 100 && vineyardAt(tile, parcels, site.x, site.y) &&
      [-1, 1].every(sign => vineyardAt(tile, parcels, site.x + 3 * sign, site.y) &&
        vineyardAt(tile, parcels, site.x, site.y + 3 * sign));
    if (named || estate) sites.push({ building, ...site, parcels });
  }
  return sites;
}

export function canWhitewash(building) {
  return RURAL.has(building.archetype) && !(building.flags & SKIP_BUILDING) &&
    building.facadeColor === -1 && (building.material === MAT.AUTO || building.material === MAT.PLASTER);
}

function nearTree(points, x, y, radius) {
  return points.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < radius ** 2);
}

// Infer a working yard from the wall of an agricultural building or a named
// monte. A house, a wheat patch or an isolated grass clearing alone cannot
// establish a farmyard. A nearby cereal cluster pays for the instance.
export function threshingCourt(tile, crops, stride, wheat, open, sample, occupied) {
  if (!crops.length || !tile.buildings?.length || tile.buildings.length > 32) return;
  const trees = (tile.points ?? []).filter(p => p.kind === PT.TREE);
  let clear;
  for (const b of tile.buildings) {
    if (b.flags & SKIP_BUILDING || !(b.archetype === ARCH.AGRICULTURAL ||
        RURAL.has(b.archetype) && /^(monte|herdade|quinta)\b/i.test(b.name ?? ''))) continue;
    const site = buildingSite(b);
    if (!site || site.area < 60) continue;
    let slot = -1, nearest = 125 ** 2;
    for (let i = 0; i < crops.length; i += stride) {
      if (crops[i + 7] !== wheat) continue;
      const d = (crops[i] - site.x) ** 2 + (crops[i + 2] + site.y) ** 2;
      if (d < nearest) { nearest = d; slot = i; }
    }
    if (slot < 0) continue;
    const ring = b.ring;
    for (let j = 0, k = ring.length - 2; j < ring.length; k = j, j += 2) {
      const dx = ring[j] - ring[k], dy = ring[j + 1] - ring[k + 1], length = Math.hypot(dx, dy);
      if (length < 6) continue;
      const c = dx / length, s = dy / length;
      const mx = ring[k] + dx / 2, my = ring[k + 1] + dy / 2;
      const sign = (mx - site.x) * -s + (my - site.y) * c < 0 ? -1 : 1;
      for (const distance of [9, 12, 15]) {
        const x = mx - s * sign * distance, y = my + c * sign * distance;
        if (x < 15 || y < 15 || x > tile.size - 15 || y > tile.size - 15 ||
            !open(x, y) || nearTree(trees, x, y, 15)) continue;
        let lo = Infinity, hi = -Infinity;
        for (let u = -5; u <= 5; u++) for (let v = -4; v <= 4; v++) {
          const px = x + u * c - v * s, py = y + u * s + v * c;
          if (!open(px, py)) { hi = Infinity; break; }
          const h = sample(px, py);
          lo = Math.min(lo, h);
          hi = Math.max(hi, h);
        }
        if (!(hi - lo < 0.39)) continue;
        clear ??= graniteClearance(tile, 3);
        if (clear(x, y, 5.9) && !occupied(x, y)) {
          return { i: slot, x, y, h: hi + 0.15, yaw: Math.atan2(dy, dx) };
        }
      }
    }
  }
}

/** One eira with 2–6 stores on a suitable parcel edge within reach of village houses. */
export function visitGranaryCourt(tile, fields, sample, slopeAt, landcoverAt, visit) {
  const homes = (tile.buildings ?? []).filter(b => VILLAGE.has(b.archetype) && !(b.flags & SKIP_BUILDING))
    .map(buildingSite).filter(site => site && site.area >= 24);
  if (homes.length < 3) return;
  const trees = (tile.points ?? []).filter(p => p.kind === PT.TREE);
  const landmarkGranaries = (tile.buildings ?? []).filter(b => /espigueir/i.test(b.landmark || b.name || ''))
    .map(buildingSite).filter(Boolean);
  const clear = graniteClearance(tile, 4);
  let best;
  for (const field of fields) {
    if (field.lc !== LC.GRASS && field.lc !== LC.FARMLAND || field.areaSize < 155) continue;
    const named = /\beira\b|espigueir/.test(field.hint);
    const ring = field.rings[0];
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const x = ring[j], y = ring[j + 1], u = ring[i], v = ring[i + 1];
      const length = Math.hypot(u - x, v - y);
      if (length < 12 || tileEdge(x, y, u, v, tile.size)) continue;
      const dx = (u - x) / length, dy = (v - y) / length;
      const seed = hash32(field.id, Math.round(tile.originX + x), Math.round(tile.originY + y));
      for (let d = 8; d <= length - 4; d += 18) {
        const px = x + d * dx - 10 * dy, py = y + d * dy + 10 * dx;
        if (!FARM_OPEN.has(landcoverAt(px, py)) || !contains(field.rings, px, py) || slopeAt(px, py) > 0.125) continue;
        let nearest = Infinity, nearby = 0;
        for (const home of homes) {
          const distance2 = (home.x - px) ** 2 + (home.y - py) ** 2;
          nearest = Math.min(nearest, distance2);
          if (distance2 < 78 ** 2) nearby++;
        }
        if (nearest < 17 ** 2 || nearest > 61 ** 2 || nearby < 3 || nearby > 50 ||
            nearTree(landmarkGranaries, px, py, 95)) continue;
        const score = Math.abs(Math.sqrt(nearest) - 30) + hash32(seed, d) % 18 - (named ? 36 : 0);
        if (score >= (best?.score ?? Infinity) || !clear(px, py, 5.85) || nearTree(trees, px, py, 8)) continue;
        const heights = [];
        for (const a of [-4, 0, 4]) for (const b of [-3.35, 0, 3.35]) {
          const e = px + a * dx - b * dy, n = py + a * dy + b * dx;
          if (contains(field.rings, e, n) && FARM_OPEN.has(landcoverAt(e, n))) heights.push(sample(e, n));
        }
        const lo = Math.min(...heights), hi = Math.max(...heights);
        if (heights.length !== 9 || hi - lo > 0.62) continue;
        const stores = [], count = 2 + hash32(seed, d, 723) % 5;
        const angle = Math.atan2(dy, dx);
        for (let k = 0; k < 6 && stores.length < count; k++) {
          const side = k % 2 ? 1 : -1;
          const a = (Math.floor(k / 2) - 1) * 2.45, b = 6.05 * side;
          const gx = px + a * dx - b * dy, gy = py + a * dy + b * dx;
          if (!contains(field.rings, gx, gy) || !FARM_OPEN.has(landcoverAt(gx, gy)) ||
              !clear(gx, gy, 2.25) || nearTree(trees, gx, gy, 4) || slopeAt(gx, gy) > 0.19) continue;
          const h = Math.min(sample(gx, gy), sample(gx - dx, gy - dy), sample(gx + dx, gy + dy));
          const sizeVariation = 0.91 + 0.17 * (hash32(seed, d, k) % 100 / 100);
          stores.push([gx, gy, h - 0.035, angle + side * Math.PI / 2, sizeVariation]);
        }
        if (stores.length >= 2) best = { x: px, y: py, h: hi + 0.035, angle, stores, score };
      }
    }
  }
  if (best) visit(best);
}

function accessCandidates(tile, sites) {
  const candidates = [];
  for (const road of tile.roads ?? []) {
    if (road.cls !== ROAD.SERVICE && road.cls !== ROAD.TRACK ||
        road.flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE) || road.layer || !road.pts?.length) continue;
    let length = 0, distance = Infinity, at = 0, estate;
    const legs = [];
    for (let i = 2; i < road.pts.length; i += 2) {
      const x = road.pts[i - 2], y = road.pts[i - 1], dx = road.pts[i] - x, dy = road.pts[i + 1] - y;
      const span = Math.hypot(dx, dy);
      if (!(span > 0)) continue;
      for (const site of sites) {
        const t = Math.max(0, Math.min(1, ((site.x - x) * dx + (site.y - y) * dy) / (span * span)));
        const d2 = (site.x - x - t * dx) ** 2 + (site.y - y - t * dy) ** 2;
        if (d2 < distance) {
          distance = d2;
          at = length + span * t;
          estate = site;
        }
      }
      legs.push({ x, y, dx: dx / span, dy: dy / span, start: length, end: length + span });
      length += span;
    }
    if (estate && distance <= 28 ** 2 && length >= 25) candidates.push({ road, legs, distance, at, length, estate });
  }
  return candidates.sort((a, b) => a.distance - b.distance || a.road.id - b.road.id);
}

/** Plant paired trees on an estate's mapped access, provided both verges fit. */
export function visitQuintaAllee(tile, sites, sample, slopeAt, available, visit) {
  if (!sites.length) return;
  const roads = accessCandidates(tile, sites);
  if (!roads.length) return;
  const clear = graniteClearance(tile, 3);
  const trees = (tile.points ?? []).filter(p => p.kind === PT.TREE);
  const planted = [];
  const used = new Set();
  for (const { road, legs, at, length, estate } of roads) {
    if (planted.length >= 24 || used.has(estate.building)) continue;
    const stations = [];
    const offset = Math.max(1.5, (road.width || 3) / 2) + 2.3;
    if (offset > 6) continue;
    let legIndex = 0;
    for (let d = 5; d <= length - 5; d += 8.5) {
      while (legs[legIndex].end < d) legIndex++;
      if (Math.abs(d - at) > 79 || Math.abs(d - at) < 8) continue;
      const { x, y, dx, dy, start } = legs[legIndex];
      const e = x + (d - start) * dx, n = y + (d - start) * dy;
      const pair = [-1, 1].map(side => ({ x: e - side * offset * dy, y: n + side * offset * dx }));
      if (!pair.every(p => available(p.x, p.y) && clear(p.x, p.y, 0.88) && slopeAt(p.x, p.y) < 0.44 &&
          vineyardAt(tile, estate.parcels, p.x, p.y) && !nearTree(trees, p.x, p.y, 4.5) &&
          !nearTree(planted, p.x, p.y, 4.5) && !nearTree(stations, p.x, p.y, 4.5))) continue;
      stations.push(...pair);
      if (stations.length >= Math.min(12, 24 - planted.length)) break;
    }
    if (stations.length < 4) continue;
    used.add(estate.building);
    planted.push(...stations);
    for (const { x, y } of stations) {
      const seed = hash32(road.id, Math.round(tile.originX + x), Math.round(tile.originY + y));
      visit(x, y, sample(x, y), 1.65 + 0.38 * (seed % 29) / 28, 7.5 + 2.4 * (seed % 37) / 36);
    }
  }
}
