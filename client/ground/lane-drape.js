import { AREA, LC, RF, ROAD } from '../../shared/enums.js';
import { lateralX, lateralY } from './lines.js';
import { roadWidth } from './styles.js';
import { terrainFacetSampler, terrainGrid, terrainSampler, tileSize } from './terrain.js';
import { renderedTerrainInput } from './terrain-breaks.js';
import { ringBounds } from './urban-cover.js';

// Keep engineered city streets and managed shorelines on their existing grade.
// The village pass works on narrow local roads, cycleways and paths.
const MAX_BUILDINGS = 300;
const MAX_WIDTH = 7;
const MIN_RELIEF = 16;
const GENTLE = 0.07;
const STEEP = 0.13;
const MAX_CENTRE_ERROR = 0.18;
// Includes the flowing-water ribbon's lift and a margin for its offset edges.
const STREAM_CLEARANCE = 0.35;

function streamClearance(tile, cellSize, sample) {
  const areas = (tile.areas ?? []).filter(area => area.cls === AREA.WATER).map(area => ringBounds(area.rings));
  const streams = (tile.roads ?? []).filter(line => line.cls >= ROAD.RIVER && line.cls <= ROAD.DRAIN &&
    !(line.flags & RF.BRIDGE) && (!(line.flags & RF.TUNNEL) || line.layer < 0) &&
    line.pts && line.z?.length * 2 === line.pts.length);
  const margin = cellSize * Math.SQRT2;
  return (x, y, edge) => {
    if (areas.some(b => x >= b.minX - margin && x <= b.maxX + margin &&
        y >= b.minY - margin && y <= b.maxY + margin)) return false;
    let water = -Infinity;
    for (const stream of streams) {
      const reach2 = (roadWidth(stream, 'water') * 0.5 + margin) ** 2;
      const { pts, z } = stream;
      for (let i = 2; i < pts.length; i += 2) {
        const dx = pts[i] - pts[i - 2], dy = pts[i + 1] - pts[i - 1];
        const length2 = dx * dx + dy * dy;
        if (!(length2 > 0) || !Number.isFinite(length2)) continue;
        const px = x - pts[i - 2], py = y - pts[i - 1];
        const t = Math.max(0, Math.min(1, (px * dx + py * dy) / length2));
        if ((px - t * dx) ** 2 + (py - t * dy) ** 2 > reach2) continue;
        // The landcover raster also burns underground streams. A verified
        // culvert may underlie the centreline. Open water can only touch an edge.
        if (!edge && !(stream.flags & RF.TUNNEL)) return false;
        const h = z[i / 2 - 1] * (1 - t) + z[i / 2] * t;
        if (Number.isFinite(h)) water = Math.max(water, h);
      }
    }
    return Number.isFinite(water) && sample(x, y) >= water + STREAM_CLEARANCE;
  };
}

function drapeTerrain(rendered, plan, n) {
  return { sample: terrainSampler(rendered), facet: terrainFacetSampler(rendered), step: tileSize(rendered) / (n - 1), plan };
}

export function laneDrapeTerrain(tile, opts, region, force = false) {
  if (!force && (region.lisbon || tile.buildings?.length > MAX_BUILDINGS)) return;
  const { tile: rendered, plan } = renderedTerrainInput(tile, opts);
  const { n, heights } = terrainGrid(rendered);
  if (force) return drapeTerrain(rendered, plan, n);
  // Screen out flat towns with a few sharp raster edges (walls or a quay).
  const stride = Math.max(1, Math.floor((n - 1) / 8));
  let low = Infinity, high = -Infinity;
  for (let y = 0; y < n; y += stride) for (let x = 0; x < n; x += stride) {
    const height = heights[y * n + x];
    if (!Number.isFinite(height)) continue;
    low = Math.min(low, height);
    high = Math.max(high, height);
    if (high - low >= MIN_RELIEF) {
      return drapeTerrain(rendered, plan, n);
    }
  }
}

function intersectsCuts(sections, reach, { step, plan: { cells, patches, floorCells } }) {
  for (let k = 1; k < sections.length; k++) {
    const a = sections[k - 1], b = sections[k];
    const minX = Math.max(0, Math.floor((Math.min(a.x, b.x) - reach) / step));
    const minY = Math.max(0, Math.floor((Math.min(a.y, b.y) - reach) / step));
    const maxX = Math.min(cells - 1, Math.floor((Math.max(a.x, b.x) + reach) / step));
    const maxY = Math.min(cells - 1, Math.floor((Math.max(a.y, b.y) + reach) / step));
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const key = y * cells + x;
      if (patches.has(key) || floorCells.has(key)) return true;
    }
  }
  return false;
}

export function fitLaneToSlope(tile, { road, width, path, owner, maxOffset }, ground) {
  if (owner || road.layer || road.flags & (RF.BRIDGE | RF.TUNNEL | RF.TRAM_TRACKS | RF.AREA_EDGE) ||
      road.cls < ROAD.UNCLASSIFIED || road.cls > ROAD.PATH || width > MAX_WIDTH) return false;
  // The collision grid omits managed waterfront cuts, which keep their
  // engineered grade. The far side of the same tile can still be draped.
  if (ground.plan && intersectsCuts(path.sections, maxOffset * 2.5, ground)) return false;
  const { sample } = ground, half = width * 0.5;
  const { n, cls } = tile.landcover ?? {};
  const scale = n / tileSize(tile);
  function wet(x, y, edge = false) {
    const i = Math.max(0, Math.min(n - 1, Math.floor(x * scale)));
    const j = Math.max(0, Math.min(n - 1, Math.floor(y * scale)));
    const cover = cls?.[j * n + i];
    if (cover === LC.SEA) return true;
    if (cover !== LC.WATER) return false;
    ground.streamClear ??= streamClearance(tile, 1 / scale, sample);
    return !ground.streamClear(x, y, edge);
  }
  function weight(a, b) {
    const x = (a.x + b.x) * 0.5, y = (a.y + b.y) * 0.5;
    const lx = (lateralX(a, half) + lateralX(b, half)) * 0.5;
    const ly = (lateralY(a, half) + lateralY(b, half)) * 0.5;
    const rx = (lateralX(a, -half) + lateralX(b, -half)) * 0.5;
    const ry = (lateralY(a, -half) + lateralY(b, -half)) * 0.5;
    if (wet(x, y) || wet(lx, ly, true) || wet(rx, ry, true) ||
        Math.abs((a.h + b.h) * 0.5 - sample(x, y)) > MAX_CENTRE_ERROR) return -1;
    const crossfall = Math.abs(sample(lx, ly) - sample(rx, ry)) / width;
    return Math.max(0, Math.min(1, (crossfall - GENTLE) / (STEEP - GENTLE)));
  }

  const { sections } = path;
  let active = false;
  let end = weight(sections[0], sections[0]);
  sections[0].drape = Math.max(0, end);
  sections[0].canDrape = end >= 0;
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    const start = end;
    end = weight(b, b);
    // Sample between the baked vertices too. A DEM diagonal can cross the
    // lane between two sections and miss both endpoint probes.
    const middle = start >= 0 && end >= 0 && (start < 1 || end < 1) ? weight(a, b) : 0;
    a.drape = Math.max(a.drape, middle);
    b.drape = Math.max(0, end, middle);
    b.canDrape = end >= 0;
    b.canDrapeFromPrevious = start >= 0 && end >= 0 && middle >= 0;
    active ||= a.drape > 0;
  }
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    if (a.distance === b.distance) a.drape = b.drape = Math.max(a.drape, b.drape);
  }
  return active || sections.at(-1).drape > 0;
}

// Match baked junction nodes at their centimetre precision. The endpoint
// filter keeps grade-separated crossings and consecutive samples out of the join.
const laneNodeKey = ({ x, y }) => Math.round(y * 100) * 1048576 + Math.round(x * 100);

function junctionRun(sections, index, reach) {
  const { distance } = sections[index];
  let first = index, last = index;
  while (first > 0 && distance - sections[first].distance <= reach) first--;
  while (last + 1 < sections.length && sections[last].distance - distance <= reach) last++;
  for (let i = first; i <= last; i++) {
    if (!sections[i].canDrape || i > first && !sections[i].canDrapeFromPrevious) return;
  }
  return [first, last];
}

export function fitDrapedJunctions(entries, ground) {
  const ends = new Set(), nodes = new Map();
  for (const entry of entries) {
    const { sections } = entry.path;
    if (entry.road.cls > ROAD.PEDESTRIAN) continue;
    for (const section of [sections[0], sections.at(-1)]) {
      if (section.canDrape) ends.add(laneNodeKey(section));
    }
  }
  for (const entry of entries) {
    if (entry.road.cls > ROAD.PEDESTRIAN) continue;
    const { sections } = entry.path;
    for (let i = 0; i < sections.length; i++) {
      const section = sections[i];
      if (!section.canDrape) continue;
      const key = laneNodeKey(section);
      if (!ends.has(key)) continue;
      let group = nodes.get(key);
      if (!group) nodes.set(key, group = []);
      group.push({ entry, i, section, terminal: i === 0 || i === sections.length - 1 });
    }
  }
  // Defer writes so a promoted approach cannot trigger a second junction.
  const joins = [];
  for (const group of nodes.values()) for (let i = 0; i < group.length; i++) {
    const a = group[i];
    for (let j = i + 1; j < group.length; j++) {
      const b = group[j];
      if (a.entry === b.entry || !a.terminal && !b.terminal ||
          Math.abs(a.section.h - b.section.h) > MAX_CENTRE_ERROR ||
          !(a.section.drape || b.section.drape)) continue;
      const reach = a.entry.maxOffset + b.entry.maxOffset;
      const ar = junctionRun(a.entry.path.sections, a.i, reach);
      const br = junctionRun(b.entry.path.sections, b.i, reach);
      if (ar && br) joins.push([a.entry, ar, b.entry, br]);
    }
  }
  function apply(entry, [first, last], other) {
    const { sections } = entry.path;
    for (let i = first; i <= last; i++) sections[i].drape = 1;
    entry.drape = ground;
    (entry.drapePeers ??= new Set()).add(other);
  }
  for (const [a, ar, b, br] of joins) {
    apply(a, ar, b);
    apply(b, br, a);
  }
}
