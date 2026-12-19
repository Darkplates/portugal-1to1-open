import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from './bake.mjs';
import { project } from '../../shared/geo.js';
import { bridgeDeckHeight } from '../../client/landmarks/bridge-decks.js';
import { SALGUEIRO_GRADES } from '../../client/landmarks/bridge-crossing-surveys.js';
import { withCarmonaCaptureVariant } from './bridge-r25-visibility.mjs';
import { bridgeWashAt } from '../../client/landmarks/bridge-night-wash.js';
import { bridges, mount, version } from './bridge-night-r27.mjs';

const api = await version();
const [salgueiro, guadiana] = bridges;

test('Salgueiro Maia submits both amber rows at the surveyed grade and fades by range', () => {
  const { e, n, sample, runtime } = mount(api, salgueiro);
  const poses = JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r27.json'));
  try {
    assert.ok(poses.length >= 2);
    for (const pose of poses) {
      assert.equal(pose.time, 22);
      assert.ok(Number.isFinite(pose.h));
      const [cameraE, cameraN] = project(0, pose.lon, pose.lat);
      const lamps = sample(cameraE - e, pose.h, n - cameraN);
      assert.equal(lamps.length, 32);
      const amber = [...Float32Array.from([3.8, 1.72, .49, .73])];
      assert.equal(lamps.filter(lamp => lamp.radiance.every((value, i) => value === amber[i])).length, 30);
      assert.ok(lamps.every(lamp => lamp.cutoff === 3950 && lamp.range < .65 * lamp.cutoff));
    }
    const deck = api.bridgeLightPlan(salgueiro).filter(head => head.kind === 'deck');
    for (const { x, y, z } of deck) {
      assert.ok(Math.abs(z - (.46 + .00045 * x)) < 10.96);
      assert.equal(y, bridgeDeckHeight(SALGUEIRO_GRADES[z > 0 ? 1 : 0], x) + 7);
    }
    const fading = sample(0, 60, 3300);
    assert.equal(fading.length, 32);
    assert.ok(fading.every(lamp => lamp.range > .65 * lamp.cutoff && lamp.range < lamp.cutoff));
    const extinguished = sample(0, 60, 4250);
    assert.equal(extinguished.length, 32);
    assert.ok(extinguished.every(lamp => lamp.range >= lamp.cutoff));
    assert.deepEqual(sample(0, 60, 4501), []);
    assert.deepEqual(sample(0, 60, 300, 0), []);
  } finally { runtime.dispose(); }
});

test('Guadiana preserves the independent pylon and cable wash', () => {
  const { sample, runtime } = mount(api, guadiana);
  try {
    assert.ok(bridgeWashAt(guadiana,'landmark.concrete',[162,70],1));
    assert.ok(bridgeWashAt(guadiana,'landmark.cable',[67,51],1));
    assert.equal(bridgeWashAt(guadiana,'landmark.concrete',[0,24.7],1),null);
    assert.deepEqual(sample(0, 80, 300, 0), []);
  } finally { runtime.dispose(); }
});

test('the Round 25 truss variant isolates the mounted Carmona iron mesh and restores its layer', async () => {
  const id = 'ponte-marechal-carmona';
  const { sample, scene, runtime } = mount(api, id);
  try {
    for (const range of [120, 450, 1100]) {
      sample(0, 30, range, 0);
      const root = scene.children.find(object => object.userData.landmark === id);
      assert.ok(root?.visible);
      const materials = root.children.filter(node => node.isMesh);
      const iron = mesh => mesh.material.name === 'landmark.iron';
      assert.ok(materials.some(iron) && materials.some(mesh => !iron(mesh)));
      // The headless mesh adapter has no renderer layers. Install the same
      // initial mask on the real hierarchy built by the bridge runtime.
      for (const mesh of materials) mesh.layers = { mask: 1 };
      await withCarmonaCaptureVariant(scene, 'truss', () => {
        assert.ok(materials.every(mesh => mesh.layers.mask === Number(!iron(mesh))));
      });
      assert.ok(materials.every(mesh => mesh.layers.mask === 1));
    }
  } finally { runtime.dispose(); }
});
