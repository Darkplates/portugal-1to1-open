import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { indexLandmarkRegistries, matchLandmark, readRecords } from '../../pipeline/bake/inputs.js';
import { sources } from '../../client/landmarks/audit/sources.mjs';
import { bearingDifference } from '../../client/landmarks/audit/geometry.mjs';

const registries = Object.values(sources).map(source => source.LANDMARKS);
const entries = new Map(registries.flat().map(entry => [entry.id, entry]));
const controls = JSON.parse(readFileSync(new URL('./survey-centres.json', import.meta.url), 'utf8'));

test('registry origins are within 5 m of their surveyed centres and documented origin offsets', () => {
  assert.equal(controls.length, entries.size);
  const seen = new Set();
  for (const [id, zone, centreE, centreN, originE = 0, originN = 0] of controls) {
    assert.ok(!seen.has(id), id);
    seen.add(id);
    const entry = entries.get(id);
    assert.ok(entry, id);
    assert.equal(zoneForLonLat(entry.lon, entry.lat), zone, id);
    const [e, n] = project(zone, entry.lon, entry.lat);
    const distance = Math.hypot(e - centreE - originE, n - centreN - originN);
    assert.ok(distance <= 5, `${id} origin differs from its surveyed control by ${distance.toFixed(2)} m`);
  }
});

test('corrected long axes stay within five degrees of their surveyed lines or footprints', () => {
  const bearings = [
    ['aqueduto-das-aguas-livres', 90, 147.41],
    ['basilica-de-fatima', 0, 46.90],
    ['bom-jesus-do-monte', 0, 76.21],
    ['castelo-dos-mouros', 87.0, 61.55],
    ['gil-eannes', 0, 57.18],
    ['mosteiro-dos-jeronimos', 90, 72.98],
    ['padrao-dos-descobrimentos', 0, 167.95],
    ['templo-romano-de-evora', 0, 149.58],
    ['torre-de-belem', 0, 10.20],
  ];
  for (const [id, modelAxis, osmBearing] of bearings) {
    const modelBearing = (entries.get(id).rotationDeg + modelAxis + 360) % 180;
    assert.ok(Math.abs(bearingDifference(modelBearing, osmBearing)) <= 5, id);
  }
});

test('exact replacements resolve uniquely in the baker and exclude unrelated footprints', () => {
  const index = indexLandmarkRegistries(registries);
  let count = 0;
  for (const entry of entries.values()) {
    const ids = entry.buildingIds ?? entry.osmIds ?? [];
    if (!ids.length) continue;
    const zone = zoneForLonLat(entry.lon, entry.lat);
    assert.equal(entry.mode, 'replace', entry.id);
    for (const id of ids) {
      assert.equal(matchLandmark(index, zone, { id, centroid: [0, 0], tags: {} }), entry.id, String(id));
      count++;
    }
  }
  assert.equal(index.explicit.size, count);
  for (const id of [96595180, 200493985, 1314938952]) {
    assert.equal(index.explicit.get(`0/${id}`), undefined, String(id));
  }
  assert.equal(index.explicit.get('0/-6826254'), 'convento-de-cristo');
  assert.equal(index.explicit.get('0/462184109'), 'convento-de-cristo-charola');
});

test('the newly reviewed regional components exist as buildings in features-v4', {
  skip: !existsSync('data/features-v4/0') && 'The national features-v4 extract is absent',
}, async () => {
  const buckets = new Map();
  for (const entry of entries.values()) {
    if (!entry.reviewedBuildingIds?.length) continue;
    const zone = zoneForLonLat(entry.lon, entry.lat);
    const [e, n] = project(zone, entry.lon, entry.lat);
    const radius = entry.radius + 32;
    const [x0, y0] = tileOf(2, e - radius, n - radius);
    const [x1, y1] = tileOf(2, e + radius, n + radius);
    const missing = new Set(entry.reviewedBuildingIds);
    for (let x = x0; x <= x1 && missing.size; x++) for (let y = y0; y <= y1 && missing.size; y++) {
      const key = `${zone}/${x}_${y}`;
      if (!buckets.has(key)) {
        const ids = new Set();
        for await (const record of readRecords(`data/features-v4/${key}.ndjson.gz`, true, true)) {
          if (record.t === 'b') ids.add(record.id);
        }
        buckets.set(key, ids);
      }
      for (const id of missing) if (buckets.get(key).has(id)) missing.delete(id);
    }
    assert.deepEqual([...missing], [], entry.id);
  }
});
