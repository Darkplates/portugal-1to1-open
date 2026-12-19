import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { project, unproject } from '../../shared/geo.js';
import { openCopernicus } from '../../pipeline/dem/copernicus.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';

const RAW = 'data/raw/dem';
const OUT = 'data/terrain';
const rawPresent = existsSync(RAW) && readdirSync(RAW).some(name => /_DEM\.tif$/i.test(name));
const summits = [
  { name: 'Torre', zone: 0, lat: 40.32167, lon: -7.61278, height: 1993, tolerance: 15 },
  { name: 'Pico', zone: 3, lat: 38.46883, lon: -28.39861, height: 2351, tolerance: 35 },
  { name: 'Pico Ruivo', zone: 1, lat: 32.75858, lon: -16.94292, height: 1862, tolerance: 30 },
];

function localPeak({ zone, lat, lon }, heightAt) {
  const [x, y] = project(zone, lon, lat);
  let peak = -Infinity;
  for (let dy = -128; dy <= 128; dy += 16) {
    for (let dx = -128; dx <= 128; dx += 16) {
      if (dx * dx + dy * dy <= 128 ** 2) peak = Math.max(peak, heightAt(zone, x + dx, y + dy));
    }
  }
  return peak;
}

function checkPeaks(t, heightAt) {
  for (const site of summits) {
    const peak = localPeak(site, heightAt);
    t.diagnostic(site.name + ': ' + peak.toFixed(2) + ' m (128 m neighbourhood)');
    // Sites are rounded coordinates. Source pixels and the output lattice smooth narrow summits.
    assert.ok(Math.abs(peak - site.height) <= site.tolerance, site.name + ' had height ' + peak);
  }
}

test('Real Copernicus rasters have plausible summit heights and the expected Tagus mask', {
  skip: rawPresent ? false : 'data/raw/dem has no Copernicus TIFFs',
}, t => {
  const mosaic = openCopernicus(RAW);
  const target = {};
  try {
    checkPeaks(t, (zone, x, y) => {
      mosaic.sample(...unproject(zone, x, y), target);
      return target.dsm;
    });
    mosaic.sample(-9.20, 38.70, target);
    assert.equal(target.water, 0, 'The requested reference is inland in the Copernicus mask');
    mosaic.sample(-9.20, 38.685, target);
    assert.equal(target.water, 1, 'The nearby reference in the estuary is ocean');
  } finally {
    mosaic.close();
  }
});

const completeStore = [0, 1, 2, 3, 4].every(zone => {
  const dir = join(OUT, String(zone));
  return existsSync(dir) && readdirSync(dir).some(name => /\.bin$/.test(name));
});
test('Built terrain retains summits, low Praça do Comércio ground and the Tagus mask', {
  skip: completeStore ? false : 'data/terrain has no complete five-zone build',
}, t => {
  const store = openTerrainStore(OUT);
  checkPeaks(t, (zone, x, y) => store.sample(zone, x, y));
  const lisbon = store.sample(0, ...project(0, -9.13654, 38.70775), 'open');
  t.diagnostic('Praça do Comércio, open: ' + lisbon.toFixed(2) + ' m');
  assert.ok(lisbon >= 2 && lisbon <= 8);
  assert.equal(store.sampleWater(0, ...project(0, -9.20, 38.70)), 0);
  assert.equal(store.sampleWater(0, ...project(0, -9.20, 38.685)), 1);
});
