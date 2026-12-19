import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { project } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { auditNorte } from './w343-r28-audit.mjs';
import { cameraScene, unobstructed } from './w343-r33-cameras.mjs';
import { digest } from './w343-checks.mjs';

const read = file => JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const baseline = read('./w343-r33-baseline.json');
const cameras = read('../../tools/qa/cameras/polish-w343-r33.json');
const tiles = 'data/tiles-v11';
const skip = !existsSync(tiles+'/manifest.json') && 'The L0 v11 terrain is unavailable';
const scene = skip ? null : cameraScene(tileReader(tiles));

for (const [id, {levels:limits}] of Object.entries(baseline)) {
  const site = LANDMARKS.find(record => record.id === id);
  test(id+' retains height, bounds and deterministic geometry inside its LOD budgets',{skip},() => {
    const [e,n] = project(0,site.lon,site.lat);
    const ctx = {THREE,groundZ:scene.world.ground(0,e,n).h,settings:{quality:'high'}};
    function inspect(check) {
      const root = createLandmark(id,ctx);
      try {
        const levels = root.levels?.map(({object}) => object) ?? [root];
        assert.equal(levels.length,limits.length);
        return levels.map((level,tier) => {
          const parts = partsFor(level,false);
          if (check) {
            const {triangles,draws} = meshStats(level), limit = limits[tier];
            assert.ok(triangles <= limit.triangles*1.25, JSON.stringify({tier,triangles,limit}));
            assert.ok(draws <= limit.draws, JSON.stringify({tier,draws,limit}));
            const {minX,maxX,bottom,top,minY,maxY} = bounds3(parts);
            for (const [i,value] of [minX,maxX,bottom,top,minY,maxY].entries()) {
              const tolerance = i === 2 || i === 3 ? .002 : .008;
              assert.ok(Math.abs(value-limit.bounds[i]) < tolerance, JSON.stringify({tier,i,value,limit}));
            }
          }
          return digest(parts);
        });
      } finally {
        disposeLandmark(root);
      }
    }
    assert.deepEqual(inspect(true),inspect(false));
  });
}

test('no landmark increases its L0 terrain audit extrema or adds a new finding class',{skip},() => {
  const data = auditNorte(scene.world,new Set(Object.keys(baseline)));
  for (const [id,levels] of Object.entries(data)) for (const [tier,{findings,bases}] of levels.entries()) {
    const expected = baseline[id].levels[tier];
    assert.deepEqual(bases && [bases.count,bases.above,bases.below,bases.span,bases.deepest.min,bases.worst.max],
      expected.contacts, id);
    for (const [key,{worst}] of Object.entries(findings)) {
      assert.ok(worst.metres <= (expected.terrain[key] ?? 0), JSON.stringify({id,tier,key,worst}));
    }
  }
});

test('all eight absolute-altitude cameras have clear terrain, building and tree sight lines at 30 to 80 m',{skip},() => {
  const shots = validateCameras(cameras,{complete:true});
  assert.deepEqual(shots.map(shot => shot.name),Object.keys(baseline).map(id => 'r33-'+id));
  for (const shot of shots) {
    const [e,n] = project(0,shot.lon,shot.lat);
    const [x,y] = project(0,shot.target.lon,shot.target.lat);
    const distance = Math.hypot(e-x,n-y);
    assert.ok(distance >= 30 && distance <= 80,shot.name);
    assert.ok(Number.isFinite(shot.h) && shot.eye === undefined,shot.name);
    assert.ok(shot.reviewFov >= 11 && shot.reviewFov <= 67,shot.name);
    assert.ok(Math.abs(shot.yaw-Math.atan2(e-x,y-n)) < 1e-6,shot.name);
    assert.ok(Math.abs(shot.pitch-Math.atan2(shot.target.h-shot.h,distance)) < 1e-6,shot.name);
    assert.ok(unobstructed(scene,shot),shot.name);
  }
});
