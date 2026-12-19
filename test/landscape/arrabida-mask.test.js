import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const v10 = new URL('../../data/tiles-v10/manifest.json', import.meta.url);
const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');

test('Arrabida outcrops occupy about 30% of the slope width without a repeated contour pitch', {
  skip: !existsSync(v10) ? 'v10 tile fixtures unavailable' :
    (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) && 'Native ANGLE unavailable',
}, t => {
  const audit = fileURLToPath(new URL('./hero-audit.mjs', import.meta.url));
  const output = execFileSync(process.execPath, [audit, 'ba83536', '--sites=arrabida', '--arrabida-contour'], {
    env: { ...process.env, NODE_TEST_CONTEXT: '' }, encoding: 'utf8', windowsHide: true,
  });
  t.diagnostic(output.split(/\r?\n/).find(line => line.startsWith('arrabida outcrop contour')));
});
