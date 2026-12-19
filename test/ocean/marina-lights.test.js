import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC } from '../../shared/enums.js';
import { build, SHELTERED } from '../../client/ocean/build.js';
import { createMarinaLights, marinaLightFootprint, MAX_MARINA_LIGHTS } from '../../client/ocean/marina-lights.js';
import { auditMarinaEye, eyeMarinaSites, fixtureGroup, tilesAvailable } from '../../client/ocean/tools/marina-eye-probe.mjs';

const camera = {
  position: { x: 0, y: 120, z: 0 },
  matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] },
  projectionMatrix: { elements: [1.4, 0, 0, 0, 0, 2.2] },
};

test('a quay lamp reflects at the mirror-plane intercept with an elongated lobe', () => {
  const lamp = { e: 0, h: 6, s: -600 };
  const result = marinaLightFootprint(lamp, 0, 0, 120, 0);
  assert.equal(result.e, 0);
  assert.equal(result.s, -600 * 120 / 126);
  assert.equal(result.z, -1);
  assert.ok(result.length / result.width > 12);
  assert.ok(result.length <= 48);
  assert.equal(marinaLightFootprint(lamp, 0, 0, 0, 0), undefined);
  assert.equal(marinaLightFootprint({ ...lamp, h: NaN }, 0, 0, 120, 0), undefined);
});

test('lamp admission follows the visible sheltered tile, with zone, rebase and count guards', () => {
  let samples = 0, shelter = 0;
  const lights = createMarinaLights({ sample(east, north) {
    assert.ok(east < 64 && east > -64 && north > 400);
    samples++;
    return { wet: true, shelter };
  } });
  const { oMarinaLightCount: count, oMarinaLightLobes: lobes } = lights.uniforms;
  const matrices = new Float32Array(32 * 16);
  for (let i = 0; i < 32; i++) {
    matrices.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, i - 16, 2, 0, 1], i * 16);
  }
  const tile = { zone: 0, level: 0, originX: 0, originY: 512, size: 512 };
  const update = (eye = camera, originE = 0, zone = 0, night = 1) =>
    lights.update(zone, originE, 0, eye, 0, night);
  lights.set('fixtures', { ...tile, instances: [{ model: 'prop.lamp-ornate', matrices }] });
  update();
  assert.equal(samples, 0);
  lights.set('basin', { ...tile, plugins: { ocean: { sheltered: true } } });
  update(camera, 0, 0, 0);
  update(camera, 0, 1);
  assert.equal(samples, 0);
  update();
  assert.ok(samples > 0);
  assert.equal(count.value, 0);
  shelter = 1;
  lights.set('basin', { ...tile, plugins: { ocean: { sheltered: true } } });
  update();
  assert.equal(count.value, MAX_MARINA_LIGHTS);
  const previous = lobes.value[0];
  update({ ...camera, position: { ...camera.position, x: -40 } }, 40);
  assert.equal(lobes.value[0], previous - 40);
  lights.remove('basin');
  update();
  assert.equal(count.value, 0);
  lights.clear();
});

test('the water polygon with the baked Lagos ID supplies the sheltered occupancy and tile hint', () => {
  const rings = [Float32Array.of(0, 0, 256, 0, 256, 512, 0, 512)];
  const landcover = { n: 8, cls: new Uint8Array(64).fill(LC.WATER) };
  const tile = { zone: 0, level: 0, x: -10, y: -10, originX: -5120, originY: -5120, size: 512,
    landcover, areas: [{ id: 460497045, cls: AREA.WATER, rings }] };
  const { data } = build(tile);
  assert.equal(data.sheltered, true);
  assert.equal(data.cells[0], SHELTERED);
  assert.equal(data.cells[4 * 7], 0);
  assert.equal(build({ ...tile, areas: [] }).data.sheltered, undefined);
});

test('v10 Ponta Delgada lamps have narrow projected columns with headroom below lens emission',
  { skip: !tilesAvailable && 'Requires the local v10 tile bake' }, () => {
    const pose = eyeMarinaSites()['ponta-delgada-portas-night-eye'];
    const { before, after } = auditMarinaEye(pose);
    const visibleBefore = before.filter(({ mirror }) => mirror[0] >= 0 && mirror[0] < 1280);
    assert.ok(visibleBefore.length >= 12);
    assert.ok(visibleBefore.every(({ legacyWidth }) => legacyWidth > 4));
    assert.ok(after.length >= 12, 'The geometry constraints must apply to visible sources');
    for (const { width, height, peak, lamp, middle, direct, mirrorSight, incident } of after) {
      assert.ok(width > 0 && width <= 4, String(width));
      assert.ok(height / width >= 4, String(height / width));
      assert.ok(peak > 0 && peak < 3.6 * 0.05, String(peak));
      assert.ok(lamp.fixtureDrawn && middle && !direct && !mirrorSight && !incident);
    }
  });

test('low reflections follow Render range, active lens LOD, and the sheltered mirror point', () => {
  const eye = { ...camera, position: { x: 0, y: 6, z: 0 } };
  let shelter = 1;
  const lights = createMarinaLights({ sample(east, north) {
    assert.equal(east, 0);
    assert.ok(north > 0);
    return { wet: true, shelter };
  } });
  const tile = { zone: 0, level: 0, originX: 0, originY: 512, size: 512,
    plugins: { ocean: { sheltered: true } } };
  function add(range, geometry) {
    const instances = [{ model: 'lamp-modern', matrices:
      Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.5, 512 - range, 1) }];
    const group = fixtureGroup(tile, instances, 0, 0, 6);
    if (geometry) group.children[0].geometry = geometry;
    lights.set('tile', { ...tile, instances }, group);
    lights.update(0, 0, 0, eye, 0, 1);
    return lights.uniforms.oMarinaLightCount.value;
  }
  assert.equal(add(200), 1);
  assert.equal(add(400), 0);
  assert.equal(add(200, { getAttribute: () => undefined }), 0);
  shelter = 0;
  assert.equal(add(200), 0);
});

test('a dry quay between a lamp and the mirror point blocks the low column', () => {
  const eye = { ...camera, position: { x: 0, y: 6, z: 0 } };
  const atlas = { sample: (e, n) => ({ wet: n < 128 || n > 160, shelter: 1 }) };
  const lights = createMarinaLights(atlas, undefined, { sampleGround: (e, n) =>
    n >= 128 && n <= 160 ? 4.5 : 0 });
  const tile = { zone: 0, level: 0, originX: 0, originY: 512, size: 512,
    plugins: { ocean: { sheltered: true } } };
  const instances = [{ model: 'lamp-modern', matrices:
    Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1.5, 312, 1) }];
  const group = fixtureGroup(tile, instances, 0, 0, 6);
  lights.set('tile', { ...tile, instances }, group);
  lights.update(0, 0, 0, eye, 0, 1);
  assert.equal(lights.uniforms.oMarinaLightCount.value, 0);
});
