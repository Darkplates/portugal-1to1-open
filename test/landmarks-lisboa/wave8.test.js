import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { BF } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { disposeLandmark } from '../../client/landmarks/models.js';
import { planStrips } from '../../client/landmarks/lisboa/wave8-geometry.js';
import { signedArea } from '../../client/landmarks/lisboa/geometry.js';
import { collectWave8Survey, withinRing } from '../../client/landmarks/lisboa/wave8-survey.mjs';
import { WAVE8_SURVEY as lisboa } from '../../client/landmarks/lisboa/wave8-survey-data.js';
import { WAVE8_SURVEY as centro } from '../../client/landmarks/centro/wave8-survey-data.js';
import { WAVE8_SITES as lisboaSites } from '../../client/landmarks/lisboa/wave8-sites.js';
import { WAVE8_SITES as centroSites } from '../../client/landmarks/centro/wave8-sites.js';
import { indexLandmarkRegistries, matchLandmark } from '../../pipeline/bake/inputs.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const local = process.env.PT1TO1_TEST_THREE;
const THREE = local ? await import(pathToFileURL(local).href) : HEADLESS_THREE;
const qualities = ['low', 'medium', 'high', 'ultra'];
const budgets = [12_000, 20_000, 32_000, 44_000];
const regions = [lisboa, centro];
const surveyed = regions.flat();
const ids = new Set(surveyed.map(record => record.id));

function measure(model) {
  let triangles = 0, bottom = Infinity, top = -Infinity;
  model.traverse(mesh => {
    if (!mesh.isMesh) return;
    mesh.updateMatrix();
    const { array, count } = mesh.geometry.attributes.position;
    const instances = mesh.isInstancedMesh ? mesh.count : 1;
    triangles += (mesh.geometry.index?.count ?? count) * instances / 3;
    for (let i = 0; i < instances; i++) {
      const m = mesh.isInstancedMesh ? mesh.instanceMatrix.array.subarray(i * 16, (i + 1) * 16) : mesh.matrix.elements;
      for (let j = 0; j < array.length; j += 3) {
        const height = m[1] * array[j] + m[5] * array[j + 1] + m[9] * array[j + 2] + m[13];
        bottom = Math.min(bottom, height);
        top = Math.max(top, height);
      }
    }
  });
  return { triangles, bottom, top, height: top - bottom };
}

test('roof strips preserve open courts, disconnected shells and ridge breakpoints', () => {
  const square = [[0, 0], [0, 10], [10, 10], [10, 0]];
  const court = [[3, 3], [7, 3], [7, 7], [3, 7]];
  const annex = [[12, 4], [12, 6], [14, 6], [14, 4]];
  const strips = [...planStrips([square, court, annex], 5)];
  assert.equal(strips.reduce((area, strip) => area - signedArea(strip), 0), 88);
  assert.ok(strips.every(strip => strip[0][1] >= 5 || strip[1][1] <= 5));
  assert.ok(!strips.some(strip => withinRing([5, 5.2], strip)));
});

test('Wave 8 IDs are unique nationally and all exact replacements resolve to their models', async () => {
  const sources = await loadLandmarkSources();
  const registries = sources.map(source => source.LANDMARKS);
  const { entries } = indexLandmarks(sources);
  const bake = indexLandmarkRegistries(registries);
  const names = new Set();
  const buildingIds = new Set();
  assert.equal(ids.size, 30);
  for (const registry of registries) for (const item of registry) {
    if (!ids.has(item.id)) continue;
    assert.ok(!names.has(item.id), item.id);
    names.add(item.id);
    assert.ok(Object.isFrozen(item.osmIds), item.id);
    assert.equal(item.mode, 'replace', item.id);
    for (const id of item.osmIds) {
      assert.ok(!buildingIds.has(id), String(id));
      buildingIds.add(id);
      const owners = registries.flat().filter(record =>
        (record.zone ?? 0) === 0 && (record.buildingIds ?? record.osmIds ?? []).includes(id));
      assert.deepEqual(owners.map(record => record.id), [item.id]);
      assert.equal(matchLandmark(bake, 0, { id }), item.id);
    }
  }
  assert.deepEqual(names, ids);
  assert.equal(bake.lines.get('0/126223511'), 'castelo-de-torres-novas');
  for (const record of surveyed) {
    const [e, n] = project(0, record.lon, record.lat);
    assert.equal(record.anchorTile, '0/0/' + tileOf(0, e, n).join('/'), record.id);
    assert.ok(record.cells.includes('0/' + l2CellOf(e, n).join('/')), record.id);
    const control = record.parts[0];
    if (control.type === 'p') {
      assert.deepEqual(control.points, [[[0, 0]]], record.id);
      assert.ok(withinRing([0, 0], record.parts[1].points[0]), record.id);
    } else {
      assert.ok(control.points.reduce((inside, ring) => inside !== withinRing([0, 0], ring), false), record.id);
    }
    assert.equal(typeof entries.get(record.id).create, 'function', record.id);
  }
});

test('Wave 8 roof, façade and relief geometry meet the per-quality triangle and height budgets', async t => {
  const { entries } = indexLandmarks(await loadLandmarkSources());
  const independentHeights = {
    'farol-do-cabo-raso': 13, // Direção de Faróis, tower above its platform.
    'igreja-da-madalena-lisboa': 18, // OSM 96319771 height tag.
    'igreja-de-sao-nicolau-lisboa': 18, // OSM 97476164 height tag.
    'igreja-de-benfica': 15, // OSM 155012586 height tag.
    'torre-das-cabacas': 31.4, // Município de Santarém, stone and ironwork.
  };
  for (const collection of regions) {
    const peaks = [0, 0, 0, 0], totals = [0, 0, 0, 0];
    for (const row of collection) {
      const entry = entries.get(row.id);
      const reference = independentHeights[row.id] ?? row.heightM;
      const counts = [];
      let measuredHeight;
      for (const [i, quality] of qualities.entries()) {
        const ctx = { THREE, settings: { quality }, uniforms: { uNight: { value: 0 } } };
        const model = entry.create(row.id, ctx);
        const survey = measure(model);
        disposeLandmark(model);
        assert.ok(Math.abs(survey.height - reference) <= reference * 0.15, `${row.id} ${quality}: ${survey.height} m`);
        assert.ok(survey.triangles > 0 && survey.triangles <= budgets[i], `${row.id} ${quality}: ${survey.triangles} triangles`);
        const placed = entry.create(row.id, { ...ctx, groundZ: row.groundM });
        const world = measure(placed);
        disposeLandmark(placed);
        assert.equal(world.triangles, survey.triangles, row.id);
        assert.ok(Number.isFinite(world.height) && world.bottom > -30 && world.top < reference + 20, row.id);
        totals[i] += survey.triangles;
        peaks[i] = Math.max(peaks[i], survey.triangles);
        counts.push(survey.triangles);
        measuredHeight = survey.height;
      }
      t.diagnostic(`${row.id} | ${measuredHeight.toFixed(2)} m | ${counts.join(' / ')}`);
    }
    t.diagnostic(`Peak triangles ${peaks.join(' / ')}. Totals ${totals.join(' / ')}.`);
  }
});

test('Wave 8 rebuilds the exact survey from features-v4 and tiles-v6', {
  skip: !existsSync('data/features-v4/0') || !existsSync('data/tiles-v6/0/0'),
}, async () => {
  assert.deepEqual(await collectWave8Survey(lisboaSites), lisboa);
  assert.deepEqual(await collectWave8Survey(centroSites), centro);
});

for (const generation of ['tiles-v5', 'tiles-v6']) {
  test(`Wave 8 exact replacement IDs resolve in ${generation} at their existing owner tiles`, {
    skip: !existsSync(`data/${generation}/0/0`),
  }, async t => {
    const tiles = new Map();
    let replacedCount = 0, baselineTriangles = 0;
    for (const entry of surveyed) for (const part of entry.parts) {
      if (part.type !== 'b') continue;
      if (!tiles.has(part.ownerTile)) {
        const tilePath = `data/${generation}/${part.ownerTile}.bin.gz`;
        tiles.set(part.ownerTile, decodeTile(gunzipSync(await readFile(tilePath))));
      }
      const tile = tiles.get(part.ownerTile);
      const buildings = tile.buildings.filter(building => building.id === part.id);
      assert.ok(buildings.length > 0, `${entry.id}: ${part.id} in ${part.ownerTile}`);
      assert.ok(buildings.every(building => !(building.flags & BF.LANDMARK)), `Unrelated landmark ${entry.id}/${part.id}`);
      baselineTriangles += buildBuildings({ ...tile, buildings }, { detail: 1, synthetic: false })
        .reduce((count, mesh) => count + mesh.indices.length / 3, 0);
      assert.deepEqual(buildBuildings({ ...tile, buildings: buildings.map(building => ({
        ...building, flags: building.flags | BF.LANDMARK, landmark: entry.id,
      })) }, { detail: 1, synthetic: false }), []);
      replacedCount++;
    }
    t.diagnostic(`${replacedCount} signed IDs in ${tiles.size} L0 tiles, ${baselineTriangles} generic detail-1 triangles.`);
  });
}
