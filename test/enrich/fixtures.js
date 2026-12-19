import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { gzipSync } from 'node:zlib';

export const square = (x, y, w, h = w) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
export const polygon = (rings, properties = {}) => ({ type: 'Feature', properties,
  geometry: { type: 'Polygon', coordinates: rings } });
export const building = (id, rings) => ({ t: 'b', id, rings, tags: {} });

export async function vectors(dir, name, features, epsg = 3763) {
  const path = join(dir, name + '.geojson');
  await writeFile(path, JSON.stringify({
    type: 'FeatureCollection', features, crs: { properties: { name: 'EPSG:' + epsg } },
  }));
  return path;
}

export async function bucket(dir, name, records, zone = 0) {
  const folder = join(dir, String(zone));
  await mkdir(folder, { recursive: true });
  const path = join(folder, name + '.ndjson.gz');
  await writeFile(path, gzipSync(records.map(record => JSON.stringify(record)).join('\n')));
  return path;
}

function wkbPolygon(rings) {
  const out = Buffer.alloc(9 + rings.reduce((size, ring) => size + 4 + ring.length * 16, 0));
  out[0] = 1;
  out.writeUInt32LE(3, 1);
  out.writeUInt32LE(rings.length, 5);
  let offset = 9;
  for (const ring of rings) {
    out.writeUInt32LE(ring.length, offset);
    offset += 4;
    for (const [x, y] of ring) {
      out.writeDoubleLE(x, offset);
      out.writeDoubleLE(y, offset + 8);
      offset += 16;
    }
  }
  return out;
}

function gpkgPolygon(rings, crs) {
  const header = Buffer.alloc(40);
  header.write('GP');
  header[3] = 3;
  header.writeInt32LE(crs, 4);
  const multi = Buffer.alloc(9);
  multi[0] = 1;
  multi.writeUInt32LE(6, 1);
  multi.writeUInt32LE(1, 5);
  return Buffer.concat([header, multi, wkbPolygon(rings)]);
}

export function gpkg(path, layers, crs = 3763) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`CREATE TABLE gpkg_spatial_ref_sys (srs_id INT, organization TEXT, organization_coordsys_id INT);
      CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, srs_id INT)`);
    db.prepare('INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?)').run(crs, 'EPSG', crs);
    for (const [layer, records] of Object.entries(layers)) {
      const fields = Object.keys(records[0].properties);
      db.exec(`CREATE TABLE "${layer}" (geom BLOB, ${fields.map(field => '"' + field + '"').join(', ')})`);
      db.prepare('INSERT INTO gpkg_geometry_columns VALUES (?, ?, ?)').run(layer, 'geom', crs);
      const insert = db.prepare(`INSERT INTO "${layer}" VALUES (${Array(1 + fields.length).fill('?').join(', ')})`);
      for (const { geometry, properties } of records) {
        insert.run(gpkgPolygon(geometry.coordinates, crs), ...fields.map(field => properties[field] ?? null));
      }
    }
  } finally {
    db.close();
  }
  return path;
}

export async function tiff(path, { x, y, step = 1, rows }) {
  const short = values => {
    const bytes = Buffer.alloc(values.length * 2);
    values.forEach((value, i) => bytes.writeUInt16LE(value, 2 * i));
    return bytes;
  };
  const double = values => {
    const bytes = Buffer.alloc(values.length * 8);
    values.forEach((value, i) => bytes.writeDoubleLE(value, 8 * i));
    return bytes;
  };
  const pixels = Buffer.alloc(rows.length * rows[0].length * 4);
  rows.flat().forEach((value, i) => pixels.writeFloatLE(value, i * 4));
  const offset = Buffer.alloc(4), length = Buffer.alloc(4);
  length.writeUInt32LE(pixels.length);
  const tags = [
    [256, 3, 1, short([rows[0].length])], [257, 3, 1, short([rows.length])],
    [258, 3, 1, short([32])], [259, 3, 1, short([1])], [262, 3, 1, short([1])],
    [273, 4, 1, offset], [277, 3, 1, short([1])], [278, 3, 1, short([rows.length])],
    [279, 4, 1, length], [339, 3, 1, short([3])],
    [33550, 12, 3, double([step, step, 0])], [33922, 12, 6, double([0, 0, 0, x, y, 0])],
    [34735, 3, 16, short([1, 1, 0, 3, 1024, 0, 1, 1, 1025, 0, 1, 1, 3072, 0, 1, 3763])],
    [42113, 2, 6, Buffer.from('-9999\0')],
  ];
  const ifd = Buffer.alloc(8 + 2 + tags.length * 12 + 4);
  ifd.write('II');
  ifd.writeUInt16LE(42, 2);
  ifd.writeUInt32LE(8, 4);
  ifd.writeUInt16LE(tags.length, 8);
  const extra = [];
  let end = ifd.length;
  tags.forEach(([tag, type, count, bytes], index) => {
    const entry = 10 + index * 12;
    ifd.writeUInt16LE(tag, entry);
    ifd.writeUInt16LE(type, entry + 2);
    ifd.writeUInt32LE(count, entry + 4);
    if (tag === 273) return;
    if (bytes.length <= 4) bytes.copy(ifd, entry + 8);
    else {
      ifd.writeUInt32LE(end, entry + 8);
      extra.push(bytes);
      end += bytes.length;
    }
  });
  ifd.writeUInt32LE(end, 10 + tags.findIndex(([tag]) => tag === 273) * 12 + 8);
  await writeFile(path, Buffer.concat([ifd, ...extra, pixels]));
  return path;
}
