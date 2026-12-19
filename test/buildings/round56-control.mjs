import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { round24Sources } from './round24-scene.mjs';

const bytes = readFileSync(new URL('./r57/round56-source.json.gz', import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  '2a8bece064a513ec4f1b5fee44781fe05649c0b2dc58bd93465008f00f620e46');
const archive = JSON.parse(gunzipSync(bytes));
const control = round24Sources(file => archive[file], 56);
export const { buildBuildings: round56Build } = await import(control.previous('build.js'));
control.deregister();

export function assertRoofOnlyCompact(actual, baseline, message) {
  const nonRoof = meshes => meshes.filter(mesh => !mesh.key.startsWith('bld.roof.'));
  assert.deepEqual(actual.map(mesh => mesh.key), baseline.map(mesh => mesh.key), message);
  assert.deepEqual(nonRoof(actual), nonRoof(baseline), message);
}
