import { isDeepStrictEqual } from 'node:util';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { BF, LC, PT } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { cellOrder, scanCells, tilePath } from './output.js';

const className = new Map(Object.entries(LC).map(([name, value]) => [value, name]));
const add = (object, key, value = 1) => { object[key] = (object[key] ?? 0) + value; };
const levels = [16, 4, 1];
const buildingFields = new Set(['height', 'levels', 'roofHeight']);

async function loadTile(root, record) {
  try {
    return gunzipSync(await readFile(tilePath(root, 'bin', record)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return undefined;
  }
}

function elevationSummary(values) {
  values.sort((a, b) => a - b);
  if (!values.length) return [];
  return [.5, .95, 1].map(q => Number(values[Math.ceil(q * values.length) - 1].toFixed(2)));
}

function statistics() {
  return { tiles: 0, buildings: 0, points: 0, trees: 0, areas: 0, blocks: 0,
    landcover: {}, elevations: [] };
}

function summarize(tile, result) {
  if (!tile) return;
  result.tiles++;
  result.buildings += tile.buildings.length;
  result.points += tile.points.length;
  result.trees += tile.points.filter(point => point.kind === PT.TREE).length;
  result.areas += tile.areas.length;
  result.blocks += tile.blocks.length;
  for (const lc of tile.landcover.cls) add(result.landcover, className.get(lc));
  for (const building of tile.buildings) result.elevations.push(building.height);
  for (const block of tile.blocks) result.elevations.push(block.h);
}

function compareRows(a, b, allowed, counts) {
  if (a.length !== b.length) add(counts, 'length');
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    if (isDeepStrictEqual(a[i], b[i])) continue;
    const changed = [...new Set([...Object.keys(a[i]), ...Object.keys(b[i])])]
      .filter(field => !isDeepStrictEqual(a[i][field], b[i][field]));
    for (const key of changed) add(counts, key);
    if (changed.every(key => allowed.has(key))) {
      if (a[i].flags !== undefined && !(a[i].flags & BF.HEIGHT_ESTIMATED)) add(counts, 'mappedRowChanged');
      add(counts, 'heightRows');
    }
  }
}

async function compareCell(before, after, { zone, bx, by }) {
  const result = [];
  for (const [level, count] of levels.entries()) {
    const old = statistics(), current = statistics();
    const diff = { equalBytes: 0, changedTiles: 0, missing: 0, added: 0,
      landcover: {}, buildingFields: {}, blockFields: {}, other: {} };
    for (let x = bx * count; x < (bx + 1) * count; x++) {
      for (let y = by * count; y < (by + 1) * count; y++) {
        const record = { zone, level, x, y };
        const [rawBefore, rawAfter] = await Promise.all([loadTile(before, record), loadTile(after, record)]);
        if (!rawBefore && !rawAfter) continue;
        const a = rawBefore && decodeTile(rawBefore);
        const equal = rawBefore && rawAfter && rawBefore.equals(rawAfter);
        const b = rawAfter && (equal ? a : decodeTile(rawAfter));
        summarize(a, old);
        summarize(b, current);
        if (!a) diff.added++;
        else if (!b) diff.missing++;
        else if (equal) diff.equalBytes++;
        else {
          diff.changedTiles++;
          for (let i = 0; i < a.landcover.cls.length; i++) {
            const u = a.landcover.cls[i], v = b.landcover.cls[i];
            if (u !== v) add(diff.landcover, `${className.get(u)}>${className.get(v)}`);
          }
          compareRows(a.buildings, b.buildings, buildingFields, diff.buildingFields);
          compareRows(a.blocks, b.blocks, new Set(['h']), diff.blockFields);
          for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
            if (key === 'landcover' || key === 'buildings' || key === 'blocks') continue;
            if (!isDeepStrictEqual(a[key], b[key])) add(diff.other, key);
          }
        }
      }
    }
    old.elevations = elevationSummary(old.elevations);
    current.elevations = elevationSummary(current.elevations);
    result.push({ level, old, current, ...diff });
  }
  return { cell: [zone, bx, by].join('/'), levels: result };
}

const [before, after] = process.argv.slice(2);
if (!before || !after) throw new Error('Usage: node pipeline/bake/compare-pilot.mjs BASELINE_DIR PILOT_DIR');
const cells = await scanCells(join(after, '.bake', 'bin', 'cells'), '.json');
if (!cells.length) throw new Error(`No bake receipts found in ${after}`);
for (const cell of cells.sort(cellOrder)) console.log(JSON.stringify(await compareCell(before, after, cell)));
