import test from 'node:test';
import assert from 'node:assert/strict';
import { createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { THREE } from './three-fixture.mjs';

test('Santana keeps both white gables, painted joinery and the surveyed ridge at every quality', t => {
  const id = 'casas-de-santana';
  let previous = 0;
  for (const quality of ['low', 'medium', 'high']) {
    const model = createLandmark(id, { THREE, settings: { quality } });
    let triangles = 0;
    assert.equal(model.levels.length,3);
    const near=model.levels[0].object;
    assert.equal(near.children.length,5);
    for (const [i, house] of near.children.entries()) {
      const part = layouts[id].parts[i];
      const [a, b, c, d] = part.box;
      assert.deepEqual([house.position.x, house.position.y, house.position.z], [part.x, part.y, part.z]);
      assert.equal(house.rotation.y, part.yaw + (c - a > d - b ? Math.PI / 2 : 0));
      const end = Math.max(c - a, d - b) / 2;
      for (const key of ['white', 'red', 'blue', 'thatch']) {
        const mesh = house.children.find(m => m.material.name === 'landmarks-ilhas.' + key);
        const { position, color } = mesh.geometry.attributes;
        const p = position.array;
        triangles += p.length / 9;
        if (key === 'thatch') {
          assert.ok(color.array.some(v => v < 0.2) && color.array.includes(1));
          continue;
        }
        for (const side of [-1, 1]) {
          let area = 0;
          for (let j = 0; j < p.length; j += 9) {
            if ([2, 5, 8].some(k => side * p[j + k] < end - .22)) continue;
            area += side * ((p[j + 3] - p[j]) * (p[j + 7] - p[j + 1]) -
              (p[j + 4] - p[j + 1]) * (p[j + 6] - p[j])) / 2;
          }
          assert.ok(area > (key === 'white' ? 6 : 1), key);
        }
      }
    }
    t.diagnostic(quality + ' triangles ' + triangles);
    assert.ok(triangles > previous);
    previous = triangles;
    disposeLandmark(model);
  }
});
