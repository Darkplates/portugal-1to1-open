import { readFile } from 'node:fs/promises';
import { REGIONAL_CELL_SIZE } from '../../shared/regional-data.js';
import { readCoastlines } from '../bake/coastline.js';
import { clipSegment } from '../bake/geometry.js';
import { matchingRows, readFeatureBuckets } from '../dem/feature-buckets.js';

const reach = { quays: 8, ramps: 1.5, beaches: 4, banks: 2 };
const size = 512;
const cm = value => Math.round(value * 100);
const endpoints = ({ x, y, ux, uy, span }) => [x, y, x + ux * span, y + uy * span];
const record = piece => [piece.zone, ...endpoints(piece).map(cm)];
function* keys(zone, ax, ay, bx, by) {
  for (let y = Math.floor(Math.min(ay, by) / size); y <= Math.floor(Math.max(ay, by) / size); y++) {
    for (let x = Math.floor(Math.min(ax, bx) / size); x <= Math.floor(Math.max(ax, bx) / size); x++) {
      yield `${zone}/${x}/${y}`;
    }
  }
}
async function quayRecords(features) {
  const lines = new Map();
  for await (const { zone, rows } of readFeatureBuckets(features)) {
    for (const { id, tags, pts, rings } of matchingRows(rows, /"(?:quay|embankment)"/g)) {
      if (tags.man_made !== 'quay' && tags.man_made !== 'embankment' &&
          tags.embankment !== 'yes' && tags.barrier !== 'embankment') continue;
      if (tags.bridge === 'yes' || tags.tunnel === 'yes') continue;
      lines.set(`${zone}/${id}`, (pts ? [pts] : rings ?? []).map(points => {
        const xy = points.flatMap(point => point.map(cm));
        if (!pts) xy.push(xy[0], xy[1]);
        return [zone, ...xy];
      }));
    }
  }
  return [...lines.values()].flat().filter(line => line.length >= 5);
}

async function coastlineRecords(features, eligible) {
  const coast = new Map();
  for (const [zone, chains] of Object.entries(await readCoastlines(features))) {
    for (const chain of chains) {
      for (let i = 0; i + 3 < chain.length; i += 2) {
        const a = chain.slice(i, i + 2), b = chain.slice(i + 2, i + 4);
        for (const key of keys(zone, ...a, ...b)) {
          if (!eligible.has(key)) continue;
          const [, x, y] = key.split('/').map(Number);
          const minX = x * size, minY = y * size;
          const range = clipSegment(a, b, { minX, minY, maxX: minX + size, maxY: minY + size });
          if (!range) continue;
          const xy = range.flatMap(t => [cm(a[0] + t * (b[0] - a[0]) - minX), cm(a[1] + t * (b[1] - a[1]) - minY)]);
          if (xy[0] === xy[2] && xy[1] === xy[3]) continue;
          if (!coast.has(key)) coast.set(key, []);
          coast.get(key).push(...xy);
        }
      }
    }
  }
  return coast;
}

export async function waterfrontDataset(features, terrain = 'data/terrain-v5') {
  const { profiles } = JSON.parse(await readFile(`${terrain}/waterfront.json`, 'utf8'));
  const { beachEdges } = JSON.parse(await readFile(`${terrain}/shore-cuts.json`, 'utf8'));
  const marine = profiles.filter(profile => profile.waterId === undefined && profile.edgeHeight === undefined);
  const eligible = new Set(marine.flatMap(piece => [...keys(piece.zone, ...endpoints(piece))]));
  const records = {
    quays: await quayRecords(features),
    ramps: profiles.filter(profile => profile.edgeHeight !== undefined).map(record),
    beaches: beachEdges.filter(piece => [...keys(piece.zone, ...endpoints(piece))].some(key => eligible.has(key))).map(record),
    banks: marine.map(record),
  };
  const cells = new Map(), zones = {};
  function get(zone, x, y) {
    const key = `${x}_${y}`, path = `${zone}/${key}.json`;
    if (!cells.has(path)) cells.set(path, {});
    (zones[zone] ??= {})[key] = true;
    return cells.get(path);
  }
  // Keep the original endpoints. Duplicate a segment where its query radius
  // reaches another cell, so no client needs to re-clip or join segments.
  const width = REGIONAL_CELL_SIZE * 100;
  for (const [kind, lines] of Object.entries(records)) {
    const margin = 100 * reach[kind];
    for (const [zone, ...xy] of lines) for (let i = 0; i + 3 < xy.length; i += 2) {
      const [ax, ay, bx, by] = xy.slice(i, i + 4);
      const west = Math.floor((Math.min(ax, bx) - margin) / width), east = Math.floor((Math.max(ax, bx) + margin) / width);
      const south = Math.floor((Math.min(ay, by) - margin) / width), north = Math.floor((Math.max(ay, by) + margin) / width);
      for (let y = south; y <= north; y++) for (let x = west; x <= east; x++) {
        (get(zone, x, y)[kind] ??= []).push(ax, ay, bx, by);
      }
    }
  }
  for (const [key, xy] of await coastlineRecords(features, eligible)) {
    const [zone, tx, ty] = key.split('/').map(Number);
    const cell = get(zone, Math.floor(tx * size / REGIONAL_CELL_SIZE), Math.floor(ty * size / REGIONAL_CELL_SIZE));
    (cell.coast ??= {})[`${tx}_${ty}`] = xy;
  }
  return { zones, files: cells };
}
