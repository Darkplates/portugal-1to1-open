import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildingInput } from '../../client/engine/building-input.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { facade } from '../../client/landmarks/norte/w264-architecture.js';
import { W264_PLANS } from '../../client/landmarks/norte/w264-plans.js';
import { tileReader } from '../../client/landmarks/norte/w236-survey.mjs';
import { surveyFrame } from '../../client/landmarks/norte/w249-survey.mjs';
import { collectSurvey, surveySites } from '../../client/landmarks/norte/w264-survey.mjs';
import { collectSurveyControls } from '../../client/landmarks/audit/survey-controls.mjs';
import { sources } from '../../client/landmarks/audit/sources.mjs';
import { bounds } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { adapter, bounds3, measurePlan, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { cameraEvidence } from './w264-cameras.mjs';

const haveTiles = existsSync('data/tiles-v10/manifest.json');
const haveSurvey = haveTiles && existsSync('data/features-v4/0');
const claims = {
  'chafariz-praca-da-rainha': [],
  'antigos-pacos-viana': [240030268],
  'misericordia-de-viana': [240020227, 1097110686, 1097110685],
  'camara-de-vila-real': [-18066420],
  'se-de-vila-real': [183332879, 1323845223],
  'largo-da-oliveira': [167517737, 820481033],
  'antigos-pacos-guimaraes': [255614594],
};
const entries = new Map(LANDMARKS.map(entry => [entry.id, entry]));
const ctx = { THREE: adapter, settings: { quality: 'high' } };

test('W264 claims only the ten surveyed buildings and leaves the Guimarães neighbours generic', () => {
  const index = indexLandmarkRegistries(Object.values(sources).map(source => source.LANDMARKS));
  for (const [id, ids] of Object.entries(claims)) {
    const record = entries.get(id);
    assert.deepEqual(record.buildingIds, ids, id);
    assert.equal(record.mode, ids.length ? 'replace' : 'structure', id);
    for (const osmId of ids) {
      assert.equal(matchLandmark(index, 0, { id: osmId }), id);
      assert.equal(matchLandmark(index, 1, { id: osmId, centroid: [0, 0], tags: {} }), '');
    }
  }
  for (const id of [1354205976, 1097110687, 1104457334, 255483376, 255486350, 255615075, -3423739]) {
    assert.equal(index.explicit.has(`0/${id}`), false, String(id));
  }
});

test('W264 regenerates the survey and resolves four national audit controls', {
  skip: !haveSurvey && 'Local features-v4 and tiles-v10 are required',
}, async t => {
  execFileSync(process.execPath, ['client/landmarks/norte/w264-survey.mjs', '--check']);
  const controls = await collectSurveyControls(surveySites, 'data/features-v4');
  for (const { site: { id }, anchor, control } of controls) {
    const site = entries.get(id);
    const [e, n] = project(0, site.lon, site.lat);
    assert.ok(Math.hypot(e - anchor[0], n - anchor[1]) < 1, id);
    t.diagnostic(JSON.stringify(control));
  }
  assert.deepEqual(new Set(Object.values(collectSurvey()).flatMap(site =>
    Object.values(site.parts).filter(p => p.cell).map(p => '0/' + p.cell.join('/')))),
  new Set(['0/-8/27', '0/3/22', '0/-2/24']));
});

for (const [id, site] of Object.entries(W264_PLANS)) {
  test(`${id} has three bounded tiers with a stable silhouette`, t => {
    const budgets = [12000, 6400, 3250];
    let last = Infinity;
    for (const [tier, budget] of budgets.entries()) {
      const root = createLandmark(id, ctx, tier);
      try {
        const { triangles, draws } = meshStats(root);
        assert.ok(triangles > 0 && triangles <= budget && triangles < last, JSON.stringify({ tier, triangles }));
        assert.ok(draws > 0 && draws <= 18, JSON.stringify({ tier, draws }));
        last = triangles;
        const parts = partsFor(root);
        for (const part of parts) assert.ok(part.points.every(point => point.every(Number.isFinite)));
        assert.ok(Math.abs(bounds3(parts).top - site.heightM) < .16, id);
        t.diagnostic(`tier ${tier}: ${triangles} triangles, ${draws} draws`);
        if (tier === 0 && site.parts.hall) {
          const hall = site.parts.hall;
          const fit = measurePlan(parts.filter(p => p.name === 'courtyard town hall' ||
            p.name === 'open municipal arcade'), hall.rings.map(ring => ring.map(([x, z]) => [x, -z])));
          assert.ok(fit.iou > .95 && fit.centroidErrorM < .22, JSON.stringify(fit));
          t.diagnostic(`plan IoU ${fit.iou.toFixed(5)}, centroid ${fit.centroidErrorM.toFixed(3)} m`);
        }
      } finally { disposeLandmark(root); }
    }
  });
}

function frontCovers(parts, edge, u, y) {
  // Test triangles on the front plane. A plane cutting across an arch is
  // visible here even when a dark aperture would look open at a distance.
  const [x, , z] = edge.at(u, y);
  const find = face => {
    const [a, b, c] = face.map(([px, py, pz]) => {
      const dx = px - x, dz = pz - z;
      return [dx * Math.cos(edge.yaw) - dz * Math.sin(edge.yaw), py - y,
        dx * Math.sin(edge.yaw) + dz * Math.cos(edge.yaw)];
    });
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(area) < 1e-8) return false;
    const s = (-a[0] * (c[1] - a[1]) + a[1] * (c[0] - a[0])) / area;
    const t = (a[0] * (b[1] - a[1]) - a[1] * (b[0] - a[0])) / area;
    const depth = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]);
    return s >= 0 && t >= 0 && s + t <= 1 && depth > -.13 && depth < .19;
  };
  return parts.some(part => part.triangles?.some(find));
}

test('Viana and Guimarães have open ground-floor arches across all detail tiers', () => {
  const arcades = [
    ['antigos-pacos-viana', 'hall', 3],
    ['antigos-pacos-guimaraes', 'hall', 4],
    ['misericordia-de-viana', 'loggia', 5],
    ['largo-da-oliveira', 'salado', 1],
  ];
  for (const [id, role, count] of arcades) for (const tier of [0, 1, 2]) {
    const site = W264_PLANS[id], part = site.parts[role];
    const root = createLandmark(id, ctx, tier);
    try {
      const parts = partsFor(root);
      const fronts = role === 'salado' ? part.rings[0].map((point, i, ring) => [point, ring[(i + 1) % ring.length]]) : [part.front];
      for (const front of fronts) {
        const edge = facade(front);
        const base = (role === 'salado' ? part.grade : part.entry) + 1.65;
        for (let i = 0; i < count; i++) {
          const u = edge.width * ((i + .5) / count - .5);
          assert.equal(frontCovers(parts, edge, u, base), false, `${id} tier ${tier}, arch ${i + 1}`);
          const cap = role === 'loggia' ? part.entry + 3.24 : role === 'salado' ? part.grade + 4.40 : part.entry + 4.29;
          assert.equal(frontCovers(parts, edge, u, cap), true, `${id} masonry above arch ${i + 1}`);
        }
      }
    } finally { disposeLandmark(root); }
  }
});

test('v10 claims round-trip in PTT1 and only suppress generic models when the landmark is available', {
  skip: !haveTiles && 'Local tiles-v10 are required',
}, t => {
  const tiles = tileReader();
  const options = { detail: 1, synthetic: false };
  const pending = [];
  for (const [id, site] of Object.entries(W264_PLANS)) {
    for (const part of Object.values(site.parts).filter(part => part.type === 'b')) {
      const { world } = surveyFrame(site);
      const box = bounds(part.rings[0].map(([x, z]) => world(x, z)));
      const tile = tiles.tile((box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2);
      const original = tile.buildings.find(b => b.id === part.id);
      assert.ok(original, `${id} missing ${part.id} in v10`);
      if (original.landmark !== id || !(original.flags & BF.LANDMARK)) pending.push(part.id);
      const baked = decodeTile(encodeTile({ ...tile, buildings: [
        { ...original, flags: original.flags | BF.LANDMARK, landmark: id },
      ] }));
      const active = buildingInput(baked, options, { landmarkIds: [id] });
      assert.equal(buildBuildings(active.ruralTile, active.buildingOpts).length, 0, String(part.id));
      const inactive = buildingInput(baked, options, { landmarkIds: [] });
      assert.equal(inactive.ruralTile.buildings[0].flags & BF.LANDMARK, 0, String(part.id));
      assert.ok(buildBuildings(inactive.ruralTile, inactive.buildingOpts).length > 0, String(part.id));
    }
  }
  t.diagnostic(`Claims missing in published v10: ${pending.join(', ')}`);
});

test('corrected v10 views stand above the rendered ground with clear space and targets within 60 m', {
  skip: !haveTiles && 'Local tiles-v10 are required',
}, async t => {
  for (const { camera, distance, surface, clearance } of await cameraEvidence()) {
    assert.ok(distance > 3 && distance <= 60, camera.name);
    assert.ok(camera.h - surface >= 1.7 && camera.h - surface <= 1.7011, camera.name);
    assert.ok(clearance >= 3, camera.name);
    t.diagnostic(`${camera.name}: ${distance.toFixed(2)} m to target, ${clearance.toFixed(2)} m clearance`);
  }
});
