import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { digest, visibility } from './w345-checks.mjs';
import { createLandmark, countTriangles, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { finishes, fortMasonry, fortStoneMipmaps } from '../../client/landmarks/sul/fort-masonry.js';
import { merlonWall } from '../../client/landmarks/sul/structures.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { project } from '../../shared/geo.js';
import before from './w345-r23-before.json' with { type: 'json' };
import round27 from './w345-r27-before.json' with { type: 'json' };
import round28 from './w345-r28-before.json' with { type: 'json' };
import latest from './w345-r26-before.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w345-r23.json' with { type: 'json' };

const polishCaps = new Map([...latest,...round27,...round28].map(row=>[row.id,row.budget]));

class DataTexture {
  constructor(data, width, height) {
    this.image = { data, width, height };
  }
  dispose() {
    this.disposals = (this.disposals ?? 0) + 1;
  }
}
const THREE = { ...adapter, DataTexture };
const quality = 'high';
const sum = list => list.reduce((a, b) => a + b, 0);

test('Fort textures use staggered metre-scale beds with periodic and deterministic mipmaps', () => {
  for (const [kind, { width, course }] of Object.entries(finishes)) {
    const mips = fortStoneMipmaps(kind);
    assert.equal(fortStoneMipmaps(kind), mips);
    assert.deepEqual(mips.map(mip => mip.width), [256, 128, 64, 32, 16, 8, 4, 2, 1]);
    assert.ok(width > course && course >= .16 && course <= .77);
    const { data, width: size } = mips[0];
    const sample = (x, y) => data[((y + size) % size * size + x) * 4];
    // Mortar spans across courses while only a few pixels in the middle of
    // each course belong to the sides of individual staggered blocks.
    const mean = values => sum(values) / values.length;
    const columns = Array.from({ length: size }, (_, i) => i);
    const row = y => mean(columns.map(x => sample(x, y)));
    const courses = Array.from({ length: 6 }, (_, i) => i);
    const center = i => Math.floor((i + .5) * size / 6);
    const beds = courses.map(i => {
      const y = Math.floor(i * size / 6);
      return Math.min(row(y), row(y - 1));
    });
    const centers = courses.map(i => row(center(i)));
    assert.ok(mean(centers) - mean(beds) > 4, kind + ' should read as horizontal beds');
    if (kind === 'taipa') continue;
    const joints = y => columns.filter(x => sample(x, y) < 205);
    const first = joints(center(0)), second = joints(center(1));
    assert.ok(first.length > 3 && second.length > 3, kind);
    assert.ok(first.filter(x => !second.includes(x)).length > 2, kind + ' stagger');
  }
});

test('Sloping curtains keep seated merlons and a traversable strip on the inner lip', () => {
  const calls = [];
  merlonWall({ detail: 2, fortCurtains: true, box: (...row) => calls.push(row) }, 'sandstone',
    [[-16, -9, 0], [16, -9, 2.8], [16, 9, 2.8], [-16, 9, 0]],
    { height: 6, thickness: 1.8, closed: true, relief: 1 });
  const bases = calls.filter(([, , , , , h]) => h > 5);
  const front = calls.filter(([, , , z, , h]) => z < -9 && h < 2);
  assert.ok(front.length > 10);
  for (const [, x, y, z, , h, d] of front) {
    const support = bases.filter(([, u, , v, w]) => v === -9 && Math.abs(x - u) <= w / 2)
      .sort((a, b) => Math.abs(x - a[1]) - Math.abs(x - b[1]))[0];
    assert.ok(support);
    const [, , floor, , , height, depth] = support;
    assert.ok(y <= floor + height && y + h > floor + height && h >= .60 && h <= 1.3);
    assert.ok(z - d / 2 >= -9 - depth / 2);
    assert.ok(-9 + depth / 2 - (z + d / 2) > 1.1);
  }
});

for (const [id, caps] of Object.entries(before)) test(id + ' respects the fortification budgets', () => {
  const ctx = { THREE, settings: { quality } };
  const root = createLandmark(id, ctx), repeat = createLandmark(id, ctx);
  try {
    const levels = root.levels?.map(({ object }) => object) ?? [root];
    const copies = repeat.levels?.map(({ object }) => object) ?? [repeat];
    assert.equal(levels.length, caps.length);
    const materials = new Set();
    levels.forEach((level, i) => {
      let draws = 0;
      const footingMaterials = new Set();
      level.traverse(mesh => {
        if (!mesh.isMesh) return;
        draws++;
        if (mesh.name === 'Terrain-seated wall' || mesh.userData.geometryParts?.some(part => part.name === 'Terrain-seated wall')) {
          footingMaterials.add(mesh.material);
        }
        materials.add(mesh.material);
      });
      const limit = polishCaps.has(id) ? Math.floor(polishCaps.get(id)[i].triangles*1.25) : caps[i][0];
      assert.ok(countTriangles(level) <= limit);
      assert.ok(draws <= caps[i][1] + footingMaterials.size);
      assert.equal(digest(level), digest(copies[i]));
    });
    const applied = new Set();
    for (const material of materials) {
      const key = material.name.split('.').at(-1);
      const kind = fortMasonry[id]?.[key];
      if (!kind) {
        assert.ok(!material.map?.name.startsWith('landmarks-sul.coursed-'));
        continue;
      }
      applied.add(key);
      assert.equal(material.map.name, 'landmarks-sul.coursed-' + kind);
      assert.equal(material.map.mipmaps, fortStoneMipmaps(kind));
      const shader = { uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: '#include <map_fragment>\n#include <emissivemap_fragment>' };
      material.onBeforeCompile(shader);
      assert.ok(shader.vertexShader.indexOf('instanceMatrix * landmarkPosition') <
        shader.vertexShader.indexOf('vSulCourseHeight = (modelMatrix * landmarkPosition).y - uLandmarkBase'));
      assert.ok(shader.fragmentShader.includes('dot(masonryPoint.xz, masonryTangent), masonryPoint.y'));
      assert.ok(shader.fragmentShader.includes('textureGrad(map, masonryUV / masonryRepeat'));
      assert.ok(shader.fragmentShader.includes('uLandmarkNight'));
    }
    assert.deepEqual([...applied].sort(), Object.keys(fortMasonry[id] ?? {}).sort());
  } finally { disposeLandmark(root); disposeLandmark(repeat); }
});

test('Every changed landmark has a clear absolute-altitude approach', {
  skip: !existsSync('data/tiles-v10'),
}, () => {
  assert.deepEqual(cameras.map(c => c.name), Object.keys(fortMasonry).map(id => id + '-masonry'));
  const world = createWorld(tileReader('data/tiles-v10'));
  for (const camera of cameras) {
    const site = LANDMARKS.find(row => row.id + '-masonry' === camera.name);
    assert.ok(site);
    assert.ok(Number.isFinite(camera.h) && Number.isFinite(camera.target.h));
    assert.equal(camera.eye, undefined);
    const eye = world.ground(0, ...project(0, camera.lon, camera.lat));
    assert.ok(!eye.water && Math.abs(camera.h - eye.h - 1.65) < .001, camera.name);
    assert.equal(checkPose(world, camera).before.bad, false, camera.name);
    const base = site.heightRef === 'sea' ? 0 : world.ground(0, ...project(0, site.lon, site.lat)).h;
    const model = createLandmark(site.id, { THREE, settings: { quality } });
    try {
      const parts = partsFor(model.levels?.[0]?.object ?? model, false);
      const stone = new Set(parts.filter(p => Object.hasOwn(fortMasonry[site.id], p.material.split('.').at(-1))));
      const target = [[site.id, 0, 0, camera.target.h - base, 0, 0, 0, '-masonry']];
      const [pixels] = visibility(site.id, parts, stone, 0, target, [camera], '');
      assert.ok(pixels >= 80, camera.name + ' only shows ' + pixels + ' pixels of revised masonry');
    } finally { disposeLandmark(model); }
  }
});
