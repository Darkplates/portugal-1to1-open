import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { coastDataset } from './coast.mjs';
import { lakesDataset } from './lakes.mjs';
import { waterfrontDataset } from './waterfront.mjs';

const [features = 'data/features-v4', selection, terrain = 'data/terrain-v5'] = process.argv.slice(2);
const exporters = { coast: coastDataset, lakes: lakesDataset, waterfront: waterfrontDataset };
if (selection && !Object.hasOwn(exporters, selection)) throw new Error('Expected coast, lakes or waterfront');
const output = new URL('../../client/regional/', import.meta.url);
const outputs = new Map();
for (const [name, exportDataset] of Object.entries(exporters)) {
  if (selection && name !== selection) continue;
  const { zones, files } = await exportDataset(features, terrain);
  const index = { version: 1, attribution: '© OpenStreetMap contributors, ODbL', zones };
  for (const [path, data] of [...files, ['index.json', index]]) {
    const text = JSON.stringify(data) + '\n';
    const bytes = Buffer.byteLength(text);
    if (bytes > 256_000) throw new Error(`${name}/${path} exceeds 256 kB (${bytes} B)`);
    outputs.set(`${name}/${path}`, { text, bytes });
  }
}
const total = [...outputs.values()].reduce((sum, { bytes }) => sum + bytes, 0);
if (total > 12_000_000) throw new Error(`Regional export exceeds 12 MB (${total} B)`);
for (const [path, { text }] of outputs) {
  const file = new URL(path, output);
  await mkdir(dirname(fileURLToPath(file)), { recursive: true });
  await writeFile(file, text);
}
console.log(`${outputs.size} files, ${total} bytes, largest ${Math.max(...[...outputs.values()].map(({ bytes }) => bytes))} bytes`);
