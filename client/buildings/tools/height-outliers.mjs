import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { ARCH, BF, enumName } from '../../../shared/enums.js';
import { caps, metroStyle, resolveStructure } from '../structure-height.js';
import { columns } from './height-columns.mjs';

function limit(b) {
  if (b.structureKind) return caps[b.structureKind];
  switch (b.archetype) {
    case ARCH.CHURCH: case ARCH.MONASTERY: return 120;
    case ARCH.TOWER: return metroStyle(b.style) ? 200 : 90;
    case ARCH.GARAGE_SHED: case ARCH.AGRICULTURAL: case ARCH.DETACHED_HOUSE:
    case ARCH.RURAL_HOUSE: return 25;
    case ARCH.INDUSTRIAL_SHED: return 60;
    default: return metroStyle(b.style) ? 120 : 75;
  }
}

function expected(b, cap) {
  if (b.landmark || b.flags & BF.LANDMARK) return true;
  // Named landmarks outside the regional style polygons (Maia and
  // the former Galp refinery flare at Parque das Na??es).
  if ((b.id === 161297328 && b.height <= 80) || (b.id === 151780623 && b.height <= 95)) return true;
  if (b.height > cap) return false;
  return !!b.structureKind || b.archetype === ARCH.CHURCH || b.archetype === ARCH.MONASTERY ||
    (metroStyle(b.style) && [ARCH.TOWER, ARCH.CONTEMPORARY, ARCH.MODERN_APARTMENT, ARCH.HOTEL].includes(b.archetype)) ||
    /torre vasco da gama|chamin[eé]|est[aá]dio|pilar (norte|sul)|santuário nacional de cristo rei/i.test(b.name);
}

export function neighbourhood(b, candidates) {
  const values = [];
  for (const cell of candidates) for (const other of cell) {
    if (other === b) continue;
    const dx = other.e - b.e, dy = other.n - b.n;
    if (dx * dx + dy * dy <= 250 ** 2) values.push(other.height);
  }
  values.sort((a, b) => a - b);
  const n = values.length;
  if (!n) return { count: 0, median: null, p90: null };
  return { count: n, median: (values[(n - 1) >> 1] + values[n >> 1]) / 2, p90: values[Math.ceil(.9 * n) - 1] };
}

function prepare(column) {
  const cells = new Map(), buildings = [];
  for (const [id, e, n, height, levels, archetype, flags, style, name, landmark, minHeight] of column.rows) {
    const b = resolveStructure({ id, e, n, height, levels, archetype, flags, style, name, landmark, minHeight });
    const key = Math.floor(e / 250) * 100000 + Math.floor(n / 250);
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(b);
    buildings.push(b);
  }
  return { zone: column.zone, x: column.x, cells, buildings };
}

export function audit(stream) {
  const totals = { buildings: 0, isolated: 0, aboveCap: 0, local: 0, allowed: 0, structures: 0 };
  const outliers = [];
  let previous, current;
  function visit(next) {
    if (!current) return;
    const nearby = [previous, current, next].filter(c => c && c.zone === current.zone && Math.abs(c.x - current.x) <= 1);
    for (const b of current.buildings) {
      totals.buildings++;
      if (b.structureKind) totals.structures++;
      const cap = limit(b);
      if (b.height > cap) totals.aboveCap++;
      const cells = [];
      const key = Math.floor(b.e / 250) * 100000 + Math.floor(b.n / 250);
      for (const c of nearby) for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        const cell = c.cells.get(key + i * 100000 + j);
        if (cell) cells.push(cell);
      }
      const { count, median, p90 } = neighbourhood(b, cells);
      if (!count) { totals.isolated++; continue; }
      if (b.height <= Math.max(3 * p90, p90 + 40)) continue;
      totals.local++;
      if (expected(b, cap)) { totals.allowed++; continue; }
      outliers.push([current.zone, b.id, b.name, b.e, b.n, b.structureKind ?? enumName(ARCH, b.archetype),
        b.height, b.levels, count, median, p90, cap, b.height > cap ? 'above cap' : 'local only']);
    }
  }
  for (const column of stream) {
    const next = prepare(column);
    visit(next);
    previous = current;
    current = next;
  }
  visit();
  return { totals, outliers: outliers.sort((a, b) => b[6] - a[6] || a[1] - b[1]) };
}

// Fetch the original evidence only for review rows. Limit memory to a
// single feature bucket, including in the Lisbon and Porto cores.
function annotate(rows, root) {
  const buckets = new Map();
  for (const row of rows) {
    const [zone, id, , e, n] = row;
    const file = join(root, String(zone), Math.floor(e / 8192) + '_' + Math.floor(n / 8192) + '.ndjson.gz');
    if (!buckets.has(file)) buckets.set(file, new Map());
    buckets.get(file).set(id, row);
    row.push('', '', '', '');
  }
  for (const [file, ids] of buckets) {
    if (!existsSync(file)) continue;
    for (const line of gunzipSync(readFileSync(file)).toString().split('\n')) {
      if (!line.includes('"t":"b"')) continue;
      const { id, tags } = JSON.parse(line);
      const row = ids.get(id);
      if (!row) continue;
      row.splice(13, 4, tags.building ?? '', tags['building:part'] ?? '', tags.height ?? '',
        tags['building:levels'] ?? tags.levels ?? '');
    }
  }
}

export function report(stream, path = 'logs/buildings/height-outliers.csv') {
  const { totals, outliers } = audit(stream);
  annotate(outliers, 'data/features-v4');
  const header = 'zone,id,name,easting,northing,type,height,levels,neighbours,median,p90,cap,reason,osm_building,osm_part,osm_height,osm_levels';
  function field(v) {
    if (typeof v === 'number') return Number(v.toFixed(3));
    return '"' + String(v).replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, [header, ...outliers.map(row => row.map(field).join(','))].join('\r\n') + '\r\n');
  console.log({ ...totals, listed: outliers.length, path });
}

if (import.meta.main) report(columns(process.argv[2] ?? 'data/tiles-v10'), process.argv[3]);
