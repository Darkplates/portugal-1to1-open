import { matchingRows, metres, readFeatureBuckets } from './feature-buckets.js';
import { addReliefRows } from './relief-lines.mjs';
import { BIN, SpatialBins, clamp, geometryBounds, indexRingRows, insideRings } from './spatial.js';
import { CELL_SIZE, N, STEP } from './terrain-store.js';
import { WET_MARGIN, applyWaterfront, indexSegment, indexWaterShapes, indexWaterfront, segments, waterfrontTarget } from './waterfront-profiles.js';

const ROAD_DISTANCE = 25;
const MAX_PLATFORM = 48;
const NARROW_STEP = 4;
const PAVED = /^(?:paved|asphalt|concrete(?::(?:plates|lanes))?|sett|cobblestone(?::flattened)?|unhewn_cobblestone|paving_stones|flagstone|stone|bricks|granite|chipseal)$/;
const ENCLOSED_WATER = new Set(['canal', 'harbour', 'basin', 'dock']);
const ACTIVE = value => Boolean(value && value !== 'no' && value !== '0');
const key = (zone, x, y) => `${zone}/${x}/${y}`;

function usable(tags) {
  return !ACTIVE(tags.bridge) && !ACTIVE(tags.tunnel) && !ACTIVE(tags.covered) &&
    !Number(tags.layer) && tags.location !== 'underground';
}

function candidate({ t, rings, pts, tags }) {
  if (!usable(tags)) return null;
  const { man_made: manMade, landuse, leisure, highway, surface, place } = tags;
  const areaHighway = tags['area:highway'];
  const paved = PAVED.test(surface);
  const acceptsPaving = !surface || paved;
  const elevation = metres(tags.ele);
  const slipway = leisure === 'slipway' || tags.service === 'slipway' || manMade === 'slipway';
  const structure = manMade === 'quay' ? 'quay' :
    (manMade === 'pier' || manMade === 'wharf') && !ACTIVE(tags.floating) ? 'pier' : null;
  if (t === 'a' && rings?.length) {
    if (leisure === 'marina') return { kind: 'marina', rings, width: 32 };
    if (landuse === 'harbour') return { kind: 'harbour', rings, width: 32, elevation };
    if (structure || slipway && acceptsPaving) {
      return { kind: structure ?? 'slipway', rings, width: MAX_PLATFORM, elevation };
    }
    if (highway !== 'steps' && areaHighway !== 'steps' && acceptsPaving &&
        (place === 'square' || highway === 'pedestrian' || areaHighway === 'pedestrian' ||
         paved && (['footway', 'path', 'cycleway'].includes(highway) || ACTIVE(areaHighway)))) {
      return { kind: 'paving', rings, width: MAX_PLATFORM, elevation };
    }
  }
  if (t === 'l' && pts?.length > 1) {
    if (structure || slipway && acceptsPaving) {
      return { kind: structure ?? 'slipway', pts, width: clamp(metres(tags.width) ?? 10, 2, 24), elevation };
    }
    if (ACTIVE(highway) && acceptsPaving && !['steps', 'construction', 'proposed', 'elevator', 'platform', 'raceway'].includes(highway) &&
        (paved || !['track', 'path', 'bridleway'].includes(highway)) && tags.footway !== 'crossing') {
      const defaultWidth = ['footway', 'path', 'cycleway', 'pedestrian'].includes(highway) ? 4 : 7;
      return { kind: 'road', pts, width: clamp(metres(tags.width) ?? defaultWidth, 2, 24), elevation };
    }
  }
  return null;
}

function waterKind(tags) {
  if (['riverbank', 'dock'].includes(tags.waterway)) {
    return tags.waterway === 'riverbank' ? 'river' : tags.waterway;
  }
  if (tags.natural === 'water' && (['river', 'estuary'].includes(tags.water) || ENCLOSED_WATER.has(tags.water))) {
    return tags.water;
  }
  return null;
}

function shorePieces(feature, include) {
  const { zone, pts, rings, id } = feature;
  const lines = pts ? [pts] : rings.map(ring => [...ring].reverse());
  const pieces = [];
  for (const points of lines) {
    for (const piece of segments(points, !pts, STEP)) {
      const x = piece.x + piece.ux * piece.span / 2, y = piece.y + piece.uy * piece.span / 2;
      if (include(zone, Math.floor(x / CELL_SIZE), Math.floor(y / CELL_SIZE))) {
        pieces.push({ ...piece, zone, id, coastal: Boolean(pts), mx: x, my: y, water: pts ? undefined : feature });
      }
    }
  }
  return pieces;
}

/** Load the v3 shorelines, waterfront features and the roads in their L2 neighbourhood. */
export async function collectWaterfront(dir, include = () => true) {
  const relief = new Map(), surfaces = new Map(), water = new Map();
  const features = /"area:highway"\s*:|"(?:man_made|highway|waterway|water|place|leisure|landuse|service)"\s*:\s*"(?:quay|pier|wharf|slipway|pedestrian|footway|path|cycleway|square|riverbank|river|canal|estuary|harbour|marina|basin|dock)"/g;
  for await (const { zone, rows } of readFeatureBuckets(dir, include)) {
    addReliefRows(relief, zone, rows);
    for (const row of matchingRows(rows, features)) {
      const { id, t, rings, tags } = row;
      if (!Number.isSafeInteger(id) || !tags || t !== 'a' &&
          (t !== 'l' || !['quay', 'pier', 'wharf', 'slipway'].includes(tags.man_made) &&
           tags.leisure !== 'slipway' && tags.service !== 'slipway')) continue;
      const entry = key(zone, t, id);
      const kind = t === 'a' && rings?.length && waterKind(tags);
      if (kind) water.set(entry, { zone, id, rings, waterKind: kind, elevation: metres(tags.ele) });
      const shape = candidate(row);
      if (shape) surfaces.set(entry, { ...shape, zone, id });
    }
  }
  const shore = [];
  const bins = new SpatialBins(), cells = new Set();
  for (const feature of [...relief.values(), ...water.values()]) {
    if (feature.kind && feature.kind !== 'coastline') continue;
    for (const piece of shorePieces(feature, include)) {
      shore.push(piece);
      indexSegment(bins, piece.zone, piece, MAX_PLATFORM + STEP);
      const bx = Math.floor(piece.mx / CELL_SIZE), by = Math.floor(piece.my / CELL_SIZE);
      for (let j = by - 1; j <= by + 1; j++) {
        for (let i = bx - 1; i <= bx + 1; i++) cells.add(key(piece.zone, i, j));
      }
    }
  }
  const roads = new Set();
  for await (const { zone, rows } of readFeatureBuckets(dir, (z, x, y) => include(z, x, y) && cells.has(key(z, x, y)))) {
    for (const row of matchingRows(rows, /"highway"\s*:/g)) {
      if (row.t !== 'l' || !Number.isSafeInteger(row.id)) continue;
      const entry = key(zone, row.t, row.id);
      if (roads.has(entry) || surfaces.has(entry)) continue;
      roads.add(entry);
      const road = candidate(row);
      if (road && touchesShoreBins(road.pts, zone, bins)) {
        surfaces.set(entry, { ...road, zone, id: row.id });
      }
    }
  }
  return { relief, shore, surfaces: [...surfaces.values()] };
}

function touchesShoreBins(pts, zone, bins) {
  for (const { x, y } of segments(pts)) if (bins.near(zone, x, y).length) return true;
  return bins.near(zone, ...pts.at(-1)).length > 0;
}

function surfaceIndex(surfaces) {
  const index = new SpatialBins();
  for (const { zone, kind, width, pts, rings, elevation } of surfaces) {
    if (rings) {
      const bounds = geometryBounds(rings);
      if (bounds) index.add(zone, { rings, kind, width, elevation }, ...bounds);
    } else {
      for (const piece of segments(pts)) indexSegment(index, zone, { ...piece, kind, width, elevation }, ROAD_DISTANCE);
    }
  }
  return index;
}

function protectedShore(relief) {
  const index = new SpatialBins();
  for (const { zone, kind, pts, rings } of relief.values()) {
    if (kind === 'beach') {
      const bounds = geometryBounds(rings);
      if (bounds) index.add(zone, { rings }, ...bounds);
    } else if (kind === 'cliff') {
      for (const piece of segments(pts)) indexSegment(index, zone, piece, 20);
    }
  }
  return index;
}

function protectedPoint(index, zone, x, y) {
  return index.near(zone, x, y).some(piece => {
    if (piece.rings) return insideRings(piece.rings, x, y);
    const dx = x - piece.x, dy = y - piece.y;
    const along = clamp(dx * piece.ux + dy * piece.uy, 0, piece.span);
    return Math.hypot(dx - along * piece.ux, dy - along * piece.uy) < 20;
  });
}

function platformAt(index, { zone, mx, my, ux, uy }) {
  const near = index.near(zone, mx, my);
  let frontage = 0, width = 0, elevation, rampWidth = 0;
  for (const line of near) {
    if (line.rings) continue;
    const dx = mx - line.x, dy = my - line.y;
    const alignment = ux * line.ux + uy * line.uy;
    if (Math.abs(alignment) < 0.7) {
      if (line.kind !== 'slipway' && line.kind !== 'pier') continue;
      const along = clamp(dx * line.ux + dy * line.uy, 0, line.span);
      if (Math.hypot(dx - along * line.ux, dy - along * line.uy) > line.width / 2) continue;
      const start = -dy * ux + dx * uy;
      const end = start + (line.uy * ux - line.ux * uy) * line.span;
      const reach = Math.min(MAX_PLATFORM, Math.max(start, end));
      if (reach < 2) continue;
      width = Math.max(width, reach);
      if (line.kind === 'slipway') rampWidth = Math.max(rampWidth, reach);
      continue;
    }
    // Intersect this shore-normal transect with a roughly parallel road or quay.
    const along = (dx * ux + dy * uy) / alignment;
    if (along < -2 || along > line.span + 2) continue;
    const distance = (line.y + along * line.uy - my) * ux - (line.x + along * line.ux - mx) * uy;
    if (distance < -2 || distance > ROAD_DISTANCE) continue;
    const reach = distance + line.width / 2 + 4;
    if (reach > frontage) {
      frontage = reach;
      elevation = line.elevation;
    }
  }
  width = Math.max(width, frontage);
  const marina = index.near(zone, mx + uy * 4, my - ux * 4).some(shape =>
    shape.kind === 'marina' && insideRings(shape.rings, mx + uy * 4, my - ux * 4));
  const candidates = new Map();
  // Follow continuous paving on the land side. Connect a setback square
  // through mapped frontage, allowing a small gap between the OSM outlines.
  for (let d = 2; d <= MAX_PLATFORM; d += 2) {
    const x = mx - uy * d, y = my + ux * d;
    for (const shape of index.near(zone, x, y)) {
      if (!shape.rings || d > shape.width || shape.kind === 'marina' && marina ||
          !insideRings(shape.rings, x, y)) continue;
      const reach = candidates.get(shape);
      const connection = frontage > 0 && shape.kind === 'paving' ? Math.min(24, frontage + 6) : 12;
      if (reach === d - 2 || reach === undefined && d <= connection) candidates.set(shape, d);
    }
  }
  for (const [shape, reach] of candidates) {
    const extent = Math.min(shape.width, reach + 2);
    if (extent > width) {
      width = extent;
      elevation = shape.elevation ?? elevation;
    }
    if (shape.kind === 'slipway') rampWidth = Math.max(rampWidth, extent);
  }
  return width >= 2 ? { width: Math.max(6, width), frontage, elevation, ramp: rampWidth >= width, marina } : null;
}

function percentile(samples, fraction) {
  samples.sort((a, b) => a - b);
  return samples[Math.floor((samples.length - 1) * fraction)];
}

function profileSamples(store, piece, platform, inWater) {
  const { zone, mx, my, ux, uy, coastal, water } = piece;
  const { width } = platform;
  const xy = (across, along = 0) => [mx - uy * across + ux * along, my + ux * across + uy * along];
  const wet = [], interior = [];
  let wetWidth = WET_MARGIN;
  if (inWater) {
    // Follow this water body's polygon. A fixed 48 m correction could cross
    // the opposite bank of a narrow canal or a nearby river island.
    for (let d = 2; d <= WET_MARGIN; d += 2) {
      if (inWater(...xy(-d))) continue;
      wetWidth = Math.max(1, d - 1);
      break;
    }
  }
  const sampled = new Set();
  const enclosed = ENCLOSED_WATER.has(water?.waterKind);
  for (const offset of enclosed ? [-4, -8, -12, -16, -24, -40, -56, -72] : [-16, -24, -40, -56, -72]) {
    if (inWater && !inWater(...xy(offset))) break;
    const [x, y] = xy(offset).map(v => Math.round(v / STEP) * STEP);
    const position = `${x}/${y}`;
    if (sampled.has(position)) continue;
    sampled.add(position);
    if (inWater && !inWater(x, y)) continue;
    const mask = store.sampleWater(zone, x, y);
    if (mask === 1) wet.push(0);
    if (mask === 3 || !coastal && mask === 2) wet.push(store.sample(zone, x, y, 'open'));
    if (enclosed && mask === 0) interior.push(store.sample(zone, x, y, 'open'));
  }
  function landAt(reach) {
    const land = [];
    for (const along of [-8, 0, 8]) {
      for (const back of [0, 4, 8]) {
        const [x, y] = xy(Math.max(4, reach - back), along);
        const mappedWet = inWater?.(x, y);
        if (mappedWet === false || mappedWet === undefined && store.sampleWater(zone, x, y) === 0) {
          land.push(store.sample(zone, x, y, 'open'));
        }
      }
    }
    return land.length >= 3 ? percentile(land, 0.25) : undefined;
  }
  return { wet: wet.filter(Number.isFinite), interior: interior.filter(Number.isFinite), wetWidth,
    estimate: landAt(width), frontageEstimate: platform.frontage >= 6 && platform.frontage < width ?
      landAt(platform.frontage) : undefined };
}

function estimateProfile(piece, platform, samples, level) {
  const { zone, coastal, water } = piece;
  const { elevation, ramp } = platform;
  const { wetWidth } = samples;
  const enclosed = ENCLOSED_WATER.has(water?.waterKind);
  if (!Number.isFinite(level)) return null;
  const supported = value => Number.isFinite(value) && value >= level - 2 && value <= level + 14;
  const mappedElevation = elevation >= level && elevation <= level + 14;
  const fullWidth = supported(samples.estimate) || mappedElevation && Number.isFinite(samples.estimate);
  const estimate = fullWidth ? samples.estimate : samples.frontageEstimate;
  if (!supported(estimate) && !fullWidth) return null;
  const width = fullWidth ? platform.width : platform.frontage;
  const height = mappedElevation
    ? elevation : clamp(estimate, level + (enclosed || ramp ? 0.5 : 1.5), level + 4);
  return { x: piece.x, y: piece.y, ux: piece.ux, uy: piece.uy, span: piece.span, zone, width, level, height, wetWidth,
    waterId: coastal ? undefined : piece.id, edgeHeight: ramp ? level : undefined };
}

function* sectionsNearStructures(shore, index) {
  for (const piece of shore) {
    const { zone, x, y, mx, my, ux, uy } = piece;
    if (piece.span <= NARROW_STEP ||
        !index.near(zone, mx, my).some(line => {
          if (line.rings || line.kind !== 'slipway' && line.kind !== 'pier') return false;
          const dx = mx - line.x, dy = my - line.y;
          const along = clamp(dx * line.ux + dy * line.uy, 0, line.span);
          return Math.hypot(dx - along * line.ux, dy - along * line.uy) <= (piece.span + line.width) / 2;
        })) {
      yield piece;
      continue;
    }
    const count = Math.ceil(piece.span / NARROW_STEP);
    const span = piece.span / count;
    for (let i = 0; i < count; i++) {
      const start = i * span, middle = start + span / 2;
      yield { ...piece, x: x + ux * start, y: y + uy * start, span,
        mx: x + ux * middle, my: y + uy * middle };
    }
  }
}

export function planWaterfront(store, { shore, surfaces, relief }) {
  const index = surfaceIndex(surfaces), protectedIndex = protectedShore(relief);
  const pending = [], waterRows = new Map(), waterLevels = new Map(), profiles = [], seen = new Map();
  const localLevels = new SpatialBins(), usedWater = new Set();
  // Marine coastlines and river polygons can share the same edge near a mouth.
  const ordered = shore.sort((a, b) => Number(b.coastal) - Number(a.coastal) || a.zone - b.zone || a.id - b.id);
  for (const piece of sectionsNearStructures(ordered, index)) {
    const { zone, mx, my, ux, uy } = piece;
    if (protectedPoint(protectedIndex, zone, mx, my) || protectedPoint(protectedIndex, zone, mx - 12 * uy, my + 12 * ux)) continue;
    let platform = platformAt(index, piece);
    if (!platform) continue;
    const protectedAt = reach => protectedPoint(protectedIndex, zone, mx - (reach + 12) * uy, my + (reach + 12) * ux);
    if (protectedAt(platform.width)) {
      const { width, frontage } = platform;
      if (frontage < 6 || frontage >= width || protectedAt(frontage)) continue;
      platform = { ...platform, width: frontage, elevation: undefined, ramp: false };
    }
    const { water } = piece;
    if (water && !waterRows.has(water)) waterRows.set(water, indexRingRows(water.rings));
    const samples = profileSamples(store, piece, platform, waterRows.get(water));
    const measured = samples.wet.length >= 2 ? percentile(samples.wet, 0.5) : undefined;
    if (measured !== undefined) {
      localLevels.add(zone, { x: mx, y: my, water, coastal: piece.coastal, level: measured },
        mx - 32, my - 32, mx + 32, my + 32);
    }
    pending.push({ piece, platform, samples, measured });
    if (!ENCLOSED_WATER.has(water?.waterKind)) continue;
    if (!waterLevels.has(water)) waterLevels.set(water, { wet: [], interior: [] });
    const levels = waterLevels.get(water);
    levels.wet.push(...samples.wet);
    levels.interior.push(...samples.interior);
  }
  for (const [water, levels] of waterLevels) {
    waterLevels.set(water, water.elevation ?? (levels.wet.length ?
      percentile(levels.wet, 0.5) : percentile(levels.interior, 0.15)));
  }
  for (const { piece, platform, samples, measured } of pending) {
    const signature = key(piece.zone, Math.round(piece.mx * 10), Math.round(piece.my * 10));
    const existing = seen.get(signature);
    if (existing) {
      if (!piece.coastal && existing.waterId === undefined && existing.ux * piece.ux + existing.uy * piece.uy > 0.99) {
        existing.waterId = piece.id;
        existing.wetWidth = samples.wetWidth;
        usedWater.add(piece.water);
      }
      continue;
    }
    let level = waterLevels.get(piece.water) ?? measured;
    if (level === undefined && piece.coastal && platform.marina) level = 0;
    if (level === undefined) {
      // Short corners and pier roots can run out of water along their own
      // normal. Use corroboration from the same adjoining shore section.
      const { zone, mx, my, water, coastal } = piece;
      let nearest = 32 ** 2;
      for (const neighbour of localLevels.near(zone, mx, my)) {
        if (neighbour.water !== water || neighbour.coastal !== coastal) continue;
        const distance = (neighbour.x - mx) ** 2 + (neighbour.y - my) ** 2;
        if (distance >= nearest) continue;
        level = neighbour.level;
        nearest = distance;
      }
    }
    const profile = estimateProfile(piece, platform, samples, level);
    if (!profile) continue;
    if (piece.water) usedWater.add(piece.water);
    seen.set(signature, profile);
    profiles.push(profile);
  }
  const waters = [...usedWater].map(({ zone, id, rings }) => ({ zone, id, rings }));
  return { profiles, waters, index: indexWaterfront(profiles), mappedWater: indexWaterShapes(waters) };
}

export function flattenWaterfront(plan, zone, bx, by, source, cell = null) {
  const originX = bx * CELL_SIZE, originY = by * CELL_SIZE;
  for (let y0 = originY; y0 <= originY + CELL_SIZE; y0 += BIN) {
    for (let x0 = originX; x0 <= originX + CELL_SIZE; x0 += BIN) {
      const pieces = plan.index.near(zone, x0, y0);
      if (!pieces.length) continue;
      const xEnd = Math.min(x0 + BIN - STEP, originX + CELL_SIZE);
      const yEnd = Math.min(y0 + BIN - STEP, originY + CELL_SIZE);
      for (let y = y0; y <= yEnd; y += STEP) {
        for (let x = x0; x <= xEnd; x += STEP) {
          const i = (y - originY) / STEP * N + (x - originX) / STEP;
          if (source.water[i]) continue;
          const target = waterfrontTarget(pieces, x, y, plan.mappedWater);
          if (!target) continue;
          const dsm = Math.fround(applyWaterfront(target, (cell ?? source).dsm[i]));
          const open = Math.fround(applyWaterfront(target, (cell ?? source).open[i]));
          if (dsm === (cell ?? source).dsm[i] && open === (cell ?? source).open[i]) continue;
          cell ??= { dsm: source.dsm.slice(), open: source.open.slice(), water: source.water, changed: 0 };
          if (cell.dsm[i] === source.dsm[i] && cell.open[i] === source.open[i]) cell.changed++;
          if (dsm === source.dsm[i] && open === source.open[i]) cell.changed--;
          cell.dsm[i] = dsm;
          cell.open[i] = open;
        }
      }
    }
  }
  return cell?.changed ? cell : null;
}
