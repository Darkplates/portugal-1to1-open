import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { selectTiles, tileLeaves } from '../../client/engine/lod.js';
import { BRIDGE_LIGHT_IDS, bridgeLightPlan } from '../../client/landmarks/bridge-light-plans.js';
import { VASCO_RAMP_LAMPS } from '../../client/landmarks/vasco-ramp-lamps.js';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { april25CableHeight } from '../../client/landmarks/bridges.js';
import { floodlightWeights } from '../../client/landmarks/materials.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import nortePlugin from '../../client/landmarks/norte/plugin.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { HEADLESS_THREE } from './headless-three.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import { patchMaterial } from '../../client/sky/chunks.js';

const expected = {
  'ponte-25-de-abril': [120, 98, 12],
  'ponte-vasco-da-gama': [588, 0, 4],
  'ponte-dom-luis-i': [66, 0, 0],
  'ponte-da-arrabida': [24, 0, 0],
  'ponte-do-infante': [13, 0, 0],
  'ponte-sao-joao': [0, 0, 0],
  'ponte-do-freixo': [44, 0, 0],
};
const gradedVascoLamps = new Set(VASCO_RAMP_LAMPS.map(([index]) => index));

const localToZone = (id, x, z) => {
  const [lat, lon, degrees] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  const a = degrees * Math.PI / 180;
  return [e + x * Math.cos(a) - z * Math.sin(a), n - x * Math.sin(a) - z * Math.cos(a)];
};

function fixture() {
  const THREE = {
    ...HEADLESS_THREE,
    AdditiveBlending: 2,
    InstancedBufferGeometry: HEADLESS_THREE.BufferGeometry,
    InstancedBufferAttribute: HEADLESS_THREE.Float32BufferAttribute,
    ShaderMaterial: class {
      constructor(options) { Object.assign(this, options); }
      dispose() { this.disposed = true; }
    },
  };
  const scene = new THREE.Group(), camera = new THREE.Object3D();
  const origin = new FloatingOrigin(), uniforms = { uNight: { value: 0 }, uFogDensity: { value: 0.00005 } };
  const world = { zone: 0 };
  return { THREE, scene, camera, origin, uniforms, world, player: {}, services: {} };
}

for (const id of BRIDGE_LIGHT_IDS) {
  test(id + ' retains its documented deck arrangement and marker count', () => {
    const plan = bridgeLightPlan(id);
    const deck = plan.filter(p => p.kind === 'deck' || p.kind === 'rail');
    const cable = plan.filter(p => p.kind === 'cable'), aviation = plan.filter(p => p.kind === 'aviation');
    assert.deepEqual([deck.length, cable.length, aviation.length], expected[id]);
    if (id==='ponte-do-infante') {
      assert.ok(deck.every(light=>light.z===0));
      assert.equal(plan.filter(light=>light.kind==='footway').length,34);
      return;
    }
    let previous;
    for (let i = 0; i < deck.length; i += 2) {
      const a = deck[i], b = deck[i + 1];
      // The ramps have independent carriageway grades. Their exact samples
      // are checked in vasco-ramp-integration.test.js.
      if (id !== 'ponte-vasco-da-gama' || (!gradedVascoLamps.has(i) && !gradedVascoLamps.has(i + 1))) {
        assert.equal(a.y, b.y);
      }
      assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 8.59);
      const midpoint = [(a.x + b.x) / 2, (a.z + b.z) / 2];
      if (previous && (a.y === previous.y || id === 'ponte-vasco-da-gama')) {
        const distance = Math.hypot(midpoint[0] - previous.midpoint[0], midpoint[1] - previous.midpoint[1]);
        if (id==='ponte-dom-luis-i') assert.ok(distance>=17 && distance<=19,distance);
        else assert.ok(distance >= 30 && distance <= 50, distance);
      }
      previous = { midpoint, y: a.y };
    }
    if (id !== 'ponte-vasco-da-gama') {
      assert.ok(deck.every(p => Math.abs(p.x) < BRIDGE_PLACEMENTS[id][3] / 2));
    } else {
      assert.ok(deck.some(p => p.x > 9250 && p.y < 23));
      assert.ok(deck.some(p => p.x > 4180 && p.x < 4330 && p.y === 13));
      assert.ok(deck.some(p => Math.abs(p.x) < 400 && p.y === 58));
    }
    for (const point of cable) assert.equal(point.y, april25CableHeight(point.x) + 0.4);
    const tallest = Math.max(...aviation.map(p => p.y));
    if (aviation.length) {
      const top = aviation.filter(p => p.y === tallest);
      const [x, z, y] = id === 'ponte-25-de-abril' ? [506.45, 14.6, 190.47] : [210, 12.2, 150];
      assert.equal(top.length, 4);
      for (const p of top) assert.deepEqual([Math.abs(p.x), Math.abs(p.z), p.y - y]
        .map(n => Math.round(n * 100) / 100), [x, z, 0.45]);
    }
  });
}

// Reference position, normal, UV, index and instance buffers in the near tier.
const bridgeControls = [
  ['ponte-25-de-abril', 'red', 190.47, 150, '7a854822240818fadc9d57199b55ed3a0c6f5bb3abf576cb27782390bd946132'],
  ['ponte-vasco-da-gama', 'concrete', 150, 100, '5382d40a8f0dc74e168acc04327f39f103cc15c6c8b9401950d908dd10c72170'],
  ['ponte-dom-luis-i', 'iron', 65, 45, '365e3d6bb48711a569838786aefa354e8892607b8dc46c72c6f556e33f376f20'],
  ['ponte-da-arrabida', 'concrete', 72, 50, '1abe78913a956277ef858db38f240a16fae859d8379de9832fdf07a9a3a2ae0c'],
];

function visibleMaterial(root, finish) {
  let material;
  root.traverseVisible(mesh => {
    if (mesh.material?.name === 'landmark.' + finish) material = mesh.material;
  });
  assert.ok(material);
  return material;
}

function bridgeGeometryDigest(root) {
  const hash = createHash('sha256');
  root.traverse(mesh => {
    if (!mesh.isMesh) return;
    hash.update(mesh.material.name);
    for (const attribute of Object.values(mesh.geometry.attributes)) hash.update(attribute.array);
    if (mesh.geometry.index?.array) hash.update(mesh.geometry.index.array);
    if (mesh.instanceMatrix) hash.update(mesh.instanceMatrix.array);
  });
  return hash.digest('hex');
}

for (const [id, finish, reach, height, digest] of bridgeControls) {
  test(id + ' retains daytime model buffers and fades its structural floodlight', () => {
    const ctx = fixture();
    const root = createLandmark(id, ctx);
    try {
      assert.equal(bridgeGeometryDigest(root), digest);
      const { uNight } = ctx.uniforms;
      const material = visibleMaterial(root, finish);
      const shader = { uniforms: {}, vertexShader: '#include <project_vertex>', fragmentShader: '#include <emissivemap_fragment>' };
      material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.uLandmarkNight, uNight);
      assert.equal(shader.uniforms.uLandmarkReach.value, reach);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance = vec3\(0\.0\)/);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
      assert.deepEqual(floodlightWeights(0, height, [1, 0, 0], uNight.value, reach), { fill: 0, direct: 0 });
      uNight.value = 1;
      const { fill, direct } = floodlightWeights(0, height, [1, 0, 0], uNight.value, reach);
      assert.ok(shader.uniforms.uLandmarkFlood.value * (fill + direct) > 0.1);
      if (finish === 'red') assert.equal(material.color.value, 0xb54b3d);
    } finally { disposeLandmark(root); }
  });
}

const april = 'ponte-25-de-abril';
test('25 de Abril fallback keeps red tower and web paint by day and night', () => {
  const ctx = fixture();
  const [e,n] = localToZone(april,0,0);
  ctx.origin.rebase(e,n,true);
  ctx.services.sky = { patchMaterial(material) {
    material.isMeshStandardMaterial = true;
    patchMaterial(material,ctx);
  } };
  const runtime = createBridgeNight(ctx);
  try {
    for (const night of [0,1]) for (const distance of [470,1500,5000,12000,16500]) {
      ctx.uniforms.uNight.value = night;
      ctx.camera.position.set(e-ctx.origin.e+distance,79,ctx.origin.n-n);
      runtime.update();
      const root = ctx.scene.children.find(c => c.userData.landmark === april);
      assert.ok(root.visible);
      for (const finish of ['red','trussWeb']) {
        const material = visibleMaterial(root,finish);
        assert.equal(material.color.value,0xb54b3d);
        assert.equal(material.map,null);
        const shader = { uniforms:{}, vertexShader:'#include <project_vertex>',
          fragmentShader:'#include <emissivemap_fragment>' };
        material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.portugalFogDensity,ctx.uniforms.uFogDensity);
        assert.equal(shader.uniforms.uLandmarkNight.value,night);
        assert.equal(shader.uniforms.uLandmarkReach.value,190.47);
        assert.equal(shader.uniforms.uLandmarkFlood.value,1.65);
      }
    }
  } finally { runtime.dispose(); }
});

const views = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/ponte25-far-w72.json', import.meta.url)))
  .filter(view => view.name.startsWith('k-ponte25-'));

for (const id of Object.keys(expected).slice(0, 5)) {
  test(id + ' has a continuous daytime deck without an owner to 15 km', t => {
    const ctx = fixture();
    ctx.services.sky = { patchMaterial(m) {
      m.isMeshStandardMaterial = true;
      patchMaterial(m, ctx);
    } };
    const runtime = createBridgeNight(ctx);
    const [e, n] = localToZone(id, 0, 0);
    ctx.origin.rebase(e, n, true);
    const span = BRIDGE_PLACEMENTS[id][3];
    try {
      for (const distance of [1500, 5000, 12000, 15000, 16500, 18000]) {
        ctx.camera.position.x = e - ctx.origin.e + distance;
        ctx.camera.position.z = ctx.origin.n - n;
        runtime.update();
        const root = ctx.scene.children.find(c => c.userData.landmark === id);
        assert.equal(root.visible, distance < 18000);
        if (!root.visible) continue;
        const meshes = root.children.filter(m => m.visible);
        const instances = meshes.flatMap(m => Array.from({ length: m.count },
          (_, i) => m.instanceMatrix.array.subarray(i * 16, i * 16 + 16)));
        assert.ok(instances.some(a => Math.abs(a[0] - span) < 0.01 && a[13] > 45));
        assert.ok(meshes.some(m => m.material.opacity === (distance === 16500 ? 0.5 : 1)));
        if (distance <= 12000) t.diagnostic(distance + ' m: ' + instances.length * 12 + ' triangles');
        if (id !== april) continue;
        const cable = meshes.find(m => m.material.name === 'landmark.cable');
        assert.equal(Boolean(cable), distance < 9500);
        if (distance !== 1500) continue;
        const tower = meshes.find(m => m.material.name === 'landmark.red');
        const near = createLandmark(id, ctx);
        assert.deepEqual(tower.material.color, visibleMaterial(near, 'red').color);
        disposeLandmark(near);
        for (const x of [-506.45, 506.45]) {
          assert.ok(instances.some(a => Math.abs(a[12] - x) < 0.01 && Math.abs(a[13] + a[5] / 2 - 190.47) < 0.01));
        }
        const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <begin_vertex>\n#include <project_vertex>',
          fragmentShader: '#include <common>\n#include <fog_fragment>' };
        cable.material.onBeforeCompile(shader);
        assert.match(shader.vertexShader, /1.35 \* pixel/);
        assert.equal(shader.uniforms.portugalFogDensity, ctx.uniforms.uFogDensity);
      }
    } finally { runtime.dispose(); }
    assert.equal(ctx.scene.children.length, 0);
  });
}

test('W329 camera positions retain one span through L0 handoff', t => {
  const ctx = fixture(), runtime = createBridgeNight(ctx);
  const [e, n] = localToZone(april, 0, 0);
  const key = '0/0/' + tileOf(0, e, n).join('/');
  const near = createLandmark(april, ctx);
  try {
    assert.equal(views.length, 5);
    for (const view of views) {
      const [x, y] = project(0, view.lon, view.lat);
      ctx.origin.rebase(x, y, true);
      ctx.camera.position.set(x - ctx.origin.e, view.eye, ctx.origin.n - y);
      const owner = tileLeaves(selectTiles(0, x, y, 'high')).some(tile => tile.key === key);
      t.diagnostic(view.name + ' ' + key + ' high owner=' + owner);
      runtime.update();
      const far = ctx.scene.children.find(c => c.userData.landmark === april);
      assert.ok(far.visible && far.children.some(m => m.visible && m.material.name === 'landmark.trussWeb'));
      runtime.add(key, { children: [near] });
      runtime.update();
      assert.equal(far.visible, false);
      runtime.remove(key);
      runtime.update();
      assert.equal(far.visible, true);
    }
    const samples = [];
    for (let i = 0; i < 11000; i++) {
      const start = performance.now();
      runtime.update();
      if (i >= 1000) samples.push(performance.now() - start);
    }
    t.diagnostic('Cristo Rei CPU update p95 ' + samples.sort((a, b) => a - b)[9499] + ' ms');
  } finally { runtime.dispose(); disposeLandmark(near); }
});

const cameras = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/tour-w45.json', import.meta.url))).cameras;
for (const [cameraName, bridge, quality] of [
  ['p25-night-from-east', 'ponte-25-de-abril', 'high'],
  ['ponte25-night-air', 'ponte-25-de-abril', 'high'],
  ['vdg-night', 'ponte-vasco-da-gama', 'ultra'],
]) {
  test(cameraName + ' mounts bridge lights beyond the L0 owner and hands off the night structure', () => {
    const ctx = fixture(), { THREE, camera, scene, origin, uniforms, world } = ctx;
    const { lon, lat } = cameras.find(c => c.name === cameraName);
    const [e, n] = project(0, lon, lat);
    const [be, bn] = localToZone(bridge, 0, 0);
    const key = '0/0/' + tileOf(0, be, bn).join('/');
    assert.ok(!tileLeaves(selectTiles(0, e, n, quality)).some(tile => tile.key === key));
    origin.rebase(e, n, true);
    nortePlugin.init(ctx);
    try {
      const lightMesh = () => scene.children.find(child => child.name === 'Bridge light heads');
      const fallback = () => scene.children.find(child => child.userData.landmark === bridge);
      nortePlugin.update();
      assert.equal(lightMesh(), undefined);
      assert.ok(fallback().visible);
      uniforms.uNight.value = 0.5;
      nortePlugin.update();
      const batch = lightMesh();
      assert.ok(batch.visible && fallback().visible);
      assert.equal(batch.geometry.instanceCount, 850);
      assert.equal(batch.material.uniforms.uNight, uniforms.uNight);
      assert.equal(batch.material.uniforms.uNight.value, 0.5);
      assert.match(batch.material.fragmentShader, /clamp\(uNight, 0\.0, 1\.0\)/);
      assert.equal(batch.material.depthWrite, false);
      assert.equal(batch.castShadow, undefined);
      const tile = new THREE.Group();
      const real = new THREE.Group();
      real.userData.landmark = bridge;
      tile.add(real);
      nortePlugin.onTileAdded(key, tile, { zone: 0, level: 0, size: 512, originX: 0, originY: 0 });
      uniforms.uNight.value = 1;
      nortePlugin.update();
      assert.ok(batch.visible && !fallback().visible);
      assert.equal(batch.material.uniforms.uNight.value, 1);
      nortePlugin.onTileRemoved(key);
      origin.rebase(e + 2500, n + 100, true);
      camera.position.set(-2500, 0, 100);
      nortePlugin.update();
      assert.ok(batch.visible && fallback().visible);
      assert.ok(Math.abs(fallback().position.x + origin.e - be) < 1e-8);
      assert.ok(Math.abs(origin.n - fallback().position.z - bn) < 1e-8);
      uniforms.uNight.value = 0;
      nortePlugin.update();
      assert.ok(!batch.visible && fallback().visible);
      assert.equal(batch.material.uniforms.uNight.value, 0);
      uniforms.uNight.value = 1;
      world.zone = 1;
      nortePlugin.update();
      assert.ok(!batch.visible && !fallback().visible);
    } finally { nortePlugin.dispose(); }
    assert.equal(scene.children.length, 0);
  });
}

test('Vasco da Gama lamps outside the profiled ramps follow the v10 crossing corridor', {
  skip: !existsSync(new URL('../../data/tiles-v10/manifest.json', import.meta.url)) && 'The v10 bake is absent',
}, t => {
  const id = 'ponte-vasco-da-gama';
  const ways = new Set([29104538, 344085225, 344078815, 405372510, 405372511]);
  const lamps = bridgeLightPlan(id).filter(p => p.kind === 'deck');
  const cache = new Map();
  let count = 0, maxOffset = 0, matchingGrades = 0, maxGradeError = 0;
  for (let i = 0; i < lamps.length; i += 2) {
    if (gradedVascoLamps.has(i) || gradedVascoLamps.has(i + 1)) continue;
    const [a, b] = [lamps[i], lamps[i + 1]];
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2;
    if (x < -385 || Math.abs(x - 413) < 35 || Math.abs(x - 9269) < 35) continue;
    const [e, n] = localToZone(id, x, z), [tx, ty] = tileOf(0, e, n);
    let closest = Infinity, bakedGrade;
    for (const i of [tx - 1, tx, tx + 1]) for (const j of [ty - 1, ty, ty + 1]) {
      const key = i + '/' + j;
      if (!cache.has(key)) {
        const url = new URL('../../data/tiles-v10/0/0/' + key + '.bin.gz', import.meta.url);
        const tile = existsSync(url) ? decodeTile(gunzipSync(readFileSync(url))) : null;
        cache.set(key, tile?.roads.filter(road => ways.has(road.id)) ?? []);
      }
      for (const { pts, z } of cache.get(key)) {
        for (let k = 2; k < pts.length; k += 2) {
          const x0 = i * 512 + pts[k - 2], y0 = j * 512 + pts[k - 1];
          const dx = pts[k] - pts[k - 2], dy = pts[k + 1] - pts[k - 1];
          const length2 = dx ** 2 + dy ** 2;
          if (!length2) continue;
          const f = Math.max(0, Math.min(1, ((e - x0) * dx + (n - y0) * dy) / length2));
          const offset = Math.hypot(e - x0 - f * dx, n - y0 - f * dy);
          if (offset >= closest) continue;
          closest = offset;
          bakedGrade = z[k / 2 - 1] + f * (z[k / 2] - z[k / 2 - 1]);
        }
      }
    }
    assert.ok(closest < 11, `${unproject(0, e, n)}: ${closest} m from carriageway centre`);
    const gradeError = Math.abs(a.y - 8 - (Math.abs(x) < 413 ? 50 : bakedGrade));
    maxGradeError = Math.max(maxGradeError, gradeError);
    if (gradeError < 0.5) matchingGrades++;
    maxOffset = Math.max(maxOffset, closest);
    count++;
  }
  assert.ok(count > 240);
  assert.ok(matchingGrades / count > 0.9);
  assert.ok(maxGradeError < 4.5, maxGradeError);
  t.diagnostic(`${count} cross-sections checked, at most ${maxOffset.toFixed(2)} m from a mapped carriageway centre; ` +
    `${matchingGrades} within half a metre of deck grade, maximum grade error ${maxGradeError.toFixed(2)} m`);
});
