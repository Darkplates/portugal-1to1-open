import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { FACADE_DEPTH_BIAS } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { polygonMetrics } from '../../pipeline/bake/geometry.js';
import { createFeatureStore } from '../../pipeline/bake/inputs.js';
import { BF } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const featuresRoot = fileURLToPath(new URL('../../data/features-v4/', import.meta.url));
const tilesOverride = process.env.PT1TO1_TEST_BUILDING_TILES;
const tilesRoot = tilesOverride ? resolve(tilesOverride) : fileURLToPath(new URL('../../data/tiles-v8/', import.meta.url));
const zone = 0;
const fixtures = [
  { name: 'Barredo', lon: -8.6122, lat: 41.141, radius: 80, x: -79, y: 319, count: 118 },
  { name: 'Monsanto', lon: -7.115, lat: 40.0385, radius: 150, x: 169, y: 81, count: 16,
    landmark: 'aldeia-de-monsanto', replacements: 11 },
];

const byId = (a, b) => a - b;

function bakedCentroid(tile, { ring, holes }) {
  const rings = [ring, ...holes].map(points => Array.from({ length: points.length / 2 }, (_, i) =>
    [tile.originX + points[2 * i], tile.originY + points[2 * i + 1]]));
  return polygonMetrics(rings).centroid;
}

function* facadeVertices(meshes) {
  for (const mesh of meshes) {
    const seedGrade = mesh.attrs?.aSeedGrade?.array;
    if (!seedGrade) continue;
    const { positions } = mesh;
    for (const vertex of mesh.indices) {
      if (mesh.attrs.aSynthetic?.array[vertex]) continue;
      const i = vertex * 3;
      yield `${seedGrade[i]}:${positions[i]}:${positions[i + 1]}:${positions[i + 2]}`;
    }
  }
}

for (const fixture of fixtures) {
  test(`${fixture.name} features reach the L0 building batches or surveyed landmark parts`, async t => {
    try {
      await access(join(featuresRoot, 'stats.json'));
      if (!tilesOverride) await access(join(tilesRoot, 'manifest.json'));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      return t.skip('requires local features-v4 and tiles-v8');
    }

    const { lon, lat, radius, x, y, count, landmark, replacements = 0 } = fixture;
    const [e, n] = project(zone, lon, lat);
    const box = { minX: e - radius, maxX: e + radius, minY: n - radius, maxY: n + radius };
    const inside = ([east, north]) => Math.hypot(east - e, north - n) <= radius;
    const features = await createFeatureStore(featuresRoot).around(zone, ...l2CellOf(e, n), box, 0);
    const sourceIds = features.filter(feature => feature.t === 'b' && inside(feature.centroid))
      .map(feature => feature.id).sort(byId);
    assert.equal(sourceIds.length, count, 'feature snapshot count');

    const key = `${zone}/0/${x}/${y}`;
    const tile = decodeTile(gunzipSync(await readFile(join(tilesRoot, key + '.bin.gz'))));
    const selected = tile.buildings.filter(building => inside(bakedCentroid(tile, building)));
    assert.deepEqual(selected.map(building => building.id).sort(byId), sourceIds, 'baked building IDs');

    const { entries } = indexLandmarks(await loadLandmarkSources());
    const masked = selected.filter(building => building.flags & BF.LANDMARK);
    assert.equal(masked.length, replacements, 'replaced buildings');
    if (landmark) {
      assert.equal(entries.get(landmark)?.mode, 'replace');
      const parts = getLandmarkParts(landmark).filter(part => part.role !== 'rock');
      assert.ok(masked.every(building => building.landmark === landmark));
      assert.deepEqual(masked.map(building => building.id).sort(byId), parts.map(part => part.id).sort(byId));
    }

    const request = { zone, level: 0, x, y, key, quality: 'high', baseOnly: true, landmarkIds: [...entries.keys()] };
    const modules = { buildings: { buildBuildings }, styleRuralBuildings, plugins: [] };
    const payload = await buildTilePayload(request, tile, modules);
    const batchedVertices = new Set(facadeVertices(payload.meshes));
    const fallbackVertices = landmark ? new Set(facadeVertices((await buildTilePayload({
      ...request, landmarkIds: request.landmarkIds.filter(id => id !== landmark),
    }, tile, modules)).meshes)) : batchedVertices;
    for (const building of selected) {
      const flags = building.flags & ~BF.LANDMARK;
      const single = buildBuildings(styleRuralBuildings({ ...tile, buildings: [{ ...building, flags }] }),
        { detail: 1, synthetic: false });
      const vertices = [...facadeVertices(single)];
      assert.equal(vertices.some(vertex => batchedVertices.has(vertex)), flags === building.flags,
        `footprint ${building.id} matches the active landmark mask in the full L0 batch`);
      assert.ok(vertices.some(vertex => fallbackVertices.has(vertex)),
        `footprint ${building.id} has indexed facade geometry without a replacement`);
    }
    t.diagnostic(`${count} source and baked records, ${count - masked.length} batched facades, ${masked.length} landmark parts`);
  });
}

test('Boavista measured outlines yield at the walls they share with measured parts', async t => {
  const [x, y] = tileOf(0, ...project(zone, -8.6388, 41.1591));
  const path = join(tilesRoot, `${zone}/0/${x}/${y}.bin.gz`);
  const bytes = await readFile(path).catch(error => {
    if (error.code !== 'ENOENT') throw error;
    return null;
  });
  if (!bytes) return t.skip('requires the local Boavista tile from the national bake');
  const tile = decodeTile(gunzipSync(bytes));
  for (const [outlineId, partId, expectedBias] of [[830092050, 975674096, 8], [226058099, 975674068, 32]]) {
    const outline = tile.buildings.find(building => building.id === outlineId);
    const part = tile.buildings.find(building => building.id === partId);
    assert.ok(outline && part, 'expected Boavista outline and part in the baked tile');
    assert.equal(outline.flags & (BF.PART | BF.HEIGHT_ESTIMATED), 0);
    assert.equal(part.flags & (BF.PART | BF.HEIGHT_ESTIMATED), BF.PART);

    const [standalone] = buildBuildings({ ...tile, buildings: [outline] }, { detail: 1 });
    const outlineSeed = standalone.attrs.aSeedGrade.array[0];
    const biasedSeeds = [];
    for (const mesh of buildBuildings({ ...tile, buildings: [outline, part] }, { detail: 1 })) {
      if (!mesh.attrs?.aAppearance) continue;
      const { aAppearance, aSeedGrade } = mesh.attrs;
      for (let i = 0; i < aAppearance.array.length / 4; i++) {
        if (aAppearance.array[i * 4 + 3] >= FACADE_DEPTH_BIAS) biasedSeeds.push(aSeedGrade.array[i * 3]);
      }
    }
    assert.equal(biasedSeeds.length, expectedBias);
    assert.ok(biasedSeeds.every(seed => seed === outlineSeed), 'only the overlapping outline wall yields');
    t.diagnostic(`${outlineId} / ${partId}: ${biasedSeeds.length} outline vertices with depth priority applied`);
  }
});
