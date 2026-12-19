import { LC, RF, ROAD } from '../../shared/enums.js';
import { l2CellOf, tileBounds } from '../../shared/geo.js';
import { pointPosition } from '../osm/geometry.js';
import { bakeArea, bakeBlocks, bakeBuilding, bakeLine, classify,
  ownerOfBuilding, treeRowPoints } from './features.js';
import { clipFerryLine, ferryLine } from './ferries.js';
import { contains, lineDistances, overlaps, pointInPolygon, SpatialIndex } from './geometry.js';
import { cellKey, compareFeatures, localPlace } from './inputs.js';
import { bakedSourceTags, isShopPoint, isWater, mapLine, mapPoint, nameOf, parcelHints, URBAN_LC } from './mappings.js';
import { mergeMunicipalTrees, TREE_MATCH_METRES } from './municipal-trees.js';
import { areaAt, CONTEXT_MARGIN, flatGround, groundSurface, landcoverGrid, terrainGrid, waterAt } from './terrain.js';

const byId = (a, b) => a.id - b.id;
const pointBox = (x, y, radius = 0) => ({
  minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius,
});
const extent = (box, pad) => ({
  minX: box.minX - pad, maxX: box.maxX + pad,
  minY: box.minY - pad, maxY: box.maxY + pad,
});

const addressFromTags = tags => ({
  houseNumber: nameOf(tags['addr:housenumber']), street: nameOf(tags['addr:street']),
});

function addressNodes(points, buildingIndex) {
  const addresses = new Map();
  for (const { tags, x, y } of points) {
    if (!tags['addr:housenumber'] && !tags['addr:street']) continue;
    const address = addressFromTags(tags);
    if (!address.houseNumber && !address.street) continue;
    const point = [x, y];
    const matches = buildingIndex.search(pointBox(x, y)).filter(({ rings: [outer, ...holes], tags }) =>
      (!tags['building:part'] || tags['building:part'] === 'no' || (tags.building && tags.building !== 'no')) &&
      pointPosition(point, outer, 1e-7) >= 0 && holes.every(hole => pointPosition(point, hole, 1e-7) < 0));
    if (matches.length !== 1) continue;
    const [building] = matches;
    if (!addresses.has(building)) addresses.set(building, []);
    addresses.get(building).push(address);
  }
  return addresses;
}

function buildingAddress(feature, nodes) {
  if (!nodes && !feature.tags['addr:housenumber'] && !feature.tags['addr:street']) return undefined;
  const tagged = addressFromTags(feature.tags);
  const candidates = nodes?.filter(node => Object.keys(tagged).every(key =>
    !tagged[key] || !node[key] || tagged[key] === node[key])) ?? [];
  const address = {};
  for (const [key, explicit] of Object.entries(tagged)) {
    const values = new Set(candidates.map(node => node[key]).filter(Boolean));
    const value = explicit || (values.size === 1 ? values.values().next().value : '');
    if (value) address[key] = value;
  }
  return address.houseNumber || address.street ? address : undefined;
}

export async function* bakeCell({ zone, bx, by, sidecarOnly }, featureStore, deps, report, enrichment) {
  const { terrain, styleAt } = deps;
  const cell = tileBounds(2, bx, by);
  const index = deps.coastlines?.[zone];
  const coast = terrain?.shoreCutsFor ? index : index?.uniform(cell) || index;
  // Wide mapped roads can affect a tile even when their centreline is in the next bucket.
  const incoming = await featureStore.around(zone, bx, by, cell, Math.max(CONTEXT_MARGIN, 328));
  const buildings = incoming.filter(feature => feature.t === 'b');
  const areas = incoming.filter(feature => feature.t === 'a');
  const points = incoming.filter(feature => feature.t === 'p');
  const buildingIndex = new SpatialIndex(buildings);
  const areaIndex = new SpatialIndex(areas);
  const shops = new SpatialIndex(points.filter(({ tags }) => isShopPoint(tags)));
  const addresses = addressNodes(points, buildingIndex);
  const cos = enrichment?.cos;
  const forestAndLand = (x, y) => areaAt(areaIndex, x, y, pointInPolygon) || cos?.sample(x, y) || LC.DEFAULT;
  const treeContext = extent(cell, 2 * TREE_MATCH_METRES);
  const surveyTrees = enrichment?.trees.filter(point => overlaps(point.box, treeContext));
  const municipal = surveyTrees?.length ? mergeMunicipalTrees(points, surveyTrees, cell) : undefined;

  const treePoints = [];
  const lines = [], ferryLines = [];
  for (const feature of incoming) {
    if (feature.t !== 'l') continue;
    const { pts, tags } = feature;
    const ferry = ferryLine(feature, deps.ferryWays);
    if (ferry) {
      ferryLines.push(ferry);
      continue;
    }
    const anchor = pts[Math.floor(pts.length / 2)];
    const style = styleAt(zone, ...anchor);
    const close = buildingIndex.search(pointBox(...anchor, 80)).length;
    const info = mapLine(tags, { style, urban: close >= 8 || URBAN_LC.has(forestAndLand(...anchor)) });
    if (!info && tags.natural !== 'tree_row') continue;
    if (info) {
      const reverse = tags.oneway === '-1';
      const vertices = reverse ? pts.toReversed() : pts;
      const { SIDEWALK_LEFT: left, SIDEWALK_RIGHT: right } = RF;
      const flags = reverse ? (info.flags & ~(left | right)) |
        ((info.flags & left) ? right : 0) | ((info.flags & right) ? left : 0) : info.flags;
      const landmarkId = deps.landmarkIndex?.lines?.get(`${zone}/${feature.id}`);
      lines.push({ ...feature, ...info, flags, landmarkId, pts: vertices, distances: lineDistances(vertices),
        strokeBox: extent(feature.box, info.width / 2) });
    }
    if (tags.natural === 'tree_row') {
      for (const point of treeRowPoints({ ...feature, distances: lineDistances(pts) })) {
        if (contains(cell, point.x, point.y) && !municipal?.coversSample(point)) {
          treePoints.push({ ...point, box: pointBox(point.x, point.y) });
        }
      }
    }
  }
  const lineIndex = new SpatialIndex(lines);
  const ferryIndex = new SpatialIndex(ferryLines);
  const strokeIndex = new SpatialIndex(lines.map(line => ({ box: line.strokeBox, line })));
  const waterLineIndex = new SpatialIndex(lines.filter(line => line.cls >= ROAD.RIVER && line.cls <= ROAD.DRAIN)
    .map(line => ({ box: line.strokeBox, line })));
  const pointIndex = new SpatialIndex([...(municipal?.points ?? points), ...treePoints]);
  const cuts = terrain?.shoreCutsFor?.(zone, extent(cell, CONTEXT_MARGIN), index);
  function landAt(x, y) {
    const wbm = waterAt(terrain, zone, x, y, cuts?.(x, y));
    if (isWater(wbm)) return wbm;
    const area = forestAndLand(x, y);
    if (area === LC.WATER) return area;
    for (const { line } of waterLineIndex.search(pointBox(x, y))) {
      for (let i = 1; i < line.pts.length; i++) {
        const [ax, ay] = line.pts[i - 1], [ex, ey] = line.pts[i];
        const dx = ex - ax, dy = ey - ay;
        const ratio = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
        const t = Math.max(0, Math.min(1, ratio));
        if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= (line.width / 2) ** 2) return LC.WATER;
      }
    }
    return area;
  }

  const owners = new Map(), attributed = new Map();
  for (const building of buildings) {
    if (!overlaps(building.box, cell)) continue;
    attributed.set(building, classify(building, zone, buildingIndex, shops, deps, report.classifier,
      enrichment?.buildings.get(building.id), lineIndex));
    for (const level of [0, 1]) {
      if (level === 1 && building.area < 40) continue;
      const [x, y] = ownerOfBuilding(building, level);
      const parentRatio = level === 0 ? 16 : 4;
      if (Math.floor(x / parentRatio) !== bx || Math.floor(y / parentRatio) !== by) continue;
      const key = `${level}/${x}/${y}`;
      const entries = owners.get(key);
      if (entries) entries.push(building);
      else owners.set(key, [building]);
    }
  }

  const localGround = groundSurface(terrain, zone, cell, buildings, areas, cos, index);
  let ground = localGround;
  if (terrain) {
    // At remote endpoints, use the same DTM as the endpoint's owning cell, including
    // its local building cover and land use. The common halo handles near-boundary vertices.
    const remoteCells = new Map();
    const available = extent(cell, 16);
    function addRemote(x, y) {
      if (contains(available, x, y)) return;
      const [rx, ry] = l2CellOf(x, y);
      remoteCells.set(cellKey(zone, rx, ry), { rx, ry });
    }
    for (const line of lines) {
      if (line.flags & RF.BRIDGE && overlaps(line.box, cell)) {
        addRemote(...line.pts[0]);
        addRemote(...line.pts.at(-1));
      }
    }
    for (const building of new Set([...owners.values()].flat())) {
      addRemote(...building.centroid);
      for (const point of building.rings[0]) addRemote(...point);
    }
    for (const entry of remoteCells.values()) {
      const { rx, ry } = entry;
      const box = tileBounds(2, rx, ry);
      const nearby = await featureStore.around(zone, rx, ry, box, CONTEXT_MARGIN);
      entry.ground = groundSurface(terrain, zone, box,
        nearby.filter(feature => feature.t === 'b'), nearby.filter(feature => feature.t === 'a'),
        await enrichment?.cosAround({ zone, bx: rx, by: ry }), index);
    }
    if (remoteCells.size > 0) {
      const at = (x, y) => contains(available, x, y) ? localGround :
        remoteCells.get(cellKey(zone, ...l2CellOf(x, y)))?.ground ?? localGround;
      ground = {
        sample(x, y) { return at(x, y).sample(x, y); },
        sampleUncut(x, y) {
          const surface = at(x, y);
          return (surface.sampleUncut ?? surface.sample)(x, y);
        },
      };
    }
  }

  for (const feature of [...areas, ...points]) {
    const [x, y] = feature.centroid ?? [feature.x, feature.y];
    if (contains(cell, x, y)) {
      const place = localPlace(feature, zone);
      if (place) report.places.push(place);
    }
  }

  const retained = new Set();
  const hasLand = sidecarOnly ? lc => lc !== LC.SEA && lc !== LC.DEFAULT : lc => lc !== LC.SEA;
  for (const level of [0, 1, 2]) {
    const count = [16, 4, 1][level];
    for (let y = by * count; y < (by + 1) * count; y++) {
      for (let x = bx * count; x < (bx + 1) * count; x++) {
        const key = `${level}/${x}/${y}`;
        const box = tileBounds(level, x, y), { minX: originX, minY: originY, size } = box;
        const tileAreas = areaIndex.search(box).sort(compareFeatures);
        const tileLines = lineIndex.search(box).sort(compareFeatures);
        const strokes = strokeIndex.search(box).map(({ line }) => line);
        const { n, cls, cosUsed } = landcoverGrid(terrain, zone, box, tileAreas, strokes, cos, coast);
        const renderable = (owners.get(key) ?? []).map(feature => {
          const building = bakeBuilding(feature, attributed.get(feature), ground, box, level);
          if (level === 0) {
            const address = buildingAddress(feature, addresses.get(feature));
            if (address) building.address = address;
          }
          return building;
        });
        const roads = tileLines.filter(({ cls }) => level === 0 ||
          (level === 1 ? cls <= ROAD.TERTIARY || cls === ROAD.CITY_WALL : cls <= ROAD.PRIMARY))
          .flatMap(line => bakeLine(line, box, ground, landAt));
        const vectorAreas = level === 0 ? tileAreas.filter(area => area.cls)
          .flatMap(area => bakeArea(area, box, ground, zone, terrain)) : [];
        const ferryGuides = level === 0 ? ferryIndex.search(box)
          .flatMap(line => clipFerryLine(line, box)) : [];
        const vectorPoints = [];
        if (level === 0) {
          for (const point of pointIndex.search(box).sort(byId)) {
            if (!contains(box, point.x, point.y)) continue;
            let attrs = point.attrs;
            if (!attrs) {
              const regional = point.tags.natural === 'tree' ?
                deps.treeFor(styleAt(zone, point.x, point.y), landAt(point.x, point.y)) : undefined;
              attrs = mapPoint(point.tags, regional);
              if (attrs) Object.assign(attrs, bakedSourceTags(point.tags));
            }
            if (attrs) {
              if (point.source) (report.enrichment ??= {})[point.source] = true;
              vectorPoints.push({ id: point.id, ...attrs,
                x: point.x - originX, y: point.y - originY, z: ground.sample(point.x, point.y) });
            }
          }
        }
        const blocks = level === 2 ? bakeBlocks([...attributed.keys()], attributed, cell) : [];
        if (retained.has(key) || cls.some(hasLand) ||
            renderable.length || roads.length || vectorAreas.length || vectorPoints.length || blocks.length || ferryGuides.length) {
          if (level < 2) retained.add(`${level + 1}/${Math.floor(x / 4)}/${Math.floor(y / 4)}`);
          if (cosUsed) (report.enrichment ??= {}).cos = true;
          let decor, landscape;
          if (level === 0) {
            const admin = {}, houseNumbers = {}, streetNames = {};
            for (const building of renderable) {
              const row = enrichment?.buildings.get(building.id)?.caop;
              if (row) {
                admin[building.id] = row;
                building.caop = row;
                (report.enrichment ??= {}).caop = true;
              }
              if (building.address?.houseNumber) houseNumbers[building.id] = building.address.houseNumber;
              if (building.address?.street) streetNames[building.id] = building.address.street;
            }
            if (Object.keys(admin).length) (decor ??= {}).buildings = admin;
            if (Object.keys(houseNumbers).length) (decor ??= {}).houseNumbers = houseNumbers;
            if (Object.keys(streetNames).length) (decor ??= {}).streetNames = streetNames;
            const emitted = new Set(vectorAreas.map(area => area.id));
            const byId = parcelHints(tileAreas.filter(area => emitted.has(area.id)));
            if (Object.keys(byId).length) landscape = { byId };
          }
          yield {
            v: 1, zone, level, x, y, size, originX, originY,
            terrain: terrainGrid(terrain ? localGround : flatGround, box), landcover: { n, cls },
            buildings: renderable, roads, areas: vectorAreas, points: vectorPoints, blocks,
            ...(ferryGuides.length ? { ferryGuides } : {}),
            ...(decor ? { decor } : {}),
            ...(landscape ? { landscape } : {}),
          };
        }
      }
    }
  }
}
