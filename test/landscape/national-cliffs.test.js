import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch, cliffProfileAt, hasCliffSurvey } from '../../client/landscape/cliffs.js';
import { beddedCliffRock, cliffAppearance, CLIFF_ROCK, coastalLithology, hasVolcanicTerrainFinish } from '../../client/landscape/cliff-lithology.js';
import { addCoastalFormation, coastalShards, decodeCoastalShard } from '../../client/landscape/coastal-survey.js';
import { CLIFF_CONTROLS, readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const { CALCARENITE, LIMESTONE, MARL, BASALT, GRANITE, SCHIST } = CLIFF_ROCK;
const sites = [
  ['Piedade', 37.0808, -8.6687, CALCARENITE],
  ['Benagil', 37.0872, -8.4237, CALCARENITE],
  ['Marinha', 37.0893, -8.4135, CALCARENITE],
  ['Carvoeiro', 37.0955, -8.4714, CALCARENITE],
  ['Sagres', 37.0010, -8.9500, LIMESTONE],
  ['Cabo Espichel', 38.4170, -9.2150, LIMESTONE],
  ['Peniche', 39.3610, -9.4050, LIMESTONE],
  ['Nazaré', 39.6060, -9.0840, MARL],
  ['Cabo Girão', 32.6550, -17.0050, BASALT],
  ['Ponta da Ferraria', 37.8550, -25.8550, BASALT],
];

function siteSurvey(lat, lon) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const shards = coastalShards({ zone, level: 0, originX: e - 400, originY: n - 400, size: 800 });
  const profiles = shards.flatMap(shard => shard.profiles).filter(({ x, y }) => Math.hypot(x - e, y - n) < 400);
  return { zone, e, n, profiles };
}

function surveyFiles(zone) {
  const dir = new URL(`../../client/regional/coastal-survey/${zone}/`, import.meta.url);
  return readdirSync(dir).map(name => readFileSync(new URL(name, dir)));
}

test('packed coast survey includes the five zone projections and the requested geology controls', () => {
  let bytes = readFileSync(new URL('../../client/regional/coastal-survey/index.json', import.meta.url)).length;
  for (let zone = 0; zone < 5; zone++) {
    const files = surveyFiles(zone);
    for (const file of files) {
      assert.ok(file.length <= 256_000);
      bytes += file.length;
    }
    const profiles = files.flatMap(file => decodeCoastalShard(JSON.parse(file)).profiles);
    assert.ok(profiles.length > 1000, String(zone));
    for (const { a, b, toeA, toeB, span, rock } of profiles) {
      assert.ok(span > 0 && span <= 39 && a - toeA > 4 && b - toeB > 4);
      assert.ok(Object.values(CLIFF_ROCK).includes(rock));
    }
  }
  assert.ok(bytes < 1_300_000);
  for (const [site, lat, lon, rock] of sites) {
    const { profiles } = siteSurvey(lat, lon);
    assert.ok(profiles.filter(profile => profile.rock === rock).length >= 5, site);
  }
  for (const rock of [GRANITE, SCHIST, BASALT]) assert.equal(beddedCliffRock(rock), false);
  for (const rock of [CALCARENITE, LIMESTONE, MARL]) assert.equal(beddedCliffRock(rock), true);
});

test('v8 coast fixtures submit all steep cliff-corridor triangles with their rock attributes', t => {
  for (const [site, lat, lon, expected] of sites) {
    const { zone, e, n } = siteSurvey(lat, lon);
    const [x0, y0] = tileOf(0, e, n);
    let before = 0, after = 0, draws = 0, cut = 0, expectedTriangles = 0, maxAdded = 0, available = 0;
    for (let y = y0 - 1; y <= y0 + 1; y++) for (let x = x0 - 1; x <= x0 + 1; x++) {
      let tile;
      try {
        const path = new URL(`../../data/tiles-v8/${zone}/0/${x}/${y}.bin.gz`, import.meta.url);
        tile = decodeTile(gunzipSync(readFileSync(path)));
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        continue;
      }
      available++;
      if (!hasCliffSurvey(tile)) continue;
      const [source] = buildTerrain(tile).meshes;
      const { ground, faces } = buildCliffPatch(source, tile);
      const drawBudget = new Set(faces.map(face => face.rock));
      assert.equal(drawBudget.size, faces.length, site);
      const { positions, indices } = ground;
      for (let i = 0; i < indices.length; i += 3) {
        const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3];
        const dx = positions[b] - positions[a], dy = positions[b + 1] - positions[a + 1],
          dz = positions[b + 2] - positions[a + 2];
        const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1],
          vz = positions[c + 2] - positions[a + 2];
        const run = Math.abs(dx * vz - dz * vx);
        if (run <= 0.00001 || Math.hypot(dy * vz - dz * vy, dx * vy - dy * vx) <= run * 0.7001 ||
          Math.max(positions[a + 1], positions[b + 1], positions[c + 1]) <= 0.62) continue;
        const profile = cliffProfileAt(tile.originX + (positions[a] + positions[b] + positions[c]) / 3,
          tile.originY - (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3, zone);
        assert.ok(hasVolcanicTerrainFinish(tile) || !profile?.weight || Math.abs(profile.distance) > 18,
          `${site}: unshaded steep triangle`);
      }
      let triangles = indices.length / 3;
      for (const { rock, positions, colors, uv, cutTriangles } of faces) {
        assert.ok(positions.length % 9 === 0 && positions.every(Number.isFinite));
        assert.ok(colors.length === positions.length && uv.length * 3 === positions.length * 2);
        const [u, v, r] = positions;
        const referenceUv = [], referenceColors = [];
        cliffAppearance(rock, tile.originX + u, v, r - tile.originY, referenceUv, referenceColors);
        assert.deepEqual(Array.from(uv.subarray(0, 2)), referenceUv.map(Math.fround));
        assert.ok(referenceColors.every((value, i) => Math.abs(value - colors[i]) < 0.002));
        triangles += positions.length / 9;
        cut += cutTriangles;
        if (rock === expected) expectedTriangles += positions.length / 9;
      }
      const baseline = source.indices.length / 3;
      maxAdded = Math.max(maxAdded, triangles - baseline);
      before += baseline;
      after += triangles;
      draws += faces.length;
    }
    if (!available) return t.skip(`The v8 ${site} control tiles are unavailable`);
    assert.ok(expectedTriangles > 48 && cut > 24, site);
    assert.ok(maxAdded < 3200, `${site}: +${maxAdded} triangles in a single tile`);
    t.diagnostic(`${site}: ${before} → ${after} triangles, +${draws} cliff draws, max +${maxAdded} triangles/tile`);
  }
});

test('OSM stacks and arches generate one material each with an opening below the arch crown', () => {
  const features = Array.from({ length: 5 }, (_, zone) => surveyFiles(zone).flatMap(file =>
    decodeCoastalShard(JSON.parse(file)).formations)).flat();
  assert.ok(features.some(feature => feature.arch) && features.some(feature => !feature.arch));
  for (const feature of features) {
    const { e, n, height, angle, arch } = feature;
    const tile = { originX: Math.floor(e / 512) * 512, originY: Math.floor(n / 512) * 512 };
    const batch = { positions: [], uv: [], colors: [] };
    addCoastalFormation(feature, tile, 'high', batch);
    assert.ok(batch.positions.length > 0 && batch.positions.every(Number.isFinite));
    assert.equal(batch.positions.length, batch.colors.length);
    assert.equal(batch.positions.length * 2, batch.uv.length * 3);
    if (!arch) continue;
    for (let i = 0; i < batch.positions.length; i += 9) {
      const along = [], h = [];
      for (let p = i; p < i + 9; p += 3) {
        const x = batch.positions[p] + tile.originX - e, y = tile.originY - batch.positions[p + 2] - n;
        along.push(x * Math.cos(angle) + y * Math.sin(angle));
        h.push(batch.positions[p + 1]);
      }
      if (Math.min(...along) <= 0 && Math.max(...along) >= 0) assert.ok(Math.min(...h) > height * 0.5);
    }
  }
});

test('all four island zones use basalt and Espichel uses limestone at both cliff LODs', t => {
  for (const zone of [ZONE.MADEIRA, ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E]) {
    assert.equal(coastalLithology(zone, -9.215, 38.417), BASALT);
  }
  assert.equal(coastalLithology(ZONE.MAINLAND, -9.215, 38.417), LIMESTONE);
  for (const [site, lat, lon] of CLIFF_CONTROLS) for (const level of [0, 1]) {
    const tiles = readCliffTiles(8, lat, lon, level);
    if (!tiles.length) return t.skip(`The v8 ${site} L${level} control tiles are unavailable`);
    const expected = site === 'Cabo Espichel' ? LIMESTONE : BASALT;
    let triangles = 0, batches = 0;
    for (const tile of tiles) {
      const source = buildTerrain(tile).meshes[0];
      // The base payload carries the detailed landcover at L0 only.
      const patch = buildCliffPatch(source, level ? { ...tile, landcover: undefined } : tile);
      if (level === 1 && expected === BASALT) {
        assert.equal(patch, undefined);
        assert.ok(hasVolcanicTerrainFinish(tile));
      }
      if (!patch) continue;
      const counts = patch.faces.map(face => {
        assert.equal(face.rock, expected);
        assert.ok(face.normals.every(Number.isFinite));
        return face.positions.length / 9;
      });
      const count = counts.reduce((total, size) => total + size, 0);
      const delta = patch.ground.indices.length / 3 + count - source.indices.length / 3;
      assert.ok(delta >= 0 && delta < 3200 && counts.length <= 1);
      if (level === 1) {
        assert.equal(patch.rasterOnly, true);
        assert.equal(delta, 0);
        assert.equal(patch.ground.positions, source.positions);
      }
      triangles += count;
      batches += counts.length;
    }
    if (level === 1 && expected === BASALT) {
      t.diagnostic(`${site} L1: volcanic finish in the existing terrain draw`);
    } else if (site === 'Cabo Girão') {
      assert.ok(triangles > 0 && triangles < 2000, `${site} low shore strips: ${triangles}`);
      t.diagnostic(`${site} L0: ${triangles} low shore triangles, natural high escarpment`);
    } else {
      assert.ok(triangles > 2000, `${site} L${level}: ${triangles}`);
      t.diagnostic(`${site} L${level}: ${triangles} rock triangles in ${batches} batches`);
    }
  }
});

test('Cabo Girão main escarpment keeps a continuous DEM face at L0 and L1', t => {
  const [e, n] = project(ZONE.MADEIRA, -17.005, 32.655);
  const inside = (x, y, h) => Math.abs(x - e) <= 220 && Math.abs(y - n) <= 200 && h >= 30 && h <= 510;
  for (const level of [0, 1]) {
    const tiles = readCliffTiles(8, 32.655, -17.005, level);
    if (!tiles.length) return t.skip('The v8 Cabo Girão control tiles are unavailable');
    let retained = 0, basalt = 0;
    for (const tile of tiles) {
      assert.ok(hasVolcanicTerrainFinish(tile));
      const source = buildTerrain(tile).meshes[0];
      const patch = buildCliffPatch(source, level ? { ...tile, landcover: undefined } : tile);
      const ground = patch?.ground ?? source;
      const count = (positions, a, b, c) => {
        const x = tile.originX + (positions[a] + positions[b] + positions[c]) / 3;
        const y = tile.originY - (positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
        const h = (positions[a + 1] + positions[b + 1] + positions[c + 1]) / 3;
        if (!inside(x, y, h)) return 0;
        const u = [positions[b] - positions[a], positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
        const v = [positions[c] - positions[a], positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
        const area = Math.abs(u[0] * v[2] - u[2] * v[0]);
        const vertical = Math.hypot(u[1] * v[2] - u[2] * v[1], u[0] * v[1] - u[1] * v[0]);
        return Number(area > 0.00001 && vertical > 0.701 * area);
      };
      for (let i = 0; i < ground.indices.length; i += 3) {
        retained += count(ground.positions, ground.indices[i] * 3, ground.indices[i + 1] * 3, ground.indices[i + 2] * 3);
      }
      for (const face of patch?.faces ?? []) if (face.rock === BASALT) {
        for (let i = 0; i < face.positions.length; i += 9) basalt += count(face.positions, i, i + 3, i + 6);
      }
    }
    assert.ok(retained > 150);
    assert.equal(basalt, 0);
    t.diagnostic(`L${level}: ${retained} steep terrain triangles with the basalt finish and ${basalt} separate cut triangles`);
  }
});
