import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { headlandSurface, submergeHeadlandSand } from '../../client/landscape/headlands.js';
import { classifySagresFoam, intersectsSagresRock, sagresRockAt } from '../../client/landscape/sagres-shore.js';
import { build as buildOcean } from '../../client/ocean/build.js';
import { MARINE_FLOOR_Z } from '../../client/ocean/marine-floor.js';
import { visualTide } from '../../client/ocean/waves.js';
import { LC, ZONE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { project, tileOf } from '../../shared/geo.js';
import { cutFootAt, hitHeadland, loadHeadland, renderMeshes, sampleNormal, shoreNormals } from './headland-audit.mjs';

const noTiles = !existsSync(new URL('../../data/tiles-v10/manifest.json', import.meta.url)) && 'v10 tiles are unavailable';
const hasHeadland = entry => headlandSurface(entry.tile, entry.shards) !== undefined;
const sameCoast = 251.75;

function fixture(y, rock = CLIFF_ROCK.GRANITE) {
  const tile = emptyTile(ZONE.MAINLAND, 0, 0, y);
  tile.coastlines = [[sameCoast, 1400 - tile.originY, sameCoast, -1000 - tile.originY]];
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const distance = i * 4 - sameCoast;
    heights[j * n + i] = Math.max(-1, Math.min(42, 0.57 * distance));
    if (i < n - 1 && j < n - 1) tile.landcover.cls[j * (n - 1) + i] = distance > 0 ? LC.ROCK : LC.SEA;
  }
  const profiles = Array.from({ length: 76 }, (_, i) => ({
    id: 'coastal', rock, x: sameCoast + 64, y: 608 - 16 * i, ux: 0, uy: -1,
    a: 42, b: 42, toeA: 29, toeB: 29, span: 16, shelf: true,
  }));
  return { tile, shards: [{ profiles, sand: [], formations: [] }] };
}

test('a 29.7-degree DEM ramp joins a sea-level toe across an L0 seam at every quality', () => {
  function boundary(data, at) {
    const result = new Set();
    for (const { positions, cutTriangles } of data.faces) for (let i = 0; i < cutTriangles * 9; i += 3) {
      if (Math.abs(positions[i + 2] - at) > 1e-4) continue;
      result.add(`${positions[i]}/${positions[i + 1]}`);
    }
    return [...result].sort();
  }
  const [south, north] = [-1, 0].map(y => {
    const { tile, shards } = fixture(y);
    const mesh = buildTerrain(tile).meshes[0];
    return ['low', 'medium', 'high', 'ultra'].map(quality => {
      const patch = buildCliffPatch(mesh, tile, quality, undefined, shards);
      assert.equal(patch.faces[0].rock, CLIFF_ROCK.GRANITE);
      assert.ok(patch.faces[0].cutTriangles > 100);
      const feet = new Map();
      for (let i = 0; i < patch.faces[0].cutTriangles * 9; i += 3) {
        const [x, h, z] = patch.faces[0].positions.subarray(i, i + 3);
        assert.ok(Math.abs(x - sameCoast) < 3, 'the elevated surveyed shelf is integrated into the slope');
        if (Math.abs(x - sameCoast) < 0.0001) feet.set(z, Math.min(feet.get(z) ?? Infinity, h));
      }
      const base = [...feet.keys()].filter(z => feet.get(z) <= 3).sort((a, b) => a - b);
      assert.equal(base[0], -512);
      assert.equal(base.at(-1), 0);
      assert.ok(base.every((z, i) => i === 0 || z - base[i - 1] <= 4.001));
      return boundary(patch, y < 0 ? -512 : 0);
    });
  });
  assert.ok(south[0].length > 3);
  for (const vertices of [...south, ...north]) assert.deepEqual(vertices, south[0]);
});

test('the reconstructed escarpment and submerged overlay respect mapped dry sand and omit other lithologies', () => {
  const { tile, shards } = fixture(0, CLIFF_ROCK.SCHIST);
  const coast = headlandSurface(tile, shards);
  const dry = new Float32Array([sameCoast + 15, 1, -8]);
  const wet = new Float32Array([sameCoast - 15, 1, -8]);
  assert.equal(submergeHeadlandSand(dry, tile, coast), undefined);
  const submerged = submergeHeadlandSand(wet, tile, coast);
  assert.ok(submerged[1] < -1);
  assert.equal(wet[1], 1);
  tile.landcover.cls[2 * 128 + Math.floor(dry[0] / 4)] = LC.SAND;
  assert.equal(coast.sample(dry[0], 8), undefined);
  assert.equal(headlandSurface(tile, fixture(0, CLIFF_ROCK.CALCARENITE).shards), undefined);
  assert.equal(headlandSurface({ ...tile, level: 1 }, shards), undefined);
});

test('on 20 v10 Sagres shore normals the offshore sand disappears and limestone reaches the water', { skip: noTiles }, async t => {
  const input = await loadHeadland('sagres', 1);
  assert.ok(input.tiles.size, 'Sagres tile window');
  const before = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry, false)]));
  const after = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry)]));
  const normals = shoreNormals(input, -8.9476, 37.00432, 37.00618);
  assert.equal(normals.length, 20);
  let sandBefore = 0, sandAfter = 0, samples = 0;
  for (const normal of normals) {
    for (const distance of [-40, -20, -6]) {
      sandBefore += Number(sampleNormal(input, before, normal, distance).key === 'gnd.sand');
      sandAfter += Number(sampleNormal(input, after, normal, distance).key === 'gnd.sand');
      samples++;
    }
    assert.ok(cutFootAt(input, after, normal) <= 3);
    assert.equal(sampleNormal(input, after, normal, 6).key, `cliff.${CLIFF_ROCK.LIMESTONE}`);
  }
  assert.ok(sandBefore / samples > 0.8);
  assert.ok(sandAfter / samples < 0.05);
  t.diagnostic(`Above-water sand at offshore probes: ${sandBefore}/${samples} → ${sandAfter}/${samples}`);
});

const sagresCropBands = [[600, 800, 400, 540], [690, 830, 550, 710], [940, 1030, 655, 715], [640, 760, 620, 720]];
const sagresTide = visualTide(new Date('2026-06-21T19:03:00Z'));
function sagresCropPixels(step) {
  const points = [];
  for (const [left, right, top, bottom] of sagresCropBands) {
    for (let y = top + 10; y < bottom; y += step) for (let x = left + 10; x < right; x += step) points.push([x, y]);
  }
  return points;
}

test('Sagres capture at low tide has no sand slivers or shallow platform beneath the flagged pixels', { skip: noTiles }, async t => {
  const input = await loadHeadland('sagres', 1);
  const meshes = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry)]));
  const hits = hitHeadland(input, sagresCropPixels(26), true, sagresTide, ({ tile }) => meshes.get(`${tile.x}/${tile.y}`));
  let marine = 0, limestone = 0;
  for (const { key, east, north } of hits) {
    assert.ok(key !== 'gnd.sand' && key !== 'gnd.platform', key);
    if (key === `cliff.${CLIFF_ROCK.LIMESTONE}`) limestone++;
    if (key !== 'sea') continue;
    const bottom = sampleNormal(input, meshes, { x: east, y: north, nx: 0, ny: 0 }, 0, -Infinity);
    assert.ok(bottom.height <= MARINE_FLOOR_Z, `${east}, ${north}: ${bottom.key} at ${bottom.height}`);
    marine++;
  }
  assert.ok(marine >= 50 && limestone >= 25);
  const [x, y] = project(ZONE.MAINLAND, -8.94812, 37.00720);
  const tonel = sampleNormal(input, meshes, { x, y, nx: 0, ny: 0 }, 0);
  assert.equal(tonel.key, 'gnd.sand', 'the dry Tonel beach near its northern access retains sand');
  assert.ok(tonel.height > 0 && tonel.height < 2);
  t.diagnostic(`${hits.length} rays at ${sagresTide.toFixed(3)} m ASL, ${marine} seafloor probes and ${limestone} limestone hits`);
});

test('Sagres feeds rock-impact foam to the existing atlas while preserving neighbouring sandy cells', { skip: noTiles }, async t => {
  const { tiles } = await loadHeadland('sagres', 2);
  let cleared = 0, beach = 0;
  for (const { tile } of tiles.values()) {
    if (!intersectsSagresRock(tile)) continue;
    const ocean = buildOcean(tile).data;
    if (!ocean.cells || !ocean.shore) continue;
    const before = ocean.cells.slice(), step = tile.size / ocean.n;
    classifySagresFoam({ ...tile, plugins: { ocean } });
    for (let j = 0; j < ocean.n; j++) for (let i = 0; i < ocean.n; i++) {
      const offset = (j * ocean.n + i) * 4;
      const rock = sagresRockAt(tile.originX + (i + 0.5) * step, tile.originY + (j + 0.5) * step);
      if (rock && (before[offset] === 255 || before[offset] === 0)) {
        assert.equal(ocean.cells[offset + 3], 0);
        assert.ok(ocean.cells[offset + 2] >= 172);
        cleared += Number(before[offset + 3] !== 0);
      } else {
        assert.deepEqual(ocean.cells.subarray(offset, offset + 4), before.subarray(offset, offset + 4));
        beach += Number(before[offset + 3] !== 0);
      }
    }
  }
  assert.ok(cleared > 100 && beach > 100);
  t.diagnostic(`${cleared} sandy texels reclassified over rock, ${beach} retained outside the sector`);
});

test('defect 176 checks the reported coordinates and nearby dry sand before and after the Sagres repair', { skip: noTiles }, async t => {
  for (const [name, coordinates, control, expected, cover, surface] of [
    ['Praia da Rocha', [37.1181, -8.5373], [37.1175, -8.5373], [8, 8.2], LC.SCRUB, 'gnd.terrain'],
    // At this marine cell Ground omits the raised sand platform. The
    // mapped beach area remains as a drape 35 mm above the near-datum DEM.
    ['Açoteias', [37.0860, -8.1683], [37.08625707, -8.16844221], [0.020, 0.025], LC.SEA, 'gnd.sand'],
  ]) {
    const [lat, lon] = coordinates;
    const input = await loadHeadland({ lat, lon }, 1);
    assert.ok(input.tiles.size, name);
    const before = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry, false)]));
    const after = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry)]));
    function inspect([lat, lon]) {
      const [x, y] = project(ZONE.MAINLAND, lon, lat);
      const entry = input.tiles.get(tileOf(0, x, y).join('/'));
      const { originX, originY, landcover } = entry.tile;
      const cover = landcover.cls[Math.floor((y - originY) / 4) * landcover.n + Math.floor((x - originX) / 4)];
      const point = { x, y, nx: 0, ny: 0 };
      return { cover, before: sampleNormal(input, before, point, 0), after: sampleNormal(input, after, point, 0) };
    }
    const reported = inspect(coordinates);
    assert.equal(reported.cover, cover, name);
    assert.deepEqual(reported.before, reported.after);
    assert.equal(reported.after.key, surface, name);
    assert.ok(reported.after.height >= expected[0] && reported.after.height <= expected[1], name);
    const beach = inspect(control);
    assert.equal(beach.cover, LC.SAND, name);
    assert.equal(beach.after.key, 'gnd.sand', name);
    assert.ok(beach.after.height > 0 && beach.after.height < 4, name);
    assert.deepEqual(beach.before, beach.after);
    t.diagnostic(`${name} reported point: ${reported.before.height.toFixed(2)} → ${reported.after.height.toFixed(2)} m ASL (${reported.after.key}); mapped beach at ${control.join(', ')}: ${beach.after.height.toFixed(2)} m ASL`);
  }
});

test('the v10 Roca and Espichel cliff toes are continuous at the mapped shore', { skip: noTiles }, async t => {
  for (const [site, lon, south, north, rock, pixels] of [
    ['cabo-da-roca', -9.4998, 38.7809, 38.7824, CLIFF_ROCK.GRANITE, [[715, 420], [768, 470], [840, 460]]],
    ['espichel', -9.2211, 38.41446, 38.4151, CLIFF_ROCK.LIMESTONE, [[650, 575], [720, 665], [645, 655]]],
  ]) {
    const input = await loadHeadland(site, 1);
    const normals = shoreNormals(input, lon, south, north);
    assert.equal(normals.length, 20);
    const after = new Map([...input.tiles].map(([key, entry]) => [key, renderMeshes(entry)]));
    const bottoms = normals.map(normal => cutFootAt(input, after, normal));
    assert.ok(bottoms.every(h => h <= 3), `${site}: ${bottoms}`);
    const spread = Math.max(...bottoms) - Math.min(...bottoms);
    assert.ok(spread < 0.5, `${site}: base elevation range ${spread} m`);
    const before = hitHeadland(input, pixels, false), candidate = hitHeadland(input, pixels);
    assert.ok(before.every(hit => hit.key === 'gnd.terrain'), site);
    assert.ok(candidate.every(hit => hit.key === `cliff.${rock}`), site);
    t.diagnostic(`${site}: 20/20 cut contacts, toe range ${Math.min(...bottoms).toFixed(2)}–${Math.max(...bottoms).toFixed(2)} m ASL`);
  }
});

function digest(meshes) {
  const hash = createHash('sha256');
  for (const mesh of meshes) {
    hash.update(mesh.key);
    for (const array of [mesh.positions, mesh.indices, mesh.normals, mesh.colors, mesh.uv]) {
      if (array) hash.update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    }
  }
  return hash.digest('hex');
}

test('four v10 coastal control windows retain identical mesh buffers', { skip: noTiles }, async t => {
  for (const site of ['marinha', 'piedade', 'cabo-girao', 'nazare']) {
    const { tiles } = await loadHeadland(site, 2);
    assert.ok(tiles.size);
    for (const [key, entry] of tiles) {
      assert.ok(!hasHeadland(entry), `${site} ${key}`);
      assert.equal(digest(renderMeshes(entry)), digest(renderMeshes(entry, false)), `${site} ${key}`);
    }
    t.diagnostic(`${site}: ${tiles.size} L0 tiles compared`);
  }
});
