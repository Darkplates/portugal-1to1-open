import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildProps } from '../../client/props/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { build } from '../../client/landscape/build.js';
import { forestPropFilter } from '../../client/landscape/plugin.js';
import { contains } from '../../client/landscape/fields.js';

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/greenery-r1.json', import.meta.url)));
const trees = new Set(Object.values(TREE_MODELS));

for (const [name, id] of [
  ['lisboa-estrela-garden', 23697561],
  ['porto-serralves', 13621449],
  ['coimbra-botanico', 22965909],
]) {
  const { lon, lat } = cameras.find(p => p.name === name);
  const [x, y] = tileOf(0, ...project(0, lon, lat));
  const files = [];
  for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
    files.push('data/tiles-v10/0/0/' + i + '/' + j + '.bin.gz');
  }
  test(name + ' retains every existing park tree and its instance transform', {
    skip: !files.every(existsSync) && 'v10 fixture unavailable',
  }, t => {
    let count = 0;
    for (const file of files) {
      const tile = decodeTile(gunzipSync(readFileSync(file)));
      const park = tile.areas.filter(a => a.id === id);
      if (!park.length) continue;
      const data = build(tile).data;
      assert.equal(data.hasGardens, undefined);
      assert.ok(data.groups.every(group => !group.garden));
      const filter = forestPropFilter(data);
      function insidePark(matrices) {
        const kept = [];
        for (let i = 0; i < matrices.length; i += 16) {
          if (park.some(a => contains(a.rings, matrices[i + 12], -matrices[i + 14]))) kept.push(...matrices.subarray(i, i + 16));
        }
        return kept;
      }
      for (const { model, matrices } of buildProps(tile).instances) {
        if (!trees.has(model)) continue;
        const existing = insidePark(matrices);
        assert.deepEqual(insidePark(filter?.(matrices) ?? matrices), existing, model);
        count += existing.length / 16;
      }
    }
    assert.ok(count >= 100);
    t.diagnostic(count + ' unchanged park trees');
  });
}

