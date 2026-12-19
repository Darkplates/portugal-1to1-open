import { join } from 'node:path';
import { capBuildingLevels, nearestSettlement } from '../../client/buildings/settlement-heights.js';
import { auxiliaryHeightLimit } from '../../client/buildings/settlement-vernacular.js';
import { urbanCentres } from '../../client/buildings/urban-centres.js';
import { ARCH, BF, RF, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { SpatialIndex } from './geometry.js';
import { readRecords } from './inputs.js';

const EXCLUDED = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND;
const ORDINARY = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE, ARCH.HOTEL, ARCH.CIVIC]);
const URBAN = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.LISBOA_AVENIDAS, STYLE.LISBOA_MODERN, STYLE.BELEM,
  STYLE.PORTO_HISTORIC, STYLE.PORTO_MODERN, STYLE.COIMBRA, STYLE.EVORA_HISTORIC, STYLE.SUBURBAN_GENERIC]);
const HISTORIC = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST,
  STYLE.BEIRA_GRANITE, STYLE.ALENTEJO_WHITE, STYLE.SINTRA_ROMANTIC]);
const PLACE_SCALE = new Map([['city', 2], ['town', 1], ['village', 0], ['hamlet', 0]]);
const boxAt = (x, y, r = 0) => ({ minX: x - r, minY: y - r, maxX: x + r, maxY: y + r });

export async function loadSettlementCentres(features) {
  const zones = new Map();
  function add(zone, x, y, rank, catalogue = false) {
    const mainland = zone === ZONE.MAINLAND;
    const reach = rank === 2 ? (mainland ? 400 : 800) : rank === 1 && !mainland ? 500 : 300;
    if (!zones.has(zone)) zones.set(zone, []);
    zones.get(zone).push({ x, y, rank, catalogue, reach, island: !mainland, box: boxAt(x, y, reach) });
  }
  if (!features) return new Map();
  for (const [zone, x, y, rank] of urbanCentres) add(zone, x, y, rank, true);
  const mainlandCatalogue = new SpatialIndex([...(zones.get(ZONE.MAINLAND) ?? [])]);
  for await (const row of readRecords(join(features, 'places.ndjson'), false, true)) {
    const { kind, zone, x, y } = row ?? {};
    const rank = PLACE_SCALE.get(kind);
    if (rank === undefined || !Number.isInteger(zone) || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (zone === ZONE.MAINLAND && rank !== 2 && mainlandCatalogue.search(boxAt(x, y))
      .some(centre => (centre.x - x) ** 2 + (centre.y - y) ** 2 <= 1)) continue;
    add(zone, x, y, rank);
  }
  return new Map([...zones].map(([zone, centres]) => [zone, new SpatialIndex(centres, 512)]));
}

function nearLine(lines, x, y, reach, accept) {
  return lines.search(boxAt(x, y, reach)).some(line => {
    if (!accept(line)) return false;
    for (let i = 1; i < line.pts.length; i++) {
      const [ax, ay] = line.pts[i - 1], [ex, ey] = line.pts[i];
      const dx = ex - ax, dy = ey - ay, length2 = dx ** 2 + dy ** 2;
      if (!length2) continue;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
      if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= reach ** 2) return true;
    }
    return false;
  });
}

const isCity = centre => centre.rank === 2;
const isTown = centre => centre.rank === 1;
const isWall = line => line.cls === ROAD.CITY_WALL && !(line.flags & RF.TUNNEL);
const isStreet = line => line.cls >= ROAD.PRIMARY && line.cls <= ROAD.PEDESTRIAN &&
  !(line.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE)) && !line.layer;

export function settlementLimit(centres, lines, feature, attrs, nearbyBuildings) {
  const { minX, minY, maxX, maxY } = feature.box;
  const x = (minX + maxX) / 2, y = (minY + maxY) / 2;
  const candidates = centres?.search(boxAt(x, y)) ?? [];
  if (nearestSettlement(candidates.filter(isCity), x, y)) return Infinity;
  const centre = nearestSettlement(candidates, x, y);
  if (centre?.island) return centre.rank + 2;
  if (centre?.rank === 0 && (centre.catalogue || !nearestSettlement(candidates.filter(isTown), x, y))) return 2;
  const historic = (attrs.flags & BF.HISTORIC) || HISTORIC.has(attrs.style);
  const walled = historic && nearLine(lines, x, y, 120, isWall);
  if (!centre && !walled) return Infinity;
  // Use footprint cover and a surface street together to protect dense town cores.
  const area = nearbyBuildings.reduce((sum, building) => sum + building.area, feature.area);
  const threshold = centre ? .23 : .45;
  if (area >= threshold * Math.PI * 100 ** 2 && nearLine(lines, x, y, 64, isStreet)) return Infinity;
  return walled || centre?.rank === 0 ? 2 : 3;
}

// Historic-centre reconciliation may set HEIGHT_ESTIMATED even with valid source dimensions.
function hasMappedHeight(tags) {
  const levels = String(tags['building:levels'] ?? tags.levels ?? '').trim().replace(',', '.');
  if (/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(levels) && Number.isFinite(Number(levels)) && Number(levels) >= 0) {
    return true;
  }
  const height = String(tags.height ?? '').trim().replace(',', '.');
  const measured = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:m|metres?|meters?|cm|mm|ft|feet|in)?$/i.exec(height);
  if (measured) return Number(measured[1]) > 0;
  const imperial = /^(\d+(?:\.\d+)?)\s*['′]\s*(?:(\d+(?:\.\d+)?)\s*["″]?)?$/.exec(height);
  return Boolean(imperial && (Number(imperial[1]) > 0 || Number(imperial[2]) > 0));
}

export function capInferredHeight(feature, attrs, priors, limit) {
  const { flags, style, archetype, height, minHeight, levels } = attrs;
  if (URBAN.has(style) || !(flags & BF.HEIGHT_ESTIMATED) || flags & EXCLUDED || minHeight > .02) return attrs;
  const auxiliary = archetype === ARCH.GARAGE_SHED || archetype === ARCH.INDUSTRIAL_SHED;
  if (!auxiliary && (!(levels > 2) || !ORDINARY.has(archetype))) return attrs;
  if (hasMappedHeight(feature.tags)) return attrs;
  const lidar = priors?.lidar;
  if (lidar?.samples >= 3 && lidar.coverage >= .6 && lidar.height >= 2 && lidar.height <= 80) return attrs;
  const cap = limit();
  if (!Number.isFinite(cap)) return attrs;
  if (!auxiliary) return capBuildingLevels(attrs, cap);
  const maxHeight = auxiliaryHeightLimit(feature.area);
  return height > maxHeight ? { ...attrs, height: maxHeight, roofHeight: attrs.roofHeight * maxHeight / height } : attrs;
}
