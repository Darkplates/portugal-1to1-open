import { createReadStream } from 'node:fs';
import { lstat, mkdir, mkdtemp, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createGunzip, gzipSync } from 'node:zlib';
import { ZONES } from '../../shared/geo.js';
import { buildingShells, cellKey } from './spatial.js';

export async function* readLines(path) {
  const file = createReadStream(path);
  const input = /\.gz$/i.test(path) ? createGunzip() : file;
  if (input !== file) {
    file.on('error', error => input.destroy(error));
    file.pipe(input);
  }
  input.setEncoding('utf8');
  let pending = '', lineNumber = 0;
  function parse(line) {
    lineNumber++;
    try {
      return JSON.parse(line);
    } catch (error) {
      throw new Error(`${path}:${lineNumber}: ${error.message}`, { cause: error });
    }
  }
  try {
    for await (const chunk of input) {
      const lines = (pending + chunk).split('\n');
      pending = lines.pop();
      for (const line of lines) {
        if (line.trim()) yield parse(line);
        else lineNumber++;
      }
    }
    if (pending.trim()) yield parse(pending);
  } finally {
    input.destroy();
    file.destroy();
  }
}

async function requireNewPath(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error(`Output directory already exists: ${path}`);
}

export async function publish(output, execute) {
  const path = resolve(output), parent = dirname(path);
  await requireNewPath(path);
  await mkdir(parent, { recursive: true });
  const staging = await mkdtemp(join(parent, `.${basename(path)}-`));
  try {
    const stats = await execute(staging);
    await writeFile(join(staging, 'manifest.json'), JSON.stringify({ version: 1, ...stats }, null, 2) + '\n');
    await requireNewPath(path);
    await rename(staging, path);
    return stats;
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

export async function writeCell(output, cell, extension, data) {
  const path = join(output, cellKey(cell) + extension);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, data, { flag: 'wx' });
  return data.byteLength;
}

export function writeRecords(output, cell, records) {
  records.sort((a, b) => a.id - b.id);
  const lines = records.map(record => JSON.stringify(record) + '\n').join('');
  return writeCell(output, cell, '.ndjson.gz', gzipSync(lines));
}

async function* featureBuckets(dir, selectedZone) {
  const available = await readdir(dir, { withFileTypes: true });
  for (const key of Object.keys(ZONES)) {
    const zone = Number(key);
    if (selectedZone !== undefined && zone !== selectedZone) continue;
    if (!available.some(entry => entry.isDirectory() && entry.name === key)) continue;
    const folder = join(dir, key);
    for (const name of (await readdir(folder)).sort()) {
      const match = /^(-?\d+)_(-?\d+)\.ndjson\.gz$/.exec(name);
      if (match) yield { zone, bx: Number(match[1]), by: Number(match[2]), path: join(folder, name) };
    }
  }
}

export async function joinBuildings({ kind, features, zone, out }, lookup) {
  return publish(out, async staging => {
    const stats = { kind, inputBuckets: 0, buildings: 0, invalidFootprints: 0, matches: 0, files: 0, bytes: 0 };
    for await (const cell of featureBuckets(features, zone)) {
      stats.inputBuckets++;
      const seen = new Set(), records = [];
      for await (const raw of readLines(cell.path)) {
        if (raw.t !== 'b') continue;
        if (!Number.isSafeInteger(raw.id) || raw.id === 0) throw new Error(`Invalid OSM building ID in ${cell.path}`);
        if (seen.has(raw.id)) continue;
        seen.add(raw.id);
        stats.buildings++;
        const shells = buildingShells(raw.rings);
        if (!shells.length) {
          stats.invalidFootprints++;
          continue;
        }
        const value = lookup(cell.zone, shells);
        if (value) records.push({ id: raw.id, ...value });
      }
      if (records.length) {
        stats.bytes += await writeRecords(staging, cell, records);
        stats.files++;
        stats.matches += records.length;
      }
    }
    if (stats.inputBuckets === 0) throw new Error(`No W01 feature buckets found in ${features}`);
    return stats;
  });
}
