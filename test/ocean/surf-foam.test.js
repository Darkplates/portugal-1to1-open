import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { hasHistory } from '../bake.mjs';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const hasAngle = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const tool = fileURLToPath(new URL('client/ocean/tools/shader-smoke.mjs', root));

test('a straight 300 m coast breaks up bright foam without losing its average coverage', {
  skip: (!hasAngle && 'Installed Windows ANGLE DLLs are required for native shader readback') ||
    (!hasHistory && 'The comparison replays an earlier revision from Git history'),
}, t => {
  const result = execFileSync(process.execPath, [tool, angle, '--surf-only'], { cwd: root, encoding: 'utf8' });
  assert.equal(result.match(/^Straight surf \d:/gm)?.length, 4);
  assert.match(result, /^Cliff foam: 0 toe samples and [1-9]\d+ offshore samples changed/m);
  t.diagnostic(result.trim());
});

test('storm streaks and whitecaps lose their combs, align with the wind and filter away', {
  skip: (!hasAngle && 'Installed Windows ANGLE DLLs are required for native shader readback') ||
    (!hasHistory && 'The comparison replays an earlier revision from Git history'),
}, t => {
  const result = execFileSync(process.execPath, [tool, angle, '--wind-streaks-only'], { cwd: root, encoding: 'utf8' });
  assert.match(result, /^Wind streaks: /m);
  assert.equal(result.match(/^Storm whitecaps: /gm)?.length, 4);
  t.diagnostic(result.trim());
});

test('rock wash breaks up into moving strands while beach and storm masks retain W315 output', {
  skip: (!hasAngle && 'Installed Windows ANGLE DLLs are required for native shader readback') ||
    (!hasHistory && 'The comparison replays an earlier revision from Git history'),
}, t => {
  const result = execFileSync(process.execPath, [tool, angle, '--swash-foam-masks'], { cwd: root, encoding: 'utf8' });
  for (const prefix of ['W315 breaker masks:', 'W315 sand mask maxima:', 'W328 rock wash:']) {
    const line = result.split(/\r?\n/).find(entry => entry.startsWith(prefix));
    assert.ok(line, prefix);
    t.diagnostic(line);
  }
});
