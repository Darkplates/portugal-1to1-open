import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOADING_ADMISSION_BUDGET_MS, LOADING_ADMISSIONS_PER_FRAME, LOADING_FRAME_INTERVAL_MS,
  admissionBudget, fullFrameDue, loadingModeActive,
} from '../../client/engine/loading-mode.js';
import { NEAR_WAIT_CAP_MS, loadingReady, mapFraction, nearWaitExpired } from '../../client/engine/loading-progress.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { World } from '../../client/engine/world.js';

test('loading mode applies only while the loading screen is up and never in the QA modes', () => {
  assert.equal(loadingModeActive({ manual: false, loadingActive: true }), true);
  assert.equal(loadingModeActive({ manual: false, loadingActive: false }), false);
  assert.equal(loadingModeActive({ manual: true, loadingActive: true }), false);
  assert.equal(loadingModeActive(), false);
});

test('the admission budget is larger only in loading mode; normal and manual play keep their values', () => {
  assert.deepEqual(admissionBudget({ manual: false, loading: false }), { budgetMs: undefined, limit: undefined });
  assert.deepEqual(admissionBudget({ manual: true, loading: false }), { budgetMs: Infinity, limit: undefined });
  assert.deepEqual(admissionBudget({ manual: true, loading: true }), { budgetMs: Infinity, limit: undefined });
  assert.deepEqual(admissionBudget({ manual: false, loading: true }),
    { budgetMs: LOADING_ADMISSION_BUDGET_MS, limit: LOADING_ADMISSIONS_PER_FRAME });
  assert.ok(LOADING_ADMISSION_BUDGET_MS > 3 && LOADING_ADMISSIONS_PER_FRAME > 3);
});

test('full frames are throttled only in loading mode', () => {
  assert.equal(fullFrameDue({ loading: false, now: 10, lastFullFrameAt: 9 }), true);
  assert.equal(fullFrameDue({ loading: true, now: 10, lastFullFrameAt: undefined }), true, 'the first frame is full');
  assert.equal(fullFrameDue({ loading: true, now: 10 + LOADING_FRAME_INTERVAL_MS - 1, lastFullFrameAt: 10 }), false);
  assert.equal(fullFrameDue({ loading: true, now: 10 + LOADING_FRAME_INTERVAL_MS, lastFullFrameAt: 10 }), true);
});

test('the loading screen waits for the nearby build, with a cap counted from the ground appearing', () => {
  const visible = { firstVisibleL0Ms: 500, nearReady: false };
  assert.equal(loadingReady({ startup: visible }), false);
  assert.equal(loadingReady({ startup: visible }, { groundShownAt: 1_000, now: 1_000 + NEAR_WAIT_CAP_MS - 1 }), false);
  assert.equal(loadingReady({ startup: visible }, { groundShownAt: 1_000, now: 1_000 + NEAR_WAIT_CAP_MS }), true);
  assert.equal(loadingReady({ startup: { ...visible, nearReady: true } }), true);
  assert.equal(loadingReady({ startup: visible, programsPending: true }, { groundShownAt: 0, now: 1e9 }), false);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: null, nearReady: false } }, { groundShownAt: 0, now: 1e9 }), false);
  assert.equal(loadingReady({ startup: { firstVisibleL0Ms: null, nearReady: false, groundUnavailable: true } }), true);
  assert.equal(nearWaitExpired(undefined, 1e9), false);
});

test('the map stage keeps moving while the nearby tiles finish', () => {
  const seen = {};
  const at = nearIncomplete => mapFraction({ firstL0Ms: 1, firstVisibleL0Ms: 2, nearReady: false, nearIncomplete }, seen);
  assert.equal(at(8), 0.85);
  assert.ok(at(4) > 0.85 && at(4) < 1);
  assert.equal(mapFraction({ firstL0Ms: 1, firstVisibleL0Ms: 2, nearReady: true, nearIncomplete: 0 }, seen), 1);
});

test('World reports the nearby tiles ready only once their full builds are on screen', () => {
  let requests, receive;
  const world = new World({
    origin: new FloatingOrigin(250, 250), quality: 'low',
    adapter: { show() {}, dispose() {}, mount() {}, extend() {}, position() {} },
    createPool: onResult => {
      receive = onResult;
      return { sync(next) { requests = next; }, get pending() { return requests?.size ?? 0; }, close() {} };
    },
  });
  const reply = request => receive(request, { type: 'tile', payload: { ...request, meshes: [], colliders: [], places: [] } });
  try {
    world.beginSpawn(250, 250, 0);
    assert.equal(world.stats().startup.nearReady, false);
    assert.equal(world.stats().startup.nearIncomplete, 9);
    let now = 0;
    // Answer everything but the extensions that add the plugin content.
    for (let frame = 0; frame < 400; frame++) {
      world.update(250, 250, 15, now += 20, Infinity);
      for (const request of [...requests.values()].filter(request => !request.extension).slice(0, 4)) reply(request);
    }
    const waiting = world.stats().startup;
    assert.notEqual(waiting.firstVisibleL0Ms, null);
    assert.equal(waiting.nearReady, false);
    assert.ok(waiting.nearIncomplete > 0);
    assert.ok([...requests.values()].some(request => request.extension));
    for (let frame = 0; frame < 400 && !world.stats().startup.nearReady; frame++) {
      world.update(250, 250, 15, now += 20, Infinity);
      for (const request of [...requests.values()].slice(0, 4)) reply(request);
    }
    const ready = world.stats().startup;
    assert.equal(ready.nearReady, true);
    assert.equal(ready.nearIncomplete, 0);
    assert.equal(ready.nearFailed, 0);
    assert.ok(ready.nearReadyMs >= ready.firstVisibleL0Ms);
  } finally { world.close(); }
});
