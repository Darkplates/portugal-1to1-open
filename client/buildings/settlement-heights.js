import { ARCH, BF, LC, PLACE, PT, RF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { rasterRings, rasterStreet, ringBounds } from '../ground/urban-cover.js';
import { urbanCentres } from './urban-centres.js';

const EXCLUDED = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const ORDINARY = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE, ARCH.HOTEL, ARCH.CIVIC]);
const URBAN_STYLES = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.BELEM,
  STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.COIMBRA, STYLE.EVORA_HISTORIC]);
const HISTORIC_STYLES = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST,
  STYLE.BEIRA_GRANITE, STYLE.ALENTEJO_WHITE, STYLE.SINTRA_ROMANTIC]);
const WALL_REACH = 120;
const isSettled = lc => lc === LC.BUILTUP || lc === LC.RESIDENTIAL;

export function placeScale(kind) {
  switch (kind) {
    case PLACE.CITY: return 2;
    case PLACE.TOWN:
    case PLACE.SUBURB:
    case PLACE.NEIGHBOURHOOD:
    case PLACE.QUARTER: return 1;
    case PLACE.VILLAGE:
    case PLACE.HAMLET: return 0;
  }
}

export const settlementReach = rank => rank === 2 ? 400 : 300;

export function nearestSettlement(centres, x, y) {
  let nearest, distance = Infinity;
  for (const centre of centres) {
    const d = (x - centre.x) ** 2 + (y - centre.y) ** 2;
    if (d <= (centre.reach ?? settlementReach(centre.rank)) ** 2 &&
        (d < distance || d === distance && centre.rank > nearest.rank)) {
      nearest = centre;
      distance = d;
    }
  }
  return nearest;
}

export function buildingCentre(building) {
  const { minX, minY, maxX, maxY } = ringBounds([building.ring ?? []]);
  return [(minX + maxX) / 2, (minY + maxY) / 2];
}

function centreEvidence(tile, tiles) {
  const centres = [];
  for (const [zone, e, n, rank] of urbanCentres) {
    if (zone !== tile.zone) continue;
    const x = e - tile.originX, y = n - tile.originY, reach = settlementReach(rank);
    if (x >= -reach && y >= -reach && x <= tile.size + reach && y <= tile.size + reach) {
      centres.push({ x, y, rank, catalogue: true });
    }
  }
  const audited = centres.length;
  for (const other of tiles) {
    for (const point of other.points ?? []) {
      if (point.kind !== PT.PLACE_LABEL) continue;
      const rank = placeScale(point.attr);
      const x = point.x + other.originX - tile.originX, y = point.y + other.originY - tile.originY;
      const reach = settlementReach(rank);
      if (rank === undefined || !(x >= -reach && y >= -reach && x <= tile.size + reach && y <= tile.size + reach)) continue;
      let overridden = false;
      for (let i = 0; i < audited && !overridden; i++) {
        overridden = (centres[i].x - x) ** 2 + (centres[i].y - y) ** 2 <= 1;
      }
      if (!overridden) centres.push({ x, y, rank, kind: point.attr });
    }
  }
  return centres;
}

function nearWall(tile, tiles, x, y) {
  for (const other of tiles) {
    const u = x + tile.originX - other.originX, v = y + tile.originY - other.originY;
    for (const wall of other.roads ?? []) {
      if (wall.cls !== ROAD.CITY_WALL || wall.flags & RF.TUNNEL) continue;
      const pts = wall.pts;
      for (let i = 2; i + 1 < (pts?.length ?? 0); i += 2) {
        const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
        const length2 = dx ** 2 + dy ** 2;
        if (!(length2 > 0) || !Number.isFinite(length2)) continue;
        const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / length2));
        if ((u - ax - t * dx) ** 2 + (v - ay - t * dy) ** 2 <= WALL_REACH ** 2) return true;
      }
    }
  }
  return false;
}

// Match the W166 settled footprint and street measures on a 240 m tile-local window.
export function settlementDensity(tile) {
  const { n, cls } = tile.landcover ?? {};
  const step = tile.size / n;
  if (!Number.isInteger(n) || n < 2 || cls?.length !== n * n || !(step > 0)) return () => undefined;
  const footprint = new Uint8Array(n * n), streets = new Uint8Array(n * n);
  for (const { ring, holes } of tile.buildings ?? []) rasterRings([ring, ...(holes ?? [])], footprint, n, step, 1);
  const bakedStreets = cls.includes(LC.ROAD_SURFACE);
  for (const road of tile.roads ?? []) {
    if (!road.layer && !(road.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) &&
        (road.cls === ROAD.LIVING_STREET || road.cls === ROAD.PEDESTRIAN ||
          !bakedStreets && road.cls >= ROAD.PRIMARY && road.cls <= ROAD.RESIDENTIAL)) {
      rasterStreet(road, streets, n, step);
    }
  }
  const stride = n + 1;
  const [land, covered, lanes] = Array.from({ length: 3 }, () => new Uint32Array(stride ** 2));
  for (let j = 0; j < n; j++) {
    let l = 0, c = 0, s = 0;
    for (let i = 0; i < n; i++) {
      const cell = j * n + i, index = (j + 1) * stride + i + 1;
      if (isSettled(cls[cell])) { l++; c += footprint[cell]; }
      if (streets[cell] || cls[cell] === LC.ROAD_SURFACE) s++;
      land[index] = land[index - stride] + l;
      covered[index] = covered[index - stride] + c;
      lanes[index] = lanes[index - stride] + s;
    }
  }
  const window = Math.floor(120 / step), streetReach = Math.floor(64 / step);
  function sum(table, i, j, radius) {
    const x0 = Math.max(0, i - radius), y0 = Math.max(0, j - radius);
    const x1 = Math.min(n, i + radius + 1), y1 = Math.min(n, j + radius + 1);
    return table[y1 * stride + x1] - table[y0 * stride + x1] - table[y1 * stride + x0] + table[y0 * stride + x0];
  }
  return (x, y) => {
    const i = Math.floor(x / step), j = Math.floor(y / step);
    if (!(i >= 0 && i < n && j >= 0 && j < n)) return;
    const area = (Math.min(n, i + window + 1) - Math.max(0, i - window)) *
      (Math.min(n, j + window + 1) - Math.max(0, j - window));
    const settled = sum(land, i, j, window);
    const coverage = settled ? sum(covered, i, j, window) / settled : 0;
    const streetEvidence = settled >= .25 * area && sum(lanes, i, j, window) >= .06 * area &&
      sum(lanes, i, j, streetReach) > 0;
    return { coverage, streetEvidence };
  };
}

export function settlementHeightContext(tile, neighbours = []) {
  const tiles = [tile, ...neighbours.filter(other => other && other !== tile && other.zone === tile.zone &&
    other.level === 0 && other.size === 512 && other.originX < tile.originX + tile.size + 400 &&
    other.originY < tile.originY + tile.size + 400 && other.originX + other.size > tile.originX - 400 &&
    other.originY + other.size > tile.originY - 400)];
  const centres = centreEvidence(tile, tiles);
  const cities = centres.filter(centre => centre.rank === 2);
  const urban = centres.filter(centre => centre.rank === 1);
  let density;
  return (building, x, y) => {
    if (URBAN_STYLES.has(building.style) || nearestSettlement(cities, x, y)) return Infinity;
    const centre = nearestSettlement(centres, x, y);
    if (centre?.rank === 0 && (centre.catalogue || !nearestSettlement(urban, x, y))) return 2;
    const historic = (building.flags & BF.HISTORIC) || HISTORIC_STYLES.has(building.style);
    const walled = historic && nearWall(tile, tiles, x, y);
    if (!centre && !walled) return Infinity;
    if (centre?.rank === 1 && !centre.catalogue && centre.kind !== PLACE.TOWN && !walled) return Infinity;
    density ??= settlementDensity(tile);
    const local = density(x, y);
    const threshold = centre ? .23 : .45;
    if (local?.streetEvidence && local.coverage >= threshold) return Infinity;
    return walled || centre?.rank === 0 ? 2 : 3;
  };
}

function eligible(building) {
  return (building.flags & BF.HEIGHT_ESTIMATED) && !(building.flags & EXCLUDED) &&
    !building.landmark && !building.userData?.synthetic && !(building.minHeight > .02) &&
    !URBAN_STYLES.has(building.style) && ORDINARY.has(building.archetype) &&
    Number.isInteger(building.levels) && building.levels > 2 && Number.isFinite(building.height);
}

export function capBuildingLevels(building, levels) {
  const roof = building.roofShape === ROOF.FLAT || building.roofShape === ROOF.NONE ? 0 : building.roofHeight ?? 0;
  const wall = building.height - roof;
  if (!(levels < building.levels && Number.isFinite(building.levels) && roof >= 0 && wall > 0 && Number.isFinite(wall))) {
    return building;
  }
  return { ...building, levels, height: roof + wall * levels / building.levels };
}

export function settlementBuildings(tile, neighbours) {
  const buildings = tile.buildings ?? [];
  if ((tile.level ?? 0) > 1 || !buildings.some(eligible)) return buildings;
  const capAt = settlementHeightContext(tile, neighbours);
  let adjusted;
  for (let i = 0; i < buildings.length; i++) {
    const building = buildings[i];
    if (!eligible(building)) continue;
    const [x, y] = buildingCentre(building);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const capped = capBuildingLevels(building, capAt(building, x, y));
    if (capped === building) continue;
    adjusted ??= buildings.slice();
    adjusted[i] = capped;
  }
  return adjusted ?? buildings;
}
