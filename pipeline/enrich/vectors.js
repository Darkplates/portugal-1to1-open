import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readLines } from './io.js';

const TYPES = { 1: 'Point', 3: 'Polygon', 6: 'MultiPolygon' };
const ENVELOPES = [0, 32, 48, 48, 64];
const identifier = value => '"' + value.replaceAll('"', '""') + '"';

export function decodeGeometry(bytes) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.toString('ascii', 0, 2) !== 'GP' || data[2] !== 0 || data.length < 8) {
    throw new Error('Invalid GeoPackage geometry header');
  }
  const flags = data[3], envelope = ENVELOPES[(flags >> 1) & 7];
  if (envelope === undefined || flags & 0b11100000) throw new Error('Unsupported GeoPackage geometry flags');
  if (flags & 16) return null;
  const srid = flags & 1 ? data.readInt32LE(4) : data.readInt32BE(4);
  let offset = 8 + envelope;
  function geometry(expected) {
    const endian = data[offset++];
    if (endian !== 0 && endian !== 1) throw new Error('Invalid WKB byte order');
    const uint = endian ? 'readUInt32LE' : 'readUInt32BE';
    const double = endian ? 'readDoubleLE' : 'readDoubleBE';
    const number = () => {
      const read = data[uint](offset);
      offset += 4;
      return read;
    };
    const type = number(), dimensions = Math.floor(type / 1000), base = type % 1000;
    if (dimensions > 3 || !TYPES[base] || (expected && base !== expected)) {
      throw new Error(`Unsupported WKB geometry type ${type}`);
    }
    const stride = 8 * (2 + (dimensions === 3 ? 2 : Number(dimensions !== 0)));
    const point = () => {
      const xy = [data[double](offset), data[double](offset + 8)];
      offset += stride;
      return xy;
    };
    const list = (read, minBytes) => {
      const count = number();
      if (count > Math.floor((data.length - offset) / minBytes)) throw new Error('Truncated WKB array');
      return Array.from({ length: count }, read);
    };
    const coordinates = base === 1 ? point()
      : base === 3 ? list(() => list(point, stride), 4) : list(() => geometry(3).coordinates, 9);
    return { type: TYPES[base], coordinates };
  }
  const result = geometry();
  if (offset !== data.length) throw new Error('Unexpected GeoPackage geometry length');
  return { geometry: result, srid };
}

async function* readPackage(path, { layer, crs, pickLayer }) {
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(path, { readOnly: true, allowExtension: false, defensive: true });
  try {
    const layers = db.prepare('SELECT * FROM gpkg_geometry_columns ORDER BY table_name').all();
    const selected = layer ? layers.filter(row => row.table_name === layer)
      : layers.length === 1 ? layers : layers.filter(row => pickLayer?.(row.table_name));
    if (!selected.length) {
      throw new Error(`Select a GeoPackage layer with --layer. Available: ${layers.map(row => row.table_name).join(', ')}`);
    }
    const srs = db.prepare('SELECT organization, organization_coordsys_id FROM gpkg_spatial_ref_sys WHERE srs_id = ?');
    for (const meta of selected) {
      const reference = srs.get(meta.srs_id);
      const epsg = crs ?? (reference?.organization.toUpperCase() === 'EPSG' && reference.organization_coordsys_id);
      if (!epsg) throw new Error(`No EPSG CRS for ${meta.table_name}; specify --crs`);
      const table = identifier(meta.table_name);
      for (const row of db.prepare(`SELECT * FROM ${table}`).iterate()) {
        const bytes = row[meta.column_name];
        if (!bytes) continue;
        const decoded = decodeGeometry(bytes);
        if (!decoded) continue;
        if (decoded.srid !== meta.srs_id) throw new Error(`Mixed SRS in ${meta.table_name}`);
        delete row[meta.column_name];
        yield { geometry: decoded.geometry, properties: row, crs: epsg, layer: meta.table_name };
      }
    }
  } finally {
    db.close();
  }
}

export function geoJsonCrs(dataset, override, fallback = 4326) {
  if (override) return override;
  if (!dataset.crs) return fallback;
  const name = dataset.crs.properties?.name;
  if (typeof name === 'string') {
    if (/CRS84$/i.test(name)) return 4326;
    const match = /EPSG[:/]+(?:0\/)?(\d+)$/i.exec(name);
    if (match) return Number(match[1]);
  }
  throw new Error('Unrecognised GeoJSON CRS; specify --crs');
}

export async function* readVectors(path, options = {}) {
  const lower = path.toLowerCase();
  if (lower.endsWith('.gpkg')) {
    yield* readPackage(path, options);
  } else if (/\.(ndjson|geojsonl)(\.gz)?$/.test(lower)) {
    for await (const source of readLines(path)) {
      if (source.type !== 'Feature') throw new Error('Expected GeoJSON Feature per line');
      yield { ...source, crs: geoJsonCrs(source, options.crs) };
    }
  } else if (/\.(geojson|json)(\.gz)?$/.test(lower)) {
    const bytes = await readFile(path);
    const source = JSON.parse((extname(lower) === '.gz' ? gunzipSync(bytes) : bytes).toString('utf8').replace(/^\uFEFF/, ''));
    if (source.type !== 'FeatureCollection' || !Array.isArray(source.features)) {
      throw new Error('Expected GeoJSON FeatureCollection');
    }
    const crs = geoJsonCrs(source, options.crs);
    for (const feature of source.features) yield { ...feature, crs: geoJsonCrs(feature, options.crs, crs) };
  } else {
    throw new Error(`Unsupported vector file: ${path}; extract GeoPackage ZIPs first`);
  }
}

export function property(row, ...names) {
  for (const name of names) {
    const value = row[name.toLowerCase()];
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

export function lowerProperties(properties = {}) {
  return Object.fromEntries(Object.entries(properties ?? {}).map(([key, value]) => [key.toLowerCase(), value]));
}

