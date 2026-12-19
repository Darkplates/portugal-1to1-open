import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { centroDam } from '../../client/landmarks/centro/dam-sites.js';
import { meshHeight } from '../ground/lane-fixtures.mjs';
import { createSurfaceReader } from './w273-evidence.mjs';

const skip = !existsSync('data/tiles-v10/0/0/-32/-28.bin.gz');
const dam = centroDam('barragem-de-castelo-do-bode');

test('the downstream access stays above the fitted yard across its full carriageway', { skip }, async t => {
  const { tile, fitted } = await createSurfaceReader().tileAt(-16044, -13903);
  const access = tile.roads.find(({ id }) => id === 1364252461);
  const asphalt = fitted.filter(({ key }) => key === 'gnd.asphalt');
  const surfaces = new Set(['gnd.terrain', 'gnd.bank', 'gnd.grass', 'gnd.calcada',
    'gnd.sett', 'gnd.dirt', 'gnd.platform', 'gnd.kerb']);
  const ground = fitted.filter(({ key }) => surfaces.has(key));
  let minimum = Infinity;
  let samples = 0;
  for (const [i, x] of access.pts.entries()) {
    if (i % 2 || i + 2 >= access.pts.length || tile.originX + x - dam.origin[0] < -125) continue;
    const n = access.pts[i + 1], dx = access.pts[i + 2] - x, dn = access.pts[i + 3] - n;
    const length = Math.hypot(dx, dn);
    for (let step = 0; step <= Math.ceil(length); step++) {
      const station = step / Math.ceil(length);
      for (const fraction of [-.40, -.20, 0, .20, .40]) {
        const offset = fraction * access.width;
        const e = x + dx * station - dn * offset / length;
        const y = n + dn * station + dx * offset / length;
        const clearance = meshHeight(asphalt, e, y) - meshHeight(ground, e, y);
        assert.ok(Number.isFinite(clearance), `missing access surface near ${e}, ${y}`);
        minimum = Math.min(minimum, clearance);
        samples++;
      }
    }
  }
  assert.ok(samples > 400, 'sample across the repaired corridor and its blend');
  t.diagnostic(`Minimum asphalt clearance ${minimum.toFixed(3)} m across ${samples} samples`);
  assert.ok(minimum > .04, `terrain intercepts the asphalt or risks z-fighting (${minimum.toFixed(3)} m)`);
});

test('the road correction retains support along the original powerhouse footprint', { skip }, async () => {
  const { height } = createSurfaceReader();
  for (const ring of dam.powerhouse) for (const [i, [x, z]] of ring.entries()) {
    const [u, v] = ring[(i + 1) % ring.length];
    const count = Math.ceil(Math.hypot(u - x, v - z));
    for (let step = 0; step <= count; step++) {
      const t = step / count;
      const e = dam.origin[0] + x + (u - x) * t;
      const n = dam.origin[1] - z - (v - z) * t;
      const ground = await height(e, n, false, ['gnd.terrain']);
      assert.ok(Math.abs(ground - dam.plantBase) < .25, `foundation gap near ${e}, ${n}`);
    }
  }
});
