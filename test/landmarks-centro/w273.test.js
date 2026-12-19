import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { collectSurveyControls, surveySites as nationalSurveySites } from '../../client/landmarks/audit/survey-controls.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { indexLandmarks, loadLandmarkSources } from '../../client/engine/landmarks.js';
import { tileKey } from '../../client/engine/lod.js';
import { buildTerrain } from '../../client/ground/build.js';
import { CENTRO_DAMS, archBow, damForTile, damPoint, damShoreWidth, damStations, fitDamSurface } from
  '../../client/landmarks/centro/dam-sites.js';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import plugin from '../../client/landmarks/centro/plugin.js';
import { W273_SURVEY } from '../../client/landmarks/centro/w273-data.js';
import { collectW273Survey, surveySites } from '../../client/landmarks/centro/w273-survey.mjs';
import { fallbackTerrain, seaMesh } from '../../client/workers/fallback.js';
import { loadDependencies, matchLandmark } from '../../pipeline/bake/inputs.js';
import { BF, TILE_SIZE } from '../../shared/enums.js';
import { l2CellOf, project, tileOf } from '../../shared/geo.js';
import { decodeTile, encodeTile } from '../../shared/tilecodec.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { cameraDefinitions, createSurfaceReader, meshHit, occlusion, readDamTile, wallStation, zonePoint } from './w273-evidence.mjs';
import { traceCamera } from './w273-rays.mjs';

const ctx = { THREE, settings: { quality: 'high' } };
const hasTiles = CENTRO_DAMS.every(dam => existsSync(`data/tiles-v10/0/0/${tileOf(0, ...dam.origin).join('/')}.bin.gz`));
const hasFeatures = existsSync('data/features-v4/0');
const cameras = JSON.parse(readFileSync(new URL('./w273-cameras.json', import.meta.url), 'utf8'));

class Attribute {
  constructor(array, itemSize, normalized = false) {
    Object.assign(this, { array, itemSize, normalized });
  }
}

function liveMesh({ key, positions, normals, indices }) {
  return {
    userData: { meshKey: key },
    geometry: {
      attributes: { position: new Attribute(positions, 3), normal: new Attribute(normals, 3) },
      index: new Attribute(indices, 1),
      getAttribute(name) { return this.attributes[name]; },
      setAttribute(name, value) { this.attributes[name] = value; },
      setIndex(value) { this.index = value; },
      computeVertexNormals() { assert.fail('The live source may store normals in Int8Array'); },
    },
  };
}

function meshBuffers(mesh) {
  return { positions: mesh.geometry.attributes.position.array, indices: mesh.geometry.index?.array };
}

function drawStats(level) {
  let triangles = 0, draws = 0;
  const materials = new Set();
  level.traverse(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 *
      (mesh.isInstancedMesh ? mesh.count : 1);
    materials.add(mesh.material);
    for (const attr of Object.values(mesh.geometry.attributes)) {
      assert.equal(attr.count, mesh.geometry.attributes.position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
  });
  return { triangles, draws, materials: materials.size };
}

test('the three dam controls reproduce from exact OSM features and mount through the engine', {
  skip: !hasFeatures && 'Local features-v4 extract unavailable',
}, async t => {
  assert.deepEqual(await collectW273Survey(), W273_SURVEY);
  const selected = new Set(surveySites.map(({ id }) => id));
  const national = nationalSurveySites.filter(({ id }) => selected.has(id));
  assert.deepEqual(national, surveySites);
  const audit = await collectSurveyControls(national, 'data/features-v4');
  const { entries, byTile } = indexLandmarks(await loadLandmarkSources());
  for (const { control, buildingCells, site } of audit) {
    const [id, zone, east, north] = control;
    const entry = entries.get(id), dam = CENTRO_DAMS.find(dam => dam.id === id);
    assert.equal(zone, 0);
    assert.deepEqual([east, north], dam.origin);
    assert.ok(Math.hypot(entry.e - east, entry.n - north) < .001);
    const key = tileKey(zone, 0, ...tileOf(0, east, north));
    assert.ok(byTile.get(key).includes(entry));
    assert.deepEqual(entry.osmIds, [dam.plant]);
    assert.equal(getLandmarkParts(id).find(part => part.role === 'powerhouse').ref, 'b/' + dam.plant);
    assert.deepEqual(getLandmarkParts(id).filter(part => part.role === 'spillway').map(part => part.ref),
      site.refs.slice(-2));
    assert.equal(buildingCells.get(dam.plant).length, 1);
    t.diagnostic(`${id} mount ${key}; audit ${JSON.stringify(control)}; building cell ${buildingCells.get(dam.plant)[0]}`);
  }
});

for (const dam of CENTRO_DAMS) {
  test(`${dam.name} preserves the crest and surveyed wall height at all three LOD tiers`, t => {
    const lod = createLandmark(dam.id, { ...ctx, groundZ: dam.crest - 7 });
    try {
      assert.deepEqual(lod.levels.map(({ distance }) => distance), [0, 255, 660]);
      assert.deepEqual(lod.levels.map(({ object }) => object.visible), [true, false, false]);
      const costs = lod.levels.map(({ object }, tier) => {
        assert.equal(object.position.y, 7 - dam.crest);
        const path = damStations(dam, [6, 17, 38][tier]);
        const rows = [10, 6, 4][tier];
        const down = object.children.find(child => child.name === 'Downstream concrete face');
        const up = object.children.find(child => child.name === 'Upstream concrete face');
        const { positions: d, indices } = meshBuffers(down);
        const { positions: u } = meshBuffers(up);
        assert.equal(d.length, 3 * rows * path.length);
        assert.equal(indices.length, 6 * (rows - 1) * (path.length - 1));
        assert.ok(indices.every(index => index < d.length / 3));
        assert.deepEqual([path[0], path.at(-1)], [0, dam.length]);
        let length = 0, previous;
        for (const [i, s] of path.entries()) {
          const top = 3 * ((i + 1) * rows - 1);
          const centreOffset = -archBow(dam, s) + (dam.halfWidth - damShoreWidth(dam, s)) / 2;
          const [x, y, z] = damPoint(dam, s, centreOffset, dam.crest);
          assert.ok(Math.hypot((d[top] + u[top]) / 2 - x, (d[top + 2] + u[top + 2]) / 2 - z) < .001);
          assert.ok(Math.abs(d[top + 1] - y) < .00004);
          const [routeX, , routeZ] = damPoint(dam, s, 0, 0);
          if (previous) length += Math.hypot(routeX - previous[0], routeZ - previous[1]);
          previous = [routeX, routeZ];
        }
        assert.ok(Math.abs(length - dam.length) < .04);
        if (dam.bankSpillways) {
          assert.ok(path.some(station => damShoreWidth(dam, station) > dam.halfWidth + .5));
        }
        const toe = path.indexOf(dam.length * dam.toe) * rows * 3;
        assert.ok(Math.abs(d[toe + 1] - (dam.crest - dam.height)) < .00002);
        const stats = drawStats(object);
        assert.ok(stats.triangles < 9000 && stats.draws <= 9 && stats.materials === 4);
        return stats;
      });
      assert.ok(costs[0].triangles > costs[1].triangles && costs[1].triangles > costs[2].triangles);
      t.diagnostic(costs.map(({ triangles, draws }) => `${triangles} tris / ${draws} draws`).join(', '));
      for (const quality of ['low', 'medium', 'ultra']) {
        const result = createLandmark(dam.id, { THREE, settings: { quality } }, 0);
        try {
          assert.ok(drawStats(result).triangles <= 11_000);
        } finally { disposeLandmark(result); }
      }
    } finally { disposeLandmark(lod); }
  });
}

test('v10 ground and landmark meshes expose at least 70% of each dam from downstream', {
  skip: !hasTiles && 'Local v10 tiles unavailable',
}, async t => {
  const reader = createSurfaceReader();
  assert.deepEqual(cameras, cameraDefinitions());
  for (const [i, dam] of CENTRO_DAMS.entries()) {
    const [down, crest, aerial] = cameras.slice(i * 3, i * 3 + 3);
    for (const camera of [down, crest, aerial]) {
      const [e, n] = project(0, camera.lon, camera.lat);
      assert.ok(camera.h - await reader.height(e, n) > (camera === crest ? 1.65 : 9), camera.name);
    }
    const [e, n] = project(0, crest.lon, crest.lat);
    assert.ok(Math.abs(await reader.height(e, n, false, ['gnd.asphalt']) - (dam.crest - .08)) < .005);
    const model = createLandmark(dam.id, ctx, 1);
    try {
      const group = model.children[0];
      const face = group.children.find(child => child.name === 'Downstream concrete face');
      const wall = meshBuffers(face);
      const otherMeshes = group.children.filter(child => child !== face && !child.isInstancedMesh).map(meshBuffers);
      const [e, n] = project(0, down.lon, down.lat);
      const ray = [e - dam.origin[0], down.h, dam.origin[1] - n];
      const stations = damStations(dam, 17), rows = 6;
      const s = wallStation(dam);
      const target = stations.reduce((best, station, i) => Math.abs(station - s) < Math.abs(stations[best] - s) ? i : best, 0);
      const first = target * rows * 3;
      const referenceHeight = dam.bankSpillways ? 136 : dam.height;
      let blockedBefore = 0;
      const samples = 14;
      // Vaults at Aguieira meet the road apron slightly below the roadway.
      const topFraction = dam.piers ? .022 : .003;
      const bottomFraction = topFraction + .707;
      for (let j = 0; j < samples; j++) {
        const y = dam.crest - referenceHeight * (bottomFraction - .707 * j / (samples - 1));
        assert.ok(y > wall.positions[first + 1], dam.id);
        let k = first;
        while (wall.positions[k + 4] < y) k += 3;
        const f = (y - wall.positions[k + 1]) / (wall.positions[k + 4] - wall.positions[k + 1]);
        const point = [0, 1, 2].map(axis => wall.positions[k + axis] +
          f * (wall.positions[k + axis + 3] - wall.positions[k + axis]));
        const through = point.map((value, axis) => value + .002 * (value - ray[axis]));
        assert.ok(meshHit(wall, ray, through, true), `${dam.id} back-facing or absent at ${y.toFixed(2)} m`);
        assert.ok(!meshHit(wall, ray, point), `${dam.id} self-occluded at ${y.toFixed(2)} m`);
        assert.ok(!otherMeshes.some(mesh => meshHit(mesh, ray, point)),
          `${dam.id} screened by its ancillary geometry at ${y.toFixed(2)} m`);
        const hits = await occlusion(reader, down, zonePoint(dam, point));
        blockedBefore += Number(hits.before > 0);
        assert.equal(hits.after, 0, `${dam.id} ${y.toFixed(2)} m screened by ${hits.occluders}`);
      }
      assert.ok(blockedBefore >= 4, dam.id);
      t.diagnostic(`${dam.id}: ${blockedBefore} → 0 blocked of ${samples} rays; lowest exposed point ` +
        `${(dam.crest - referenceHeight * bottomFraction).toFixed(2)} m ASL, ` +
        `${(referenceHeight * .707).toFixed(2)} m verified vertical span`);
    } finally { disposeLandmark(model); }
  }
});

test('older L0 and unaffected surfaces use the same bounded terrain hook', { skip: !hasTiles }, t => {
  const editions = new Set();
  for (const dam of CENTRO_DAMS) for (const edition of ['v5', 'v6', 'v7', 'v8', 'v10']) {
    const [e, n] = zonePoint(dam, damPoint(dam, dam.toe * dam.length, 38, 0));
    const tile = readDamTile(0, ...tileOf(0, e, n), edition);
    if (!tile) continue;
    assert.equal(damForTile(tile), dam);
    assert.equal(damForTile({ ...tile, level: 1 }), undefined);
    const terrain = buildTerrain(tile, { detail: 1 }).meshes.find(mesh => mesh.key === 'gnd.terrain');
    const fitted = fitDamSurface(dam, tile, terrain.positions, 'terrain');
    assert.ok(fitted.every(Number.isFinite));
    assert.notEqual(fitted, terrain.positions);
    assert.equal(fitDamSurface(dam, tile, new Float32Array([-3000, 120, -3000]), 'terrain')[1], 120);
    editions.add(edition);
  }
  t.diagnostic(`Decoded editions: ${[...editions].join(', ')}`);
});

test('the plugin edits live attributes and restores original ownership', () => {
  const dam = CENTRO_DAMS[0];
  const crest = dam.toe * dam.length;
  const [e, n] = zonePoint(dam, damPoint(dam, crest, 35, 0));
  const [x, y] = tileOf(0, e, n), tile = { zone: 0, level: 0, originX: x * 512, originY: y * 512, size: 512 };
  const make = (key, coordinates, elements) => {
    const mesh = liveMesh({ key, positions: new Float32Array(coordinates),
      normals: new Int8Array(coordinates.map((_, i) => i % 3 === 1 ? 127 : 0)), indices: new Uint32Array(elements) });
    const { attributes, index } = mesh.geometry;
    attributes.normal.normalized = true;
    return { ...attributes, index, mesh };
  };
  const px = e - tile.originX, pz = tile.originY - n;
  const town = make('gnd.terrain', [px, 94, pz, px - 1, 96, pz, px, 92, pz + 1, px, 74, pz], [0, 1, 2, 0, 3, 1]);
  const water = make('gnd.water', [px, 92, pz, px - 1, 98, pz, px, 90, pz + 1], [0, 1, 2]);
  const group = { children: [town.mesh, water.mesh] };
  plugin.init({ THREE: { BufferAttribute: Attribute } });
  try {
    plugin.onTileAdded('test', group, tile);
    const changed = town.mesh.geometry.attributes.position.array;
    assert.ok(changed[1] < 40);
    assert.ok(Math.abs(changed[1] - changed[10] - 20) < .00001);
    assert.equal(town.mesh.geometry.index, town.index);
    assert.ok(town.mesh.geometry.attributes.normal.normalized);
    assert.ok(town.mesh.geometry.attributes.normal.array instanceof Int8Array);
    assert.equal(water.mesh.geometry.index.array.length, 0);
    assert.equal(town.position.array[1], 94);
    plugin.onTileAdded('test', group, tile);
    assert.ok(town.mesh.geometry.attributes.position.array[1] < 40);
    plugin.onTileRemoved('test');
    assert.equal(town.mesh.geometry.attributes.position, town.position);
    assert.equal(town.mesh.geometry.attributes.normal, town.normal);
    assert.equal(water.mesh.geometry.index, water.index);
  } finally { plugin.dispose(); }
});

function backdropFor(dam) {
  const meshes = [];
  for (const [level, reach] of [[1, 2], [2, 2], [3, 4]]) {
    const [tx, ty] = tileOf(level, ...dam.origin), size = TILE_SIZE[level];
    for (let x = tx - reach; x <= tx + reach; x++) for (let y = ty - reach; y <= ty + reach; y++) {
      const tile = readDamTile(level, x, y);
      if (!tile && level < 3) continue;
      const surface = tile ? fallbackTerrain(tile) : seaMesh(level);
      meshes.push({ positions: surface.positions, indices: surface.indices, originX: x * size, originY: y * size, kind: 1 });
    }
  }
  return meshes;
}

// Conservative clearance: any triangle which could be within 3 m in plan
// contributes its highest point to the envelope.
function nearbyCeiling(meshes, east, north) {
  let high = -Infinity;
  for (const { positions: p, indices, originX, originY } of meshes) {
    const x = east - originX, z = originY - north;
    for (let i = 0; i < (indices?.length ?? p.length / 3); i += 3) {
      const a = 3 * (indices?.[i] ?? i), b = 3 * (indices?.[i + 1] ?? i + 1), c = 3 * (indices?.[i + 2] ?? i + 2);
      if (Math.min(p[a], p[b], p[c]) > x + 3 || Math.max(p[a], p[b], p[c]) < x - 3 ||
          Math.min(p[a + 2], p[b + 2], p[c + 2]) > z + 3 ||
          Math.max(p[a + 2], p[b + 2], p[c + 2]) < z - 3) continue;
      high = Math.max(high, p[a + 1], p[b + 1], p[c + 1]);
    }
  }
  return high;
}

for (const [i, dam] of CENTRO_DAMS.entries()) test(`${dam.name} streams valid normals and closed terrain at all verify poses`, {
  skip: !hasTiles && 'Local v10 tiles unavailable',
}, async t => {
  const reader = createSurfaceReader();
  const shots = cameras.slice(i * 3, i * 3 + 3);
  const eye = shots.map(({ lon, lat }) => project(0, lon, lat));
  const [west, south, east, north] = dam.bounds;
  const [x0, y0] = tileOf(0, Math.min(west, ...eye.map(p => p[0])), Math.min(south, ...eye.map(p => p[1])));
  const [x1, y1] = tileOf(0, Math.max(east, ...eye.map(p => p[0])), Math.max(north, ...eye.map(p => p[1])));
  const before = [], after = [], edited = new Map();
  let floatNormals = 0, packedNormals = 0, minNormal = Infinity;
  plugin.init({ THREE: { BufferAttribute: Attribute } });
  try {
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const { tile, original } = await reader.tileAt(x * 512 + 256, y * 512 + 256);
      const { originX, originY } = tile;
      const children = original.map(liveMesh);
      const key = `0/0/${x}/${y}`;
      plugin.onTileAdded(key, { children }, tile);
      for (const [j, mesh] of children.entries()) {
        const source = original[j], buffers = meshBuffers(mesh);
        const normal = mesh.geometry.attributes.normal;
        if (buffers.positions !== source.positions) {
          const packed = source.normals instanceof Int8Array;
          assert.equal(normal.array.constructor, source.normals.constructor);
          assert.equal(normal.normalized, false);
          if (source.key !== 'gnd.water') assert.equal(buffers.indices, source.indices);
          if (source.key === 'gnd.terrain') {
            const vertices = buffers.positions;
            const extent = [Infinity, Infinity, -Infinity, -Infinity];
            for (let k = 0; k < vertices.length; k += 3) {
              if (vertices[k + 1] === source.positions[k + 1]) continue;
              const e = originX + vertices[k], n = originY - vertices[k + 2];
              extent[0] = Math.min(e, extent[0]);
              extent[1] = Math.min(n, extent[1]);
              extent[2] = Math.max(e, extent[2]);
              extent[3] = Math.max(n, extent[3]);
            }
            edited.set(`${x}/${y}`, extent);
          }
          for (let k = 0; k < normal.array.length; k += 3) {
            const length = Math.hypot(normal.array[k], normal.array[k + 1], normal.array[k + 2]) / (packed ? 127 : 1);
            assert.ok(Number.isFinite(length) && length > .5, `${key} ${source.key} vertex ${k / 3}: ${length}`);
            minNormal = Math.min(minNormal, length);
            if (packed) packedNormals++;
            else floatNormals++;
          }
        }
        const water = source.key === 'gnd.water' || source.key === 'ocean.lake';
        const meta = { originX, originY, kind: water ? 2 : 1, doubleSide: water };
        before.push({ ...meta, positions: source.positions, indices: source.indices });
        after.push({ ...meta, ...buffers });
      }
      plugin.onTileRemoved(key);
    }
  } finally { plugin.dispose(); }
  assert.ok(edited.size > 0 && floatNormals > 0 && packedNormals > 0);
  t.diagnostic(`${floatNormals} float and ${packedNormals} packed normals, minimum decoded length ${minNormal.toFixed(5)}`);

  const backdrop = backdropFor(dam);
  // Exclude the background around moved L0 vertices and their incident faces.
  // Untouched upstream terrain may use the coarser streaming backdrop.
  const inCut = (e, n) => {
    const b = edited.get(tileOf(0, e, n).join('/'));
    return b && e >= b[0] - 8 && e <= b[2] + 8 && n >= b[1] - 8 && n <= b[3] + 8;
  };
  for (const [j, camera] of shots.entries()) {
    const [e, n] = eye[j];
    const distance = Math.hypot(e - dam.origin[0], n - dam.origin[1]);
    const lodDistance = Math.hypot(distance, camera.h - dam.crest);
    const model = createLandmark(dam.id, { ...ctx, THREE: adapter }, lodDistance < 255 ? 0 : lodDistance < 660 ? 1 : 2);
    try {
      const solids = partsFor(model).filter(part => part.triangles).map(({ triangles }) => ({
        positions: triangles.flat(2), originX: dam.origin[0], originY: dam.origin[1], kind: 3,
      }));
      if (j === 0) {
        assert.ok(distance >= 300 && distance <= 500, camera.name);
        const ground = Math.max(await reader.height(e, n, true, ['gnd.terrain']),
          await reader.height(e, n, false, ['gnd.terrain']));
        const eyeTile = await reader.tileAt(e, n);
        const buildings = buildBuildings(eyeTile.tile, { detail: 0, infillPlan: [] })
          .map(mesh => ({ ...mesh, originX: eyeTile.tile.originX, originY: eyeTile.tile.originY }));
        const clearance = camera.h - nearbyCeiling([...before, ...after, ...solids, ...buildings], e, n);
        assert.ok(Number.isFinite(ground) && camera.h - ground >= 2, camera.name);
        assert.ok(Number.isFinite(clearance) && clearance >= 3, camera.name);
        t.diagnostic(`${distance.toFixed(2)} m from the anchor, ${(camera.h - ground).toFixed(2)} m above L0, ` +
          `${clearance.toFixed(2)} m geometry clearance within 3 m in plan`);
      }
      const baseline = traceCamera(camera, before);
      const local = traceCamera(camera, [...after, ...solids]);
      const background = traceCamera(camera, backdrop, inCut);
      let holes = 0, escaped = 0, damHits = 0;
      for (let k = 0; k < local.hits.length; k++) {
        if (local.hits[k]) {
          damHits += Number(local.hits[k] === 3);
          continue;
        }
        holes += Number(Boolean(baseline.hits[k]));
        if (!background.hits[k] && local.belowHorizon(k)) escaped++;
      }
      assert.equal(holes, 0, camera.name + ' lost local surface coverage');
      assert.equal(escaped, 0, camera.name + ' let a ray escape beneath the horizon');
      assert.ok(damHits > 100, camera.name + ' missed the dam');
      if (j === 2) {
        const absent = traceCamera(camera, after.filter(mesh => !edited.has(tileOf(0, mesh.originX, mesh.originY).join('/'))));
        assert.ok(baseline.hits.some((kind, k) => kind && !absent.hits[k] && !background.hits[k]),
          'Negative control must detect a missing edited tile');
      }
      t.diagnostic(`${camera.name}: ${local.hits.length} rays, ${damHits} dam hits, ${holes} local holes, ${escaped} below horizon`);
    } finally { disposeLandmark(model); }
  }
});

test('each exact powerhouse and crest-way claim round-trips through local v10', {
  skip: !hasTiles && 'Local v10 tiles unavailable',
}, async t => {
  const { landmarkIndex } = await loadDependencies({ terrain: 'none' });
  for (const dam of CENTRO_DAMS) {
    const [tx, ty] = tileOf(0, ...dam.origin);
    const tiles = [];
    for (let x = tx - 1; x <= tx + 1; x++) for (let y = ty - 1; y <= ty + 1; y++) {
      const tile = readDamTile(0, x, y);
      if (tile) tiles.push(tile);
    }
    const entry = LANDMARKS.find(({ id }) => id === dam.id);
    assert.equal(landmarkIndex.lines.get(`0/${dam.road}`), entry.id);
    const owner = tiles.find(tile => tile.buildings.some(b => b.id === dam.plant));
    const roadOwner = tiles.find(tile => tile.roads.some(r => r.id === dam.road));
    assert.ok(owner && roadOwner, dam.id);
    const building = owner.buildings.find(b => b.id === dam.plant);
    assert.equal(matchLandmark(landmarkIndex, 0, building), entry.id);
    const options = { detail: 0, infillPlan: [] };
    const published = { ...owner, buildings: [building] };
    if (building.landmark || building.flags & BF.LANDMARK) {
      assert.equal(building.landmark, entry.id);
      assert.ok(building.flags & BF.LANDMARK);
      assert.deepEqual(buildBuildings(published, options), []);
    }
    // Replay the original generic footprint in memory after a v10 rebake.
    const original = { ...published, buildings: [{ ...building, landmark: '', flags: building.flags & ~BF.LANDMARK }] };
    assert.ok(buildBuildings(original, options).length > 0);
    const claimed = decodeTile(encodeTile({ ...original,
      buildings: [{ ...building, landmark: entry.id, flags: building.flags | BF.LANDMARK }],
    }));
    assert.equal(claimed.buildings[0].landmark, entry.id);
    assert.ok(claimed.buildings[0].flags & BF.LANDMARK);
    assert.deepEqual(buildBuildings(claimed, options), []);
    const road = roadOwner.roads.find(r => r.id === dam.road);
    if (road.landmarkId) assert.equal(road.landmarkId, entry.id);
    const plainRoad = { ...road, landmarkId: undefined };
    const roadBase = decodeTile(encodeTile({ ...roadOwner, roads: [plainRoad] })).roads[0];
    assert.equal(roadBase.landmarkId, undefined);
    const roadClaim = decodeTile(encodeTile({ ...roadOwner, roads: [{ ...plainRoad, landmarkId: entry.id }] })).roads[0];
    assert.equal(roadClaim.landmarkId, entry.id);
    assert.deepEqual(roadClaim.pts, roadBase.pts);
    assert.deepEqual(roadClaim.z, roadBase.z);
    assert.equal(roadClaim.width, roadBase.width);
    t.diagnostic(`${dam.id} plant L2 0/${l2CellOf(owner.originX, owner.originY).join('/')}; ` +
      `on-disk plant and road claims: ${building.landmark || 'generic'}, ${road.landmarkId || 'generic'}`);
  }
});
