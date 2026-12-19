import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { furnasSteamLOD, furnasSteamStrength, MAX_STEAM_LAYERS } from '../../client/landmarks/ilhas/furnas-steam.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { THREE } from './three-fixture.mjs';

const id = 'caldeiras-das-furnas';
const meshNamed = (root, name) => {
  const found = [];
  root.traverse(object => { if (object.material?.name.endsWith('.' + name)) found.push(object); });
  return found;
};

test('Furnas plume LOD retains visible steam at 300 m with a soft end of range', () => {
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const near = furnasSteamLOD(20, quality), village = furnasSteamLOD(300, quality);
    assert.ok(near.layers > village.layers);
    assert.ok(village.layers >= 3 && village.fade > 0.9);
    const before = furnasSteamLOD(360, quality), after = furnasSteamLOD(560, quality);
    assert.ok(after.fade < before.fade);
    assert.deepEqual(furnasSteamLOD(1_000, quality), { layers: 0, fade: 0 });
  }
  const frosty = new Date('2026-01-21T08:00:00Z');
  const summer = new Date('2026-07-21T13:00:00Z');
  assert.ok(furnasSteamStrength(frosty, { wetness: 0.75, fog: 0.002 }) >
    1.3 * furnasSteamStrength(summer));
  assert.ok(furnasSteamStrength(frosty, { humidity: 0.95 }) > furnasSteamStrength(frosty, { humidity: 0.35 }));
});

test('every mapped Furnas vent emits, including the dry vent, in a single billboard mesh', () => {
  const uniforms = { uTime: { value: 8.5 }, uWindDir: { value: new THREE.Vector2(1, 0) },
    uWindSpeed: { value: 13 }, uNight: { value: 0 } };
  const root = createLandmark(id, { THREE, settings: { quality: 'high' }, uniforms }, 0);
  try {
    const [steam] = meshNamed(root, 'steam');
    assert.ok(steam.userData.furnasSteam);
    const vents = 7;
    assert.equal(steam.geometry.attributes.position.count, vents * MAX_STEAM_LAYERS * 6);
    assert.equal(steam.material.uniforms.uTime, uniforms.uTime);
    assert.equal(steam.material.uniforms.uSteamWind, uniforms.uWindDir);
    assert.equal(steam.material.uniforms.uSteamWindSpeed, uniforms.uWindSpeed);
    assert.equal(steam.material.depthWrite, false);
    const steamData = steam.geometry.attributes.aSteam.array;
    const tops = Array.from({ length: vents }, (_, i) => steamData[i * 6 * 4 + 1]);
    assert.ok(tops.every(top => top >= 5 && top <= 20));
    assert.ok(Math.max(...tops) >= 16);
    const camera = new THREE.Object3D();
    root.updateMatrixWorld(true);
    camera.position.set(-15.4, 10, 303);
    camera.updateMatrixWorld(true);
    steam.onBeforeRender(null, null, camera);
    assert.equal(steam.geometry.drawRange.count, 5 * vents * 6);
    assert.equal(steam.material.uniforms.uSteamFade.value, 1);
    camera.position.z = 1_000;
    camera.updateMatrixWorld(true);
    steam.onBeforeRender(null, null, camera);
    assert.equal(steam.geometry.drawRange.count, 0);
    assert.equal(meshNamed(root, 'boiling').length, 1);
    assert.equal(meshNamed(root, 'boiling')[0].geometry.attributes.position.count, 6 * 24 * 3);
    assert.equal(meshNamed(root, 'sinter').length, 2);
    const shader = { uniforms: {}, fragmentShader: '#include <color_fragment>', vertexShader: '#include <begin_vertex>' };
    meshNamed(root, 'boiling')[0].material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uFurnasTime, uniforms.uTime);
    assert.match(shader.fragmentShader, /abs\(d - r\)/);
    assert.match(steam.material.vertexShader, /centre\.xz \+= uSteamWind \* bend/);
    assert.match(steam.material.fragmentShader, /vSteamAlpha \* coverage/);
  } finally {
    disposeLandmark(root);
  }
});

const entry = LANDMARKS.find(item => item.id === id);
const [e, n] = project(entry.zone, entry.lon, entry.lat);
const [tx, ty] = tileOf(0, e, n);
const path = `data/tiles-v10/${entry.zone}/0/${tx}/${ty}.bin.gz`;

test('Furnas vent bases and sinter stay above the baked v10 ground at their surveyed positions', {
  skip: !existsSync(path) && 'v10 Furnas fixture is missing',
}, t => {
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const group = new THREE.Group();
  const settings = { quality: 'high' }, ctx = { THREE, settings, services: {} };
  const root = createLandmark(id, ctx), sample = terrainSampler(tile);
  const x = e - tile.originX, y = n - tile.originY;
  root.position.set(x, sample(x, y), -y);
  group.add(root);
  const steam = meshNamed(root, 'steam')[0], positions = steam.geometry.attributes.position.array;
  const original = positions.slice();
  plugin.init(ctx);
  try {
    steam.castShadow = true;
    plugin.onTileAdded('furnas', group, tile);
    assert.equal(steam.castShadow, false);
    let largest = 0;
    for (let vent = 0; vent < 7; vent++) {
      const i = vent * 18;
      const ground = sample(x + positions[i], y - positions[i + 2]);
      const corrected = root.position.y + positions[i + 1];
      assert.ok(corrected - ground > 0.1 && corrected - ground < 0.45);
      largest = Math.max(largest, Math.abs(positions[i + 1] - original[i + 1]));
    }
    const once = positions.slice();
    plugin.onTileAdded('furnas', group, tile);
    assert.deepEqual(positions, once);
    assert.ok(largest > 3, 'the v10 terrain exposes the buried vent regression');
    t.diagnostic(`Largest source-height adjustment: ${largest.toFixed(2)} m`);
  } finally {
    plugin.dispose();
    disposeLandmark(root);
  }
});
