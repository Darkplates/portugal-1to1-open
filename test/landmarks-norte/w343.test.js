import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { PLACEMENTS } from '../../client/landmarks/norte/placements.js';
import { WAVE4_PLACEMENTS } from '../../client/landmarks/norte/placements-wave4.js';
import { adapter as THREE, bounds3, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

// Count actual transformed primitives in a feature's height and depth band.
const signatures = {
  'sao-bento': ['iron', 24, b => b.bottom > 17 && b.z > 79],
  'mercado-do-bolhao': ['glass', 70, b => b.bottom > 6 && b.top > 10],
  'estacao-do-pinhao': ['azulejo', 24, b => b.top > 3],
  'estadio-do-dragao': ['white', 400, b => b.bottom > 20],
  'batalha-centro-de-cinema': ['granite', 18, b => b.x > 8 && b.bottom > 5],
  'casa-de-cha-da-boa-nova': ['dark', 12, b => b.z > 7 && b.bottom < 1.2 && b.top > 3.8],
  'mercado-do-bom-sucesso': ['concrete', 200, b => b.bottom > 11],
};

for (const [id, [material, minimum, match]] of Object.entries(signatures)) {
  test(id + ' retains surveyed walls, characteristic details and deterministic LODs', () => {
    const record = LANDMARKS.find(r => r.id === id);
    const plan = PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id];
    const [left, back, right, front] = plan.bounds;
    const ctx = { THREE, settings: { quality: 'high' } };
    const digest = parts => createHash('sha256').update(JSON.stringify(parts.map(p =>
      [p.material, p.points]))).digest('hex');
    const root = createLandmark(id, ctx);
    try {
      assert.equal(root.levels.length, 3);
      let previous = Infinity;
      for (const [tier, {object}] of root.levels.entries()) {
        const {triangles, draws} = meshStats(object);
        assert.ok(triangles < previous && triangles <= 60000 && draws <= 12);
        previous = triangles;
        const parts = partsFor(object, false);
        const box = bounds3(parts);
        assert.ok(Math.abs(box.top - record.heightM) < .35);
        assert.ok(box.minX >= left-1 && box.maxX <= right+1 && box.minY >= back-1 && box.maxY <= front+3.1);
        // São Bento uses its surveyed wings and hall, not the station parcel.
        const shells = id === 'sao-bento' ? plan.parts.slice(1) : [plan.parts[0]];
        const vertices = parts.filter(p => p.instance === undefined).flatMap(p => p.points);
        for (const shell of shells) for (const ring of shell.rings) for (const [x,z] of ring) {
          const onWall = vertices.some(([a,,b]) => Math.hypot(a-x,b-z)<.001);
          // The open vestibule is built between the extremities of the hall.
          if (id === 'sao-bento' && shell === plan.parts[3]) {
            const floor = parts.map(p => bounds3([p])).find(b => b.bottom < 0 && b.top < .1);
            assert.ok(x >= floor.minX-.001 && x <= floor.maxX+.001 &&
              z >= floor.minY-.001 && z <= floor.maxY+.001);
          } else assert.ok(onWall, String([x,z]));
        }
        if (!tier) {
          const count = parts.filter(p => p.material.endsWith('.'+material) && match(bounds3([p]))).length;
          assert.ok(count >= minimum, 'signature count ' + count);
        }
        const again = createLandmark(id, ctx, tier);
        try { assert.equal(digest(parts), digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('every W343 site has a complete facade camera', () => {
  const file = new URL('../../tools/qa/cameras/polish-w343.json', import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(file, 'utf8')), {complete:true});
  assert.deepEqual(shots.map(c => c.name.slice(7)).sort(), Object.keys(signatures).sort());
});
