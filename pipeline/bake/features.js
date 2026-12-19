import { ARCH, AREA, BF, MAT, RF, ROOF, STYLE, TILE_SIZE, ZONE } from '../../shared/enums.js';
import { tileOf, unproject } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { clipLine, clipAreaFragments, localPoints, pointInPolygon, simplifyRing } from './geometry.js';
import { matchLandmark } from './inputs.js';
import { bakedSourceTags, isWater, metres, nameOf } from './mappings.js';
import { polygonCoverage, unionCoverage } from './raster.js';
import { capInferredHeight, settlementLimit } from './settlement-heights.js';

export function ownerOfBuilding(building, level = 0) {
  const { minX, minY, maxX, maxY } = building.box;
  return tileOf(level, (minX + maxX) / 2, (minY + maxY) / 2);
}

function nearby(x, y, radius) {
  return { minX: x - radius, maxX: x + radius, minY: y - radius, maxY: y + radius };
}

function sharedWallRatio(building, candidates) {
  const ring = building.rings[0];
  const tolerance = 0.1;
  let shared = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [x, y] = ring[j], [bx, by] = ring[i];
    const length = Math.hypot(bx - x, by - y);
    if (!length) continue;
    const dx = (bx - x) / length, dy = (by - y) / length;
    const spans = [];
    for (const other of candidates) {
      if (other === building) continue;
      const points = other.rings[0];
      for (let k = 0, h = points.length - 1; k < points.length; h = k++) {
        const [ax, ay] = points[h], [cx, cy] = points[k];
        if (Math.abs((ax - x) * dy - (ay - y) * dx) > tolerance ||
            Math.abs((cx - x) * dy - (cy - y) * dx) > tolerance) continue;
        const start = (ax - x) * dx + (ay - y) * dy;
        const end = (cx - x) * dx + (cy - y) * dy;
        const left = Math.max(0, Math.min(start, end)), right = Math.min(length, Math.max(start, end));
        if (right - left > tolerance) spans.push([left, right]);
      }
    }
    spans.sort((a, b) => a[0] - b[0]);
    let end = 0;
    for (const [left, right] of spans) {
      if (right > end) {
        shared += right - Math.max(left, end);
        end = right;
      }
    }
  }
  return Math.min(1, shared / building.perimeter);
}

export function fallbackClassifier({ tags }, { hasShops }) {
  const measuredHeight = metres(tags.height);
  const explicitHeight = Number.isFinite(measuredHeight) ? measuredHeight : NaN;
  const explicitLevels = Number.parseInt(tags['building:levels'], 10);
  const levels = explicitLevels > 0 ? Math.min(65535, explicitLevels) :
    explicitHeight > 0 ? Math.max(1, Math.min(65535, Math.round(explicitHeight / 3))) : 2;
  const height = explicitHeight > 0 ? explicitHeight : 3 * levels;
  const minLevel = Number.parseInt(tags['building:min_level'], 10) || 0;
  const minHeight = Math.max(0, Math.min(height, Number.isFinite(metres(tags.min_height)) ?
    metres(tags.min_height) : minLevel * 3));
  let flags = explicitHeight > 0 || explicitLevels > 0 ? 0 : BF.HEIGHT_ESTIMATED;
  if (tags['building:part'] && tags['building:part'] !== 'no') flags |= BF.PART;
  if (tags.historic && tags.historic !== 'no') flags |= BF.HISTORIC;
  if (tags.location === 'underground' || (Number(tags.layer) < 0 && tags.building === 'garage')) flags |= BF.UNDERGROUND;
  if (hasShops) flags |= BF.HAS_SHOPS;
  return {
    archetype: ARCH.GENERIC, style: STYLE.DEFAULT, material: MAT.AUTO, roofShape: ROOF.FLAT,
    roofHeight: 0, roofDirection: -1, height, minHeight, levels, facadeColor: -1, roofColor: -1, flags,
  };
}

const CLASS_KEYS = Object.keys(fallbackClassifier({ tags: {} }, {}));

export function classify(feature, zone, buildings, shops, dependencies, stats, priors, lines) {
  const [x, y] = feature.centroid;
  const hasShops = shops.search(feature.box).some(point => pointInPolygon(feature.rings, point.x, point.y));
  const landmark = matchLandmark(dependencies.landmarkIndex ?? dependencies.landmarks, zone, feature);
  let attrs, neighbours;
  if (dependencies.archetypes) {
    const [lon, lat] = unproject(zone, x, y);
    neighbours = buildings.search(nearby(x, y, 100)).filter(other => other !== feature &&
      (other.centroid[0] - x) ** 2 + (other.centroid[1] - y) ** 2 <= 10000);
    const walls = buildings.search({
      minX: feature.box.minX - 0.1, minY: feature.box.minY - 0.1,
      maxX: feature.box.maxX + 0.1, maxY: feature.box.maxY + 0.1,
    });
    const shared = walls.length > 1 ? sharedWallRatio(feature, walls) : 0;
    try {
      const context = { zone, lat, lon, density: neighbours.length, sharedWallRatio: shared, hasShops, ...priors };
      if (priors && landmark) context.landmark = landmark;
      attrs = dependencies.archetypes.classifyBuilding(feature, context);
      if (!attrs || !CLASS_KEYS.every(key => Number.isFinite(attrs[key]))) throw new Error('incomplete building attributes');
      stats.shared++;
      if (priors) {
        const used = stats.enrichment ??= {};
        for (const source of Object.keys(priors)) used[source] = true;
      }
    } catch (error) {
      attrs = null;
      stats.firstFallback ??= String(error.message ?? error);
    }
  }
  if (!attrs) {
    stats.fallback++;
    attrs = fallbackClassifier(feature, { hasShops });
  }
  // The baker owns the spatial tests for both flags.
  const flags = (attrs.flags & ~(BF.HAS_SHOPS | BF.LANDMARK)) |
    (hasShops ? BF.HAS_SHOPS : 0) | (landmark ? BF.LANDMARK : 0);
  attrs = { ...attrs, flags };
  if (lines) {
    const centres = dependencies.settlementCentres?.get(zone);
    attrs = capInferredHeight(feature, attrs, priors,
      () => settlementLimit(centres, lines, feature, attrs, neighbours ?? []));
  }
  return { ...attrs, ...bakedSourceTags(feature.tags), landmark, id: feature.id,
    seed: hash32(feature.id), name: nameOf(feature.tags.name) };
}

export function bakeBuilding(feature, attrs, ground, box, level) {
  const [outer, ...holes] = feature.rings;
  const ring = level === 1 ? simplifyRing(outer) : outer;
  let baseZ = ground.sample(...feature.centroid), sum = baseZ;
  for (const [x, y] of outer) {
    const height = ground.sample(x, y);
    baseZ = Math.min(baseZ, height);
    sum += height;
  }
  return {
    ...attrs, baseZ, groundZ: sum / (outer.length + 1),
    ring: localPoints(ring, box.minX, box.minY),
    holes: level === 1 ? [] : holes.map(hole => localPoints(hole, box.minX, box.minY)),
  };
}

export function bridgeElevation(startZ, endZ, distance, total, ground, overWater) {
  const linear = total > 0 ? startZ + (endZ - startZ) * (distance / total) : startZ;
  return overWater ? Math.max(linear, ground + 5) : linear;
}

export function bakeLine(line, box, ground, landAt) {
  const { pts, distances, id, cls, width, lanes, surface, flags, layer, name, tags, landmarkId } = line;
  const pieces = clipLine(pts, box, distances);
  if (!pieces.length) return [];
  const bridge = flags & RF.BRIDGE;
  const endpoint = ([x, y]) => ground.sampleUncut ? ground.sampleUncut(x, y) : ground.sample(x, y);
  const start = bridge ? endpoint(pts[0]) : 0;
  const end = bridge ? endpoint(pts.at(-1)) : 0;
  const total = distances.at(-1);
  return pieces.map(piece => {
    const points = [piece[0]];
    for (let i = 1; i < piece.length; i++) {
      const a = piece[i - 1], b = piece[i];
      const divisions = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8);
      for (let j = 1; j < divisions; j++) {
        points.push(a.map((value, k) => value + (b[k] - value) * j / divisions));
      }
      points.push(b);
    }
    const z = Float32Array.from(points, ([x, y, distance]) => {
      const elevation = ground.sample(x, y);
      if (flags & RF.TUNNEL) return elevation - 8;
      // Keep structural clearance measured from the pre-cut surface; the
      // lowered riverbed is not the top of the water.
      return bridge ? bridgeElevation(start, end, distance, total,
        Math.max(elevation, ground.sampleUncut?.(x, y) ?? elevation), isWater(landAt(x, y))) : elevation;
    });
    return { id, cls, pts: localPoints(points, box.minX, box.minY), z, width, lanes, surface, flags, layer, name,
      ...(landmarkId ? { landmarkId } : {}),
      ...bakedSourceTags(tags ?? {}) };
  });
}

export function bakeArea(area, box, ground, zone, terrain = null) {
  // The connecting channel at Sete Cidades puts both mapped lakes on one
  // water level. Shoreline samples include the steep crater banks.
  const seteCidades = zone === ZONE.AZORES_E && area.cls === AREA.WATER &&
    (area.id === -15927834 || area.id === -15927833);
  return clipAreaFragments(area.rings, box).map(rings => {
    // W51: a river or harbour beside a flattened quay takes its level from the
    // waterfront profiles, so the raised landward edge does not lift the water.
    const level = !seteCidades && area.cls === AREA.WATER ?
      terrain?.waterfrontLevel?.(zone, area.id, rings[0]) : undefined;
    let total = 0;
    const sample = area.cls === AREA.WATER || area.cls === AREA.PIER ? ground.sampleUncut : undefined;
    if (!seteCidades && !Number.isFinite(level)) {
      for (const [x, y] of rings[0]) total += sample ? sample(x, y) : ground.sample(x, y);
    }
    return { id: area.id, cls: area.cls, rings: rings.map(ring => localPoints(ring, box.minX, box.minY)),
      z: seteCidades ? 259.5 : Number.isFinite(level) ? level : total / rings[0].length, name: area.name,
      ...(area.angleByte !== undefined ? { angleByte: area.angleByte } : {}) };
  });
}

export function* treeRowPoints(line) {
  const { pts, distances, id, tags } = line;
  let sample = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
    const start = distances[i - 1], end = distances[i];
    while (sample * 7 <= end) {
      const t = (sample * 7 - start) / (end - start);
      yield { id: -1 - hash32(id, sample), tags: { ...tags, natural: 'tree' },
        x: ax + (bx - ax) * t, y: ay + (by - ay) * t };
      sample++;
    }
  }
}

export function bakeBlocks(buildings, attributes, box) {
  const step = 32, n = TILE_SIZE[2] / step;
  const grid = { x: box.minX, y: box.minY, n, step };
  const visible = buildings.filter(feature => !(attributes.get(feature).flags & BF.UNDERGROUND));
  const coverage = unionCoverage(visible, grid);
  const total = new Float64Array(n * n), heights = new Float64Array(n * n);
  const styles = new Map();
  for (const feature of visible) {
    const { height, style } = attributes.get(feature);
    polygonCoverage(feature, grid, (i, fraction) => {
      if (coverage[i] < 0.05 - 1e-7) return;
      const weights = styles.get(i) ?? new Map();
      if (!styles.has(i)) styles.set(i, weights);
      weights.set(style, (weights.get(style) ?? 0) + fraction);
      total[i] += fraction;
      heights[i] += fraction * height;
    });
  }
  const blocks = [];
  for (let i = 0; i < coverage.length; i++) {
    if (!total[i]) continue;
    let style = STYLE.DEFAULT, dominant = 0;
    for (const [candidate, weight] of styles.get(i)) {
      if (weight > dominant || (weight === dominant && candidate < style)) {
        style = candidate;
        dominant = weight;
      }
    }
    const side = step * Math.sqrt(Math.min(1, coverage[i]));
    blocks.push({ x: (i % n + 0.5) * step, y: (Math.floor(i / n) + 0.5) * step,
      w: side, d: side, h: heights[i] / total[i], style });
  }
  return blocks;
}

