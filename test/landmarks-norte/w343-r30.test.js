import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { norteMaterials } from '../../client/landmarks/norte/materials.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { auditNorte } from './w343-r28-audit.mjs';
import { digest } from './w343-checks.mjs';
import { scan } from './w343-r30-scan.mjs';

const read = file => JSON.parse(readFileSync(new URL(file,import.meta.url),'utf8'));
const baseline = read('./w343-r30-baseline.json');
const cameras = read('../../tools/qa/cameras/polish-w343-r30.json');
const tiles = 'data/tiles-v11';
const skip = !existsSync(tiles + '/manifest.json') && 'The v11 terrain is unavailable';
const world = skip ? null : createWorld(tileReader(tiles));

test('Braganca uses shorter granite courses without changing shared granite', () => {
  const Texture = class { dispose() {} };
  const adapter = { ...THREE, DataTexture: Texture };
  const sample = id => norteMaterials(adapter,['granite'],{}, { id }, 2).granite;
  for (const [id,size] of [
    ['castelo-de-braganca', {x:3.75,y:1.8}],
    ['castelo-de-lindoso', {x:5.6,y:2.64}],
  ]) {
    const stone = sample(id);
    try {
      const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      stone.onBeforeCompile(shader);
      assert.deepEqual(shader.uniforms.uNorteStoneRepeat.value,size);
    } finally { stone.dispose(); }
  }
});

for (const [id, tiers] of Object.entries(baseline)) {
  const site = LANDMARKS.find(row => row.id === id);
  test(id + ' has deterministic geometry within its three LOD budgets', {skip}, () => {
    const [e,n] = project(0,site.lon,site.lat);
    const ctx = { THREE, groundZ:world.ground(0,e,n).h, settings:{quality:'high'} };
    for (const [tier, limits] of tiers.entries()) {
      const a = createLandmark(id,ctx,tier), b = createLandmark(id,ctx,tier);
      try {
        const {triangles,draws} = meshStats(a);
        assert.ok(triangles <= limits.triangles * 1.25, JSON.stringify({tier,triangles,limits}));
        assert.ok(draws <= limits.draws, JSON.stringify({tier,draws,limits}));
        const parts = partsFor(a);
        assert.equal(digest(parts),digest(partsFor(b)));
        const {minX,maxX,bottom,top,minY,maxY} = bounds3(parts);
        const previous = limits.bounds;
        const bounds = [minX,maxX,bottom,top,minY,maxY];
        for (const [i,value] of bounds.entries()) {
          const tolerance = i === 2 || i === 3 ? .001 : .086;
          assert.ok(Math.abs(value-previous[i]) < tolerance, JSON.stringify({tier,i,value,previous}));
        }
      } finally {
        disposeLandmark(a);
        disposeLandmark(b);
      }
    }
  });
}

test('the inventory scan counts mapped faces and unmapped faces deterministically', () => {
  const site = LANDMARKS.find(row => row.id === 'sao-bento');
  const first = scan(site);
  assert.deepEqual(first,scan(site));
  assert.ok(first.flat > 0 && first.flat < first.triangles);
  assert.ok(first.area > 1000 && first.density > .5);
  assert.equal(first.materials,4);
  const arena = LANDMARKS.find(row => row.id === 'palacio-de-cristal-porto');
  const copper = scan(arena);
  assert.ok(copper.flat < 7500, String(copper.flat));
  assert.equal(copper.draws,7);
});

test('the reworked Sao Bento pavilion retains the terrain contacts from Round 28', {skip}, () => {
  const result = auditNorte(world,new Set(['sao-bento']))['sao-bento'];
  for (const {bases} of result) {
    assert.equal(bases.count,8);
    assert.equal(bases.above,0);
    assert.equal(bases.below,0);
    assert.equal(bases.span,0);
  }
});

test('each upgraded site has a clear absolute-altitude approach pose between 15 and 40 metres', {skip}, () => {
  assert.deepEqual(cameras.map(shot => shot.name),Object.keys(baseline).map(id => 'r30-' + id));
  for (const shot of cameras) {
    const [e,n] = project(0,shot.lon,shot.lat);
    const [x,y] = project(0,shot.target.lon,shot.target.lat);
    const distance = Math.hypot(e-x,n-y);
    assert.ok(distance >= 15 && distance <= 40,shot.name);
    assert.ok(Number.isFinite(shot.h) && shot.eye === undefined,shot.name);
    assert.equal(checkPose(world,shot).before.bad,false,shot.name);
  }
});
