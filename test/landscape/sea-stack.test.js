import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { addCoastalFormation, decodeCoastalShard } from '../../client/landscape/coastal-survey.js';
import { addSeaStack } from '../../client/landscape/marinha.js';

test('wave-cut stacks have hard lighting breaks above the notch and a dark wet toe', t => {
  const dir = new URL('../../client/regional/coastal-survey/0/', import.meta.url);
  const controls = new Set([-6183545, -6174454, -6183549, -6183548, 157865084, 1247674314]);
  for (const file of readdirSync(dir)) {
    const data = JSON.parse(readFileSync(new URL(file, dir)));
    for (const feature of decodeCoastalShard(data).formations) {
      if (!controls.delete(feature.id)) continue;
      const { e, n, height } = feature;
      for (const quality of ['low','high']) {
        const batch = { positions: [], normals: [], uv: [], colors: [] };
        addCoastalFormation(feature, { originX: e, originY: n }, quality, batch);
        const { positions, normals } = batch;
        const seen = new Map();
        let rough = 0, pairs = 0;
        for (let i = 0; i < positions.length; i += 3) {
          const vector = normals.slice(i,i+3);
          assert.ok(Math.abs(Math.hypot(...vector) - 1) < 1e-6);
          if (positions[i+1] < height*.3) continue;
          const key = positions.slice(i,i+3).join();
          const previous = seen.get(key);
          if (previous) {
            pairs++;
            if (previous.reduce((dot,v,j) => dot + v*vector[j], 0) < .866) rough++;
          } else seen.set(key, vector);
        }
        t.diagnostic(feature.id + ' ' + quality + ' hard breaks ' + rough + '/' + pairs);
        assert.ok(rough / pairs > .18);
      }
    }
  }
  assert.equal(controls.size, 0);
  const colors = [], positions = [];
  addSeaStack({ e: 0, n: 0, height: 10, points: [[-3,-3],[3,-3],[3,3],[-3,3]] },
    { originX: 0, originY: 0 }, 'high', positions, [], colors, (x,y,z,uv,rgb) => rgb.push(1,1,1));
  assert.ok(colors.length);
  for (let i = 0; i < colors.length; i += 3) {
    if (positions[i+1] >= -1 && positions[i+1] <= 0) assert.ok(colors[i] < .7);
    if (positions[i+1] > 2) assert.equal(colors[i], 1);
  }
});
