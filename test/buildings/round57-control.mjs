import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { round24Sources } from './round24-scene.mjs';

const bytes=readFileSync(new URL('./r58/round57-source.json.gz',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),
  '31d170e076a057615419e5a0c700f7e3fcfe6b551725dcdb4ce73b9f5bce8056');
const archive=JSON.parse(gunzipSync(bytes));
const control=round24Sources(file=>archive[file],57);
export const {buildBuildings:round57Build}=await import(control.previous('build.js'));
control.deregister();
