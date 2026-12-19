import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { SUMMITS } from '../../pipeline/dem/relief-sites.js';
import { STEP, openTerrainStore } from '../../pipeline/dem/terrain-store.js';

const base = 'data/terrain';
const out = 'data/terrain-v2';
const receipt = out + '/refinement.json';
const skip = existsSync(receipt) && existsSync(base) ? false : 'Run refine-terrain.mjs to generate data/terrain-v2';

// Cape and viewpoint elevations use a fixed local coordinate. The published sources are in SOURCES.md.
const controls = [
  { name: 'Cabo Girão', zone: 1, lat: 32.6565, lon: -17.0044167, height: 580, minLift: 40 },
  { name: 'Cabo da Roca', zone: 0, lat: 38.7818925, lon: -9.4973081, height: 140 },
  { name: 'Ponta da Piedade terrace', zone: 0, lat: 37.0803207, lon: -8.6691509, height: 40, minLift: 2 },
  { name: 'Sagres fortress', zone: 0, lat: 36.99655, lon: -8.94813, height: 35 },
  { name: 'Sagres–São Vicente cliff sector', zone: 0, lat: 37.0225, lon: -8.994, height: 60, minLift: 20 },
  { name: 'Sítio da Nazaré', zone: 0, lat: 39.60462, lon: -9.07689, height: 110 },
  { name: 'Arrábida, Serra do Risco', zone: 0, lat: 38.4466254, lon: -9.0493815, height: 380 },
  { name: 'Sete Cidades rim, Pico da Cruz', zone: 4, lat: 37.847724, lon: -25.757991, height: 856 },
  { name: 'Fogo rim, Pico da Barrosa', zone: 4, lat: 37.76021, lon: -25.49153, height: 947 },
];

test('National relief recovers the published coastal and caldera control heights within 5%', { skip }, t => {
  const before = openTerrainStore(base);
  const after = openTerrainStore(out);
  for (const { name, zone, lon, lat, height, minLift = 0 } of controls) {
    const [x, y] = project(zone, lon, lat);
    const old = before.sample(zone, x, y);
    const actual = after.sample(zone, x, y);
    const error = Math.abs(actual - height) / height;
    t.diagnostic(`${name}: ${old.toFixed(2)} → ${actual.toFixed(2)} m, ${(error * 100).toFixed(2)}% error`);
    assert.ok(error <= 0.05, `${name} expected ${height} m, got ${actual}`);
    if (minLift) assert.ok(actual - old >= minLift, `${name} should recover its crest from the earlier surface`);
  }
  const stats = JSON.parse(readFileSync(receipt, 'utf8'));
  for (const name of ['Sete Cidades', 'Fogo']) {
    assert.ok(stats.calderaRimSections[name].profiles > 0, `missing reconstructed profiles at ${name}`);
  }
});

function peak(store, { zone, lon, lat, search }, field) {
  const [x, y] = project(zone, lon, lat);
  let max = -Infinity;
  for (let sy = Math.ceil((y - search) / STEP) * STEP; sy <= y + search; sy += STEP) {
    for (let sx = Math.ceil((x - search) / STEP) * STEP; sx <= x + search; sx += STEP) {
      if (Math.hypot(sx - x, sy - y) <= search && store.sampleWater(zone, sx, sy) === 0) {
        max = Math.max(max, store.sample(zone, sx, sy, field));
      }
    }
  }
  return max;
}

test('Pico and the three Madeira ridge summits retain the published elevations on both grids', { skip }, t => {
  const store = openTerrainStore(out);
  for (const summit of SUMMITS) {
    for (const field of ['dsm', 'open']) {
      const actual = peak(store, summit, field);
      t.diagnostic(`${summit.name}, ${field}: ${actual.toFixed(2)} m`);
      assert.ok(Math.abs(actual - summit.height) <= summit.height * 0.05);
    }
  }
});
