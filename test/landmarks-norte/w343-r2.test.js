import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { epsilon, within, attached, digest } from './w343-checks.mjs';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { PLACEMENTS } from '../../client/landmarks/norte/placements.js';
import { WAVE4_PLACEMENTS } from '../../client/landmarks/norte/placements-wave4.js';
import { WAVE8_PLACEMENTS } from '../../client/landmarks/norte/placements-wave8.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { adapter as THREE, bounds3, partsFor, meshStats } from '../landmarks/elevations.mjs';

const sites = {
  'museu-de-serralves': ['concrete', 12, b => b.minX < -31 && b.maxY > 18 && b.bottom < 0],
  'santuario-da-penha': ['granite', 80, b => b.bottom > 19 && b.top < 24],
  'edificio-transparente': ['iron', 50, b => b.top > 17 && b.bottom < 2],
  'casa-de-serralves': ['glass', 8, b => b.bottom > 6],
  'domus-municipalis': ['granite', 40, b => b.bottom > 4.8 && b.top < 5.2],
  'mercado-ferreira-borges': ['iron', 120, b => b.bottom > 2 && b.top < 10],
};
for (const [id,[key,min,predicate]] of Object.entries(sites)) {
  test(id+' fits the survey and has connected, deterministic detail at every tier', () => {
    const plan = PLACEMENTS[id] ?? WAVE4_PLACEMENTS[id] ?? WAVE8_PLACEMENTS[id];
    const record = LANDMARKS.find(r => r.id === id);
    const ctx = { THREE, settings: { quality:'high' } };
    const root = createLandmark(id,ctx);
    try {
      assert.equal(root.levels.length,3);
      assert.ok(meshStats(root).triangles <= 60000);
      let previous = Infinity, materials;
      for (const [tier,{object}] of root.levels.entries()) {
        const stats = meshStats(object);
        assert.ok(stats.triangles < previous && stats.draws <= 8);
        previous = stats.triangles;
        const parts = partsFor(object,false);
        const palette = new Set(parts.map(p=>p.material));
        materials ??= palette;
        assert.deepEqual(palette,materials);
        assert.ok(Math.abs(bounds3(parts).top-record.heightM)<epsilon);
        for (const part of parts) for (const face of part.triangles) {
          if (!plan.parts.some(p => within(p, face))) {
            assert.fail('outside survey: '+part.material+' '+JSON.stringify(face));
          }
        }
        for (const p of plan.parts) for (const [x,z] of p.rings[0]) {
          assert.ok(parts.some(m=>m.points.some(([u,,v])=>Math.hypot(u-x,v-z)<epsilon)), 'missing perimeter vertex');
        }
        attached(parts);
        if (!tier) {
          const count = parts.filter(p=>p.material.endsWith('.'+key) && predicate(bounds3([p]))).length;
          assert.ok(count >= min,'signature count '+count);
        }
        const again = createLandmark(id,ctx,tier);
        try { assert.equal(digest(parts),digest(partsFor(again))); }
        finally { disposeLandmark(again); }
      }
    } finally { disposeLandmark(root); }
  });
}

test('round two has a complete fly camera per site', () => {
  const url = new URL('../../tools/qa/cameras/polish-w343-r2.json',import.meta.url);
  const shots = validateCameras(JSON.parse(readFileSync(url,'utf8')), {complete:true});
  assert.deepEqual(shots.map(c=>c.name.slice(3)).sort(),Object.keys(sites).sort());
});
