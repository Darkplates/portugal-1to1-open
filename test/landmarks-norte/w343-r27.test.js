import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { coursedStoneFor, coursedStoneMipmaps } from '../../client/landmarks/norte/coursed-stone.js';
import { norteMaterials } from '../../client/landmarks/norte/materials.js';
import { WAVE4_PLACEMENTS } from '../../client/landmarks/norte/placements-wave4.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { project } from '../../shared/geo.js';
import { adapter, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const baseline = read('./w343-r27-baseline.json');
const THREE = {
  ...adapter,
  DataTexture: class {
    constructor(data, width, height) { this.image = { data, width, height }; }
    dispose() { this.disposed = true; }
  },
};

test('coursed granite has subdued staggered joints and a complete linear-light mip chain', () => {
  const levels = coursedStoneMipmaps('granite');
  assert.equal(levels, coursedStoneMipmaps('granite'));
  assert.deepEqual(levels.map(({ width, height }) => width === height && width),
    [256, 128, 64, 32, 16, 8, 4, 2, 1]);
  const { data, width } = levels[0];
  const row = y => Array.from({ length: width }, (_, x) => data[(y * width + x) * 4]);
  const average = values => values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(average(row(3)) - average(row(0)) > 21, 'horizontal mortar beds');
  const top = row(21), staggered = row(64);
  const heads = top.flatMap((v, x) => v < 153 ? [x] : []);
  assert.ok(heads.length >= 5 && heads.length < 20);
  assert.ok(heads.every(x => staggered[x] > 157), 'vertical heads stop at the neighbouring course');
  assert.notDeepEqual(levels[0].data, coursedStoneMipmaps('schist')[0].data);
  assert.notDeepEqual(levels[0].data, coursedStoneMipmaps('rubble')[0].data);
});

test('coursed stone writes stable world-metre projections and keeps the existing runtime hooks', () => {
  const uniforms = { uNight: { value: .4 }, uWetness: { value: .7 } };
  const shader = {
    uniforms: {},
    vertexShader: '#include <defaultnormal_vertex>\n#include <project_vertex>\n#include <clipping_planes_vertex>',
    fragmentShader: '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>',
  };
  const { granite } = norteMaterials(THREE, ['granite'], uniforms, { id: 'muralhas-fernandinas' }, 2);
  const { granite: repeat } = norteMaterials(THREE, ['granite'], uniforms, { id: 'castelo-de-lindoso' }, 2);
  const { granite: ordinary } = norteMaterials(THREE, ['granite'], uniforms, { id: 'sao-bento' }, 2);
  assert.equal(granite.map, repeat.map);
  assert.notEqual(granite.map, ordinary.map);
  assert.match(granite.customProgramCacheKey(), /\|norte-coursed-stone-v1$/);
  granite.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uLandmarkNight, uniforms.uNight);
  assert.equal(shader.uniforms.uLandmarkWetness, uniforms.uWetness);
  assert.deepEqual(shader.uniforms.uNorteStoneRepeat.value, { x: 5.6, y: 2.64 });
  assert.match(shader.vertexShader, /instanceMatrix \* landmarkPosition/);
  assert.match(shader.vertexShader, /flat varying vec3 vNorteStoneProjection/);
  assert.match(shader.vertexShader, /transformedNormal, 0\.0\) \* viewMatrix/);
  assert.match(shader.fragmentShader, /vec3\(0\.0, vNorteStoneProjection.z, vNorteStoneProjection.z - 1\.0\)/);
  assert.match(shader.fragmentShader, /textureGrad\(map, stoneUV, stoneDu, stoneDv\)/);
  assert.doesNotMatch(shader.fragmentShader, /cross\(stoneDx, stoneDy\)/);
  granite.map.dispose();
  granite.dispose();
  assert.ok(!repeat.map.disposed);
  repeat.dispose();
  assert.ok(repeat.map.disposed);
  ordinary.map.dispose();
  ordinary.dispose();
});

for (const [id, counts] of Object.entries(baseline)) {
  test(id + ' has stable surveyed geometry and coursed stone in all three LODs', () => {
    const ctx = { THREE, settings: { quality: 'high' } };
    const root = createLandmark(id, ctx);
    try {
      assert.equal(root.levels.length, 3);
      for (const [tier, { object }] of root.levels.entries()) {
        const { triangles, draws } = meshStats(object);
        assert.deepEqual([triangles, draws], counts[tier]);
        const materials = new Set();
        object.traverse(mesh => { if (mesh.material) materials.add(mesh.material); });
        let coursed = 0;
        for (const material of materials) {
          const key = material.name.split('.').at(-1);
          const kind = coursedStoneFor(id, key);
          assert.equal(material.map?.name.startsWith('landmark.norte.coursed.') ?? false, !!kind);
          if (kind) {
            assert.equal(material.map.name, 'landmark.norte.coursed.' + kind);
            coursed++;
          }
        }
        assert.ok(coursed, id + ' stone is visible in this tier');
        const rebuilt = createLandmark(id, ctx, tier);
        try { assert.equal(digest(partsFor(object, false)), digest(partsFor(rebuilt))); }
        finally { disposeLandmark(rebuilt); }
      }
    } finally { disposeLandmark(root); }
  });
}

function heightAt(faces, x, z) {
  let top = -Infinity;
  for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of faces) {
    const ux = bx - ax, uz = bz - az, vx = cx - ax, vz = cz - az;
    const determinant = ux * vz - uz * vx;
    if (Math.abs(determinant) < 1e-8) continue;
    const du = ((x - ax) * vz - (z - az) * vx) / determinant;
    const dv = (ux * (z - az) - uz * (x - ax)) / determinant;
    if (du >= 0 && dv >= 0 && du + dv <= 1) top = Math.max(top, ay + du * (by - ay) + dv * (cy - ay));
  }
  return top;
}

test('Guindais keeps its merlons on the outer edge and a continuous walking strip behind them', () => {
  const root = createLandmark('muralhas-fernandinas', { THREE, settings: { quality: 'high' } });
  try {
    const line = WAVE4_PLACEMENTS['muralhas-fernandinas'].parts[0].line;
    const [[x, z], [a, b]] = line.slice(13, 15);
    const length = Math.hypot(a - x, b - z);
    const ex = (b - z) / length, ez = (x - a) / length;
    for (const { object } of root.levels) {
      const faces = partsFor(object, false).flatMap(p => p.triangles);
      let merlons = 0;
      for (let i = 1; i < 20; i++) {
        const u = x + (a - x) * i / 20, v = z + (b - z) * i / 20;
        const middle = heightAt(faces, u, v);
        const inside = heightAt(faces, u - ex * .38, v - ez * .38);
        const outside = heightAt(faces, u + ex * .51, v + ez * .51);
        assert.ok(Number.isFinite(middle) && Math.abs(inside - middle) < .02);
        if (outside - middle > .25) merlons++;
      }
      assert.ok(merlons > 4, 'raised exterior merlons remain in this tier');
    }
  } finally { disposeLandmark(root); }
});

test('round 27 supplies one level approach camera per changed landmark', () => {
  const shots = validateCameras(read('../../tools/qa/cameras/polish-w343-r27.json'), { complete: true });
  assert.deepEqual(shots.map(c => c.name), Object.keys(baseline).map(id => 'r27-' + id));
  for (const shot of shots) {
    const [e, n] = project(0, shot.lon, shot.lat);
    const [x, y] = project(0, shot.target.lon, shot.target.lat);
    const distance = Math.hypot(e - x, n - y);
    assert.ok(distance >= 9 && distance < 65, shot.name);
    assert.ok(shot.eye === undefined && Math.abs(shot.pitch) < .33 && Number.isFinite(shot.h), shot.name);
    assert.ok(Math.abs(shot.pitch - Math.atan2(shot.target.h - shot.h, distance)) < 1e-5, shot.name);
    assert.ok(Math.abs(shot.yaw - Math.atan2(e - x, y - n)) < 1e-5, shot.name);
  }
});
