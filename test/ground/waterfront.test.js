import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { serialize } from 'node:v8';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measureWaterfrontBudget } from '../../client/ground/benchmark-waterfront.mjs';
import { buildAreas, buildRoads, buildTerrain, sampleWaterfront, terrainSampler } from '../../client/ground/build.js';
import { prepareWaterfront, waterfrontShards } from '../../client/ground/waterfront-source.js';
import { Player } from '../../client/engine/player.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { roundFourRoads, roundFiveRoads, roundSevenAreas } from './w354-r4-reference.mjs';
import { roundThreeRoads } from './w354-r3-reference.mjs';
import { roundEightRoads } from './w354-r9-reference.mjs';
import { archivedRoads } from './w354-r8-lamps.mjs';
import { referenceRoads } from './w354-reference.mjs';
import {
  WATERFRONT_BASELINE, WATERFRONT_CPU_RATIO_FLOOR, WATERFRONT_WALL_RATIO_LIMIT,
  waterfrontBuild, withWaterfrontBaseline,
} from './waterfront-budget.mjs';

const near = (a, b, delta = 1e-4) => assert.ok(Math.abs(a - b) <= delta, `${a} vs ${b}`);
const shore = x => 5.2 + 0.25 * x;

test('whole-cell paving preserves the exact footprint of a concave plaza with holes', () => {
  const tile = quayTile();
  tile.size = 512;
  tile.coastlines = undefined;
  tile.terrain = { n: 33, heights: Float32Array.from({ length: 33 ** 2 }, (_, i) =>
    8 + Math.sin(i % 33 * 0.4) + Math.cos(Math.floor(i / 33) * 0.7)) };
  const ring = coordinates => new Float32Array(coordinates);
  tile.areas = [{ cls: AREA.PLAZA, rings: [
    ring([14, 14, 490, 14, 490, 370, 220, 370, 220, 490, 14, 490]),
    ring([70, 70, 70, 185, 140, 185, 140, 70]),
    ring([325, 210, 325, 300, 385, 300, 385, 210]),
  ] }];
  const sample = terrainSampler(tile);
  const [mesh] = buildAreas(tile);
  let netArea = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [...mesh.indices.subarray(i, i + 3)].map(index =>
      mesh.positions.subarray(index * 3, index * 3 + 3));
    const area = 0.5 * ((c[0] - a[0]) * (b[2] - a[2]) - (b[0] - a[0]) * (c[2] - a[2]));
    assert.ok(area > 0);
    netArea += area;
    const x = (a[0] + b[0] + c[0]) / 3, y = -(a[2] + b[2] + c[2]) / 3;
    assert.ok(!(x > 70 && x < 140 && y > 70 && y < 185));
    assert.ok(!(x > 325 && x < 385 && y > 210 && y < 300));
    near((a[1] + b[1] + c[1]) / 3, sample(x, y) + 0.035);
  }
  near(netArea, 476 ** 2 - 270 * 120 - 70 * 115 - 60 * 90, 0.03);
});

function quayTile({ protectedArea, natural, originX = -512, edge = shore } = {}) {
  const size = 16, n = 5, heights = new Float32Array(n * n);
  const cls = new Uint8Array(16);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      heights[j * n + i] = 4 * j >= edge(4 * i) ? 4 : -2;
      if (i < n - 1 && j < n - 1) cls[j * 4 + i] = 4 * j + 2 < edge(4 * i + 2) ? LC.WATER : LC.BUILTUP;
    }
  }
  const water = { cls: AREA.WATER, z: 0, rings: [Float32Array.of(0, 0, size, 0, size, edge(size), 0, edge(0))] };
  const areas = [water];
  if (protectedArea) areas.push({ cls: protectedArea, rings: [Float32Array.of(0, 4, 16, 4, 16, 15, 0, 15)] });
  return {
    zone: 0, level: 0, size, originX, originY: 512, terrain: { n, heights },
    landcover: { n: 4, cls }, areas,
    roads: natural ? [] : [{ cls: ROAD.FOOTWAY, tags: { man_made: 'quay' },
      pts: Float32Array.of(0, edge(0) + 2, 16, edge(16) + 2) }],
  };
}

function vertices(mesh, offset) {
  return Array.from(mesh.indices.subarray(offset, offset + 3),
    index => [mesh.positions[index * 3], -mesh.positions[index * 3 + 2], mesh.positions[index * 3 + 1]]);
}

function assertCut(mesh, boundary) {
  let total = 0;
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = vertices(mesh, i);
    const area = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    if (Math.abs(area) < 1e-6) continue; // Skirts and walls are vertical.
    assert.ok(area > 0);
    total += area;
    const sides = [a, b, c].map(([x, y]) => y - boundary(x));
    assert.ok(Math.min(...sides) >= -1e-5 || Math.max(...sides) <= 1e-5, JSON.stringify([a, b, c]));
  }
  return total;
}

test('a water edge through several L0 triangles separates the quay and bed and supports paving', () => {
  const tile = quayTile({ protectedArea: AREA.PLAZA });
  const source = tile.terrain.heights.slice();
  const opts = { level: 0, detail: 1 };
  const { meshes: [terrain, bank], heightAt } = buildTerrain(tile, opts);
  near(assertCut(terrain, shore), 16 ** 2);
  assert.equal(bank.key, 'gnd.bank');
  assert.ok(bank.attrs.aGroundStyle.array.every(style => style === 1));
  assert.ok(bank.positions.length > 12);
  for (let i = 0; i < bank.positions.length; i += 6) {
    const [x, top, z, endX, bed, endZ] = bank.positions.subarray(i, i + 6);
    near(-z, shore(x));
    near(x, endX);
    near(z, endZ);
    near(top - bed, 6);
  }
  near(heightAt(7, shore(7) + 0.001), 4, 0.01);
  near(heightAt(7, shore(7) - 0.001), -2, 0.01);
  assert.deepEqual(tile.terrain.heights, source);
  const [plaza] = buildAreas(tile, opts);
  near(assertCut(plaza, shore), 16 * 11);
  near(Math.min(...Array.from(plaza.positions).filter((_, i) => i % 3 === 1)), -1.965);
});

test('a raised natural bank keeps a natural material and a clipped tile boundary has no false wall', () => {
  const tile = quayTile({ natural: true });
  const { meshes: [terrain, bank] } = buildTerrain(tile);
  near(assertCut(terrain, shore), 16 ** 2);
  assert.ok(bank.attrs.aGroundStyle.array.every(style => style === 0));
  for (let i = 0; i < bank.positions.length; i += 3) {
    near(-bank.positions[i + 2], shore(bank.positions[i]));
  }
  assert.equal(buildTerrain({ ...tile, level: 1 }).meshes.length, 1);
});

test('area paving follows the rendered grid when the worker downsamples terrain', () => {
  const source = quayTile({ protectedArea: AREA.PLAZA });
  const heights = new Float32Array(9);
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 3; i++) heights[j * 3 + i] = source.terrain.heights[j * 10 + i * 2];
  }
  const renderTile = { ...source, terrain: { n: 3, heights } };
  const opts = { level: 0 };
  buildTerrain(renderTile, opts);
  assert.deepEqual(buildAreas(source, opts), buildAreas(renderTile, opts));
});

test('a directed coastal quay uses its mapped line without a water area', () => {
  const tile = quayTile();
  tile.areas = [];
  tile.coastlines = [[0, shore(0), 16, shore(16)]];
  const { meshes: [terrain, bank] } = buildTerrain(tile);
  near(assertCut(terrain, shore), 16 ** 2);
  assert.ok(bank.attrs.aGroundStyle.array.every(style => style === 1));
});

test('natural marine rock faces stay on the grid while mapped masonry still cuts the same terrain', () => {
  const tile = quayTile();
  tile.landcover.cls = tile.landcover.cls.map(value => value === LC.WATER ? LC.SEA : LC.ROCK);
  assert.ok(buildTerrain(tile).meshes.some(mesh => mesh.key === 'gnd.bank'));
  const natural = { ...tile, roads: [] };
  assert.deepEqual(buildTerrain(natural).meshes, buildTerrain({ ...natural, areas: [] }).meshes);
});

test('slanted quay caps and water floors agree at a shared tile edge', () => {
  const left = quayTile();
  const right = quayTile({ originX: left.originX + left.size, edge: x => shore(x + left.size) });
  const opts = { waterfrontCollision: true };
  const a = buildTerrain(left, opts), b = buildTerrain(right, opts);
  for (const z of [-0.5, -0.001, 0, 0.001, 0.5]) {
    const y = shore(16) + z;
    const height = a.heightAt(16, y);
    near(height, b.heightAt(0, y));
    near(height, z < 0 ? -2 : 4);
    const fromLeft = sampleWaterfront(a.waterfrontCollision, 16, y);
    const fromRight = sampleWaterfront(b.waterfrontCollision, 0, y);
    near(fromLeft.h, height);
    near(fromRight.h, height);
    assert.equal(fromLeft.water, z < 0);
    assert.equal(fromRight.water, z < 0);
  }
});

test('packed waterfront exposes the rendered drop and preserves baked water on lowered grid cells', () => {
  const tile = quayTile();
  tile.terrain.heights = tile.terrain.heights.map(h => h < 0 ? 1 : h);
  const { heightAt, waterfrontCollision } = buildTerrain(tile, { waterfrontCollision: true });
  const data = structuredClone(waterfrontCollision);
  const x = 7, y = shore(x);
  for (const [dy, wet] of [[-0.1, true], [-0.001, true], [0, false], [0.001, false], [0.1, false]]) {
    const ground = sampleWaterfront(data, x, y + dy);
    assert.equal(ground.water, wet);
    near(ground.h, heightAt(x, y + dy));
    near(ground.h, wet ? -2 : 4);
  }
  const lower = sampleWaterfront(data, 5, 3);
  assert.ok(lower.h < terrainSampler(tile)(5, 3));
  assert.equal(lower.water, undefined);
  near(lower.h, heightAt(5, 3));
  for (const [px, py] of [[5, 14], [-1, 5], [5, 17], [NaN, 0]]) {
    assert.equal(sampleWaterfront(data, px, py), undefined);
  }
  assert.equal(buildTerrain({ ...tile, level: 1 }, { waterfrontCollision: true }).waterfrontCollision, undefined);
  assert.equal(buildTerrain(tile).waterfrontCollision, undefined);
});

test('walking with the waterfront query stops on the quay cap', () => {
  const tile = quayTile();
  const { waterfrontCollision } = buildTerrain(tile, { waterfrontCollision: true });
  const player = Object.assign(new Player(), { e: 7, n: shore(7) + 0.6, h: 4, spawning: false });
  const world = {
    ground: (e, n) => sampleWaterfront(waterfrontCollision, e, n),
    collideCircle: (e, n) => ({ e, n, hit: false }),
  };
  player.keys.add('KeyS');
  for (let i = 0; i < 10; i++) {
    player.update(0.1, world);
    near(player.h, 4);
  }
  assert.ok(player.n >= shore(7) && player.n < shore(7) + 0.14);
  assert.equal(player.speed, 0);
});

test('duplicate and overlapping water polygons preserve the union shoreline', () => {
  const tile = quayTile();
  const area = (x0, x1) => ({
    cls: AREA.WATER, z: 0, rings: [Float32Array.of(x0, 0, x1, 0, x1, shore(x1), x0, shore(x0))],
  });
  tile.areas = [area(0, 9), area(6, 16), area(6, 16)];
  const { meshes: [terrain, bank] } = buildTerrain(tile);
  near(assertCut(terrain, shore), 16 ** 2);
  let length = 0;
  for (let i = 0; i < bank.positions.length; i += 12) {
    const [xa, , za, , , , xb, , zb] = bank.positions.subarray(i, i + 12);
    length += Math.hypot(xb - xa, zb - za);
  }
  near(length, Math.hypot(16, shore(16) - shore(0)));
});

test('mapped beach and slipway terrain keep their original grade and indices', () => {
  const beach = quayTile({ protectedArea: AREA.BEACH });
  const ramp = quayTile();
  ramp.roads[0].tags = { leisure: 'slipway' };
  ramp.roads[0].pts = Float32Array.of(0, shore(0), 16, shore(16));
  for (const tile of [beach, ramp]) {
    const { meshes, heightAt } = buildTerrain(tile);
    assert.deepEqual(meshes, buildTerrain({ ...tile, areas: [] }).meshes);
    const [x, y] = [9, shore(9)];
    near(heightAt(x, y), terrainSampler(tile)(x, y));
    assert.ok(heightAt(x, y) > -2 && heightAt(x, y) < 4);
  }
});

test('the exported W77 ramp protection also applies without slipway tags in PTT1', async () => {
  const zone = 0, midpoint = [-74010.03, -79049.545];
  const tile = quayTile({ natural: true, originX: midpoint[0] - 8 });
  tile.zone = zone;
  tile.originY = midpoint[1] - shore(8);
  assert.equal(await prepareWaterfront(tile), true);
  const { meshes, heightAt } = buildTerrain(tile);
  near(heightAt(8, shore(8)), terrainSampler(tile)(8, shore(8)), 0.01);
  const bank = meshes[1];
  if (bank) {
    for (let i = 0; i < bank.indices.length; i += 3) {
      const triangle = vertices(bank, i);
      assert.ok(Math.min(...triangle.map(p => p[0])) >= 8 - 1e-5 || Math.max(...triangle.map(p => p[0])) <= 8 + 1e-5);
    }
  }
});

test('waterfront geometry falls back to the tile polygons and tagged quays without a regional shard', () => {
  const tile = quayTile();
  tile.zone = 99;
  assert.deepEqual(waterfrontShards(tile), []);
  const { meshes, heightAt } = buildTerrain(tile);
  assert.ok(meshes.find(mesh => mesh.key === 'gnd.bank')?.indices.length);
  near(heightAt(8, shore(8) + 0.1), 4);
  near(heightAt(8, shore(8) - 0.1), -2);
});

const v7 = new URL('../../data/tiles-v7/', import.meta.url);
const ribeira = new URL('0/0/-79/319.bin.gz', v7);
test('v7 Ribeira Cubo uses the mapped line and removes the above-water ramp', { skip: !existsSync(ribeira) }, () => {
  const tile = decodeTile(gunzipSync(readFileSync(ribeira)));
  const [x, y] = project(0, -8.6129668, 41.1402699).map((value, i) => value - [tile.originX, tile.originY][i]);
  const raw = terrainSampler(tile);
  const { meshes, heightAt, waterfrontCollision } = buildTerrain(tile, { waterfrontCollision: true });
  assert.ok(raw(x, y - 0.5) > 0.5);
  assert.ok(heightAt(x, y - 0.5) <= -1.8);
  assert.ok(heightAt(x, y + 0.5) >= 3.8);
  assert.ok(meshes.find(mesh => mesh.key === 'gnd.bank')?.indices.length > 0);
  for (const [offset, wet] of [[-0.5, true], [-0.1, true], [0.1, false], [0.5, false]]) {
    const ground = sampleWaterfront(waterfrontCollision, x, y + offset);
    assert.equal(ground.water, wet);
    near(ground.h, heightAt(x, y + offset));
  }
});

// Rebased after approved quay coping (W354 integrate5)
const realWaterfronts = [
  ['Ribeira', '-79/319', 35646, 1384, 7576, 35712],
  ['Ribeira das Naus', '-171/-208', 34770, 593, 4605],
  ['Cais do Sodre', '-172/-208', 34502, 579, 5479, 34522],
  ['Gaia', '-79/318', 34074, 250, 1680],
  ['Aveiro', '-87/211', 36929, 2728, 13032],
];

function legacyLooseFinish(mesh) {
  // Compare the archived area attributes before the Round 3 lot grid
  // and pier material tags. Road paint is normalised separately below.
  if (mesh.key === 'gnd.asphalt') {
    const data = (mesh.attrs.aGroundPacked ?? mesh.attrs.aGround).array;
    const scale = mesh.attrs.aGroundPacked ? 8 : 1;
    for (let i=0; i<data.length; i+=4) if (data[i+2] > 4000*scale) data.fill(0,i,i+4);
  }
  if (mesh.key === 'gnd.sett' && mesh.attrs.aGroundStyle) {
    const styles = mesh.attrs.aGroundStyle.array;
    for (let i=0; i<styles.length; i++) if (styles[i]>=20) styles[i]-=20;
  }
  if (mesh.key === 'gnd.dirt' || mesh.key === 'gnd.sand') delete mesh.attrs.aGroundStyle;
  return mesh;
}

test('v7 waterfront terrain, area drape and packed collision match the raised decks and pool cuts', {
  skip: !existsSync(new URL('manifest.json', v7)) && 'The v7 national bake is unavailable',
}, async () => {
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const expected = [
    '965e0d2df98393ccaf901079cbc93443aea53caa5712a256f1b7cc4c048a4c63',
    'b1221e543363f3582fdeec8cb872f97b29de9923105158df80809b218c7eabba',
    'ae089072d86129993b07d1132430efb14ad9bc0aa598da0e0783eb17785d2a68',
    'b4a4a80ae1ff0cc2f01268a072570b262aeccc5606bfe3258aca9347409bd839',
    '2f839973206ea8686948e2bfa1595fd5d150b6129630134d95d55431acc78902',
  ];
  // Ribeira and Cais do Sodré include a mapped pool excavation.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const terrainOnly = [
    'e75dffb5e7bf61e9126db39e87bfbe76b8d0eab5b0258b79feff898e8ef26845',
    'd9316ed2f919c766c6a332e0ff3a8715eb5bd48ea73649cb30d82f87b69ed1f5',
    '5264c1717820e027692650ea9c7d640d85c83856b2bfe62f8388340ac015e897',
    '4352d0d2104f31a7b052ee5d6b1eda0f9e1df833354fd63d0dac6831a27c5483',
    '119966e0a7e41fa65780b7569a070c0764917ae6a7948b4188eac48144a5db7a',
  ];
  for (const [i, [name, path]] of realWaterfronts.entries()) {
    const tile = decodeTile(gunzipSync(readFileSync(new URL(`0/0/${path}.bin.gz`, v7))));
    assert.equal(await prepareWaterfront(tile), true);
    const opts = { level: 0, detail: 1, quality: 'high', time: 15, waterfrontCollision: true };
    const { meshes, waterfrontCollision } = buildTerrain(tile, opts);
    if (i === 0) {
      // W258 alters the visible basin and its apron, but the packed shore
      // collision must still match the archive before those render cuts.
      assert.equal(createHash('sha256').update(serialize(waterfrontCollision)).digest('hex'),
        '2deb599a02f51c1e249ad277b745533519db9d2dafbfbc80a7d3b88f893c22c8');
    }
    const terrain = mergeTileMeshes(meshes);
    assert.equal(createHash('sha256').update(serialize([terrain, waterfrontCollision])).digest('hex'), terrainOnly[i], name);
    // Pavement pigments and street geometry have independent street tests.
    const areas = (await roundSevenAreas())(tile, opts).filter(m=>m.key!=='gnd.bank').map(legacyLooseFinish);
    for (const mesh of areas) if (mesh.key === 'gnd.calcada') {
      mesh.attrs.aGroundStyle.array.fill(0);
      delete mesh.attrs.aPavingEdges;
    }
    const merged = mergeTileMeshes([...meshes, ...areas]);
    assert.equal(createHash('sha256').update(serialize([merged, waterfrontCollision])).digest('hex'), expected[i], name);
  }
});

async function waterfrontRoadHistory() {
  // Earlier fixtures still import the current Ground source and its light sampler.
  const snapshot = '?before-bridge-profile';
  const restore = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      const parent = context.parentURL && new URL(context.parentURL);
      if (!parent?.search || !/\/(ground\/(roads|decks)|props\/street-lamps)\.js$/.test(parent.pathname)) return result;
      const module = new URL(result.url);
      if (module.pathname.endsWith('/ground/bridge-roads.js')) return {
        url: 'data:text/javascript,export const profiledBridgeRoad = () => undefined;',
        shortCircuit: true,
      };
      if (module.pathname.endsWith('/ground/decks.js') || module.pathname.endsWith('/props/street-lamps.js')) {
        module.search = snapshot;
        return { ...result, url: module.href };
      }
      return result;
    },
  });
  try {
    const earlier = await archivedRoads([referenceRoads, roundThreeRoads, roundFourRoads, roundFiveRoads]);
    const beforeRailways = await roundEightRoads();
    const beforeInsets = await (await import('./w354-r10-reference.mjs')).roundNineRoads();
    const { buildRoads: beforeBridgeProfiles } = await import('../../client/ground/roads.js?before-bridge-profile');
    return [...earlier, beforeRailways, beforeInsets, beforeBridgeProfiles];
  } finally { restore.deregister(); }
}

const waterfrontPayloadTitle = 'street and waterfront payloads use the current decks and light pools';
const archivedBridgeGrades = process.env.W354_WATERFRONT_ARCHIVE === '1';

test(waterfrontPayloadTitle, async t => {
  const [beforeCuts, beforeProfiles, beforeApproaches, beforeCorridors, beforeLights,
    beforeRailways, beforeInsets, beforeBridgeProfiles] = await waterfrontRoadHistory();
  const beforeForecourts = await roundSevenAreas();
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const hashes = [
    'a341ae3964940366e507b46bad2a628f231de1c905c0b29580d3e417be483ab6',
    'ed5de2a5ed4ec14461c692ad13b069f01a5c81bb341c75e621f35fa42792f4b8',
    '0db5f389b71b89ce1dba6d283861132aadf875e872f5da2496b64b1d93b70ed6',
    '05e60850d859697fdb810feb6a00a07a776d79fde5f5697a56e40e3b187b049e',
    '1c9466fb24236ac5b85cb00176e066913b37338668e3eb804966c471412ac817',
    '38095ed96717d11c027ae160c005b62b0df9be1d7a4361c68ea0b059ccd81ac4',
    '482cde96469f5f7bb589f16b888691610e884468e051cb95dc7edee73a2cbb6a',
    'adc3d08e9fa9e237bda8017c91184e81bc9630c2d2fcad4cd3aae4da76eee45b',
    '58c024b1ab65963434eacaa841023095cd35b393ddd4f8926054a73ec00109ce',
  ];
  // Only the footway at a painted crossing relinquishes its triangles.
  // Pin both policies. Gaia has no affected crossing.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const cutHashes = [
    '328d2347b9fe3cf8a40e7aedd7a27e35517f99376b99eb4c85a06e2a321a18d9',
    '3c254ad7ba9b6760e1890bcdbf6ba9386e302690b4a1642f87b9a83864ce72ef',
    'f9675eec74f8e7b6d3952935bb9e657c938e4effa08428bfd5c4703c162c7d4d',
    hashes[3],
    '7f85178dde7dad4e57442d582cdcf52b2625d3ca29ae126dd7a337fa379cdaeb',
    '086e4078f503fd22c83ca5735e932f8075d3391bb3f577d5b13e5c417d90e330',
    'd14e3781879b09705e101eec7bab012052195a59c2579fd1deb3125c9bcb8421',
    '1da0ed9a64e370f554377b313c097a7f3224b9198b0c588731d4705a88177562',
    'cdc792cf3ec3adb04fdd24fc196e5a3474c509e9ab21b02e06836379019daed1',
  ];
  // Gaia, Aveiro and Setúbal carry the revised square pigment and borders.
  // Faro also includes the marina cut; the separate neutral v7 hashes stay pinned.
  // Keep the full and non-road payloads pinned independently.
  // Lowered approaches and the revised embedded rail profile.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const profileHashes = [
    cutHashes[0],
    '12b55f0dbde62ed2ff3626e10bfa04cb14cfcf3e68d29932f3afe10dc251b9f2',
    '58737b672fedc5b69ff84c80d67149aaee47e9ccd2c22c0ffe28c9f5a24480f0',
    '05e60850d859697fdb810feb6a00a07a776d79fde5f5697a56e40e3b187b049e',
    'a123994efb035e6eac403f2a16d98a123a35cc088a41f06437de5d777a7887f9',
    '75e13d167114e42f736e0a3cabf72b50da7b031c1c2f21f08c5d1e371de0d4c8',
    '2d4e407dba48f963e3ba4d7f7668dab8613fcf681e30c013c130f25e7f9ed842',
    'e00572a6d3d715acefb683e7e47635381cf3bd240aaa635c615ec4ca8b477caf',
    '437ec5d8b4a79516cc3327498a57ff9536679e658c18e9e358281a9ef9316d00',
  ];
  // Same nine cells with the new service stationing and tram stone courses.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const approachHashes = [
    '7187e097377f8651b8248d7d548ab3f3b81eadd2b9635747d41a2c4fc7723ab3',
    '18de60206cdf953e9e7bfa614e6d322a248f73a4399c5ab4e8cc8876ce0a8a4f',
    'dc3951fbfd31e0895d42152bde6bb123ffb6c882832aa70c2e67ee06794b4089',
    '8a0be8fead6cc63bea094747aa4d90b23500ac766fabdbef75361fe7fdcffc38',
    '2439dbe34c9a68ce2c259d749c39aa48fb1537eb851ea9a4d908809bf9107eac',
    '81335283893e0bc72b4b05cc48b5b6d142270842f258b920be3bc364d67e64e9',
    '988c44713afc232cd4893dec112ff88fe9cc81782636cea0234ef863c85da0ec',
    profileHashes[7],
    '3894d2d79a8e9b93e6f65525cba038f806916a4c64c63fb1020b1cdc3b0d27b0',
  ];
  // Preserve all Round 5 payloads. The two changed fixtures contain generic
  // road bridges (Ribeira das Naus and the Aveiro canals and motorway).
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const corridorHashes = approachHashes.slice();
  corridorHashes[1]='85b6be9d88e476cc02c251c3071316ded720a227ece517af57858394de8c436e';
  corridorHashes[4]='3ce1ebe7583b5544a254d3e290046e5e11968d6d149fe37b32ca25eef3b4fdbf';
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const quayHashes = [
    'fca9f0c52e8daf5cbeea4cf06134066b6552c2e618070c67d3e441558c14e6d0',
    '89263e99d35ec29daaa85253f512feea683d4e6271670e3267115ecd24833d01',
    '8e69fa3d54fed723977aebdddd8bcc3e1a6731c010107770ee7865c597a523fd',
    '7bbf6b5565fd75d00ed686091ee989358d9fc517092c5c8b0898d3561e2abec0',
    'd87de056b920e4bdd1f790b9e3eaf583be7d514c531bdde314ca3ee41a4b9cc5',
    'aa80bfc077f6f09db8dfbd1c252746663120292efd47f52f8a9242a3ab34237a',
    'b5b625f402636f13034edcea3e6a2702a8c8a13a664a7f936609f31a44e67d03',
    '0270e831cbdaab18fd77c01f7c0a3b815307e3bad8884c6d1a3f8ce90943168d',
    '6b9989f7d74fdc3038c0889d4dbfd5cbde89257a3b22ab66c80d5e3e05ea2605',
  ];
  // Current lights, full lane data, quay edges and forecourts.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const forecourtHashes = [
    '30564aae26f87c00cde1a78ece06e85941899822c98119786e5ad0eac76d4a1d',
    '567e5fbfbe0614ef3fc0e124d41352e269213e9bf51058d99464db2218311935',
    '4206d63ccfeb67e6ace473744d04223010380b9733cb8788767b54e0acb24c72',
    'a26979347f2f6335b4462c9974059eb70804307cab9fd677810e9ad260c6ccbb',
    'e72f110efb57cc65419a652eac61ddbbc2c8c1699deebfb656511e7ea5fe7d4f',
    '95dc374319f6442d72428258d5d6559487ddadc90312c4c1dabb23eef0bbb1a0',
    '135cc8a967fbe9e53648136f0f70c25602dcbd00b2f0ab689312717f1699be1c',
    '830551168c03bcff1f5000c8166be0ea5f9c00c365c84fe5037f1005963df012',
    '6c15ff1f1781f69dadf9130705b1b48b88c6b514da4531072454bf8ae5d3ed52',
  ];
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const railHashes = [
    'cf0dd2899288f58afe5d2e815886fa2382112d5086f4ca6d583b2b002e14f6ad',
    '567e5fbfbe0614ef3fc0e124d41352e269213e9bf51058d99464db2218311935',
    '8b6c71f93d7030a27567a5e8d0802a78e4ed2af65b6ba622b6fb0c7a9ee2c83f',
    'ac377156251b6bfe36831e08569711563a11931b63a9085739c5a4f9fb68499c',
    '159f3417faff2cc7a2151e3ab2af13b064125dceabd22b37764f51d4e3f87840',
    '95dc374319f6442d72428258d5d6559487ddadc90312c4c1dabb23eef0bbb1a0',
    '135cc8a967fbe9e53648136f0f70c25602dcbd00b2f0ab689312717f1699be1c',
    '830551168c03bcff1f5000c8166be0ea5f9c00c365c84fe5037f1005963df012',
    '6c71cfcc01de3655a587cb7f75de146de8aa9598fa3c9a3e68141c8df0179041',
  ];
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const insetHashes = railHashes.slice();
  insetHashes[1] = '7fc2c473bbe54f8630b8840d54a74cc43390cdaf8a34ea691efbfc4fcb7d8abc';
  insetHashes[2] = '8de44d89d63ba87c051879d866aae9621a55fd255803f82dce34c16090e34035';
  insetHashes[5] = '7f8a3fe7fbad754a92bd3bdb4a82c1e50c880d9c4a30c17bd17ecda7e3a293db';
  insetHashes[6] = '9ac167b47e9d2cd97d2242de098775060021532677596ba200bb0fe21733cacb';
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const bridgeHashes = insetHashes.slice();
  // The mapped lower-deck forks change the current Ribeira tile in Round 17.
  bridgeHashes[0] = '8e7b262a4ade1bfebdb8ed2c3e07c8528b08b59ce44e4f73a8d261e03d700e92';
  bridgeHashes[3] = 'c741012c290343d3019ae0c54af7e92416447d6b2b9b094d5c76caf91502141e';
  // Round 23 changes the generic road ribbons in four current payloads.
  // The earlier bridge-profile, road and non-road streams remain pinned.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const smoothBridgeHashes = bridgeHashes.slice();
  smoothBridgeHashes[0] = '1249edbae34d9063d2e27fdcdd19a45acd60b2fcc3fd6adf86ab84120765fa6e';
  smoothBridgeHashes[1] = '614faed68338d95af51804af84b0d334c350948986783d1ccf82821bf4e10619';
  smoothBridgeHashes[2] = 'e95c4d88d572e4eee5773f8f7ce82531c9072c4c77f882655f08921b74dc8dfd';
  smoothBridgeHashes[4] = '175f1283d7cd1b8697d2169da7de09215b6cac5bc97341f38b2ae463778ef764';
  // Round 26 restores the approved low profiles. Preserve the Round 23
  // controls so the reverted road ribbons can be checked independently.
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const restoredBridgeHashes = smoothBridgeHashes.slice();
  restoredBridgeHashes[0] = 'f02fcf7e18b1f5d2c655734f83562e00f1ec4a4b04ea22d55754e01e8886937b';
  restoredBridgeHashes[1] = '4265b85d1b3238b27305cb379da6ba9fb6025db7c3784bd8953b6f2699603057';
  restoredBridgeHashes[4] = '71742c3ac215c78f39072b968a5ee9c1c219a10ea6f1c9bf3f7931e133f4d729';
  // Rebased after quay coping and kerb detail; heights, terrain and packed collision verified equal to HEAD (W354 integrate3).
  const nonRoad = [
    '965e0d2df98393ccaf901079cbc93443aea53caa5712a256f1b7cc4c048a4c63',
    'ee655c4b6f39d4821b052f7d954b38c03ef2ea4212bb8f3a5f3d0787e98ee9bf',
    'dae1bb25df0bdb54d4e8f7d5a5afa376a3006b4e1148baba8267ffd1bc6f7253',
    '6dd896e3c200cba4fcd895edf3918fae560f1019a2eed94e86bf2ec841798742',
    '53c370559b6025890585014bfaadab312efbcb7c365536c589f524815865137a',
    'ec939e38c32cf49d7106aefcd6cf5a29b6f5a704167038c5df1115f9d53281d1',
    'b8ef5680eb4d60734778fc50d53a7a8bfbb8d9d42ade158ea41e9558451425f3',
    '4ac9c73facb88eded77f3bc11b9bd6f2670efd006660f7de3738421629f4292f',
    '324e6dc11b346fa964fece247d0c0c21902aafa7da5c4444c45201bdd2622ac8',
  ];
  const streetControls = [['Baixa', '-171/-207'], ['Rossio', '-171/-206'], ['Setúbal', '-130/-248'], ['Faro', '34/-576']];
  const hash = value => createHash('sha256').update(serialize(value)).digest('hex');
  for (const [i, [name, path]] of [...realWaterfronts, ...streetControls].entries()) {
    const dir = i < realWaterfronts.length ? v7 : new URL('../../data/tiles-v8/', import.meta.url);
    const source = new URL(`0/0/${path}.bin.gz`, dir);
    await t.test(name, { skip: !existsSync(source) && 'The control tile is unavailable' }, async () => {
      const tile = decodeTile(gunzipSync(readFileSync(source)));
      assert.equal(await prepareWaterfront(tile), true);
      const opts = { level: 0, detail: 1, quality: 'high', time: 15, waterfrontCollision: true };
      const { meshes, waterfrontCollision } = buildTerrain(tile, opts);
      const streetPayload = build => build(tile, opts).map(mesh => {
        legacyLooseFinish(mesh);
        // Restore only the legacy lane count for the pinned byte stream.
        // W354 exercises the expanded paint codes separately.
        if (mesh.key === 'gnd.asphalt') {
          const scale = mesh.attrs.aGroundPacked ? 8 : 1;
          const data = (mesh.attrs.aGroundPacked ?? mesh.attrs.aGround).array;
          for (let j = 2; j < data.length; j += 4) {
            const mode = data[j] / scale;
            if (mode >= 48 && mode <= 52) data[j] = 0;
            else if (mode >= 64) data[j] = scale * (1 + Math.floor((mode - 64) / 240) % 4);
            else if (mode >= 16) data[j] = scale * (mode % 16);
          }
        }
        if (!mesh.attrs?.aStreetProfiles) return mesh;
        // Keep the legacy payload pinned separately from the additional
        // fixture-model attribute exercised in the street-lamp tests.
        const { aStreetProfiles, ...attrs } = mesh.attrs;
        return { ...mesh, attrs };
      });
      const currentAreas = beforeForecourts(tile, opts);
      const quays = currentAreas.filter(m=>m.key==='gnd.bank');
      const areas = currentAreas.filter(m=>m.key!=='gnd.bank').map(legacyLooseFinish);
      const detailed = buildAreas(tile, opts);
      const roadHash = list => hash([mergeTileMeshes([...meshes, ...list, ...detailed]), waterfrontCollision]);
      const current = roadHash(buildRoads(tile, opts));
      const terrain = hash([mergeTileMeshes([...meshes, ...areas]), waterfrontCollision]);
      if (!archivedBridgeGrades) {
        const beforeRound26 = process.env.W354_WATERFRONT_PRE26 === '1';
        assert.equal(current, (beforeRound26 ? smoothBridgeHashes : restoredBridgeHashes)[i]);
        assert.equal(terrain, nonRoad[i]);
        return;
      }
      const roads = streetPayload(beforeLights), reference = streetPayload(beforeCuts);
      assert.deepEqual(roads.map(m => m.key), reference.map(m => m.key));
      const archive = {
        crossing: hash([mergeTileMeshes([...meshes, ...reference, ...areas]), waterfrontCollision]),
        forecourt: roadHash(beforeRailways(tile, opts)),
        rail: roadHash(beforeInsets(tile, opts)),
        inset: roadHash(beforeBridgeProfiles(tile, opts)),
        street: hash([mergeTileMeshes([...meshes, ...streetPayload(beforeProfiles), ...areas]), waterfrontCollision]),
        profiles: hash([mergeTileMeshes([...meshes, ...streetPayload(beforeApproaches), ...areas]), waterfrontCollision]),
        approaches: hash([mergeTileMeshes([...meshes, ...streetPayload(beforeCorridors), ...areas]), waterfrontCollision]),
        corridor: hash([mergeTileMeshes([...meshes, ...roads, ...areas]), waterfrontCollision]),
        quay: hash([mergeTileMeshes([...meshes, ...roads, ...areas, ...quays]), waterfrontCollision]),
        terrain,
      };
      assert.deepEqual({ ...archive, current }, {
        crossing: hashes[i],
        forecourt: forecourtHashes[i],
        rail: railHashes[i],
        inset: insetHashes[i],
        street: cutHashes[i],
        profiles: profileHashes[i],
        approaches: approachHashes[i],
        corridor: corridorHashes[i],
        quay: quayHashes[i],
        terrain: nonRoad[i],
        current: bridgeHashes[i],
      });
    });
  }
});

if (!archivedBridgeGrades) {
  test('archived waterfront payloads retain their original bridge grades', () => {
    // Archive builders share live Ground dependencies. Isolate the pre-round-23
    // grade table in a child so all original byte streams stay pinned.
    const loader = new URL('./waterfront-before-r23.mjs', import.meta.url).href;
    const env = { ...process.env, W354_WATERFRONT_ARCHIVE: '1' };
    delete env.NODE_TEST_CONTEXT;
    const run = spawnSync(process.execPath, [
      '--import', loader, '--test', '--test-reporter=tap', `--test-name-pattern=^${waterfrontPayloadTitle}$`,
      fileURLToPath(import.meta.url),
    ], { encoding: 'utf8', env });
    if (run.error) throw run.error;
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.ok(run.stdout.includes(`# Subtest: ${waterfrontPayloadTitle}`), run.stdout);
  });
}

test('v7 waterfront terrain, roads and areas track the 30 ms L0 budget against W181', {
  skip: !existsSync(new URL('manifest.json', v7)) && 'The v7 national bake is unavailable',
}, async t => {
  const slowdown = Number(process.env.PORTUGAL_WATERFRONT_SLOWDOWN ?? 0);
  assert.ok([0, 6, 10, 20].includes(slowdown), 'PORTUGAL_WATERFRONT_SLOWDOWN must be 0, 6, 10 or 20');
  const current = { decodeTile, prepareWaterfront, buildTerrain, buildRoads, buildAreas, mergeTileMeshes };
  const format = ({ cpuP50, cpuP95, wallP50, wallP95 }) =>
    `CPU batch p50/p95 ${cpuP50.toFixed(2)}/${cpuP95.toFixed(2)} ms/build, ` +
    `wall p50/p95 ${wallP50.toFixed(2)}/${wallP95.toFixed(2)} ms`;

  await withWaterfrontBaseline(async baseline => {
    for (const [name, path, terrainTriangles, bankTriangles, copingBankTriangles, poolTerrainTriangles = terrainTriangles] of realWaterfronts) {
      await t.test(name, async site => {
        const bytes = gunzipSync(readFileSync(new URL(`0/0/${path}.bin.gz`, v7)));
        const reference = waterfrontBuild(bytes, baseline);
        const candidate = waterfrontBuild(bytes, current);
        for (const [{ freshTile, run }, expectedTerrain, expectedBank] of [
          // Baseline rebased to the batch-124 checkpoint, which already has the pool terrain and coping bank.
          [reference, poolTerrainTriangles, copingBankTriangles], [candidate, poolTerrainTriangles, copingBankTriangles],
        ]) {
          const output = run(await freshTile());
          assert.equal(output.find(mesh => mesh.key === 'gnd.terrain').indices.length / 3, expectedTerrain);
          assert.equal(output.find(mesh => mesh.key === 'gnd.bank').indices.length / 3, expectedBank);
        }
        const { cpuRatio, wallRatio, wallRatioQuartiles, builds, addedWallPercent, referenceStats, candidateStats } =
          await measureWaterfrontBudget(reference, candidate, slowdown / 100);
        site.diagnostic(`0/0/${path}: ${builds} first builds per variant, ${addedWallPercent.toFixed(2)}% injected wall delay; ` +
          `paired wall p50 ratio ${wallRatio.toFixed(3)}, CPU ratio ${cpuRatio.toFixed(3)}; ` +
          `paired wall IQR ${wallRatioQuartiles.map(ratio => ratio.toFixed(3)).join('–')}; ` +
          `candidate ${format(candidateStats)}; reference ${WATERFRONT_BASELINE.slice(0, 7)} ${format(referenceStats)}`);
        assert.ok(wallRatio <= WATERFRONT_WALL_RATIO_LIMIT || cpuRatio <= WATERFRONT_CPU_RATIO_FLOOR,
          `${name}: paired wall p50 ratio ${wallRatio.toFixed(3)} exceeds ${WATERFRONT_WALL_RATIO_LIMIT} ` +
          `with CPU ratio ${cpuRatio.toFixed(3)} above ${WATERFRONT_CPU_RATIO_FLOOR}`);
      });
    }
  });
});
