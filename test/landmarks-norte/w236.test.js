import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { polygonMetrics, splitPolygonRings } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { adapter, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import * as norte from '../../client/landmarks/norte/index.js';
import { checkedCameras, surveyFrame } from '../../client/landmarks/norte/w236-evidence.mjs';
import { W236_PLANS } from '../../client/landmarks/norte/w236-plans.js';
import { readNearby } from '../../client/landmarks/norte/inspect-osm.mjs';
import { surveySites, tileReader } from '../../client/landmarks/norte/w236-survey.mjs';

const records = new Map(norte.LANDMARKS.map(row => [row.id, row]));
const dataAvailable = existsSync('data/features-v4/0/-5_16.ndjson.gz') && existsSync('data/tiles-v10/manifest.json');
const budgets = {
  'castelo-de-santa-maria-da-feira': [6200, 15],
  'estadio-municipal-de-braga': [14500, 10],
  'citania-de-briteiros': [19000, 14],
  'livraria-lello': [2300, 22],
};

test('Norte stream and bake index all W236 records and their exact claims once', () => {
  const index = indexLandmarks([norte]);
  const baker = indexLandmarkRegistries([norte.LANDMARKS]);
  for (const [id, site] of Object.entries(W236_PLANS)) {
    const record = records.get(id);
    assert.equal(index.entries.get(id)?.create, norte.createLandmark);
    assert.equal(record.mode, 'replace');
    assert.equal(record.heightRef, 'ground');
    const claims = Object.values(site.parts).filter(p => p.type === 'b').map(p => p.id);
    assert.deepEqual(record.buildingIds, claims);
    for (const id of claims) assert.equal(norte.LANDMARKS.filter(row => row.buildingIds.includes(id)).length, 1);
    for (const osmId of claims) assert.equal(matchLandmark(baker, 0, { id: osmId }), id);
    for (const part of Object.values(site.parts).filter(p => p.type !== 'b')) {
      assert.equal(baker.explicit.has('0/' + part.id), false);
    }
  }
});

for (const [id, [triangles, draws]] of Object.entries(budgets)) {
  test(`${id} has three bounded geometry tiers and an absolute v10 datum`, () => {
    const ctx = { THREE: adapter, settings: { quality: 'high' } };
    const root = norte.createLandmark(id, { ...ctx, groundZ: W236_PLANS[id].groundM - 2 });
    try {
      assert.equal(root.levels.length, 3);
      assert.deepEqual(root.levels.map(({ object }) => object.position.y), [2, 2, 2]);
      assert.ok(root.levels[1].distance > 0 && root.levels[2].distance > root.levels[1].distance);
      const tiers = root.levels.map(({ object }) => meshStats(object));
      assert.ok(tiers[0].triangles <= triangles, JSON.stringify(tiers));
      assert.ok(tiers.every(tier => tier.draws > 0 && tier.draws <= draws));
      assert.ok(tiers[0].triangles > tiers[1].triangles && tiers[1].triangles > tiers[2].triangles);
      root.traverse(mesh => {
        if (mesh.isMesh) assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
      });
    } finally { norte.disposeLandmark(root); }
  });
}

test('keep, stadium plinths, reconstructed houses and bookshop retain their mapped footprint', () => {
  for (const [id, site] of Object.entries(W236_PLANS)) {
    const root = norte.createLandmark(id, { THREE: adapter }, 0);
    const parts = partsFor(root);
    const check = (roles, match, limit = .92) => {
      const rings = roles.flatMap(role => site.parts[role].rings).map(ring => ring.map(([x, z]) => [x, -z]));
      const result = measurePlan(parts.filter(match), rings);
      assert.ok(result.iou >= limit && result.centroidErrorM < 3, JSON.stringify({ id, result }));
    };
    if (site.parts.keep) check(['keep'], part => part.name === 'Keep and roof terrace', .98);
    if (site.parts.stadium) {
      check(['stands'], part => part.name === 'Two open-ended grandstands', .95);
      const canopies = parts.find(part => part.name === 'Two suspended concrete canopies');
      assert.ok(canopies.triangles.every(face => face.every(p => p[0] <= -44 || p[0] >= 44)));
      const bridged = parts.filter(part => part.instance !== undefined && part.material === 'landmark.concrete' &&
        part.points.every(([x, y, z]) => Math.abs(x) < 44.1 && y > 30 && Math.abs(z) < 62.1));
      assert.equal(bridged.length, 34 * 2 * 8);
      assert.ok(parts.some(part => part.name === 'South quarry cut'));
    }
    if (site.parts.precinct) {
      assert.ok(site.dwellings.length >= 60);
      const reconstructions = parts.filter(part => part.name.endsWith('conical thatch'));
      assert.equal(new Set(reconstructions.map(p => p.name)).size, 2);
      check(['houseWest', 'houseEast'], part => part.name.endsWith('conical thatch'), .75);
      assert.ok(parts.some(part => part.name === 'Mapped concentric ramparts'));
      assert.ok(parts.some(part => part.name === 'Slab-paved lanes'));
    }
    if (site.parts.building) {
      check(['building'], part => !part.name && part.material === 'landmark.white' &&
        Math.min(...part.points.map(p => p[1])) < site.entry - .25, .98);
      for (const part of ['Tudor arch and central lancet', 'Painted Art', 'Painted Science']) {
        assert.ok(parts.some(p => p.name === part));
      }
      const lettering = parts.filter(p => p.material === 'landmark.dark').flatMap(p =>
        p.triangles.filter(face => face.every(([, y, z]) =>
          y > site.entry + 4.1 && y < site.entry + 4.67 && Math.abs(z - site.facade[1] - .304) < .001)));
      assert.ok(lettering.length >= 60);
    }
    if (site.parts.keep) {
      assert.equal(parts.filter(p => /^turret.* shaft$/.test(p.name)).length, 4);
      assert.equal(parts.filter(p => p.instance !== undefined &&
        Math.max(...p.points.map(v => v[1])) > 23.9).length, 4);
      assert.ok(parts.some(p => p.name === 'Open barbican arch'));
    }
    norte.disposeLandmark(root);
  }
});

test('the v4 controls reproduce the v10 landmark centroids and measured axes', { skip: !dataAvailable }, async () => {
  const audited = await collectSurveyControls(surveySites, 'data/features-v4');
  for (const { site, centre, control } of audited) {
    const plan = W236_PLANS[site.id];
    const [e, n] = project(0, plan.lon, plan.lat);
    assert.ok(Math.hypot(e - centre[0], n - centre[1]) < .02, JSON.stringify(control));
    const parts = plan.parts;
    const primary = parts.keep ?? parts.stadium ?? parts.precinct ?? parts.building;
    const raw = readNearby('data/features-v4', e, n, 450).find(p => p.id === primary.id && p.t === primary.type);
    const edge = parts.keep ? [5, 6, 0] : parts.stadium ? [0, 23, 1] : parts.precinct ? [17, 18, 1] : [2, 3, 0];
    const [a, b] = edge.slice(0, 2).map(i => surveyFrame(plan).local(...raw.rings[0][i]));
    const bearing = edge[2] ? Math.atan2(b[0] - a[0], b[1] - a[1]) : Math.atan2(b[1] - a[1], b[0] - a[0]);
    assert.ok(Math.abs(Math.sin(bearing)) < Math.sin(2 * Math.PI / 180), String(bearing));
    const { centroid } = polygonMetrics(splitPolygonRings(primary.rings)[0]);
    assert.ok(Math.hypot(...centroid) < 3);
  }
});

test('all eight camera poses reproduce above v10 terrain and clear the model', { skip: !dataAvailable }, () => {
  const tiles = tileReader();
  const cameras = checkedCameras(tiles);
  assert.deepEqual(cameras, JSON.parse(readFileSync(new URL('../../client/landmarks/norte/evidence/w236/cameras.json', import.meta.url))));
  for (const { name, lat, lon, h } of cameras) {
    const [e, n] = project(0, lon, lat);
    const height = h - tiles.ground(e, n);
    if (name.endsWith('-eye')) assert.ok(Math.abs(height - 1.7) < .02);
    else assert.ok(height >= 39.99 && height <= 80.01);
  }
});
