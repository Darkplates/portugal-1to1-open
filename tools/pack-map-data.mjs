#!/usr/bin/env node
// Packs a baked map folder (data/tiles-v10) into upload-ready release assets:
// one ustar tar stream cut at exact byte counts into <name>.tar.part01, .part02, ...
// plus <name>.index.json (file counts, part sizes and sha256, credits, licence).
// Names starting with "." (such as .bake/) are left out. The archive is
// reproducible: sorted entries, mtime 0, mode 644. Memory use stays flat.
// This tool never uploads anything and never touches the network.
//
//   node tools/pack-map-data.mjs --tiles data/tiles-v10 --out <empty or new folder>
//        [--part-bytes 1900000000] [--name portugal-tiles-v10]
//
// Users fetch the result with tools/get-map-data.mjs.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_PART_BYTES, MAX_PART_BYTES, PartSplitter, formatBytes, throttled, walkFiles, writeTar } from './map-archive.js';

export const LICENCE = 'Open Database License (ODbL) 1.0 for the database; see credits';

// Packs `tiles` into `out`. Returns the index object that was written.
export async function packMapData({ tiles, out, partBytes = DEFAULT_PART_BYTES, name = 'portugal-tiles-v10', log = () => {} }) {
  if (!Number.isSafeInteger(partBytes) || partBytes < 1 || partBytes > MAX_PART_BYTES) {
    throw new Error(`--part-bytes must be a whole number from 1 to ${MAX_PART_BYTES} (GitHub assets stay under 2 GiB)`);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(name)) throw new Error('--name may only use letters, digits, ".", "_" and "-"');
  const root = resolve(tiles);
  const folder = basename(root);
  let manifest;
  try {
    manifest = JSON.parse(await readFile(resolve(root, 'manifest.json'), 'utf8'));
  } catch (error) {
    throw new Error(`cannot read ${resolve(root, 'manifest.json')}: ${error.message}`);
  }
  const outDir = resolve(out);
  let existing = [];
  try { existing = await readdir(outDir); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (existing.length) throw new Error(`--out is not empty: ${outDir}`);
  await mkdir(outDir, { recursive: true });

  const started = Date.now();
  const progress = throttled(log);
  const splitter = new PartSplitter({
    dir: outDir, name, partBytes,
    onPart: part => log(`part done: ${part.name} (${formatBytes(part.bytes)})`),
  });
  const counts = await writeTar(walkFiles(root, folder), splitter, (files, bytes) => {
    progress(() => `packed ${files} files, ${formatBytes(bytes)}`);
  });
  const { parts, tarBytes } = await splitter.finish();
  const index = {
    format: 1,
    name,
    folder,
    files: counts.files,
    bytes: counts.bytes,
    tarBytes,
    parts,
    credits: Array.isArray(manifest.credits) ? manifest.credits : [],
    licence: LICENCE,
  };
  await writeFile(resolve(outDir, `${name}.index.json`), `${JSON.stringify(index, null, 2)}\n`);
  log(`done: ${counts.files} files, ${formatBytes(counts.bytes)} in ${parts.length} part(s), ${formatBytes(tarBytes)} of tar, ${Math.round((Date.now() - started) / 1000)} s`);
  return index;
}

function main() {
  const { values } = parseArgs({
    options: {
      tiles: { type: 'string' },
      out: { type: 'string' },
      'part-bytes': { type: 'string' },
      name: { type: 'string' },
    },
  });
  if (!values.tiles || !values.out) {
    console.error('Usage: node tools/pack-map-data.mjs --tiles data/tiles-v10 --out <new folder> [--part-bytes N] [--name portugal-tiles-v10]');
    process.exit(1);
  }
  const partBytes = values['part-bytes'] === undefined ? DEFAULT_PART_BYTES : Number(values['part-bytes']);
  packMapData({ tiles: values.tiles, out: values.out, partBytes, name: values.name, log: line => console.log(line) })
    .catch(error => { console.error(`pack-map-data: ${error.message}`); process.exit(1); });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
