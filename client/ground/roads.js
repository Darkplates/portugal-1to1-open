import { scale } from '../engine/quality-budgets.js';
import { ROAD, RF, STYLE, SURF, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { styleAt } from '../../shared/regions.js';
import { islandTownAt, islandTownInTile } from '../buildings/island-towns.js';
import { bridgeLinesForTile } from '../landmarks/bridge-decks.js';
import { bridgeLineParts } from '../landmarks/bridge-line-profile.js';
import { profiledBridgeRoad } from './bridge-roads.js';
import { bridgeAbutment } from './bridge-abutments.js';
import { SAO_PEDRO_ACCESS, saoPedroEmbankment } from './sao-pedro-dam.js';
import { saoGoncaloLanding } from './sao-goncalo-approaches.js';
import { drapeLuizPortoFork, hasLuizPortoFork, isLuizGaiaBranch } from './luiz-junctions.js';
import { planStreetLamps } from '../props/street-lamps.js';
import { waterfrontDecks } from './decks.js';
import { frontageCoverage, prepareFrontage } from './ground-surface.js';
import { historicStreetArea, historicStreetParts, offsetHistoricStreet } from './historic-streets.js';
import { STREET_POOL_RADIUS, streetLampProfile } from '../props/street-light-profile.js';
import { MeshBatch } from './buffers.js';
import { coastBox, coarseCoastForZone } from './coast-source.js';
import { fitDrapedJunctions, fitLaneToSlope, laneDrapeTerrain } from './lane-drape.js';
import { lateralX, lateralY, offsetPolyline, pointAlong } from './lines.js';
import { isMonteStairTile, MADEIRA_ZONE, MONTE_STEPS_WAY } from '../landmarks/ilhas/madeira-tiles.js';
import { hasLimestoneFan, isPavedSquare, PAVING_MOTIF, selectPavingPattern } from './paving.js';
import { PAVEMENT_CLEARANCE, pavementSupport, UNSAMPLED_FACET } from './pavement-support.js';
import { RibbonClip } from './ribbon-clip.js';
import { seafrontPaving } from './seafront-paving.js';
import { insetTerrain, courseWidth, laneCode, portoBed } from './street-insets.js';
import { corridor } from './corridor.js';
import { approaches, approachMode, carrisBed, resortWalk } from './approach.js';
import { railwayDetail } from './railway.js';
import { alignSharedRailEnds } from './shared-rail-deck.js';
import { cascaisPaving, promenadeSandEdges } from './promenade-repairs.js';
import { WORN_PATH, parkPathCover } from './turf.js';
import { crossingWalk, embeddedRail, fitTrams } from './street-profile.js';
import { planPaint, paintMode } from './street-paint.js';
import { outsideStreetStrips, streetLayout } from './street-layout.js';
import { calcadaPattern, hasSidewalk, pavingRegion, PAVING, roadKind, roadSurface, roadWidth, SURFACE_KEY } from './styles.js';
import { terrainSampler, tileSize } from './terrain.js';

export { patchIslandPaving } from './paving.js';

export const ROAD_LIFT = 0.05;
export const SIDEWALK_WIDTH = 1.6;
const ISLAND_PAVING_LIFT = ROAD_LIFT + 0.04;
const KERB_RISE = 0.15;
const SIDEWALK_TOP = ROAD_LIFT + KERB_RISE;
const DEFAULT_STYLE = [0, 0];
const LOOSE_AGGREGATE = [1, 0];
const NO_POOL = -32768;
const ISLAND_PAVING_DETAIL_LIMIT = 0.25;
const CLIP_EPSILON = 1e-8;
const SQUARE_ROW = 8;

function pedestrianSquares(tile, region) {
  const squares = [];
  for (const area of tile.areas ?? []) {
    if (!isPavedSquare(tile.zone, area, region)) continue;
    const [outer, ...other] = (area.rings ?? []).map(squareRing);
    if (!outer) continue;
    const holes = other.filter(Boolean);
    squares.push({ ...outer, holes, rings: [outer, ...holes] });
  }
  return squares;
}

function squareRing(ring) {
  if (!ring || ring.length < 6 || ring.length % 2 !== 0 || !ring.every(Number.isFinite)) return;
  const edges = [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, area = 0;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x = ring[j], y = ring[j + 1], bx = ring[i], by = ring[i + 1];
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
    area += x * by - y * bx;
    if (x === bx && y === by) continue;
    edges.push({ x, y, bx, by, dx: bx - x, dy: by - y,
      minX: Math.min(x, bx), maxX: Math.max(x, bx), minY: Math.min(y, by), maxY: Math.max(y, by) });
  }
  if (Math.abs(area) <= CLIP_EPSILON) return;
  if (edges.length <= 12) return { minX, minY, maxX, maxY, edges };
  const rows = new Map();
  for (const edge of edges) {
    const first = Math.floor(edge.minY / SQUARE_ROW), last = Math.floor(edge.maxY / SQUARE_ROW);
    // Keep arbitrarily large fixture or feature coordinates bounded.
    if (last - first > 128) return { minX, minY, maxX, maxY, edges };
    // Include the following row in each bin. An eight-metre road span
    // crossing a row boundary can still use one ordered list of edges.
    for (let row = first - 1; row <= last; row++) {
      let bin = rows.get(row);
      if (!bin) rows.set(row, bin = []);
      bin.push(edge);
    }
  }
  return { minX, minY, maxX, maxY, edges, rows };
}

function intersects(bounds, minX, minY, maxX, maxY) {
  return bounds.minX <= maxX && bounds.maxX >= minX && bounds.minY <= maxY && bounds.maxY >= minY;
}

function squareTouchesRibbon(squares, coords, a, b, c, d) {
  const minX = Math.min(coords[a], coords[b], coords[c], coords[d]);
  const maxX = Math.max(coords[a], coords[b], coords[c], coords[d]);
  const minY = Math.min(coords[a + 1], coords[b + 1], coords[c + 1], coords[d + 1]);
  const maxY = Math.max(coords[a + 1], coords[b + 1], coords[c + 1], coords[d + 1]);
  for (const square of squares) if (intersects(square, minX, minY, maxX, maxY)) return true;
  return false;
}

function squareEdgesTouch(rings, minX, minY, maxX, maxY) {
  for (const ring of rings) {
    if (!intersects(ring, minX, minY, maxX, maxY)) continue;
    for (const edge of ring.edges) if (intersects(edge, minX, minY, maxX, maxY)) return true;
  }
  return false;
}

function squareCutsForPath(sections, offset, squares) {
  if (!squares.length) return undefined;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const section of sections) {
    const ax = lateralX(section, -offset), ay = lateralY(section, -offset);
    const bx = lateralX(section, offset), by = lateralY(section, offset);
    minX = Math.min(minX, ax, bx); minY = Math.min(minY, ay, by);
    maxX = Math.max(maxX, ax, bx); maxY = Math.max(maxY, ay, by);
  }
  const nearby = [];
  for (const square of squares) {
    if (!intersects(square, minX, minY, maxX, maxY)) continue;
    if (minX > square.minX && maxX < square.maxX && minY > square.minY && maxY < square.maxY &&
        !squareEdgesTouch(square.rings, minX, minY, maxX, maxY) &&
        insideSquare(square, minX, minY)) return { covered: true };
    nearby.push(square);
  }
  return nearby.length ? { squares: nearby } : undefined;
}

function edgeSide(edge, x, y) {
  return edge.dx * (y - edge.y) - edge.dy * (x - edge.x);
}

function insideRing(ring, x, y) {
  if (!intersects(ring, x, y, x, y)) return false;
  let inside = false;
  const edges = ring.rows ? ring.rows.get(Math.floor(y / SQUARE_ROW)) : ring.edges;
  if (!edges) return false;
  for (const edge of edges) {
    if (y < edge.minY || y > edge.maxY) continue;
    if (x >= edge.minX && x <= edge.maxX && Math.abs(edgeSide(edge, x, y)) <= CLIP_EPSILON) return true;
    if ((edge.y > y) !== (edge.by > y) && x < edge.x + edge.dx * (y - edge.y) / edge.dy) inside = !inside;
  }
  return inside;
}

function insideSquare(square, x, y) {
  if (!insideRing(square, x, y)) return false;
  for (const hole of square.holes) if (insideRing(hole, x, y)) return false;
  return true;
}

function splitAtEdge(face, edge, output, scratch, size) {
  const { coords, sides } = scratch;
  const points = face.items;
  let positive = false, negative = false;
  for (let i = 0; i < face.length; i++) {
    const p = points[i];
    const side = sides[i] = edgeSide(edge, coords[p], coords[p + 1]);
    positive ||= side > CLIP_EPSILON;
    negative ||= side < -CLIP_EPSILON;
  }
  if (!positive || !negative) {
    output.push(face);
    return;
  }
  const left = scratch.list(), right = scratch.list();
  for (let i = 0, j = face.length - 1; i < face.length; j = i++) {
    const a = sides[j], b = sides[i];
    if ((a < -CLIP_EPSILON && b > CLIP_EPSILON) || (a > CLIP_EPSILON && b < -CLIP_EPSILON)) {
      const crossing = scratch.crossing(points[j], points[i], a / (a - b), size);
      left.push(crossing);
      right.push(crossing);
    }
    if (b >= -CLIP_EPSILON) left.push(points[i]);
    if (b <= CLIP_EPSILON) right.push(points[i]);
  }
  output.push(left);
  output.push(right);
}

function outsideSquareFaces(a, b, c, squares, scratch, size, faces) {
  let coords = scratch.coords;
  const ax = coords[a], ay = coords[a + 1];
  const minX = Math.min(ax, coords[b], coords[c]), maxX = Math.max(ax, coords[b], coords[c]);
  const minY = Math.min(ay, coords[b + 1], coords[c + 1]), maxY = Math.max(ay, coords[b + 1], coords[c + 1]);
  const row = Math.floor(minY / SQUARE_ROW);
  const inBin = Math.floor(maxY / SQUARE_ROW) <= row + 1;
  const boundaries = scratch.boundaries;
  for (let s = 0; s < squares.length; s++) {
    const square = squares[s];
    if (!(square.minX <= maxX && square.maxX >= minX && square.minY <= maxY && square.maxY >= minY)) continue;
    // The lines through nearby polygon edges separate each convex face into
    // pieces with uniform coverage, including concavities and holes.
    boundaries.length = 0;
    for (let j = 0; j < square.rings.length; j++) {
      const ring = square.rings[j];
      if (!(ring.minX <= maxX && ring.maxX >= minX && ring.minY <= maxY && ring.maxY >= minY)) continue;
      const edges = inBin && ring.rows ? ring.rows.get(row) : ring.edges;
      if (!edges) continue;
      for (let i = 0; i < edges.length; i++) {
        const edge = edges[i];
        if (edge.minX <= maxX && edge.maxX >= minX && edge.minY <= maxY && edge.maxY >= minY) boundaries.push(edge);
      }
    }
    if (!boundaries.length) {
      if (insideSquare(square, ax, ay)) return scratch.empty;
      continue;
    }
    const originalFaces = faces;
    for (let i = 0; i < boundaries.length; i++) {
      const parts = scratch.list(), edge = boundaries.items[i];
      for (let j = 0; j < faces.length; j++) splitAtEdge(faces.items[j], edge, parts, scratch, size);
      faces = parts;
    }
    coords = scratch.coords; // crossings can grow the coordinate buffer
    const outside = scratch.list();
    for (let i = 0; i < faces.length; i++) {
      const piece = faces.items[i];
      let x = 0, y = 0;
      for (let j = 0; j < piece.length; j++) {
        const at = piece.items[j];
        x += coords[at]; y += coords[at + 1];
      }
      if (!insideSquare(square, x / piece.length, y / piece.length)) outside.push(piece);
    }
    faces = outside.length === faces.length ? originalFaces : outside;
    if (!faces.length) break;
  }
  return faces;
}

function splitTerrainPlanes(faces, low, high, step, axis, dx, dy, scratch, size) {
  const edge = scratch.terrainEdge ??= { x: 0, y: 0, dx: 0, dy: 0 };
  edge.dx = dx;
  edge.dy = dy;
  for (let k = Math.floor(low / step) + 1; k * step < high; k++) {
    edge.x = axis === 0 ? k * step : 0;
    edge.y = axis === 1 ? k * step : 0;
    const parts = scratch.list();
    for (let j = 0; j < faces.length; j++) splitAtEdge(faces.items[j], edge, parts, scratch, size);
    faces = parts;
  }
  return faces;
}

function splitTerrainFaces(faces, a, b, c, step, scratch, size) {
  const { coords } = scratch;
  const minX = Math.min(coords[a], coords[b], coords[c]);
  const maxX = Math.max(coords[a], coords[b], coords[c]);
  const minY = Math.min(coords[a + 1], coords[b + 1], coords[c + 1]);
  const maxY = Math.max(coords[a + 1], coords[b + 1], coords[c + 1]);
  const sumA = coords[a] + coords[a + 1], sumB = coords[b] + coords[b + 1], sumC = coords[c] + coords[c + 1];
  faces = splitTerrainPlanes(faces, minX, maxX, step, 0, 0, 1, scratch, size);
  faces = splitTerrainPlanes(faces, minY, maxY, step, 1, 1, 0, scratch, size);
  return splitTerrainPlanes(faces, Math.min(sumA, sumB, sumC), Math.max(sumA, sumB, sumC), step, 1, 1, -1, scratch, size);
}

function emitClippedTriangle(writer, a, b, c, squares, write, strips, scratch, size, step = 0, protectedCell) {
  if (!squares && !strips && !step) {
    writer.triangle(write(a), write(b), write(c));
    return;
  }
  scratch.reset();
  let faces = scratch.list();
  faces.push(scratch.triangle(a, b, c));
  if (squares) faces = outsideSquareFaces(a, b, c, squares, scratch, size, faces);
  if (strips) faces = outsideStreetStrips(faces, strips, scratch, size);
  if (step && faces.length) faces = splitTerrainFaces(faces, a, b, c, step, scratch, size);
  for (let f = 0; f < faces.length; f++) {
    const face = faces.items[f], points = face.items;
    let keepGrade = false;
    if (protectedCell) {
      const { coords } = scratch;
      let x = 0, y = 0;
      for (let i = 0; i < face.length; i++) {
        x += coords[points[i]]; y += coords[points[i] + 1];
      }
      keepGrade = protectedCell(x / face.length, y / face.length);
    }
    const first = write(points[0], keepGrade);
    let previous = write(points[1], keepGrade);
    for (let i = 2; i < face.length; i++) {
      const next = write(points[i], keepGrade);
      writer.triangle(first, previous, next);
      previous = next;
    }
  }
}

export function islandPavingVisibility(periodsPerPixel) {
  const t = Math.max(0, Math.min(1, (periodsPerPixel / ISLAND_PAVING_DETAIL_LIMIT - .7) / .3));
  return 1 - t * t * (3 - 2 * t);
}

function roadTown(tile, path) {
  const point = pointAlong(path, path.length * .5, 0);
  return islandTownAt(tile.zone, tile.originX + point.x, tile.originY + point.y);
}

const LIGHT_CELL = 16;
const LIGHT_REACH = STREET_POOL_RADIUS + 6;
const MAX_LIT_WIDTH = 34;

function roadLightPairs(plan, size) {
  const cells = Math.ceil(size / LIGHT_CELL), reach = LIGHT_REACH + MAX_LIT_WIDTH / 2;
  const bins = cells <= 64 && new Array(cells * cells), stride = plan.lamps.length + 1;
  for (const lamp of plan.lamps) {
    if (!bins) break;
    const west = Math.max(0, Math.floor((lamp.poolX - reach) / LIGHT_CELL));
    const east = Math.min(cells - 1, Math.floor((lamp.poolX + reach) / LIGHT_CELL));
    const south = Math.max(0, Math.floor((lamp.poolY - reach) / LIGHT_CELL));
    const north = Math.min(cells - 1, Math.floor((lamp.poolY + reach) / LIGHT_CELL));
    for (let j = south; j <= north; j++) for (let i = west; i <= east; i++) {
      (bins[j * cells + i] ??= []).push(lamp);
    }
  }
  return (x, y, z, radius) => {
    if (bins && x >= 0 && x < size && y >= 0 && y < size && Number.isFinite(z)) {
      const bin = bins[Math.floor(y / LIGHT_CELL) * cells + Math.floor(x / LIGHT_CELL)];
      if (!bin) return 0;
      let first = 0, second = 0, best = radius * radius, next = best, tied = false;
      for (let i = 0; i < bin.length; i++) {
        const lamp = bin[i];
        if (Math.abs(lamp.z - z) > 4) continue;
        const d = (lamp.poolX - x) ** 2 + (lamp.poolY - y) ** 2;
        if (d < best) {
          second = first;
          next = best;
          first = lamp.index + 1;
          best = d;
        } else if (d < next) {
          second = lamp.index + 1;
          next = d;
        } else if (second && d === next) tied = true;
      }
      if (!tied) return lightPair(first, second, stride);
    }
    // Keep the planner's tie order and its handling of out-of-tile queries.
    const [first, second] = plan.nearest(x, y, z, radius);
    return lightPair((first?.index ?? -1) + 1, (second?.index ?? -1) + 1, stride);
  };
}

function lightPair(first, second, stride) {
  // The lighting is symmetric in the two emitters. Do not duplicate the
  // pair when passing the midpoint between them.
  return second && second < first ? second * stride + first : first * stride + second;
}

const LIT_SUBDIVISION_BUDGET = { low: 64, medium: 64, high: 64 };

function litSections(sections, nearestPair, width, workspace, subdivisionLimit) {
  const { pairs, subdivisions, points } = workspace;
  pairs.length = 1;
  pairs[0] = 0;
  let used = 0;
  let result;
  let lit = false;
  const radius = LIGHT_REACH + width / 2;
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1], b = sections[i];
    // Baked roads already sample at most every eight metres. Keep the
    // subdivision loop off that common path, retaining midpoint rounding.
    if (b.distance - a.distance <= 9) {
      const pair = nearestPair(a.x + (b.x - a.x) * 0.5, a.y + (b.y - a.y) * 0.5, a.h + (b.h - a.h) * 0.5, radius);
      lit ||= pair !== 0;
      pairs.push(pair);
      if (result) result.push(b);
      continue;
    }
    const count = Math.min(subdivisionLimit, Math.max(1, Math.ceil((b.distance - a.distance) / 9)));
    if (count > 1 && !result) {
      result = subdivisions;
      result.length = i;
      for (let j = 0; j < i; j++) result[j] = sections[j];
    }
    const dx = b.x - a.x, dy = b.y - a.y, dh = b.h - a.h, halfStep = 0.5 / count;
    for (let j = 1; j <= count; j++) {
      const t = j / count;
      const middle = t - halfStep;
      const pair = nearestPair(a.x + dx * middle, a.y + dy * middle, a.h + dh * middle, radius);
      lit ||= pair !== 0;
      pairs.push(pair);
      if (!result) continue;
      if (j === count) result.push(b);
      else {
        const point = points[used] ??= {};
        used++;
        point.drape = point.paving = point.pavingIndex = point.pavingHalf = undefined;
        result.push(interpolateSection(a, b, t, a.h + dh * t, point));
      }
    }
  }
  if (lit) {
    workspace.sections = result ?? sections;
    return workspace;
  }
}

class StreetPools {
  constructor(lamps) {
    this.stride = lamps.length + 1;
    this.lampCoords = new Int16Array(lamps.length * 2);
    this.lampProfiles = new Uint8Array(lamps.length);
    for (let i = 0; i < lamps.length; i++) {
      this.lampCoords[i * 2] = Math.round(lamps[i].poolX * 10);
      this.lampCoords[i * 2 + 1] = Math.round(lamps[i].poolY * 10);
      this.lampProfiles[i] = streetLampProfile(lamps[i].model)?.id ?? 0;
    }
  }

  add(writer, vertex, count, pair) {
    if (!pair) return;
    (writer.streetPoolRanges ??= []).push(vertex, count, pair);
  }

  finish(batch, laneSurfaces) {
    const meshes = batch.finish();
    for (const mesh of meshes) {
      const writer = batch.writers.get(mesh.key);
      // These index ranges address the first (road) input of the worker merge.
      // Areas can append indices to it without changing their offsets.
      const surface = laneSurfaces?.get(writer);
      if (surface) mesh.laneSurface = Uint32Array.from(surface);
      if (writer.pavingRibbons) {
        const edges = new Float32Array(writer.vertexCount * 2);
        let fans;
        for (const { start, end, width, right, across, join, fan } of writer.pavingRibbons) {
          if (across) {
            for (let i = start; i < end; i++) {
              const edge = across[i - start] - right;
              edges[i * 2] = edge;
              edges[i * 2 + 1] = width - edge;
            }
          } else {
            for (let i = start * 2; i < end * 2; i += 4) {
              edges[i + 1] = width;
              edges[i + 2] = width;
            }
          }
          if (join) suppressJoinedCourse(edges, writer.positions, start, end, join);
          if (fan) (fans ??= new Uint8Array(writer.vertexCount)).fill(1, start, end);
        }
        mesh.attrs.aPavingEdges = { array: edges, itemSize: 2 };
        if (fans) mesh.attrs.aPavingFan = { array: fans, itemSize: 1 };
      }
      const ranges = writer.streetPoolRanges;
      if (!ranges) continue;
      const coords = new Int16Array(writer.vertexCount * 4).fill(NO_POOL);
      const profiles = new Uint8Array(writer.vertexCount * 2);
      for (let r = 0; r < ranges.length; r += 3) {
        const vertex = ranges[r], count = ranges[r + 1], pair = ranges[r + 2];
        const a = Math.floor(pair / this.stride) - 1, b = pair % this.stride - 1;
        const x = this.lampCoords[a * 2], y = this.lampCoords[a * 2 + 1];
        const x2 = b >= 0 ? this.lampCoords[b * 2] : NO_POOL;
        const y2 = b >= 0 ? this.lampCoords[b * 2 + 1] : NO_POOL;
        const first = this.lampProfiles[a], second = this.lampProfiles[b] ?? 0;
        const end = vertex + count;
        for (let i = vertex; i < end; i++) {
          coords[i * 4] = x; coords[i * 4 + 1] = y; coords[i * 4 + 2] = x2; coords[i * 4 + 3] = y2;
          profiles[i * 2] = first; profiles[i * 2 + 1] = second;
        }
      }
      (mesh.attrs ??= {}).aStreetPools = { array: coords, itemSize: 4 };
      mesh.attrs.aStreetProfiles = { array: profiles, itemSize: 2 };
    }
    return meshes;
  }
}

function suppressJoinedCourse(edges, positions, start, end, { field, size, side }) {
  const outer = side > 0 ? 1 : 0;
  for (let i = start; i < end; i++) {
    const coverage = frontageCoverage(field, positions[i * 3], -positions[i * 3 + 2], size);
    // Keep the decorative inner course against the carriageway. Advance
    // the outer distance past its 24 cm maximum course where the paving
    // atlas continues, interpolating smoothly near the end of each run.
    edges[i * 2 + outer] += 0.6 * Math.max(0, Math.min(1, (coverage - 0.45) / 0.35));
  }
}

function ribbonPair(writer, section, right, left, height, style, grade, face = 1, ground, scratch, at = 0, base = section.h) {
  const { x, y, lx: lx0, ly: ly0, rx: rx0, ry: ry0 } = section;
  const inverse = face / Math.sqrt(grade * grade + 1);
  const ex = ly0 + ry0;
  const ey = -lx0 - rx0;
  const horizontal = Math.sqrt(ex * ex + ey * ey) || 1;
  const nx = -ex * grade * inverse / horizontal;
  const nz = ey * grade * inverse / horizontal;
  const d = section.distance;
  const h = base + height;
  const rx = x + right * (right >= 0 ? lx0 : rx0), ry = y + right * (right >= 0 ? ly0 : ry0);
  const lx = x + left * (left >= 0 ? lx0 : rx0), ly = y + left * (left >= 0 ? ly0 : ry0);
  let rh = ground ? ground(rx, ry) + height : h;
  let lh = ground ? ground(lx, ly) + height : h;
  if (section.paving) {
    rh += pavingOffset(section, right);
    lh += pavingOffset(section, left);
  }
  const data = scratch?.coords ?? (writer.pairWorkspace ??= new Float64Array(16));
  data[at] = rx; data[at + 1] = ry; data[at + 2] = rh;
  data[at + 8] = lx; data[at + 9] = ly; data[at + 10] = lh;
  data[at + 3] = data[at + 11] = nx;
  data[at + 4] = data[at + 12] = inverse;
  data[at + 5] = data[at + 13] = nz;
  data[at + 6] = data[at + 14] = d;
  data[at + 7] = right; data[at + 15] = left;
  if (!scratch) return writer.roadPairFrom(data, style[0], style[1]);
  scratch.runs[at >>> 3] = scratch.runs[(at >>> 3) + 1] = -1;
}

function sectionGrade(sections, i) {
  const a = sections[Math.max(0, i - 1)];
  const b = sections[Math.min(sections.length - 1, i + 1)];
  const run = b.distance - a.distance;
  return run > 0 ? (b.h - a.h) / run : 0;
}

function supportedRoadVertex(writer, data, at, style, height, terrain, gradient, weight, clearance) {
  const ground = terrain.facet(data[at], data[at + 1], gradient);
  const h = ground + height;
  const up = 1 / Math.sqrt(gradient[0] ** 2 + 1 + gradient[1] ** 2);
  const original = 1 - weight;
  const y = data[at + 2], nx = data[at + 3], ny = data[at + 4], nz = data[at + 5];
  const blended = y * original + h * weight;
  const floor = ground + clearance;
  const normalWeight = blended < floor ? 1 : weight;
  data[at + 2] = Math.max(blended, floor);
  data[at + 3] = nx * (1 - normalWeight) - gradient[0] * up * normalWeight;
  data[at + 4] = ny * (1 - normalWeight) + up * normalWeight;
  data[at + 5] = nz * (1 - normalWeight) + gradient[1] * up * normalWeight;
  const index = writer.roadVertex(data, at, style[0], style[1]);
  // Keep the staged input intact: the opposite triangle clips from it.
  data[at + 2] = y;
  data[at + 3] = nx;
  data[at + 4] = ny;
  data[at + 5] = nz;
  return index;
}

const BURIED_TOLERANCE = 0.008;
const PROFILE_STRIDE = 4;

function pavingOffset({ paving, pavingIndex, pavingHalf }, offset) {
  if (offset === -pavingHalf) return paving[pavingIndex + 1];
  if (offset === pavingHalf) return paving[pavingIndex + 2];
  if (offset <= -pavingHalf) {
    const t = Math.min(1, (-offset - pavingHalf) / SIDEWALK_WIDTH);
    return paving[pavingIndex + 1] + t * (paving[pavingIndex] - paving[pavingIndex + 1]);
  }
  if (offset >= pavingHalf) {
    const t = Math.min(1, (offset - pavingHalf) / SIDEWALK_WIDTH);
    return paving[pavingIndex + 2] + t * (paving[pavingIndex + 3] - paving[pavingIndex + 2]);
  }
  return paving[pavingIndex + 1] + (offset + pavingHalf) / (2 * pavingHalf) * (paving[pavingIndex + 2] - paving[pavingIndex + 1]);
}

// Keep the ordinary street's topology. The shared cross-sections first
// clear the terrain at their edges. Each incident triangle then contributes
// its exact remaining shortfall to its three corners.
function fitPavingProfile(sections, half, left, right, support, ground, lift) {
  const offsets = [-half - SIDEWALK_WIDTH, -half, half, half + SIDEWALK_WIDTH];
  const low = right ? 0 : 1, high = left ? 3 : 2;
  const length = sections.length;
  // The profile is read while emitting this way's road, sidewalks and tracks.
  // The street layout keeps the original grade for its ownership queries.
  const { coords, raise, residual, ground: groundHeights, facets, across, along } =
    support.profileWorkspace(length * PROFILE_STRIDE);
  const protectedCell = support.protectedCell;
  const scale = support.scale;
  for (let i = 0; i < length; i++) {
    const { x, y, h, lx, ly, rx, ry } = sections[i];
    const start = i * (PROFILE_STRIDE * 3);
    const base = h + lift;
    for (let side = low; side <= high; side++) {
      const at = start + side * 3, offset = offsets[side];
      const e = x + offset * (side < 2 ? rx : lx);
      const n = y + offset * (side < 2 ? ry : ly);
      coords[at] = e * scale;
      coords[at + 1] = n * scale;
      coords[at + 2] = ground ? ground(e, n) + lift : base;
    }
  }
  let adjusted = false;
  for (let i = 1; i < length; i++) {
    along.fill(-Infinity);
    for (let side = low; side < high; side++) {
      const a = (i - 1) * PROFILE_STRIDE + side, b = a + PROFILE_STRIDE;
      const a3 = a * 3, b3 = b * 3;
      const kerb = side === 1 ? 0 : KERB_RISE, tolerance = BURIED_TOLERANCE + kerb;
      // The height of an intersecting terrain facet cannot exceed its
      // highest grid node. Sample only the corners of potentially low bands.
      const needsSupport = support.spanSupport(coords, a3, b3, tolerance);
      if (!needsSupport) continue;
      for (let corner = 0; corner < 4; corner++) {
        const index = a + (corner & 1) * PROFILE_STRIDE + (corner >> 1);
        if (facets[index] !== UNSAMPLED_FACET) continue;
        const at = index * 3;
        const h = groundHeights[index] = support.gridSample(coords[at], coords[at + 1], facets, index);
        const base = coords[at + 2], slot = index % PROFILE_STRIDE;
        const deficit = h - base - (slot === 0 || slot === 3 ? KERB_RISE : 0);
        if (!(deficit > BURIED_TOLERANCE)) continue;
        const section = sections[i - 1 + (corner & 1)], offset = offsets[slot];
        if (protectedCell?.(lateralX(section, offset), lateralY(section, offset))) facets[index] = -1;
        else {
          raise[index] = deficit + PAVEMENT_CLEARANCE;
          coords[at + 2] = base + raise[index];
          adjusted = true;
        }
      }
      // On a single terrain facet the maximum of the two affine surfaces
      // is at a corner, which has already obtained its support.
      const sameFacet = facets[a] >= 0 && facets[a] === facets[b + 1];
      const firstClear = sameFacet && facets[a] === facets[b];
      const secondClear = sameFacet && facets[a] === facets[a + 1];
      if (firstClear && secondClear || needsSupport < 0) continue;
      // The kerb gives sidewalk bands enough headroom to make the sloped
      // bound useful. Carriageway bands go directly to the exact probes.
      if (kerb && support.spanClearsTerrain(coords, a3, b3, tolerance)) continue;
      // Carriageways and sidewalks share longitudinal edges. Consecutive
      // spans share cross-sections, and the two triangles share a diagonal.
      const diagonal = support.segmentDeficit(coords, groundHeights, facets, a, b + 1);
      let first = tolerance, second = tolerance;
      if (!firstClear) {
        if (along[side] === -Infinity) along[side] = support.segmentDeficit(coords, groundHeights, facets, a, b);
        across[b] = support.segmentDeficit(coords, groundHeights, facets, b, b + 1);
        first = support.gridNodeDeficit(coords, a3, b3, b3 + 3, Math.max(diagonal, along[side], across[b]));
      }
      if (!secondClear) {
        along[side + 1] = support.segmentDeficit(coords, groundHeights, facets, a + 1, b + 1);
        if (across[a] === -Infinity) across[a] = support.segmentDeficit(coords, groundHeights, facets, a, a + 1);
        second = support.gridNodeDeficit(coords, a3, b3 + 3, a3 + 3, Math.max(diagonal, along[side + 1], across[a]));
      }
      if (first > tolerance) {
        adjusted = true;
        const lift = first - kerb + PAVEMENT_CLEARANCE;
        residual[a] = Math.max(residual[a], lift);
        residual[b] = Math.max(residual[b], lift);
        residual[b + 1] = Math.max(residual[b + 1], lift);
      }
      if (second > tolerance) {
        adjusted = true;
        const lift = second - kerb + PAVEMENT_CLEARANCE;
        residual[a] = Math.max(residual[a], lift);
        residual[b + 1] = Math.max(residual[b + 1], lift);
        residual[a + 1] = Math.max(residual[a + 1], lift);
      }
    }
  }
  if (!adjusted) return;
  for (let i = 0; i < length; i++) {
    const start = i * PROFILE_STRIDE;
    for (let side = low; side <= high; side++) {
      raise[start + side] += residual[start + side];
    }
  }
  for (let i = 0; i < length; i++) {
    const start = i * PROFILE_STRIDE;
    if (!(raise[start] || raise[start + 1] || raise[start + 2] || raise[start + 3])) continue;
    const section = sections[i];
    // The emitters finish this way before the next profile reuses the buffer.
    section.paving = raise;
    section.pavingIndex = start;
    section.pavingHalf = half;
  }
}

function clippedRibbon(writer, sections, right, left, height, style, light, ground, squares, cuts, drape, support, clearance) {
  const start = writer.vertexCount;
  const across = writer.key === 'gnd.calcada' ? [] : undefined;
  const scratch = writer.ribbonClip ??= new RibbonClip();
  const gradient = (drape || support) && new Float64Array(2);
  let pair, lightingRun = 0;
  let startDistance, span, startWeight, endWeight, step, raised;
  let repaired = false;
  function write(at, keepGrade) {
    const slot = at >>> 3;
    // At a transition the same staged corner can belong to a clipped
    // support face and to a neighbouring span that kept the original grade.
    const run = lightingRun * 4 + Number(Boolean(keepGrade)) + 2 * Number(Boolean(raised));
    if (scratch.runs[slot] === run) return scratch.indices[slot];
    const data = scratch.coords;
    let weight = 0;
    if (drape && step && !keepGrade) {
      const mix = span > 0 ? Math.max(0, Math.min(1, (data[at + 6] - startDistance) / span)) : 0;
      weight = startWeight + (endWeight - startWeight) * mix;
    }
    const index = weight || raised && !keepGrade ?
      supportedRoadVertex(writer, data, at, style, height, support ?? drape, gradient, weight, raised ? clearance : -Infinity) :
      writer.roadVertex(data, at, style[0], style[1]);
    // Clip fragments share their vertex records inside one lamp run.
    scratch.runs[slot] = run;
    scratch.indices[slot] = index;
    if (across) across.push(data[at + 7]);
    if (pair) light.pools.add(writer, index, 1, pair);
    return index;
  }
  ribbonPair(null, sections[0], right, left, height, style, sectionGrade(sections, 0), 1, ground, scratch, 0);
  for (let i = 1; i < sections.length; i++) {
    const nextPair = light?.pairs[i] || undefined;
    if (pair !== nextPair) lightingRun++;
    pair = nextPair;
    const previous = (i - 1) % 2 * 16, next = i % 2 * 16;
    if (drape) {
      startDistance = sections[i - 1].distance;
      span = sections[i].distance - startDistance;
      startWeight = sections[i - 1].drape;
      endWeight = sections[i].drape;
    }
    ribbonPair(null, sections[i], right, left, height, style, sectionGrade(sections, i), 1, ground, scratch, next);
    const data = scratch.coords, check = BURIED_TOLERANCE - (clearance - PAVEMENT_CLEARANCE);
    raised = support && !(startWeight === 1 && endWeight === 1) &&
      (support.triangleDeficit(data, previous, next, next + 8, check, check) > check ||
       support.triangleDeficit(data, previous, next + 8, previous + 8, check, check) > check);
    repaired ||= Boolean(raised);
    step = raised ? support.step : startWeight || endWeight ? drape.step : 0;
    const strips = cuts?.(sections[i - 1], sections[i]);
    const nearby = squares && squareTouchesRibbon(squares, scratch.coords, previous, next, next + 8, previous + 8)
      ? squares : undefined;
    if (!nearby && !strips && !step) {
      const a = write(previous), b = write(next), c = write(next + 8), d = write(previous + 8);
      writer.quad(a, b, c, d);
    } else {
      const protectedCell = raised && support.protectedCell;
      emitClippedTriangle(writer, previous, next, next + 8, nearby, write, strips, scratch, 8, step, protectedCell);
      emitClippedTriangle(writer, previous, next + 8, previous + 8, nearby, write, strips, scratch, 8, step, protectedCell);
    }
  }
  if (across?.length) {
    (writer.pavingRibbons ??= []).push({ start, end: writer.vertexCount, width: left - right, right, across });
  }
  return repaired;
}

function ribbon(writer, sections, right, left, height, style = DEFAULT_STYLE, face = 1, light, ground, squares, cuts, drape, support) {
  const clearance = PAVEMENT_CLEARANCE + (height === SIDEWALK_TOP ? SIDEWALK_TOP - ROAD_LIFT : 0);
  if (squares || cuts || drape) {
    return clippedRibbon(writer, sections, right, left, height, style, light, ground, squares, cuts, drape, support, clearance);
  }
  const start = writer.vertexCount;
  let previous = -1;
  let previousPair;
  for (let i = 1; i < sections.length; i++) {
    const pair = light?.pairs[i];
    if (previous === -1 || previousPair !== pair) {
      previous = ribbonPair(writer, sections[i - 1], right, left, height, style, sectionGrade(sections, i - 1), face, ground);
      if (pair) light.pools.add(writer, previous, 2, pair);
    }
    const next = ribbonPair(writer, sections[i], right, left, height, style, sectionGrade(sections, i), face, ground);
    if (pair) light.pools.add(writer, next, 2, pair);
    if (face > 0) writer.quad(previous, next, next + 1, previous + 1);
    else writer.quad(previous, previous + 1, next + 1, next);
    previous = next;
    previousPair = pair;
  }
  if (writer.key === 'gnd.calcada' && writer.vertexCount > start) {
    (writer.pavingRibbons ??= []).push({ start, end: writer.vertexCount, width: left - right });
  }
}

function wallFace(writer, ax, ay, bx, by, lowA, highA, lowB, highB, side, style = 0) {
  const dx = bx - ax;
  const dy = by - ay;
  const length = Math.sqrt(dx * dx + dy * dy);
  if (length < 1e-6) return;
  const nx = -side * dy / length;
  const nz = -side * dx / length;
  const i = writer.vertex(ax, ay, lowA, nx, 0, nz, 0, 0, style);
  writer.vertex(bx, by, lowB, nx, 0, nz, 0, 0, style);
  writer.vertex(bx, by, highB, nx, 0, nz, 0, 0, style);
  writer.vertex(ax, ay, highA, nx, 0, nz, 0, 0, style);
  if (side > 0) writer.quad(i, i + 3, i + 2, i + 1);
  else writer.quad(i, i + 1, i + 2, i + 3);
}

function retainJunctionRamp(batch, sections, half, left, right, sample, style) {
  const wall = batch.get('gnd.kerb');
  for (const [side, walk] of [[-1, right], [1, left]]) {
    const offset = side * (half + (walk ? SIDEWALK_WIDTH : 0));
    const lift = walk ? SIDEWALK_TOP : ROAD_LIFT;
    for (let i = 1; i < sections.length; i++) {
      const a = sections[i - 1], b = sections[i];
      const ax = lateralX(a, offset), ay = lateralY(a, offset);
      const bx = lateralX(b, offset), by = lateralY(b, offset);
      const highA = a.h + lift, highB = b.h + lift;
      const lowA = Math.min(highA, sample(ax, ay) - 0.04);
      const lowB = Math.min(highB, sample(bx, by) - 0.04);
      if (highA > lowA + 0.01 || highB > lowB + 0.01) {
        wallFace(wall, ax, ay, bx, by, lowA, highA, lowB, highB, side, style);
      }
    }
  }
}

function clippedStripWall(writer, sections, offset, low, high, side, style, squares, support, drape) {
  const scratch = writer.ribbonClip ??= new RibbonClip();
  let nx, nz, ax, ay, bx, by, length2, a, b;
  function write(at, keepGrade) {
    const data = scratch.coords;
    const x = data[at], y = data[at + 1];
    let h = data[at + 2];
    if (support && !keepGrade) {
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / length2));
      const weight = drape ? a.drape + t * (b.drape - a.drape) : 0;
      const ground = support.sample(x, y), lift = data[at + 3];
      if (lift >= ROAD_LIFT) h = Math.max(h * (1 - weight) + (ground + lift) * weight,
        ground + PAVEMENT_CLEARANCE + lift - ROAD_LIFT);
    }
    return writer.vertex(x, y, h, nx, 0, nz, 0, 0, style);
  }
  for (let i = 1; i < sections.length; i++) {
    a = sections[i - 1]; b = sections[i];
    ax = lateralX(a, offset); ay = lateralY(a, offset);
    bx = lateralX(b, offset); by = lateralY(b, offset);
    length2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const length = Math.sqrt(length2);
    if (length < 1e-6) continue;
    nx = -side * (by - ay) / length;
    nz = -side * (bx - ax) / length;
    const data = scratch.coords;
    data[0] = data[8] = ax; data[1] = data[9] = ay;
    data[16] = data[24] = bx; data[17] = data[25] = by;
    const shiftA = a.paving ? pavingOffset(a, offset) : 0, shiftB = b.paving ? pavingOffset(b, offset) : 0;
    data[2] = a.h + low + shiftA; data[10] = a.h + high + shiftA;
    data[18] = b.h + low + shiftB; data[26] = b.h + high + shiftB;
    data[3] = data[19] = low; data[11] = data[27] = high;
    const nearby = squares && squareTouchesRibbon(squares, data, 0, 16, 8, 24) ? squares : undefined;
    emitClippedTriangle(writer, 0, side > 0 ? 8 : 16, 24, nearby, write, undefined, scratch,
      support ? 4 : 3, support?.step, support?.protectedCell);
    emitClippedTriangle(writer, 0, 24, side > 0 ? 16 : 8, nearby, write, undefined, scratch,
      support ? 4 : 3, support?.step, support?.protectedCell);
  }
}

function stripWall(writer, sections, offset, low, high, side, style = 0, squares, support, drape) {
  if (squares || support) return clippedStripWall(writer, sections, offset, low, high, side, style, squares, support, drape);
  let end = -1;
  let endNx, endNz;
  const first = sections[0];
  if (!first) return;
  let x = lateralX(first, offset), y = lateralY(first, offset), h = first.h + (first.paving ? pavingOffset(first, offset) : 0);
  for (let i = 1; i < sections.length; i++) {
    const b = sections[i];
    const ax = x, ay = y, ah = h;
    x = lateralX(b, offset);
    y = lateralY(b, offset);
    h = b.h + (b.paving ? pavingOffset(b, offset) : 0);
    const dx = x - ax, dy = y - ay;
    const length = Math.sqrt(dx * dx + dy * dy);
    if (length < 1e-6) {
      end = -1;
      continue;
    }
    const packedX = Math.round((-side * dy / length) * 127);
    const packedZ = Math.round((-side * dx / length) * 127);
    // Keep sharp corners split. Collinear segments share the two joint vertices.
    let start = end;
    if (start < 0 || packedX !== endNx || packedZ !== endNz) {
      start = writer.roadWallPair(ax, ay, ah + low, ah + high, packedX, packedZ, style);
    }
    end = writer.roadWallPair(x, y, h + low, h + high, packedX, packedZ, style);
    endNx = packedX;
    endNz = packedZ;
    if (side > 0) writer.quad(start, start + 1, end + 1, end);
    else writer.quad(start, end, end + 1, start + 1);
  }
}

function box(writer, x, y, dx, dy, length, width, bottom, top, cap = true) {
  const ex = dx * length * 0.5;
  const ey = dy * length * 0.5;
  const nx = -dy * width * 0.5;
  const ny = dx * width * 0.5;
  const ax = x - ex - nx, ay = y - ey - ny;
  const bx = x + ex - nx, by = y + ey - ny;
  const cx = x + ex + nx, cy = y + ey + ny;
  const fx = x - ex + nx, fy = y - ey + ny;
  if (cap) {
    const i = writer.vertex(ax, ay, top);
    writer.vertex(bx, by, top);
    writer.vertex(cx, cy, top);
    writer.vertex(fx, fy, top);
    writer.quad(i, i + 1, i + 2, i + 3);
  }
  wallFace(writer, ax, ay, bx, by, bottom, top, bottom, top, -1);
  wallFace(writer, bx, by, cx, cy, bottom, top, bottom, top, -1);
  wallFace(writer, cx, cy, fx, fy, bottom, top, bottom, top, -1);
  wallFace(writer, fx, fy, ax, ay, bottom, top, bottom, top, -1);
}

function sidewalk(batch, sections, side, half, pattern, kerbStyle, light, squares, layout, entry, drape, support, frontage, size, fans) {
  const inner = side * half;
  const outer = side * (half + SIDEWALK_WIDTH);
  const low = Math.min(inner, outer), high = Math.max(inner, outer);
  const source = light?.sections ?? sections;
  const fan = fans && pattern === PAVING.DIAGONAL && hasLimestoneFan(entry.road.id, side);
  let run, pairs, clipped = false;
  function emit(top, walls, lighting) {
    const kerb = !entry.slopeDraped && batch.get('gnd.kerb');
    if (kerb && entry.paint) {
      const ramp = crossingWalk(entry, top, lighting, interpolateSection);
      if (ramp) {
        top = walls = ramp.sections;
        lighting = ramp.lighting;
      }
    }
    const writer = batch.get('gnd.calcada');
    const first = writer.vertexCount;
    const repaired = ribbon(writer, top, low, high, kerb ? SIDEWALK_TOP : ROAD_LIFT, [pattern, 0],
      1, lighting, undefined, squares, undefined, drape, support);
    if (writer.vertexCount > first) {
      const ribbon = writer.pavingRibbons.at(-1);
      if (frontage) ribbon.join = { field: frontage, size, side };
      if (fan) ribbon.fan = true;
    }
    if (!kerb) return;
    const wallSupport = repaired || drape ? support : undefined;
    const wallSections = wallSupport || top.some(section => section.paving) ? top : walls;
    stripWall(kerb, wallSections, inner, ROAD_LIFT, SIDEWALK_TOP, -side, kerbStyle, squares, wallSupport, drape);
    stripWall(kerb, wallSections, outer, -0.08, SIDEWALK_TOP, side, kerbStyle, squares, wallSupport, drape);
  }
  function flush() {
    if (!run) return;
    emit(run, run, pairs && { pools: light.pools, pairs });
    run = pairs = undefined;
  }
  function append(i, first, last) {
    const a = source[i - 1], b = source[i];
    if (!run) {
      run = [first === 0 ? a : interpolateSection(a, b, first, a.h + first * (b.h - a.h))];
      if (light) pairs = [0];
    }
    run.push(last === 1 ? b : interpolateSection(a, b, last, a.h + last * (b.h - a.h)));
    pairs?.push(light.pairs[i]);
  }
  for (let i = 1; i < source.length; i++) {
    let clear = layout.sidewalkIntervals(entry, low, high, source[i - 1], source[i]);
    if (entry.railCut) clear = entry.railCut(clear, source[i - 1], source[i], low, high);
    if (!clear) {
      if (clipped) append(i, 0, 1);
      continue;
    }
    if (!clipped && i > 1) {
      run = source.slice(0, i);
      pairs = light?.pairs.slice(0, i);
    }
    clipped = true;
    if (clear[0] !== 0) flush();
    for (let j = 0; j < clear.length; j += 2) {
      const first = clear[j], last = clear[j + 1];
      append(i, first, last);
      if (last < 1) flush();
    }
  }
  if (clipped) flush();
  else emit(source, sections, light);
}

function rails(batch, path, gauge, embedded, detail, sections = path.sections, lines) {
  const rail = batch.get('gnd.rail');
  const shine = !embedded && railwayDetail && gauge<=2.1;
  const base = embedded ? ROAD_LIFT : 0.09;
  const bed = embedded && gauge>=0.8 && gauge<=1.5 && (carrisBed(batch) || portoBed(batch));
  for (const side of [-1, 1]) {
    if (lines) sections = lines[side<0 ? 0 : 1];
    const centre = gauge * 0.5 * side;
    const right = centre - 0.035;
    const left = centre + 0.035;
    const top = base + (bed ? 0.009 : embedded ? embeddedRail.rise : 0.085);
    ribbon(rail, sections, right, left, top, shine ? [0,3] : DEFAULT_STYLE);
    if (shine && detail) ribbon(rail, sections, centre-0.09, centre+0.09, base+0.006, [0,4]);
    if (bed) {
      // Reuse the two below-grade wall strips for inset stone courses.
      // Keep the head, guard and groove clear of the 5 mm stone crown.
      const lip = embeddedRail.guard + embeddedRail.halfLip;
      ribbon(rail, sections, centre-courseWidth(gauge), centre-(side>0?lip:0.035), base+0.005, [0,2]);
      ribbon(rail, sections, centre+(side>0?0.035:lip), centre+courseWidth(gauge), base+0.005, [0,2]);
    } else {
      const first=rail.vertexCount;
      stripWall(rail, sections, right, base - 0.025, top, -1);
      stripWall(rail, sections, left, base - 0.025, top, 1);
      if (shine) rail.data.fill(4,first,rail.vertexCount);
    }
    if (embedded) {
      const groove = centre - side * embeddedRail.groove;
      const guard = centre - side * embeddedRail.guard;
      ribbon(rail, sections, groove - embeddedRail.halfSlot, groove + embeddedRail.halfSlot,
        base + (bed ? 0.003 : embeddedRail.slotRise), [0, 1]);
      ribbon(rail, sections, guard - embeddedRail.halfLip, guard + embeddedRail.halfLip, top);
    }
  }
  if (embedded || detail === 0) return;
  const sleeper = batch.get('gnd.kerb');
  let index = 0;
  for (let d = 0.35; d < path.length; d += 0.65) {
    const p = pointAlong(path, d, index);
    index = p.index;
    const first=sleeper.vertexCount;
    box(sleeper, p.x, p.y, p.dx, p.dy, shine?0.27:0.24, gauge + 0.7, p.h + 0.01, p.h + 0.09);
    if (shine) {
      sleeper.data.fill(24,first,first+4);
      sleeper.data.fill(25,first+4,sleeper.vertexCount);
    }
  }
}

function sharedDeckRails(batch, path, gauge) {
  const rail = batch.get('gnd.rail');
  for (const side of [-1, 1]) {
    const centre = gauge * 0.5 * side;
    ribbon(rail, path.sections, centre - 0.035, centre + 0.035, 0.175, [0, 3]);
    const groove = centre - side * 0.073;
    ribbon(rail, path.sections, groove - 0.038, groove + 0.038, 0.154, [0, 1]);
  }
}

function tram(batch, entry, layout, region, surface, detail, tracks) {
  const { path, half, width } = entry;
  const cuts = layout.carriagewayCuts(entry, -half, half);
  const source = path.sections;
  let first = 0, bedding;
  function bed(last) {
    const key = SURFACE_KEY[bedding] ?? 'gnd.asphalt';
    const style = key === 'gnd.sett' ? [region.sett, 0] : key === 'gnd.calcada' ? [region.calcada, 0] :
      bedding === SURF.GRAVEL || bedding === SURF.SAND ? LOOSE_AGGREGATE : DEFAULT_STYLE;
    ribbon(batch.get(key), source.slice(first, last + 1), -half, half, ROAD_LIFT, style,
      1, undefined, undefined, undefined, cuts);
  }
  for (let i = 1; i < source.length; i++) {
    const a = source[i - 1], b = source[i];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    const street = length > 0 && layout.streetAt(entry, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5, (a.h + b.h) * 0.5,
      dx / length, dy / length, half, 0.72);
    const next = street?.surface ?? surface;
    if (bedding !== undefined && next !== bedding) {
      bed(i - 1);
      first = i - 1;
    }
    bedding = next;
  }
  bed(source.length - 1);
  const sections = source.map((section, i) => {
    const a = source[Math.max(0, i - 1)], b = source[Math.min(source.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const support = length > 0 && layout.streetAt(entry, section.x, section.y, section.h,
      (b.x - a.x) / length, (b.y - a.y) / length);
    return support ? { ...section, h: support.h } : section;
  });
  if (tracks) {
    batch.get('gnd.rail');
    tracks.push({path,sections,width});
  } else rails(batch, { ...path, sections }, width, true, detail);
}

function interpolateSection(a, b, t, height, section = {}) {
  section.x = a.x + (b.x - a.x) * t;
  section.y = a.y + (b.y - a.y) * t;
  section.h = height;
  section.distance = a.distance + (b.distance - a.distance) * t;
  section.lx = a.lx + (b.lx - a.lx) * t;
  section.ly = a.ly + (b.ly - a.ly) * t;
  section.rx = a.rx + (b.rx - a.rx) * t;
  section.ry = a.ry + (b.ry - a.ry) * t;
  if (a.drape !== undefined) section.drape = a.drape + (b.drape - a.drape) * t;
  if (a.paving || b.paving) {
    section.pavingHalf = a.pavingHalf ?? b.pavingHalf;
    section.paving = new Float64Array(PROFILE_STRIDE);
    section.pavingIndex = 0;
    for (let i = 0; i < PROFILE_STRIDE; i++) {
      const from = a.paving ? a.paving[a.pavingIndex + i] : 0;
      const to = b.paving ? b.paving[b.pavingIndex + i] : 0;
      section.paving[i] = from + (to - from) * t;
    }
  }
  return section;
}

function stairs(writer, sections, half, style, light, support) {
  const pair = writer.pairWorkspace ??= new Float64Array(16);
  pair[3] = 0; pair[4] = 1; pair[5] = 0;
  pair[7] = -half; pair[15] = half;
  const [pattern, tint] = style;
  for (let i = 1; i < sections.length; i++) {
    const a = sections[i - 1];
    const b = sections[i];
    const rise = b.h - a.h;
    const count = Math.max(1, Math.min(Math.ceil(Math.abs(rise) / 0.17), Math.floor((b.distance - a.distance) / 0.23)));
    let rx = lateralX(a, -half), ry = lateralY(a, -half);
    let lx = lateralX(a, half), ly = lateralY(a, half);
    let distance = a.distance;
    for (let step = 0; step < count; step++) {
      const h0 = a.h + rise * step / count;
      const h1 = a.h + rise * (step + 1) / count;
      let height = Math.max(h0, h1);
      const t = (step + 1) / count;
      const x = a.x + (b.x - a.x) * t, y = a.y + (b.y - a.y) * t;
      const nextRx = x + -half * (a.rx + (b.rx - a.rx) * t);
      const nextRy = y + -half * (a.ry + (b.ry - a.ry) * t);
      const nextLx = x + half * (a.lx + (b.lx - a.lx) * t);
      const nextLy = y + half * (a.ly + (b.ly - a.ly) * t);
      if (support) height = supportedTread(support, rx, ry, nextRx, nextRy, nextLx, nextLy, lx, ly, height);
      const top = height + ROAD_LIFT;
      pair[0] = rx; pair[1] = ry; pair[2] = top; pair[6] = distance;
      pair[8] = lx; pair[9] = ly; pair[10] = top;
      const j = writer.roadPairFrom(pair, pattern, tint);
      const nextDistance = a.distance + (b.distance - a.distance) * t;
      pair[0] = nextRx; pair[1] = nextRy; pair[6] = nextDistance;
      pair[8] = nextLx; pair[9] = nextLy;
      writer.roadPairFrom(pair, pattern, tint);
      if (light?.pairs[i]) light.pools.add(writer, j, 4, light.pairs[i]);
      writer.quad(j, j + 2, j + 3, j + 1);
      if (height > Math.min(h0, h1)) {
        const bottom = Math.min(h0, h1) + ROAD_LIFT;
        if (rise > 0) wallFace(writer, rx, ry, lx, ly, bottom, top, bottom, top, 1, style[0]);
        else wallFace(writer, nextRx, nextRy, nextLx, nextLy, bottom, top, bottom, top, -1, style[0]);
      }
      rx = nextRx; ry = nextRy; lx = nextLx; ly = nextLy;
      distance = nextDistance;
    }
  }
}

function supportedTread(support, rx, ry, nextRx, nextRy, nextLx, nextLy, lx, ly, height) {
  const coords = support.tread;
  coords[0] = rx; coords[1] = ry;
  coords[3] = nextRx; coords[4] = nextRy;
  coords[6] = nextLx; coords[7] = nextLy;
  coords[9] = lx; coords[10] = ly;
  coords[2] = coords[5] = coords[8] = coords[11] = height + ROAD_LIFT;
  if (!support.mayIntrude(coords, 0, 3, 6, 9, BURIED_TOLERANCE)) return height;
  const first = support.triangleDeficit(coords, 0, 3, 6, BURIED_TOLERANCE, Infinity);
  const deficit = support.triangleDeficit(coords, 0, 6, 9, first, Infinity);
  return deficit > BURIED_TOLERANCE ? height + (deficit + PAVEMENT_CLEARANCE) : height;
}

const STAIR_FLIGHT_RISERS = 11;
const STAIR_NOSING = PAVING_MOTIF.LIMESTONE_NOSING;
// The shared style also covers the Castelo and Mouraria hills. Largo da Sé
// and the Arco das Portas do Mar mark the western entrance to Alfama.
const [ALFAMA_WEST] = project(ZONE.MAINLAND, -9.1336, 38.7103);
const [, ALFAMA_NORTH] = project(ZONE.MAINLAND, -9.128, 38.7141);

function stairGrade(a, b) {
  const rise = b.h - a.h;
  return Math.abs(rise) < 0.025 ? 0 : Math.sign(rise);
}

// Keep the landing rhythm across OSM nodes and DEM subdivisions. The
// geometry keeps every offset-polyline corner inside its tread or landing.
function stairTreads(sections) {
  const treads = [];
  let first = 0, direction = stairGrade(sections[0], sections[1]);
  for (let i = 1; i < sections.length; i++) {
    const next = i + 1 < sections.length && stairGrade(sections[i], sections[i + 1]);
    if (i + 1 < sections.length && (next === direction || sections[i + 1].distance === sections[i].distance)) continue;
    const start = sections[first], finish = sections[i];
    const length = finish.distance - start.distance;
    if (length > 1e-5) {
      const desired = Math.ceil(Math.abs(finish.h - start.h) / 0.17);
      const capacity = Math.floor((length + 0.75) / (0.23 + 0.75 / STAIR_FLIGHT_RISERS));
      const count = direction ? Math.max(1, Math.min(desired, capacity, Math.floor(length / 0.23))) : 1;
      const landings = Math.floor((count - 1) / STAIR_FLIGHT_RISERS);
      const extra = landings ? Math.min(0.75, (length - count * 0.23) / landings) : 0;
      const treadLength = (length - landings * extra) / count;
      let segment = first + 1, row = start;
      for (let step = 1; step <= count; step++) {
        const from = row.distance;
        // Anchor the cycle to the foot of the stairs in either OSM direction.
        const fromFoot = direction < 0 ? count + 1 - step : step;
        const landing = fromFoot < count && fromFoot % STAIR_FLIGHT_RISERS === 0;
        const end = step === count ? finish.distance : from + treadLength + (landing ? extra : 0);
        const border = Math.min(0.075, (end - from) * 0.4);
        const nose = direction > 0 ? from + border : end - border;
        const rows = [row];
        if (direction) appendUntil(nose, rows);
        appendUntil(end, rows);
        const h = Math.max(rows[0].h, row.h);
        treads.push({ rows, h, direction, nose });
      }

      function appendUntil(distance, rows) {
        while (segment <= i && sections[segment].distance <= distance + 1e-7) rows.push(row = sections[segment++]);
        if (row.distance >= distance - 1e-7) return;
        const a = sections[segment - 1], b = sections[segment];
        const t = (distance - a.distance) / (b.distance - a.distance);
        rows.push(row = interpolateSection(a, b, t, a.h + t * (b.h - a.h)));
      }
    }
    first = i;
    direction = next;
  }
  return treads;
}

function escadinhas(writer, batch, sections, half, light, support) {
  const treads = stairTreads(sections);
  let previous = sections[0].h + ROAD_LIFT, lamp = 1;
  for (const tread of treads) {
    const { rows, direction, nose } = tread;
    const middle = (rows[0].distance + rows.at(-1).distance) * 0.5;
    while (light && lamp + 1 < light.sections.length && light.sections[lamp].distance < middle) lamp++;
    const pair = light?.pairs[lamp];
    let height = tread.h;
    if (support) for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      height = supportedTread(support, lateralX(a, -half), lateralY(a, -half), lateralX(b, -half), lateralY(b, -half),
        lateralX(b, half), lateralY(b, half), lateralX(a, half), lateralY(a, half), height);
    }
    tread.top = height + ROAD_LIFT;
    stairRiser(writer, rows[0], half, previous, tread.top, light, pair);
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1], b = rows[i];
      const stone = direction > 0 && b.distance <= nose + 1e-7 || direction < 0 && a.distance >= nose - 1e-7;
      const style = stone ? STAIR_NOSING : PAVING.DIAGONAL;
      const start = stairRow(writer, a, half, tread.top, style);
      stairRow(writer, b, half, tread.top, style);
      writer.quad(start, start + 2, start + 3, start + 1);
      if (pair) light.pools.add(writer, start, 4, pair);
    }
    previous = tread.top;
  }
  const end = sections.at(-1);
  stairRiser(writer, end, half, previous, end.h + ROAD_LIFT, light, light?.pairs[lamp]);
  if (half >= 1 && treads.some(tread => tread.direction)) {
    stairHandrail(batch.get('gnd.rail'), sections, treads);
  }
}

function stairRow(writer, row, half, height, style) {
  return writer.roadPair(lateralX(row, -half), lateralY(row, -half), height, lateralX(row, half), lateralY(row, half),
    height, 0, 1, 0, row.distance, -half, half, style, 0);
}

function stairRiser(writer, row, half, before, after, light, pair) {
  if (Math.abs(after - before) < 1e-4) return;
  const start = writer.vertexCount;
  const low = Math.min(before, after), high = Math.max(before, after);
  wallFace(writer, lateralX(row, -half), lateralY(row, -half), lateralX(row, half), lateralY(row, half),
    low, high, low, high, after > before ? 1 : -1, PAVING.DIAGONAL);
  if (pair && writer.vertexCount > start) light.pools.add(writer, start, 4, pair);
}

const RAIL_HEIGHT = 0.92;
const RAIL_HALF = 0.024;

function stairHandrail(writer, sections, treads) {
  const length = sections.at(-1).distance;
  const intervals = Math.max(1, Math.ceil(length / 2.2));
  let segment = 1, support = 0, previous;
  for (let i = 0; i <= intervals; i++) {
    const distance = length * i / intervals;
    while (segment < sections.length - 1 && sections[segment].distance < distance) {
      const corner = sections[segment++];
      if (previous && corner.distance > previous.distance + 1e-6) addBeam(railRow(corner));
    }
    const a = sections[segment - 1], b = sections[segment];
    const t = Math.max(0, Math.min(1, (distance - a.distance) / (b.distance - a.distance || 1)));
    const row = railRow(interpolateSection(a, b, t, a.h + (b.h - a.h) * t));
    if (!previous || row.distance > previous.distance + 1e-6) addBeam(row);
    const { x, y, top } = row;
    ironPrism(writer, [x - 0.018, y, top - RAIL_HEIGHT], [x + 0.018, y, top - RAIL_HEIGHT],
      [x + 0.018, y, top], [x - 0.018, y, top], 0, 0.018);
  }

  function railRow(row) {
    while (support < treads.length - 1 && treads[support].rows.at(-1).distance <= row.distance + 1e-7) support++;
    return { ...row, top: treads[support].top + RAIL_HEIGHT };
  }

  function addBeam(row) {
    if (previous) {
      const dx = row.x - previous.x, dy = row.y - previous.y, span = Math.hypot(dx, dy);
      if (span > 1e-6) ironPrism(writer, [previous.x, previous.y, previous.top - 2 * RAIL_HALF],
        [row.x, row.y, row.top - 2 * RAIL_HALF], [row.x, row.y, row.top], [previous.x, previous.y, previous.top],
        -RAIL_HALF * dy / span, RAIL_HALF * dx / span);
    }
    previous = row;
  }
}

function ironPrism(writer, a, b, c, d, x, y) {
  const negative = [a, b, c, d].map(p => [p[0] - x, p[1] - y, p[2]]);
  const positive = [a, b, c, d].map(p => [p[0] + x, p[1] + y, p[2]]);
  face(negative[0], negative[1], negative[2], negative[3]);
  face(positive[0], positive[3], positive[2], positive[1]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    face(negative[j], negative[i], positive[i], positive[j]);
  }
  function face(p, q, r, s) {
    const u = [q[0] - p[0], q[2] - p[2], p[1] - q[1]];
    const v = [r[0] - p[0], r[2] - p[2], p[1] - r[1]];
    const nx = u[1] * v[2] - u[2] * v[1], ny = u[2] * v[0] - u[0] * v[2], nz = u[0] * v[1] - u[1] * v[0];
    const span = Math.hypot(nx, ny, nz);
    if (span < 1e-9) return;
    const start = writer.vertexCount;
    for (const [e, n, h] of [p, q, r, s]) writer.vertex(e, n, h, nx / span, ny / span, nz / span, 0, 0, 0, 1);
    writer.quad(start, start + 1, start + 2, start + 3);
  }
}

// Timber paths on piles have open sides. Use the existing bridge batch,
// with one post at each end of a run and a deeper pile every second span.
function boardwalk(batch,path,half,sample) {
  const wood=batch.get('gnd.kerb');
  const first=wood.vertexCount;
  const deck=ROAD_LIFT, base=deck-0.21, high=deck+1.05;
  ribbon(wood,path.sections,-half,half,base,DEFAULT_STYLE,-1);
  const runs=Math.max(1,Math.ceil(path.length/2.65));
  for (const side of [-1,1]) {
    const outer=side*half, inner=side*(half-0.112);
    stripWall(wood,path.sections,outer,base,deck,side);
    for (const top of [high,deck+0.52]) {
      const bottom=top-0.092;
      ribbon(wood,path.sections,Math.min(inner,outer),Math.max(inner,outer),top);
      ribbon(wood,path.sections,Math.min(inner,outer),Math.max(inner,outer),bottom,DEFAULT_STYLE,-1);
      stripWall(wood,path.sections,inner,bottom,top,-side);
      stripWall(wood,path.sections,outer,bottom,top,side);
    }
    let index=0;
    for (let i=0;i<=runs;i++) {
      const d=Math.min(path.length*0.25,0.09);
      const p=pointAlong(path,d+i*(path.length-2*d)/runs,index);
      index=p.index;
      const offset=side*(half-0.058);
      const x=p.x-p.dy*offset,y=p.y+p.dx*offset;
      const low=i%2 && i!==runs ? p.h+deck-0.015 : Math.min(p.h+base,sample(x,y)-0.07);
      box(wood,x,y,p.dx,p.dy,0.118,0.098,low,p.h+high-0.046);
    }
  }
  wood.data.fill(6,first,wood.vertexCount);
}

function bridge(batch, path, half, left, right, sample, intakeAccess = false) {
  const concrete = batch.get('gnd.kerb');
  ribbon(concrete, path.sections, -half - (right ? SIDEWALK_WIDTH : 0), half + (left ? SIDEWALK_WIDTH : 0),
    -0.55, DEFAULT_STYLE, -1);
  for (const side of [-1, 1]) {
    const sidewalkWidth = (side > 0 ? left : right) ? SIDEWALK_WIDTH : 0;
    const outer = side * (half + sidewalkWidth);
    const inner = outer - side * 0.23;
    const bottom = sidewalkWidth ? SIDEWALK_TOP : ROAD_LIFT;
    const top = bottom + 0.82;
    ribbon(concrete, path.sections, Math.min(outer, inner), Math.max(outer, inner), top);
    stripWall(concrete, path.sections, inner, bottom, top, -side);
    stripWall(concrete, path.sections, outer, -0.55, top, side);
  }
  const intervals = intakeAccess ? 3 : Math.max(1, Math.round(path.length / 45));
  let index = 0;
  for (let i = 1; i < intervals; i++) {
    const p = pointAlong(path, path.length * i / intervals, index);
    index = p.index;
    const ground = sample(p.x, p.y);
    if (ground < p.h - 0.55) {
      const tall = batch.tile.level > 0 && p.h - ground > 18;
      box(concrete, p.x, p.y, p.dx, p.dy, tall ? 3.1 : 1.55, Math.max(1, half), ground - 0.1, p.h - 0.4);
      if (tall) box(concrete,p.x,p.y,p.dx,p.dy,3.8,half*1.65,p.h-2.4,p.h-0.42);
    }
  }
  if (intakeAccess) {
    const south = path.points[0].y < path.points.at(-1).y ? 0 : path.length;
    const p = pointAlong(path, south, 0), direction = south === 0 ? -1 : 1;
    // Footing and closed access landing at the intake tower's mapped end.
    // The intake machinery and tower are independent of Ground.
    const x = p.x + p.dx * direction * 0.6, y = p.y + p.dy * direction * 0.6;
    box(concrete, x, y, p.dx, p.dy, 1.2, half * 2 + 0.25, p.h - 0.58, p.h + ROAD_LIFT);
    box(concrete, x, y, p.dx, p.dy, 0.85, half * 1.65, sample(x, y) - 0.15, p.h - 0.5);
    box(concrete, x + p.dx * direction * 0.5, y + p.dy * direction * 0.5,
      p.dx, p.dy, 0.18, half * 2 + 0.25, p.h + ROAD_LIFT, p.h + 0.98);
  }
}

// Share the authored station and ownership cuts with the traffic sampler.
export function bridgeRoadParts(tile, road, deck) {
  // Collision strips retain their ownership-only grouping. Ground also
  // splits these same lines where terrain fitting starts or stops.
  return profiledBridgeRoad(tile, road)?.ownershipParts ?? bridgeLineParts(tile, road, deck);
}

let roadWorkspace;

const corridorOps={ribbon,stripWall,box,interpolateSection};

// Collapse the bake's short, almost collinear samples in parent cells.
// Keep turn and grade breaks and bound the length of each reduced span.
function parentPath(road, half) {
  const pts=[], heights=[];
  const {pts:p,z}=road;
  for (let i=0, start=0;i<z.length;i++) {
    if (i>start && i+1<z.length && i-start<5) {
      const dx=p[2*i+2]-p[2*start], dy=p[2*i+3]-p[2*start+1];
      const x=p[2*i]-p[2*start], y=p[2*i+1]-p[2*start+1];
      const length2=dx*dx+dy*dy;
      const t=(dx*x+dy*y)/length2;
      if (t>0 && t<1 && length2<1600 && (x-t*dx)**2+(y-t*dy)**2<0.018 &&
          Math.abs(z[i]-z[start]-t*(z[i+1]-z[start]))<0.075) continue;
    }
    pts.push(p[i*2],p[i*2+1]);
    heights.push(z[i]);
    start=i;
  }
  return offsetPolyline(pts, heights, half);
}


function raisedApproach(graded, owner, path, sample) {
  return graded && !owner && path.sections.some(({ x, y, h }) => h - sample(x, y) > 0.6);
}

// The streaming client can display a parent until its children are ready.
// Retain the same unmasked approach grade without L0 markings or lighting.
function parentBridges(tile, level, masked) {
  if (tile.level !== level || (level !== 1 && level !== 2)) return [];
  const models = bridgeLinesForTile(tile);
  let sample, batch;
  for (const source of tile.roads ?? []) {
    if (source.flags & RF.TUNNEL || masked?.has(source.id)) continue;
    const profiled = profiledBridgeRoad(tile, source);
    if (!profiled && (!(source.flags & RF.BRIDGE) || source.cls > ROAD.LINK ||
        roadKind(source) !== 'road' || models?.has(source.id))) continue;
    const parts = profiled?.parts ?? [{ road: source }];
    for (const { road, owner, graded } of parts) {
      if (owner || road.sharedRail || !(graded || road.flags & RF.BRIDGE) || !road.z || road.pts?.length !== road.z.length * 2 ||
          !road.z.every(Number.isFinite) || !road.pts.every(Number.isFinite)) continue;
      const kind = roadKind(road);
      if (kind !== 'road' && kind !== 'rail' && kind !== 'tram') continue;
      const half = roadWidth(road, kind) / 2 + (graded && kind !== 'road' ? 0.48 : 0);
      if (half < (kind === 'road' ? 2.4 : 0.75)) continue;
      const path = parentPath(road, half);
      if (path.length < (graded ? 0.01 : 14)) continue;
      sample ??= terrainSampler(tile);
      if (!(road.flags & RF.BRIDGE) && !raisedApproach(graded, owner, path, sample)) continue;
      batch ??= new MeshBatch(tile);
      ribbon(batch.get('gnd.kerb'), path.sections, -half, half, kind === 'rail' ? 0.015 : ROAD_LIFT, [7, 0]);
      bridge(batch, path, half, false, false, sample);
    }
  }
  return batch?.finish() ?? [];
}

export function buildRoads(tile, opts = {}) {
  const level = opts.level ?? tile.level ?? 0;
  if (level !== 0) return parentBridges(tile, level, opts.maskedLineIds);
  const historicArea = historicStreetArea(tile);
  const batch = new MeshBatch(tile, true, Boolean(historicArea));
  const bridgeBatches = new Map();
  const sample = terrainSampler(tile);
  const region = pavingRegion(tile);
  const size = tileSize(tile);
  // The reported joins are in inland limestone towns. Coastal tiles
  // retain the promenade and mapped waterfront paving treatments.
  const limestoneTown = tile.zone === ZONE.MAINLAND &&
    (region.style === STYLE.ALENTEJO_WHITE || region.style === STYLE.EVORA_HISTORIC || region.style === STYLE.ALGARVE) &&
    !coarseCoastForZone(tile.zone).edges(coastBox(tile.originX, tile.originY, size, 160)).size;
  let frontage;
  const promenade = region.lisbon ? undefined : seafrontPaving(tile);
  const alfama = region.lisbon && tile.originX + tileSize(tile) >= ALFAMA_WEST && tile.originY <= ALFAMA_NORTH;
  const squares = pedestrianSquares(tile, region);
  const island = islandTownInTile(tile);
  const pavingGround = island && tile.terrain?.n >= 2 && tile.terrain.heights?.length === tile.terrain.n ** 2 ? sample : undefined;
  const detail = opts.detail ?? 1;
  const subdivisionLimit = scale(LIT_SUBDIVISION_BUDGET, opts.quality ?? 'medium');
  const lamps = planStreetLamps(tile);
  const pools = new StreetPools(lamps.lamps);
  const lightWorkspace = roadWorkspace ?? { pairs: [], subdivisions: [], points: [],
    lines: { points: [], sections: [], pointCount: 0, sectionCount: 0 } };
  roadWorkspace = undefined;
  lightWorkspace.pools = pools;
  const lines = lightWorkspace.lines;
  lines.pointCount = lines.sectionCount = 0;
  let nearestPair, caparicaSandCuts, parks;
  const ground = tile.roads?.length && laneDrapeTerrain(tile, opts, region);
  const entries = [];
  const waterfront = waterfrontDecks(tile).roads;
  const fans = tile.zone === ZONE.MAINLAND && !opts.waterfrontCollision && !waterfront.size &&
    (opts.quality === 'high' || opts.quality === 'ultra');
  const bridgeLines = bridgeLinesForTile(tile);
  let maskedLineIds = opts.maskedLineIds;
  if (tile.zone === MADEIRA_ZONE && isMonteStairTile(tile)) {
    maskedLineIds = new Set([...(maskedLineIds ?? []), MONTE_STEPS_WAY]);
  }
  for (const source of tile.roads ?? []) {
    if (source.flags & RF.TUNNEL || maskedLineIds?.has(source.id)) continue;
    const deck = bridgeLines?.get(source.id);
    const waterfrontRoad = waterfront.get(source);
    if (!deck && waterfrontRoad?.promenadeSupport) {
      planRoad(waterfrontRoad, undefined, undefined, source, true);
      continue;
    }
    const profiled = profiledBridgeRoad(tile, source);
    if (profiled) {
      for (const { road, owner, graded } of profiled.parts) {
        planRoad(road, owner, deck?.modelSurface, undefined, graded);
      }
      continue;
    }
    if (!deck) {
      const road = waterfrontRoad ?? source;
      const parts = historicArea && historicStreetParts(tile, historicArea, road);
      if (parts) for (const part of parts) planRoad(part, undefined, undefined, road);
      else planRoad(road);
      continue;
    }
    if (!source.z || source.pts?.length !== source.z.length * 2) continue;
    for (const { road, owner } of bridgeRoadParts(tile, source, deck)) planRoad(road, owner, deck.modelSurface);
  }
  const layout = entries.some(entry => entry.left || entry.right || entry.kind === 'tram' || entry.kind === 'road')
    ? streetLayout(entries, SIDEWALK_WIDTH) : undefined;
  const support = entries.length && pavementSupport(tile, opts, ground?.facet);
  if (support) support.profile = lightWorkspace.profile;
  let laneSurfaces;
  if (ground) {
    for (const entry of entries) {
      if (entry.graded || entry.road.waterfrontRaised || !fitLaneToSlope(tile, entry, ground)) continue;
      entry.slopeDraped = true;
      entry.drape = ground;
      laneSurfaces ??= new Map();
    }
    if (laneSurfaces) fitDrapedJunctions(entries, ground);
  }
  if (hasLuizPortoFork(tile) && drapeLuizPortoFork(tile, entries, ground ?? laneDrapeTerrain(tile, opts, region, true))) {
    laneSurfaces ??= new Map();
  }
  if (!tile.level) planPaint(entries, tile.points);
  const plan = entries.length && approaches?.(tile);
  let tracks;
  railwayDetail?.(batch, entries, sample, detail, SIDEWALK_WIDTH);
  bridgeAbutment(tile, entries, batch, ROAD_LIFT);
  if (entries.some(entry => entry.graded && entry.road.saoGoncaloApproach)) saoGoncaloLanding(tile, batch, sample);
  for (const entry of entries) addRoad(entry);
  if (tracks) fitTrams(batch, tracks, interpolateSection, rails, ROAD_LIFT,
    insetTerrain(batch, carrisBed(batch), sample));
  layout?.release();
  const meshes = pools.finish(batch, laneSurfaces);
  batch.release();
  for (const [owner, section] of bridgeBatches) {
    for (const mesh of pools.finish(section)) {
      // The material key remains unchanged. The attribute keeps the worker's
      // mesh merger from joining a bridge fallback with unrelated road geometry.
      mesh.attrs ??= {};
      mesh.attrs[owner.attribute] = { array: new Uint8Array(mesh.positions.length / 3), itemSize: 1 };
      meshes.push(mesh);
    }
  }
  if (lightWorkspace.points.length <= 1024) {
    lightWorkspace.sections = lightWorkspace.pools = undefined;
    lightWorkspace.subdivisions.length = 0;
    lightWorkspace.profile = support?.profile?.raise.length <= 8192 ? support.profile : undefined;
    if (lines.points.length > 16384) lines.points.length = 0;
    if (lines.sections.length > 16384) lines.sections.length = 0;
    roadWorkspace = lightWorkspace;
  }
  return meshes;

  function recordSurface(writer, start) {
    if (writer.indexCount === start) return;
    let ranges = laneSurfaces.get(writer);
    if (!ranges) laneSurfaces.set(writer, ranges = []);
    if (ranges.at(-1) === start) ranges[ranges.length - 1] = writer.indexCount;
    else ranges.push(start, writer.indexCount);
  }

  function planRoad(road, owner, modelSurface, source, graded) {
    const kind = roadKind(road);
    if (!kind || kind === 'water') return;
    const width = roadWidth(road, kind);
    const dedicated = kind === 'tram' || kind === 'rail';
    const half = width / 2 + (dedicated ? 0.48 : 0);
    const rural = !owner && !graded && corridor?.country(tile,road);
    const left = !rural && hasSidewalk(road, 1);
    const right = !rural && hasSidewalk(road, -1);
    const maxOffset = half + (left || right ? SIDEWALK_WIDTH : 0);
    const path = road.historicRange ? offsetHistoricStreet(road, source, maxOffset, lines) :
      offsetPolyline(road.pts, road.z, maxOffset, lines);
    if (!path.length) return;
    if (kind === 'rail' && (road.railCorridor || road.id === 1176728898)) alignSharedRailEnds(tile, road, path);
    const pedestrian = road.cls === ROAD.PEDESTRIAN || road.cls === ROAD.FOOTWAY;
    const raised = raisedApproach(graded, owner, path, sample);
    const groundPath = !graded && (pedestrian || road.cls === ROAD.PATH) && !road.layer &&
      !(road.flags & (RF.BRIDGE | RF.TRAM_TRACKS)) && !owner && !road.waterfrontRaised;
    const sandAccess = tile.zone === ZONE.MAINLAND && road.id === 490148449 && road.surface === SURF.SAND;
    if (sandAccess) caparicaSandCuts ??= squares.concat(promenadeSandEdges(tile, true).flatMap(([ring]) => {
      const outer = squareRing(ring);
      return outer ? [{ ...outer, holes: [], rings: [outer] }] : [];
    }));
    const squareClip = sandAccess ? squareCutsForPath(path.sections, maxOffset, caparicaSandCuts) :
      groundPath ? squareCutsForPath(path.sections, maxOffset, squares) : undefined;
    if (squareClip?.covered) return;
    entries.push({ road, rural, owner, modelSurface, graded, raised, kind, width, dedicated, half, left, right, path, pedestrian, maxOffset,
      squareCuts: squareClip?.squares, paint: 0 });
  }

  function addRoad(entry) {
    const { road, owner, modelSurface, graded, raised, kind, width, dedicated, half, left, right, path, pedestrian, squareCuts, drape } = entry;
    if (road.sharedRail) {
      if (road.sharedRail === 1) sharedDeckRails(batch, path, width);
      return;
    }
    const light = lamps.lamps.length && width <= MAX_LIT_WIDTH && (kind === 'road' || kind === 'steps')
      ? litSections(path.sections, nearestPair ??= roadLightPairs(lamps, tileSize(tile)), width, lightWorkspace, subdivisionLimit) : null;
    const sections = path.sections;
    if (owner && !bridgeBatches.has(owner)) bridgeBatches.set(owner, new MeshBatch(tile));
    const structure = owner ? bridgeBatches.get(owner) : batch;
    const finish = modelSurface ? structure : batch;
    const surface = roadSurface(road);
    if (kind === 'tram') {
      const fit = fitTrams && !graded && !owner && !road.layer && !(road.flags & RF.BRIDGE);
      tram(finish, entry, layout, region, surface, detail, fit ? (tracks ??= []) : undefined);
      if (raised || road.flags & RF.BRIDGE) bridge(structure, path, half, left, right, sample);
      return;
    }
    const onGround = !raised && !(road.flags & RF.BRIDGE);
    const contact = !graded && onGround && !(road.layer < 0) && !owner && !road.waterfrontRaised ? support : undefined;
    const stone = surface === SURF.SETT || surface === SURF.CALCADA;
    const historicStairs = alfama && kind === 'steps' && stone && onGround && !road.layer &&
      alfamaStairs(path);
    const waves = onGround && !road.layer && (pedestrian && stone || left || right) &&
      (promenade?.(road) || resortWalk(tile,road));
    const pattern = waves ? PAVING_MOTIF.SEAFRONT_WAVES :
      pedestrian && stone && onGround ? selectPavingPattern(tile.zone, road, region) :
      left || right ? calcadaPattern(road, region) : region.calcada;
    const town = island && onGround && (pedestrian || left || right) ? roadTown(tile, path) : undefined;
    const islandWalk = town && pedestrian && stone;
    const pedestrianCalcada = onGround && pedestrian && stone && (waves || surface === SURF.CALCADA || region.sett !== PAVING.GRANITE);
    const stoneApron = cascaisPaving(tile, road);
    const key = stoneApron && surface === SURF.CONCRETE ? 'gnd.concrete' : road.historicSett ? 'gnd.sett' :
      historicStairs || islandWalk || pedestrianCalcada ? 'gnd.calcada' : SURFACE_KEY[surface] ?? 'gnd.asphalt';
    const paved = finish.get(dedicated && kind === 'rail' ? 'gnd.dirt' : key);
    const walkable = laneSurfaces && !graded && onGround && !road.layer && !owner && (kind === 'road' || kind === 'steps');
    const first = paved.indexCount;
    const worn = !graded && onGround && !road.layer && key === 'gnd.dirt' &&
      (road.cls === ROAD.PATH || road.cls === ROAD.FOOTWAY) && width <= 3 &&
      (parks ??= parkPathCover(tile))(path.points);
    const pavement = key === 'gnd.calcada' ? [islandWalk && pattern === region.calcada ? town.paving : pattern, 0] :
      key === 'gnd.sett' ? [road.historicSett ?? region.sett, 0] :
      worn ? [WORN_PATH, half] :
      road.cls === ROAD.TRACK && key === 'gnd.dirt' && width >= 2.2 && width <= 7.5
        ? [surface === SURF.GRAVEL ? 192 : 64, -1] :
      kind === 'rail' || surface === SURF.GRAVEL || surface === SURF.SAND ? LOOSE_AGGREGATE : DEFAULT_STYLE;
    if (kind === 'steps') {
      if (historicStairs) {
        escadinhas(paved, finish, sections, half, light, contact);
      } else stairs(paved, light?.sections ?? sections, half, pavement, light, contact);
    } else {
      const roadMarkings = ((road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.TERTIARY) || road.cls === ROAD.RESIDENTIAL)
        && (surface === SURF.ASPHALT || surface === SURF.CONCRETE);
      const lanes = roadMarkings ? Math.min(12, Math.max(1, Number.isFinite(road.lanes) && road.lanes > 0 ? road.lanes : 2)) : 0;
      const marking = road.cls === ROAD.RUNWAY ? -(path.length + 2) : road.cls === ROAD.TAXIWAY ? -1 : paintMode(entry, lanes);
      // The pavement's triangles span several DEM faces. A small lift covers
      // the residual between the terrain samples on the two ribbon edges.
      const islandGround = islandWalk && !drape && !left && !right ? pavingGround : undefined;
      const ballasted = kind === 'rail' && railwayDetail && width <= 2.1;
      const lift = islandGround ? ISLAND_PAVING_LIFT : ballasted ? 0.052 : kind === 'rail' ? 0.015 : ROAD_LIFT;
      if (contact && !drape && !dedicated) {
        fitPavingProfile(light?.sections ?? sections, half, left, right, contact, islandGround, lift);
      }
      // On flat, connected approaches the higher-ranked carriageway owns the
      // shared footprint. Retain the baked surfaces on slopes and overpasses.
      const cuts = islandGround ? undefined : layout?.levelJunctionCuts(entry, -half, half);
      const approach = entry.rural && !entry.paint && marking<=2 ? (marking===2 ? 14 : 13) : plan && key==='gnd.asphalt' && road.cls<=ROAD.LINK
        ? approachMode(plan,entry,marking) : marking;
      const code = stoneApron && road.cls === ROAD.CYCLEWAY ? 52.125 : key==='gnd.asphalt' ? laneCode(entry, approach) : approach;
      const start = paved.vertexCount;
      const roadStyle = ballasted ? [2,0] : key === 'gnd.concrete' ? [15, half] :
        key === 'gnd.asphalt' ? [marking<0 ? marking : Math.abs(code), half] : pavement;
      if (stoneApron) {
        const samples = light?.sections ?? sections;
        const stoneStyle = [selectPavingPattern(tile.zone, road, region), 0];
        let from = 0, onApron = stoneApron(samples[0], samples[1]);
        for (let i = 1; i < samples.length; i++) {
          const end = i === samples.length - 1;
          const next = !end && stoneApron(samples[i], samples[i + 1]);
          if (!end && next === onApron) continue;
          const pools = light && { pairs: light.pairs.slice(from, i + 1), pools: light.pools };
          ribbon(onApron ? finish.get('gnd.calcada') : paved, samples.slice(from, i + 1),
            -half, half, lift, onApron ? stoneStyle : roadStyle, 1, pools, islandGround, squareCuts, cuts);
          from = i;
          onApron = next;
        }
      } else {
        ribbon(paved, light?.sections ?? sections, -half, half, lift, roadStyle,
          1, light, islandGround, squareCuts, cuts, drape, drape && contact);
      }
      if (code<0 && road.cls<=ROAD.LINK) {
        for (let i=start*4;i<paved.vertexCount*4;i+=4) paved.data[i]=path.length-paved.data[i];
      }
    }
    if (walkable) recordSurface(paved, first);
    if (entry.rural) corridor.countryEdges(corridorOps,finish,entry,region,detail,sample,contact);
    const sidewalkPattern = town?.paving ??
      (pattern === PAVING.ROSSIO || pattern === PAVING.RESTAURADORES ? region.calcada : pattern);
    const join = limestoneTown && (left || right) && !road.layer && contact &&
      sidewalkPattern === PAVING.DIAGONAL && tile.buildings?.length
      ? (frontage ??= prepareFrontage(tile) ?? false) : undefined;
    const firstSidewalk = walkable && (left || right) ? finish.get('gnd.calcada').indexCount : 0;
    if (left) sidewalk(finish, sections, 1, half, sidewalkPattern, region.kerb, light, squareCuts, layout, entry, drape, drape && contact, join, size, fans);
    if (right) sidewalk(finish, sections, -1, half, sidewalkPattern, region.kerb, light, squareCuts, layout, entry, drape, drape && contact, join, size, fans);
    if (walkable && (left || right)) recordSurface(finish.get('gnd.calcada'), firstSidewalk);
    if (dedicated || road.flags & RF.TRAM_TRACKS) {
      rails(finish, path, dedicated ? width : Math.min(1.435, width * 0.65), kind !== 'rail', detail, sections);
    }
    if (road.saoPedroCrest && graded) {
      saoPedroEmbankment(tile, structure, entry, sample);
    } else if (road.promenadeSupport === 'boards') {
      boardwalk(structure, path, half, support ? (x, y) => support.sample(x, y) : sample);
    } else if (road.promenadeSupport === 'retaining') {
      retainJunctionRamp(structure, sections, half, left, right, support ? (x, y) => support.sample(x, y) : sample, region.kerb);
    } else if (raised || road.flags & RF.BRIDGE) {
      if (road.promenadeSupport === 'stone') return;
      if (raised && (isLuizGaiaBranch(tile, road) || road.saoGoncaloApproach)) {
        // These are two arms of one junction. Independent bridge parapets
        // would cross the adjoining carriageway in the fork.
        retainJunctionRamp(structure, sections, half, left, right, sample, region.kerb);
      } else if (plan && !owner && tile.zone===ZONE.MAINLAND && tile.originY < -255000 &&
          surface===SURF.WOOD && (pedestrian || road.cls===ROAD.PATH) && !left && !right && half>=0.5) {
        boardwalk(structure,path,half,sample);
      } else if (corridor && !owner && road.cls<=ROAD.UNCLASSIFIED && half>=2.4 && path.length>=14) {
        corridor.viaduct(corridorOps,structure,entry,sample,detail);
      } else bridge(structure,path,kind === 'rail' && road.railCorridor ? Math.max(2.4, half) : half,
        left,right,sample, road.id === SAO_PEDRO_ACCESS);
    }
  }

  function alfamaStairs(path) {
    const { x, y } = pointAlong(path, path.length * 0.5, 0);
    const east = tile.originX + x, north = tile.originY + y;
    return east >= ALFAMA_WEST && north <= ALFAMA_NORTH &&
      styleAt(tile.zone, east, north) === STYLE.LISBOA_ALFAMA_MOURARIA;
  }
}
