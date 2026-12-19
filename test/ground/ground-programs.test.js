import assert from 'node:assert/strict';
import test from 'node:test';
import { assertDirectiveBoundaries, compileGroundPrograms, groundPrograms, nativeAngle } from './ground-programs.mjs';

test('strict shader join validation rejects the original kerb failure and ignores comment text', () => {
  assert.throws(() => assertDirectiveBoundaries('}#define STANDARD\n', 'kerb'), /directive joined to GLSL/);
  assert.throws(() => assertDirectiveBoundaries('void test(){} #include <common>\n', 'kerb'), /directive joined to GLSL/);
  assert.throws(() => assertDirectiveBoundaries('#define FOO 1#define BAR 2\n', 'kerb'), /two GLSL directives joined/);
  assert.doesNotThrow(() => assertDirectiveBoundaries('}\n  #define STANDARD\n// }#define ignored\n', 'kerb'));
});

test('Ground materials assemble once and compile with local ANGLE when available', { timeout: 390_000 }, async t => {
  const { revision, programs } = await groundPrograms();
  const names = programs.map(program => program.name);
  for (const required of ['gnd.terrain', 'gnd.terrain.map', 'gnd.terrain.atlas', 'gnd.kerb',
    'gnd.platform', 'gnd.asphalt', 'gnd.rail', 'gnd.water', 'gnd.solar']) {
    assert.ok(names.includes(required), 'missing material ' + required);
  }
  assert.equal(new Set(names).size, names.length);
  t.diagnostic(programs.length + (revision ? ' material programs use real Three r' + revision + ' chunks' :
    ' material programs use the offline shader fixture. Set PT1TO1_TEST_THREE to use the client revision.'));
  if (!nativeAngle) {
    t.diagnostic('ANGLE unavailable. Strict directive and include checks covered every program.');
    return;
  }
  const link = process.env.PT1TO1_TEST_LINK_GROUND === '1';
  const output = compileGroundPrograms(programs, { link });
  for (const name of names) assert.ok(output.includes(name + (link ? ' OK ' : ' compiled')), 'ANGLE did not validate ' + name);
  t.diagnostic(output.trim());
});
