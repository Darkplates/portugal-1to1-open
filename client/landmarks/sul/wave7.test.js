import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import { indexLandmarks, loadLandmarkSources } from '../../engine/landmarks.js';
import { indexLandmarkRegistries, matchLandmark } from '../../../pipeline/bake/inputs.js';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { HEADLESS_THREE } from '../../../test/landmarks/headless-three.js';
import * as south from './index.js';
import * as islands from '../ilhas/index.js';
import * as southSurvey from './wave7-survey.js';
import * as islandSurvey from '../ilhas/wave7-survey.js';
import { sites as southSites } from './wave7-sites.mjs';
import { sites as islandSites } from '../ilhas/wave7-sites.mjs';
import { featuresRoot, generate, resolveParts, surveySource, tileReader } from './wave7-survey.mjs';

class Color extends HEADLESS_THREE.Color {
  constructor(value) { super(); this.setHex(value); }
  setHex(value) { this.value = value; return this; }
}
class StandardMaterial extends HEADLESS_THREE.MeshStandardMaterial {
  constructor(options) {
    super(options);
    this.isMeshStandardMaterial = true;
    this.color = new Color(options.color);
    this.emissive = new Color(0);
  }
}
class Shape extends HEADLESS_THREE.Shape {
  constructor(points) { super(points); this.holes = []; }
}
const path = process.env.PT1TO1_TEST_THREE;
const THREE = path ? await import(pathToFileURL(path).href) : {
  ...HEADLESS_THREE, Color, MeshStandardMaterial: StandardMaterial, Shape, Path: HEADLESS_THREE.Shape, DoubleSide: 2,
};
const presets = ['low', 'medium', 'high', 'ultra'];
const budgets = [4000, 5000, 9000, 10000];
const regions = [
  ['sul', south, southSurvey, southSites],
  ['ilhas', islands, islandSurvey, islandSites],
];

test('Wave 7 entries are unique across the streamed and baked registries', async () => {
  const sources = (await loadLandmarkSources()).filter(Boolean);
  const expected = [...southSurvey.entries, ...islandSurvey.entries];
  const records = sources.flatMap(source => source.LANDMARKS);
  const placed = indexLandmarks(sources).entries;
  for (const [region, module, { entries, layouts }] of regions) {
    assert.equal(entries.length, 12, region);
    for (const entry of entries) {
      const { id, zone, lat, lon, rotationDeg, heightM, groundM, osmIds, lineIds, sourceRefs, rebakeCells } = entry;
      assert.match(id, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      assert.equal(records.filter(row => row.id === id).length, 1, id);
      assert.ok(module.LANDMARKS.some(row => row.id === id), id);
      assert.equal(placed.get(id)?.create, module.createLandmark, id);
      assert.equal(zoneForLonLat(lon, lat), zone, id);
      const expectedBounds = zone === 0 ? [36.97, 39.43, -9, -7.05] : zone === 1 ?
        [32.6, 33.11, -17.27, -16.26] : zone === 3 ? [38.25, 39, -28.9, -27] : [37.68, 37.93, -25.9, -25.13];
      assert.ok(lat >= expectedBounds[0] && lat <= expectedBounds[1] &&
        lon >= expectedBounds[2] && lon <= expectedBounds[3], id);
      assert.ok(Number.isFinite(rotationDeg) && Math.abs(rotationDeg) <= 180, id);
      assert.ok(Number.isFinite(heightM) && heightM > 0 && Number.isFinite(groundM), id);
      assert.ok(entry.radius > 0 && entry.match.names.includes(entry.name), id);
      assert.ok(['ground', 'sea'].includes(entry.heightRef), id);
      assert.equal(entry.mode, osmIds.length ? 'replace' : 'structure', id);
      assert.deepEqual(sourceRefs, Object.values(layouts[id].parts).map(part => part.osm), id);
      assert.deepEqual(osmIds, sourceRefs.filter(([type]) => type === 'b').map(([, osmId]) => osmId), id);
      assert.equal(rebakeCells.length > 0, osmIds.length + lineIds.length > 0, id);
      for (const osmId of osmIds) {
        assert.ok(Number.isSafeInteger(osmId) && osmId !== 0, id);
        const previous = records.filter(record => record.id !== id && record.osmIds?.includes(osmId));
        assert.deepEqual(previous.map(record => record.id), [], `${id} shares ${osmId}`);
      }
    }
  }
  const baked = indexLandmarkRegistries(sources.map(source => source.LANDMARKS));
  for (const { id, osmIds, lineIds, zone, lat, lon } of expected) {
    const centroid = project(zone, lon, lat);
    for (const osmId of osmIds) {
      assert.equal(matchLandmark(baked, zone, { id: osmId, centroid, tags: {} }), id);
    }
    for (const lineId of lineIds) assert.equal(baked.lines.get(`${zone}/${lineId}`), id);
  }
});

for (const [region, module, { entries, layouts }, catalogue] of regions) {
  test(`${region} survey references and geometry agree with features-v3 and terrain-v3`, async t => {
    try {
      await access(featuresRoot);
      await access(new URL('../../../data/terrain-v3/', import.meta.url));
      await access(new URL('../../../data/tiles-v4/', import.meta.url));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      t.skip('National features-v3, terrain-v3 or tiles-v4 are unavailable');
      return;
    }
    const readTile = tileReader();
    let count = 0, maxError = 0;
    for (const [index, site] of catalogue.entries()) {
      const entry = entries[index];
      const root = project(entry.zone, entry.lon, entry.lat);
      assert.ok(readTile(entry.zone, ...tileOf(0, ...root)), `No v4 anchor tile for ${entry.id}`);
      const theta = entry.rotationDeg * Math.PI / 180;
      const c = Math.cos(theta), s = Math.sin(theta);
      const selected = await resolveParts(site);
      for (const [role, feature] of selected) {
        const observed = layouts[entry.id].parts[role];
        assert.deepEqual(observed.osm, [feature.t, feature.id]);
        assert.ok(Number.isFinite(observed.terrainV3M));
        const original = feature.rings ?? [feature.pts ?? [[feature.x, feature.y]]];
        assert.equal(observed.rings.length, original.length);
        for (const [ringIndex, ring] of observed.rings.entries()) {
          assert.equal(ring.length, original[ringIndex].length);
          for (const [pointIndex, [x, z, y]] of ring.entries()) {
            const [e, n] = original[ringIndex][pointIndex];
            assert.ok(Number.isFinite(y));
            const error = Math.hypot(root[0] + x * c - z * s - e, root[1] - x * s - z * c - n);
            assert.ok(error < 0.009, `${entry.id}/${role}: ${error} m`);
            count++;
            maxError = Math.max(maxError, error);
          }
        }
      }
    }
    const regenerated = surveySource(await generate(catalogue));
    const stored = await readFile(new URL(`../${region}/wave7-survey.js`, import.meta.url), 'utf8');
    assert.equal(regenerated.replaceAll('\r\n', '\n'), stored.replaceAll('\r\n', '\n'));
    t.diagnostic(`${count} coordinates, max error ${maxError.toFixed(5)} m, ${Buffer.byteLength(regenerated)} bytes`);
  });

  for (const entry of entries) {
    test(`${region}/${entry.id} has finite geometry within all four LOD budgets`, t => {
      const counts = [];
      for (const [i, quality] of presets.entries()) {
        const uNight = { value: 0 };
        const root = module.createLandmark(entry.id,
          { THREE, settings: { quality, landmarkPreview: true }, uniforms: { uNight } });
        const materials = new Set();
        let triangles = 0;
        try {
          assert.equal(root.userData.landmark, entry.id);
          assert.equal(root.rotation.y, 0);
          root.traverse(mesh => {
            if (!mesh.isMesh) return;
            const { attributes, index } = mesh.geometry;
            for (const attribute of Object.values(attributes)) assert.ok(attribute.array.every(Number.isFinite));
            mesh.updateMatrix();
            assert.ok(mesh.matrix.elements.every(Number.isFinite));
            if (mesh.isInstancedMesh) assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
            triangles += (index?.count ?? attributes.position.count) / 3 *
              (mesh.isInstancedMesh ? mesh.count : 1);
            materials.add(mesh.material);
          });
          assert.ok(triangles > 0 && triangles <= budgets[i], `${quality}: ${triangles} triangles`);
          assert.ok(materials.size > 0 && materials.size <= 7);
          for (const material of materials) {
            const shader = { uniforms: {}, fragmentShader: '#include <emissivemap_fragment>' };
            material.onBeforeCompile(shader);
            assert.equal(shader.uniforms.uLandmarkNight, uNight);
          }
        } finally {
          module.disposeLandmark(root);
        }
        counts.push(triangles);
      }
      t.diagnostic(counts.join(' / ') + ' triangles');
    });
  }
}
