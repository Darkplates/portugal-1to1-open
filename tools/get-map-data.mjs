#!/usr/bin/env node
// Fetches the baked map and unpacks it into data/tiles-v10. The map is
// published as GitHub Release assets (parts of a tar stream plus an index with
// sha256 sums); this tool downloads the parts, checks them, and unpacks them
// with its own tar reader. It never writes outside <to>/<folder>/ and accepts
// regular files only. Parts already in <to>/.download/ with the right size and
// sha256 are reused, so an interrupted run can simply be started again.
//
//   node tools/get-map-data.mjs [--from <base URL or local folder>] [--to data]
//        [--name portugal-tiles-v10] [--keep] [--force]
//
// --keep keeps <to>/.download/ afterwards; --force unpacks over an existing map.
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Readable } from 'node:stream';
import { parseArgs } from 'node:util';
import { TarExtractor, checkEntryName, formatBytes, throttled } from './map-archive.js';

export const DEFAULT_FROM = 'https://github.com/Darkplates/portugal-1to1-open/releases/download/map-v10/';
const SMALL_FILE = 1024 * 1024;
const PART_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const isUrl = (from) => /^https?:\/\//i.test(from);

// A source is a base URL or a local folder; both give a text reader and a byte stream per asset.
export function openSource(from) {
  if (isUrl(from)) {
    const base = from.endsWith('/') ? from : `${from}/`;
    const get = async (file) => {
      const response = await fetch(new URL(file, base), { redirect: 'follow', credentials: 'omit' });
      if (!response.ok) throw new Error(`download failed (HTTP ${response.status}): ${file}`);
      return response;
    };
    return {
      async text(file) { return (await get(file)).text(); },
      async stream(file) { return Readable.fromWeb((await get(file)).body); },
    };
  }
  const dir = resolve(from);
  return {
    async text(file) { return readFile(join(dir, file), 'utf8'); },
    async stream(file) { return createReadStream(join(dir, file), { highWaterMark: 1024 * 1024 }); },
  };
}

export function validateIndex(index, name) {
  const fail = (why) => { throw new Error(`the map index is not usable: ${why}`); };
  if (!index || index.format !== 1) fail('unknown format');
  if (typeof index.folder !== 'string' || !PART_NAME.test(index.folder)) fail('bad folder name');
  for (const key of ['files', 'bytes', 'tarBytes']) if (!Number.isSafeInteger(index[key]) || index[key] < 0) fail(`bad "${key}"`);
  if (!Array.isArray(index.parts) || index.parts.length === 0) fail('no parts');
  let total = 0;
  for (const part of index.parts) {
    if (typeof part.name !== 'string' || !PART_NAME.test(part.name)) fail('bad part name');
    if (!Number.isSafeInteger(part.bytes) || part.bytes < 0) fail(`bad size for ${part.name}`);
    if (!/^[0-9a-f]{64}$/.test(part.sha256)) fail(`bad sha256 for ${part.name}`);
    total += part.bytes;
  }
  if (total !== index.tarBytes) fail('part sizes do not add up to tarBytes');
  return index;
}

async function sha256Of(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  return hash.digest('hex');
}

async function sizeOf(file) {
  try { return (await stat(file)).size; } catch (error) { if (error.code === 'ENOENT') return -1; throw error; }
}

const corrupt = (part, why) => new Error(`part ${part.name} is corrupt (${why}); it was removed, run the command again`);

// Makes sure `<dir>/<part.name>` exists with the right size and sha256.
async function fetchPart(source, dir, part, onBytes) {
  const target = join(dir, part.name);
  if (await sizeOf(target) === part.bytes) {
    if (await sha256Of(target) === part.sha256) { onBytes(part.bytes, true); return 'reused'; }
    await unlink(target);
    throw corrupt(part, 'sha256 mismatch');
  }
  const temp = `${target}.tmp`;
  const hash = createHash('sha256');
  let bytes = 0;
  const handle = await open(temp, 'w');
  try {
    for await (const chunk of await source.stream(part.name)) {
      const buf = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.length);
      hash.update(buf);
      bytes += buf.length;
      await handle.write(buf);
      onBytes(buf.length, false);
    }
  } catch (error) {
    await handle.close();
    await rm(temp, { force: true });
    throw error;
  }
  await handle.close();
  if (bytes !== part.bytes) {
    await rm(temp, { force: true });
    throw corrupt(part, `${bytes} bytes instead of ${part.bytes}`);
  }
  if (hash.digest('hex') !== part.sha256) {
    await rm(temp, { force: true });
    throw corrupt(part, 'sha256 mismatch');
  }
  await rename(temp, target);
  return 'downloaded';
}

// The extractor handler: writes regular files under <to>/<folder>/ and nowhere else.
function fileWriter(to, folder, stats) {
  const base = resolve(to, folder);
  const made = new Set();
  let current = null;
  return {
    async begin(entry) {
      const problem = checkEntryName(entry.name, folder);
      if (problem) throw new Error(`unsafe entry name "${entry.name}": ${problem}`);
      const dest = resolve(to, ...entry.name.split('/'));
      if (!dest.startsWith(base + sep)) throw new Error(`unsafe entry name "${entry.name}": outside ${folder}/`);
      const dir = dirname(dest);
      if (!made.has(dir)) { await mkdir(dir, { recursive: true }); made.add(dir); }
      current = { dest, size: entry.size, chunks: [], handle: null };
      if (entry.size > SMALL_FILE) current.handle = await open(dest, 'w');
    },
    async data(buf) {
      if (current.handle) await current.handle.write(buf);
      else current.chunks.push(buf);
    },
    async end() {
      if (current.handle) await current.handle.close();
      else await writeFile(current.dest, current.chunks.length === 1 ? current.chunks[0] : Buffer.concat(current.chunks));
      stats.files++;
      stats.bytes += current.size;
      current = null;
    },
    async abort() { if (current?.handle) await current.handle.close().catch(() => {}); },
  };
}

// Downloads (or copies) and unpacks the map. Returns { files, bytes }.
export async function getMapData({ from = DEFAULT_FROM, to = 'data', name = 'portugal-tiles-v10', keep = false, force = false, log = () => {} }) {
  const source = openSource(from);
  let index;
  try { index = validateIndex(JSON.parse(await source.text(`${name}.index.json`)), name); }
  catch (error) { throw new Error(`cannot read ${name}.index.json from ${from}: ${error.message}`); }
  const folder = index.folder;
  const target = resolve(to);
  if (!force && await sizeOf(join(target, folder, 'manifest.json')) >= 0) {
    throw new Error(`the map is already there (${join(target, folder)}); use --force to unpack over it`);
  }
  const downloadDir = join(target, '.download');
  await mkdir(downloadDir, { recursive: true });

  log(`map: ${index.files} files, ${formatBytes(index.bytes)} in ${index.parts.length} part(s)`);
  let fetched = 0;
  const progress = throttled(log);
  for (const [i, part] of index.parts.entries()) {
    const how = await fetchPart(source, downloadDir, part, (n) => {
      fetched += n;
      progress(() => `downloading ${part.name}: ${formatBytes(fetched)} of ${formatBytes(index.tarBytes)}`);
    });
    log(`part ${i + 1}/${index.parts.length} ${how}: ${part.name}`);
  }

  const stats = { files: 0, bytes: 0 };
  const handler = fileWriter(target, folder, stats);
  const extractor = new TarExtractor(handler);
  let read = 0;
  try {
    for (const part of index.parts) {
      for await (const chunk of createReadStream(join(downloadDir, part.name), { highWaterMark: 1024 * 1024 })) {
        await extractor.push(chunk);
        read += chunk.length;
        progress(() => `unpacking: ${stats.files} files, ${formatBytes(read)} of ${formatBytes(index.tarBytes)}`);
      }
    }
    extractor.finish();
  } catch (error) {
    await handler.abort();
    throw error;
  }
  if (stats.files !== index.files) throw new Error(`unpacked ${stats.files} files but the index lists ${index.files}`);
  if (!keep) await rm(downloadDir, { recursive: true, force: true });
  log(`done: ${stats.files} files, ${formatBytes(stats.bytes)} in ${join(target, folder)}`);
  return stats;
}

function main() {
  let values;
  try {
    ({ values } = parseArgs({
      options: {
        from: { type: 'string', default: DEFAULT_FROM },
        to: { type: 'string', default: 'data' },
        name: { type: 'string', default: 'portugal-tiles-v10' },
        keep: { type: 'boolean', default: false },
        force: { type: 'boolean', default: false },
      },
    }));
  } catch (error) {
    console.error(`get-map-data: ${error.message}`);
    process.exit(1);
  }
  getMapData({ ...values, log: line => console.log(line) })
    .catch(error => { console.error(`get-map-data: ${error.message}`); process.exit(1); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
