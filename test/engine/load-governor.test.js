import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoadGovernor, LOAD_LEVELS } from '../../client/engine/load-governor.js';

const run = (governor, count, frame, work) => { for (let i = 0; i < count; i++) governor.sample(frame, work); };

test('a slow processor sheds crowd and far shadows, a slow graphics card sheds resolution', () => {
  const cpu = createLoadGovernor();
  run(cpu, 45, 40, 36);
  assert.deepEqual(cpu.level, { cpu: 1, gpu: 0 });
  assert.deepEqual(cpu.load, { crowd: LOAD_LEVELS.crowd[1], shadowStride: LOAD_LEVELS.shadowStride[1], scale: 1 });
  run(cpu, 900, 40, 36);
  assert.deepEqual(cpu.level, { cpu: 3, gpu: 0 });
  const gpu = createLoadGovernor();
  run(gpu, 45, 40, 6);
  assert.deepEqual(gpu.level, { cpu: 0, gpu: 1 });
  assert.equal(gpu.load.crowd, 1);
  assert.equal(gpu.load.scale, LOAD_LEVELS.scale[1]);
});

test('a cut in resolution that gains nothing is undone and not repeated', () => {
  const governor = createLoadGovernor();
  run(governor, 45, 33.3, 6);
  assert.equal(governor.level.gpu, 1);
  run(governor, 450, 33.3, 6);
  assert.deepEqual(governor.level, { cpu: 0, gpu: 0 });
  assert.equal(governor.load.scale, 1);
  const useful = createLoadGovernor();
  run(useful, 45, 40, 6);
  run(useful, 45, 30, 6);
  assert.equal(useful.level.gpu, 2);
});

test('a smooth game keeps everything and single stalls are ignored', () => {
  const governor = createLoadGovernor();
  for (let i = 0; i < 2000; i++) governor.sample(i % 20 ? 16.7 : 300, 10);
  assert.deepEqual(governor.level, { cpu: 0, gpu: 0 });
  assert.equal(governor.sample(5000, 5000), false);
});

test('spare time takes the work back slowly, and later after a step that did not hold', () => {
  const governor = createLoadGovernor();
  run(governor, 45, 40, 36);
  run(governor, 45 * 11, 8, 5);
  assert.equal(governor.level.cpu, 1);
  run(governor, 45, 8, 5);
  assert.equal(governor.level.cpu, 0);
  run(governor, 45, 40, 36);
  run(governor, 45 * 12, 8, 5);
  assert.equal(governor.level.cpu, 1, 'waits longer the second time');
  run(governor, 45 * 12, 8, 5);
  assert.equal(governor.level.cpu, 0);
  run(governor, 45, 40, 36);
  governor.reset();
  assert.deepEqual(governor.load, { crowd: 1, shadowStride: 1, scale: 1 });
});
