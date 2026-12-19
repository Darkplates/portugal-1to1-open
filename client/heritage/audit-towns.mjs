import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, l2CellOf } from '../../shared/geo.js';
import { ROAD, RF } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { mapLine } from '../../pipeline/bake/mappings.js';
import { build } from './build.js';
import { landmarkForWall, wallFragments } from './wall-masks.js';
import { castleHeight } from './walls.js';

const towns = [
  ['Óbidos', 39.36341118, -9.15697574, 570], ['Marvão', 39.3953, -7.3767, 400],
  ['Valença', 42.03000, -8.64545, 550], ['Elvas', 38.8805, -7.1640, 620],
  ['Almeida', 40.72513494, -6.90819601, 550], ['Monsaraz', 38.44321, -7.38086, 260],
  ['Évora', 38.5710, -7.9090, 880], ['Lagos', 37.09928048, -8.66975962, 835],
  ['Silves', 37.19104028, -8.43781341, 325],
];
const [features = 'data/features-v3', tiles = 'data/tiles-v4'] = process.argv.slice(2);
const tileSize = 512;
const cells = new Map();

function readGzip(file) {
  return existsSync(file) ? gunzipSync(readFileSync(file)) : null;
}

function cell(x, y) {
  const key = `${x}_${y}`;
  if (!cells.has(key)) {
    const bytes = readGzip(`${features}/0/${key}.ndjson.gz`);
    if (!bytes) throw new Error(`Missing feature bucket ${key}`);
    cells.set(key, bytes.toString().split('\n').filter(row => row.startsWith('{"t":"l"') &&
      /"barrier":"(?:city_wall|wall)"|"wall":"(?:city_wall|castle_wall)"/.test(row)).map(JSON.parse));
  }
  return cells.get(key);
}

function crossings(row, center, radius, visit) {
  for (let i = 1; i < row.pts.length; i++) {
    const a = row.pts[i - 1], b = row.pts[i];
    for (const axis of [0, 1]) {
      const step = b[axis] - a[axis];
      if (!step) continue;
      const low = Math.min(a[axis], b[axis]), high = Math.max(a[axis], b[axis]);
      for (let seam = (Math.floor(low / tileSize) + 1) * tileSize; seam < high; seam += tileSize) {
        const other = 1 - axis, s = (seam - a[axis]) / step;
        const along = a[other] + (b[other] - a[other]) * s;
        if (Math.hypot(seam - center[axis], along - center[other]) <= radius) visit(axis, seam, along);
      }
    }
  }
}

function near(row, center, radius) {
  for (let i = 1; i < row.pts.length; i++) {
    const [x, y] = row.pts[i - 1], [xx, yy] = row.pts[i];
    const dx = xx - x, dy = yy - y;
    const t = Math.max(0, Math.min(1, ((center[0] - x) * dx + (center[1] - y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x + t * dx - center[0], y + t * dy - center[1]) <= radius) return true;
  }
  return false;
}

function heritageLine(line) {
  return !(line.flags & RF.TUNNEL) && (line.cls === ROAD.CITY_WALL ||
    castleHeight(line, 0) !== undefined);
}

for (const [town, lat, lon, radius] of towns) {
  const center = project(0, lon, lat);
  const low = center.map(a => a - radius), high = center.map(a => a + radius);
  const [bx0, by0] = l2CellOf(...low), [bx1, by1] = l2CellOf(...high);
  const rows = new Map();
  for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) {
    for (const row of cell(x, y)) {
      const line = mapLine(row.tags);
      if (!line || line.flags & RF.TUNNEL || !near(row, center, radius)) continue;
      if (line.cls === ROAD.CITY_WALL || landmarkForWall(0, row.id)) rows.set(row.id, row);
    }
  }
  const [x0, y0] = tileOf(0, ...low), [x1, y1] = tileOf(0, ...high);
  const baked = new Map(), missing = [], budget = [], doubledSourceEdges = [];
  const sourceEdges = new Map();
  for (const { id, pts } of rows.values()) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1].join('/'), b = pts[i].join('/');
      if (a === b) continue;
      const key = a < b ? `${a}/${b}` : `${b}/${a}`;
      const previous = sourceEdges.get(key);
      if (previous !== undefined && previous !== id && near({ pts: [pts[i - 1], pts[i]] }, center, radius)) {
        doubledSourceEdges.push([previous, id]);
      }
      sourceEdges.set(key, id);
    }
  }
  let legacyWalls = 0, partial = 0, renderedPieces = 0, removedSegments = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const bytes = readGzip(`${tiles}/0/0/${x}/${y}.bin.gz`);
    if (!bytes) continue;
    const tile = decodeTile(bytes);
    const extras = build(tile, { quality: 'high' });
    if (extras.data?.omitted) budget.push(`${x}/${y}:${extras.data.omitted}`);
    renderedPieces += extras.data?.counts.cityWall ?? 0;
    removedSegments += extras.data?.duplicateWallSegments ?? 0;
    for (const line of tile.roads) {
      if (!rows.has(line.id)) continue;
      if (!baked.has(line.id)) baked.set(line.id, []);
      baked.get(line.id).push({ tile, line });
      if (line.cls === ROAD.WALL && heritageLine(line)) legacyWalls++;
      if (!landmarkForWall(0, line.id) && wallFragments(tile, line).some(part => part.owner)) partial++;
    }
  }
  let seams = 0, maxError = 0;
  for (const row of rows.values()) {
    const pieces = baked.get(row.id) ?? [];
    if (!pieces.length) missing.push(row.id);
    crossings(row, center, radius, (axis, seam, along) => {
      const other = 1 - axis;
      const sides = [[], []];
      for (const { tile, line } of pieces) {
        const origin = [tile.originX, tile.originY];
        const side = origin[axis] === seam ? 1 : origin[axis] + tile.size === seam ? 0 : -1;
        if (side === -1) continue;
        for (const i of [0, line.z.length - 1]) {
          if (Math.abs(origin[axis] + line.pts[i * 2 + axis] - seam) < 0.015 &&
              Math.abs(origin[other] + line.pts[i * 2 + other] - along) < 0.015) sides[side].push(line.z[i]);
        }
      }
      if (sides.every(side => side.length)) {
        seams++;
        maxError = Math.max(maxError, Math.abs(sides[0][0] - sides[1][0]));
      } else missing.push(`${row.id} ${axis ? 'N' : 'E'}=${seam}, ${along.toFixed(2)}`);
    });
  }
  console.log(JSON.stringify({ town, radius, sourceWays: rows.size, bakedWays: baked.size,
    fullMasks: [...rows.keys()].filter(id => landmarkForWall(0, id)).length, partial,
    legacyWalls, renderedPieces, seams, maxVerticalSeamError: +maxError.toFixed(3),
    doubledSourceEdges, removedSegments, budget, missing }));
  if (missing.length || budget.length || removedSegments < doubledSourceEdges.length) process.exitCode = 1;
}
