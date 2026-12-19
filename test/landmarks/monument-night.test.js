import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { localTimeToUtc } from '../../client/engine/solar.js';
import { createClock } from '../../client/engine/settings.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { monumentNight } from '../../client/landmarks/monument-night.js';
import { HEADLESS_THREE as THREE } from './headless-three.js';

const views = JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-w341-r18.json', import.meta.url)));
const sites = LANDMARKS.filter(site => monumentNight(site));
const instant = (day, hour) => localTimeToUtc(day, hour, 'Europe/Lisbon');

test('civil curfew survives midnight, summer time, time jumps and clock replacement', () => {
  const settings = { timeScale: 60 };
  const clock = createClock(settings, instant('2026-07-12', 23.75));
  const { schedule } = monumentNight(sites[0], settings);
  for (const day of ['2026-01-12', '2026-07-12']) {
    for (const hour of [21.5, 23.75, 0, .75, 1, 5, 9]) {
      clock.set(instant(day, hour));
      assert.equal(schedule.value, +(hour >= 12 || hour < 1));
    }
    clock.set(instant(day, 55 / 60));
    assert.ok(Math.abs(schedule.value - .5) < 1e-8);
    clock.advance(5);
    assert.equal(schedule.value, 0);
  }
  assert.equal(monumentNight(sites[1], settings).schedule, schedule);
  assert.equal(monumentNight(sites[1], {}).schedule.value, 1);
  for (const site of LANDMARKS.filter(r => r.id.startsWith('ponte-'))) assert.equal(monumentNight(site), undefined);
});

test('night views pair each monument at identical absolute poses and include matching day controls', () => {
  assert.ok(views.length >= 26);
  for (const site of sites) {
    const poses = views.filter(p => p.name.slice(0, -5) === site.id);
    assert.deepEqual(poses.slice(0, 2).map(p => p.time), [21.5, 23.75], site.id);
    const pose = ({name, time, ...rest}) => rest;
    for (const p of poses) assert.deepEqual(pose(p), pose(poses[0]));
  }
  assert.equal(views.filter(p => p.time === 14.5).length, 2);
});

for (const site of sites) test(site.id + ' shares an anchored architectural wash across all LODs', () => {
  const settings = { quality: 'high', date: new Date(instant('2026-06-02', 23.75)) };
  const night = { value: 1 };
  const plan = monumentNight(site, settings);
  const [base, height, sill, head] = plan.band;
  assert.ok(base > 0 && base < height && height === site.heightM);
  assert.ok(sill < head && head <= height);
  if (sill > 0) assert.ok(plan.radius > 0 && plan.centres.every(Number.isFinite));
  for (const [level, landmarkDistance] of [0, 0, 10000].entries()) {
    const root = createLandmark(site.id, { THREE, settings, uniforms: { uNight: night }, landmarkDistance });
    if (level === 1) {
      const camera = new THREE.Object3D();
      camera.zoom = 1;
      camera.position.z = root.levels[1].distance + 1;
      camera.updateMatrixWorld(true);
      root.updateMatrixWorld(true);
      root.update(camera);
    }
    assert.equal(root.getCurrentLevel(), level);
    let count = 0;
    root.traverseVisible(mesh => {
      assert.ok(!mesh.isLight);
      if (!mesh.isMesh) return;
      count++;
      const shader = { uniforms: {}, fragmentShader: '#include <emissivemap_fragment>' };
      mesh.material.onBeforeCompile(shader);
      const u = shader.uniforms;
      assert.equal(mesh.material.defines.LANDMARK_UPLIGHT, 1);
      assert.equal(u.uLandmarkNight, night);
      assert.equal(u.uMonumentSchedule, plan.schedule);
      assert.deepEqual(u.uMonumentBand.value, plan.band);
      assert.deepEqual(u.uMonumentCentres.value, plan.centres);
      assert.deepEqual(u.uMonumentWash.value, plan.wash);
      assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= uMonumentSchedule;[\s\S]*totalEmissiveRadiance \*= clamp\(uLandmarkNight/);
    });
    assert.ok(count > 0);
    disposeLandmark(root);
  }
});

test('Guimaraes and Batalha maintain strong overlapping light up both stages', () => {
  for (const id of ['castelo-de-guimaraes', 'mosteiro-da-batalha']) {
    const record = sites.find(site => site.id === id);
    const profile = monumentNight(record);
    const [stage, top] = profile.band, [reach, floor] = profile.wash;
    const value = y => {
      const t = (y-stage)/(top-stage);
      // Conservative weight without the lit peak of a lamp pool.
      const upper = t >= .05 ? 1/(1+1.4*t*t) : 0;
      return profile.gain*floor*(.84/(1+(y/reach)**2)+upper);
    };
    assert.ok(value(stage*.9)>1.4, id+' curtain wall or facade');
    assert.ok(value(top*.9)>1.55, id+' keep or clerestory');
  }
});
