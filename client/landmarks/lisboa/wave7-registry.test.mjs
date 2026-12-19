import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { HEADLESS_THREE } from '../../../test/landmarks/headless-three.js';
import { BF } from '../../../shared/enums.js';
import { buildBuildings } from '../../buildings/build.js';
import { indexLandmarks, loadLandmarkSources } from '../../engine/landmarks.js';
import { sampleTerrain } from '../../engine/collision.js';
import { loadDependencies, matchLandmark } from '../../../pipeline/bake/inputs.js';
import { l2CellOf, project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import * as lisboa from './index.js';
import * as centro from '../centro/index.js';
import { WAVE7_SITES as lisboaSites } from './wave7-catalogue.mjs';
import { WAVE7_SITES as centroSites } from '../centro/wave7-catalogue.mjs';
import { WAVE7_SURVEY as lisboaSurvey } from './wave7-survey-data.js';
import { WAVE7_SURVEY as centroSurvey } from '../centro/wave7-survey-data.js';
import { collectWave7Survey } from './wave7-survey.mjs';

const realThree = process.env.PT1TO1_TEST_THREE;
const THREE = realThree ? await import(pathToFileURL(realThree).href) : HEADLESS_THREE;
const qualities = ['low', 'medium', 'high', 'ultra'];
const regions = [[lisboa, lisboaSites, lisboaSurvey], [centro, centroSites, centroSurvey]];
const newIds = new Set([...lisboaSurvey, ...centroSurvey].map(row => row.id));
const partsById = new Map([...lisboaSurvey, ...centroSurvey].map(row => [row.id, row.parts]));
const budgets = [12_000, 20_000, 32_000, 44_000]; // Low through Ultra.

test('Wave 7 extends the live registry with 12 unique mainland sites in each region', async () => {
  const sources = await loadLandmarkSources();
  const index = indexLandmarks(sources);
  const usedBuildings = new Map();
  const usedIds = new Set();
  assert.equal(newIds.size, 24);
  for (const source of sources) for (const record of source?.LANDMARKS ?? []) {
    if (usedIds.has(record.id)) assert.ok(!newIds.has(record.id), record.id);
    usedIds.add(record.id);
    if ((record.zone ?? zoneForLonLat(record.lon, record.lat)) !== 0) continue;
    for (const id of record.buildingIds ?? record.osmIds ?? []) {
      if (usedBuildings.has(id)) {
        assert.ok(!newIds.has(record.id) && !newIds.has(usedBuildings.get(id)), `OSM building ${id}`);
      }
      usedBuildings.set(id, record.id);
    }
  }
  for (const [region, sites, survey] of regions) {
    assert.equal(survey.length, 12);
    const expected = new Set(sites.map(([id]) => id));
    assert.deepEqual(region.LANDMARKS.filter(row => expected.has(row.id)).map(row => row.id), [...expected]);
    for (const row of survey) {
      const record = index.entries.get(row.id);
      assert.equal(record.zone, 0);
      assert.equal(record.create, region.createLandmark);
      assert.ok(row.lat >= 38.5 && row.lat <= 40.85 && row.lon >= -9.45 && row.lon <= -7.25, row.id);
      assert.ok(Math.abs(row.rotationDeg) <= 180 && row.heightM > 0 && row.radius >= 12, row.id);
      assert.equal(row.anchorTile, [0, 0, ...tileOf(0, record.e, record.n)].join('/'));
      assert.ok(row.cells.includes('0/' + l2CellOf(record.e, record.n).join('/')));
      assert.equal(record.mode, row.osmIds.length ? 'replace' : 'structure');
      assert.deepEqual(row.osmIds, row.parts.filter(part => part.type === 'b').map(part => part.id));
      assert.ok(Object.isFrozen(record.osmIds));
    }
  }
});

test('Wave 7 reproduces the v3 footprint survey and the baker resolves signed replacement IDs', {
  skip: ['data/features-v3', 'data/terrain-v3', 'data/tiles-v4'].every(existsSync)
    ? false : 'The national v3 feature and terrain stores and v4 tiles are required.',
}, async t => {
  const dependencies = await loadDependencies({ terrain: 'data/terrain-v3' });
  let replacements = 0;
  for (const [, sites, survey] of regions) {
    assert.deepEqual(await collectWave7Survey(sites), survey, 'Regenerate the survey after editing the catalogue.');
    for (const row of survey) {
      for (const id of row.osmIds) {
        assert.equal(matchLandmark(dependencies.landmarkIndex, 0, { id }), row.id);
        replacements++;
      }
      if (dependencies.landmarkIndex.lines) for (const { type, id } of row.parts) {
        if (type === 'l') assert.equal(dependencies.landmarkIndex.lines.get(`0/${id}`), row.id);
      }
    }
  }
  t.diagnostic(`${replacements} exact building IDs matched.`);
});

test('Wave 7 replacement IDs have matching v4 building records and a geometry baseline', {
  skip: existsSync('data/tiles-v4') ? false : 'The national v4 tiles are required.',
}, async t => {
  const tiles = new Map();
  for (const [region, , survey] of regions) {
    let triangles = 0, replacements = 0;
    for (const row of survey) for (const part of row.parts.filter(item => item.type === 'b')) {
      if (!tiles.has(part.ownerTile)) {
        const path = `data/tiles-v4/${part.ownerTile}.bin.gz`;
        tiles.set(part.ownerTile, decodeTile(gunzipSync(await readFile(path))));
      }
      const tile = tiles.get(part.ownerTile);
      const buildings = tile.buildings.filter(building => building.id === part.id);
      assert.ok(buildings.length > 0, `${row.id}: expected ${part.id} in ${part.ownerTile}`);
      // The new rebake will preserve the colliders while hiding L0 generic geometry.
      assert.equal(buildBuildings({ ...tile, buildings: buildings.map(building => ({
        ...building, flags: building.flags | BF.LANDMARK, landmark: row.id,
      })) }, { synthetic: false }).length, 0);
      triangles += buildBuildings({ ...tile, buildings }, { detail: 1, synthetic: false })
        .reduce((count, mesh) => count + mesh.indices.length / 3, 0);
      replacements++;
    }
    t.diagnostic(`${region.LANDMARKS.length}-entry region: ${replacements} v4 IDs, ${triangles} v4 generic triangles.`);
  }
});

test('Wave 7 anchors have a valid terrain tile in both national bakes', {
  skip: ['data/tiles-v3', 'data/tiles-v4'].every(existsSync) ? false : 'The national v3 and v4 tiles are required.',
}, async t => {
  const tiles = new Map();
  for (const dir of ['data/tiles-v3', 'data/tiles-v4']) {
    for (const row of [...lisboaSurvey, ...centroSurvey]) {
      const path = `${dir}/${row.anchorTile}.bin.gz`;
      if (!tiles.has(path)) tiles.set(path, decodeTile(gunzipSync(await readFile(path))));
      const tile = tiles.get(path);
      const [x, y] = project(0, row.lon, row.lat);
      const ground = sampleTerrain(tile.terrain, tile.size, x - tile.originX, y - tile.originY);
      assert.ok(Number.isFinite(ground));
      if (dir.endsWith('v4')) assert.ok(Math.abs(row.groundM - ground) < 0.02, row.id);
    }
  }
  t.diagnostic(`${tiles.size} unique tile files decoded.`);
});

for (const [region, , survey] of regions) for (const row of survey) {
  test(`${row.id} builds geographic geometry within each quality budget`, t => {
    const counts = [];
    for (let i = 0; i < qualities.length; i++) {
      const root = region.createLandmark(row.id, {
        THREE, settings: { quality: qualities[i] }, groundZ: row.groundM,
      });
      assert.equal(root.userData.landmark, row.id);
      assert.deepEqual(root.position.toArray(), [0, 0, 0]);
      let total = 0, meshes = 0, top = -Infinity;
      const materials = new Set();
      try {
        root.traverse(mesh => {
          if (!mesh.isMesh) return;
          meshes++;
          materials.add(mesh.material);
          const positions = mesh.geometry.attributes.position.array;
          assert.ok(mesh.material && positions.every(Number.isFinite));
          assert.equal((mesh.geometry.index?.count ?? positions.length / 3) % 3, 0);
          const count = mesh.isInstancedMesh ? mesh.count : 1;
          total += count * (mesh.geometry.index?.count ?? positions.length / 3) / 3;
          mesh.updateMatrix();
          for (let j = 0; j < count; j++) {
            const m = mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(j * 16, j * 16 + 16) : mesh.matrix.elements;
            assert.ok(m.every(Number.isFinite));
            for (let k = 0; k < positions.length; k += 3) {
              const h = positions[k] * m[1] + positions[k + 1] * m[5] + positions[k + 2] * m[9] + m[13];
              top = Math.max(top, h);
            }
          }
        });
        const relief = Math.max(0, ...partsById.get(row.id).flatMap(part => part.vertexGround));
        assert.ok(top >= row.heightM * 0.78 && top <= row.heightM + relief + 4, `top ${top} m`);
        assert.ok(total > 0 && total <= budgets[i], `${qualities[i]}: ${total} triangles`);
        assert.ok(materials.size <= 4 && meshes <= 60, `${meshes} meshes and ${materials.size} materials`);
        counts.push(total);
      } finally {
        region.disposeLandmark(root);
      }
    }
    assert.deepEqual(counts, counts.toSorted((a, b) => a - b));
    t.diagnostic(counts.join(' / ') + ' triangles (low to ultra, including instances)');
  });
}
