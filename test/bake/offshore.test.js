import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { gzipSync } from 'node:zlib';
import { COAST_LAND, COAST_SEA, indexCoastline } from '../../client/ground/coastline.js';
import { LC, PT, STYLE } from '../../shared/enums.js';
import { tileBounds } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { bakeCell } from '../../pipeline/bake/cell.js';
import { readCoastlines } from '../../pipeline/bake/coastline.js';
import { makeLevel3 } from '../../pipeline/bake/finalize.js';
import { cellKey, createFeatureStore } from '../../pipeline/bake/inputs.js';
import { landcoverGrid } from '../../pipeline/bake/terrain.js';

test('a closed island and its offshore neighbours bake from coast geometry outside the job bounds', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'pt-bake-coast-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const row = (id, pts) => ({ t: 'l', id, pts, tags: { natural: 'coastline' } });
  const first = row(1, [[-8300, 50], [-7900, 50], [-7900, 350]]);
  const last = row(2, [[-7900, 350], [-8300, 350], [-8300, 50]]);
  await mkdir(join(dir, '4'));
  const write = (name, records) => writeFile(join(dir, '4', name),
    gzipSync(records.map(item => JSON.stringify(item)).join('\n')));
  await Promise.all([
    write('-2_0.ndjson.gz', [last, first]),
    write('-1_0.ndjson.gz', [first, { t: 'p', id: 3, x: -7600, y: 120, tags: { place: 'locality', name: 'Buoy' } }]),
  ]);
  const coastlines = await readCoastlines(dir, new Set([4]));
  assert.equal(coastlines[4].length, 1);
  const coast = indexCoastline(coastlines[4]);
  assert.equal(coast.side(-8192, 120), COAST_LAND);
  assert.equal(coast.side(-7800, 120), COAST_SEA);
  assert.equal(coast.side(-8700, 120), COAST_SEA);
  const report = { places: [], classifier: { shared: 0, fallback: 0 } };
  const byKey = new Map();
  for await (const baked of bakeCell({ zone: 4, bx: -1, by: 0 }, createFeatureStore(dir),
    { coastlines: { 4: coast }, styleAt: () => STYLE.DEFAULT }, report)) {
    byKey.set(`${baked.level}/${baked.x}/${baked.y}`, decodeTile(encodeTile(baked)));
  }
  const coastal = byKey.get('0/-16/0');
  assert.equal(coastal.landcover.cls[30 * 128 + 10], LC.DEFAULT);
  assert.equal(coastal.landcover.cls[30 * 128 + 100], LC.SEA);
  assert.equal(byKey.get('0/-16/1'), undefined, 'featureless sea is implicit in PTT1');
  const ocean = byKey.get('0/-15/0');
  assert.ok(ocean.landcover.cls.every(value => value === LC.SEA));
  assert.equal(ocean.points.find(point => point.id === 3)?.kind, PT.PLACE_LABEL);
  const parent = byKey.get('2/-1/0');
  const far = makeLevel3(4, -1, 0, new Map([[cellKey(4, -1, 0), parent]]));
  assert.equal(parent.landcover.cls.at(-1), LC.SEA);
  assert.equal(far.landcover.cls.at(-1), LC.SEA);
});

test('directed open coastline works horizontally and keeps one metre shoals above the waterline', () => {
  const coast = indexCoastline([[-600, 256, 600, 256]]);
  const land = tileBounds(0, -1, 0), sea = tileBounds(0, 0, -1);
  const dem = { sampleWater: () => 0, sample: (_zone, x, y) => x < 128 && y < -400 ? 1 : 0 };
  const cover = box => landcoverGrid(dem, 0, box, [], [], undefined, coast).cls;
  const coastal = cover(land), offshore = cover(sea);
  assert.equal(coastal[127], LC.SEA);
  assert.equal(coastal[128 * 127 + 127], LC.DEFAULT);
  assert.equal(offshore[10], LC.DEFAULT);
  assert.equal(offshore[100], LC.SEA);
  assert.equal(offshore.at(-1), LC.SEA);
});
