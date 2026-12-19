import { auditFrame } from './walker-integration.mjs';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LifeModels } from '../../client/life/models.js';
import { HIGH_WALKER_TRIANGLES, WALKER_NEAR, WalkerLod } from '../../client/life/walker-lod.js';
import { walkerReplay, walkerReplayInput, walkerViews } from './walker-lod-replay.mjs';
import { THREE } from './three.mjs';

const eye = { e: 0, n: 0, h: .9 };
const cost = { near: 2898, mid: 801, far: 190, shadow: 761 };

test('screen size and quality cap select one colour LOD and a bounded mid shadow batch', () => {
  for (const [quality, cap] of [['low', 6], ['medium', 12], ['high', 24]]) {
    const lod = new WalkerLod();
    lod.begin(eye, undefined, quality, true);
    for (let seed = 0; seed < 30; seed++) lod.add({ e: 10, n: 0, h: 0 }, 100, 0, seed, 0, 0);
    const poses = lod.select(cost);
    assert.equal(poses.length, 30);
    assert.equal(poses.filter(pose => pose.level === WALKER_NEAR).length, cap);
    assert.equal(poses.filter(pose => pose.shadow).length, quality === 'low' ? 0 : cap / 2);
  }

  const lod = new WalkerLod();
  const camera = { projectionMatrix: { slopeY: .3 } };
  lod.begin(eye, camera, 'low', false);
  for (let seed = 0; seed < 6; seed++) lod.add({ e: 25, n: 0, h: 0 }, 625, 0, seed, 0, 0);
  lod.add({ e: 26, n: 0, h: 0 }, 676, 0, 6, 0, 0, { stature: 1.15 });
  assert.equal(lod.select(cost)[0].seed, 6, 'The larger projected walker should outrank its nearer neighbours');
});

test('a doubled High crowd stays in the three-cascade envelope without new draw batches', () => {
  const models = new LifeModels({ THREE, scene: new THREE.Group(), player: eye,
    settings: { quality: 'high' }, origin: { local: (e, n, h) => [e, h, -n] } }, { budgetWalkers: true });
  try {
    models.begin();
    for (let i = 0; i < 800; i++) {
      const n = i < 30 ? 4 + i * .65 : 90 + (i % 71);
      models.putWalker({ e: (i % 12) - 6, n, h: 0 }, 0, i, 0, 0);
    }
    models.end();
    assert.equal(models.stats().instances, 800);
    assert.ok(models.stats().draws <= 3);
    const { near, shadows, triangles } = models.walkerSubmission;
    assert.ok(near > 0 && near <= 24);
    assert.ok(shadows > 0 && shadows <= 12);
    assert.ok(triangles <= HIGH_WALKER_TRIANGLES);
    assert.equal(models.batches.get('walkerFar').mesh.castShadow, false);
  } finally { models.dispose(); }
});

test('near cutoff resists oscillation for ten seconds at rest and at walking speed', () => {
  for (const speed of [0, 1.4]) {
    const lod = new WalkerLod();
    const observer = { ...eye };
    const prior = new Map(), changes = new Map();
    for (let frame = 0; frame <= 600; frame++) {
      const time = frame / 60;
      observer.e = speed * time;
      lod.begin(observer, undefined, 'low', false);
      for (let seed = 0; seed < 5; seed++) {
        const e = observer.e + 4 + seed;
        lod.add({ e, n: 0, h: 0 }, (e - observer.e) ** 2, 0, seed, 0, 0);
      }
      for (let seed = 5; seed < 7; seed++) {
        const e = 10 + (seed === 6 ? .3 : -.3) * Math.cos(time * 8) + (speed ? seed - 5 : 0);
        lod.add({ e, n: 0, h: 0 }, (e - observer.e) ** 2, 0, seed, 0, 0);
      }
      for (const { seed, level } of lod.select(cost)) {
        if (prior.has(seed) && prior.get(seed) !== level) changes.set(seed, (changes.get(seed) ?? 0) + 1);
        prior.set(seed, level);
      }
    }
    assert.ok([...changes.values()].every(count => count <= (speed ? 2 : 0)), JSON.stringify([...changes]));
  }
});

test('the mid caster submits only inside shadow hooks and releases its last pose', () => {
  const models = new LifeModels({ THREE, scene: new THREE.Group(), player: eye,
    settings: { quality: 'high' }, origin: { local: (e, n, h) => [e, h, -n] } }, { budgetWalkers: true });
  try {
    models.begin();
    models.putWalker({ e: 15, n: 0, h: 0 }, 0, 2, 1, 1.4);
    models.end();
    const { mesh, triangles } = models.batches.get('walkerShadow');
    assert.equal(mesh.count, 0);
    assert.equal(mesh.visible, true);
    assert.equal(models.batches.get('walkerNear').mesh.castShadow, false);
    assert.equal(triangles, 761);
    for (let cascade = 0; cascade < 3; cascade++) {
      mesh.onBeforeShadow();
      assert.equal(mesh.count, 1);
      assert.deepEqual(mesh.positions[0], models.batches.get('walkerNear').mesh.positions[0]);
      mesh.onAfterShadow();
      assert.equal(mesh.count, 0);
    }
    models.begin();
    models.end();
    assert.equal(mesh.visible, false);
  } finally { models.dispose(); }
});

// Deduplicated render poses at the doubled High population and 0.8 m pavement and plaza spacing.
// The Lisbon reference poses include the currently mounted Decor terraces.
const spacedPoses = [
  'e4c7dd4160b769d2276e210ed432c0b65bd8f93fbb8b60c2c7222886840011fc',
  '0c14098da8d8bce38c087efb622a5db39f31e85ca4317af98cd757401822bbf9',
  '4d47cda3b4ad63928ba3a796736e7aa383613eb3a97dc9809770c58589644919',
  '361c15e35ad781585e52c59725681609c58fb5f93ea9b252c8461da9512ed672',
  'f9981a8c50228c60ca2d018ee602709de148f9a15bedb005fb63defda2719e28',
  '52a15fa746cf329eebcd803c267787217259790f1d254f147b65d9b4ed6b24de',
];

test('v10 High camera replays keep deterministic spaced poses within the three-cascade budget',
  { skip: !existsSync('data/tiles-v10/places.json') && 'The v10 tile fixtures are absent.' }, async t => {
    for (const [i, view] of walkerViews.entries()) await t.test(view.name, async t => {
      const result = await walkerReplay(view, await walkerReplayInput(view, 'high'), 'high', undefined,
        (input, life, sample) => {
          const report = auditFrame(input, life, sample);
          assert.deepEqual(report.issues, []);
          assert.ok(report.stance > 0);
          t.diagnostic(JSON.stringify(report));
        });
      t.diagnostic(`${result.instances} unique walkers, ${result.near} near, ${result.triangles} triangles with shadows`);
      assert.equal(result.digest, spacedPoses[i]);
      assert.ok(result.triangles <= HIGH_WALKER_TRIANGLES, `${result.triangles} triangles`);
      assert.ok(result.near <= 24, `${result.near} near instances`);
    });
  });
