import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { project } from '../../../shared/geo.js';
import { TILE_SIZE } from '../../../shared/enums.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { CollisionWorld, sampleTerrain } from '../../engine/collision.js';
import { indexLandmarks, loadLandmarkSources } from '../../engine/landmarks.js';
import { selectTiles, tileLeaves } from '../../engine/lod.js';
import { distanceToTileBounds, propDetail } from '../../engine/prop-lod.js';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { cullStreetFixtures } from '../../render/night-lighting.js';
import { buildTilePayload } from '../../workers/tile-worker.js';
import * as buildings from '../../buildings/build.js';
import * as ground from '../../ground/build.js';
import * as props from '../../props/build.js';
import { createPropModels } from '../../props/models.js';
import { build as buildHeritage } from '../../heritage/build.js';
import { createCoastAtlas } from '../atlas.js';
import { build as buildOcean, lowerSeaFloor, prepare as prepareOcean } from '../build.js';
import { createMarinaLights } from '../marina-lights.js';
import { visualTide } from '../waves.js';
import { eyeMarinaSites } from './marina-eye-probe.mjs';
import { oceanModules } from './benchmark-fixture.mjs';

export const marinaCpuPoses = {
  delgada: { ...eyeMarinaSites()['ponta-delgada-portas-night-eye'], ways: [184624028], eyeOffset: 1.7 },
  funchal: { zone: 1, lat: 32.6467346, lon: -16.909304, yaw: 2.3, pitch: -0.035,
    ways: [117194818, 117194819, 28692652], eyeOffset: 1.7, time: 22.5,
    date: localTimeToUtc('2026-06-21', 22.5, timeZoneFor(1)) },
};
const STEP = 1.5, STEPS = 200;
const root = new URL('../../../', import.meta.url);

export function promenadeRoute(tiles, ways, east, north) {
  const pieces = new Map(ways.map(way => [way, []]));
  for (const tile of tiles) for (const line of tile.roads ?? []) {
    if (!pieces.has(line.id)) continue;
    const points = [];
    for (let i = 0; i < line.pts.length; i += 2) {
      points.push([tile.originX + line.pts[i], tile.originY + line.pts[i + 1]]);
    }
    if (points.length > 1) pieces.get(line.id).push(points);
  }
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const path = [];
  for (const fragments of pieces.values()) {
    assert.ok(fragments.length, 'Promenade is present in the v10 bake');
    let way = fragments.pop();
    while (fragments.length) {
      const i = fragments.findIndex(fragment =>
        distance(fragment.at(-1), way[0]) < 0.035 || distance(way.at(-1), fragment[0]) < 0.035);
      assert.ok(i >= 0, 'Promenade fragments share their endpoints');
      const [fragment] = fragments.splice(i, 1);
      if (distance(fragment.at(-1), way[0]) < 0.035) way.unshift(...fragment.slice(0, -1));
      else way.push(...fragment.slice(1));
    }
    const previous = path.at(-1) ?? [east, north];
    if (distance(previous, way[0]) > distance(previous, way.at(-1))) way.reverse();
    if (path.length) assert.ok(distance(previous, way[0]) < 25, 'Promenade connector is local');
    path.push(...way);
  }
  const stations = [0];
  let best = Infinity, start = 0, offsetE = 0, offsetN = 0;
  for (let i = 1; i < path.length; i++) {
    const [x, y] = path[i - 1], [xx, yy] = path[i];
    const dx = xx - x, dy = yy - y, length = Math.hypot(dx, dy);
    stations.push(stations[i - 1] + length);
    if (!length) continue;
    const t = Math.min(1, Math.max(0, ((east - x) * dx + (north - y) * dy) / (length * length)));
    const de = east - x - t * dx, dn = north - y - t * dy;
    if (de * de + dn * dn >= best) continue;
    best = de * de + dn * dn;
    start = stations[i - 1] + t * length;
    offsetE = de; offsetN = dn;
  }
  const sign = start > stations.at(-1) / 2 ? -1 : 1;
  assert.ok(Math.max(start, stations.at(-1) - start) >= STEP * STEPS);
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const station = start + sign * i * STEP;
    const index = Math.max(1, stations.findIndex(value => value >= station));
    const t = (station - stations[index - 1]) / (stations[index] - stations[index - 1]);
    const offset = Math.max(0, 1 - i * STEP / 30);
    const [x, y] = path[index - 1], [xx, yy] = path[index];
    return [x + t * (xx - x) + offset * offsetE, y + t * (yy - y) + offset * offsetN];
  });
}

const occluder = key => key === 'gnd.terrain' || key === 'gnd.platform' || key === 'fallback.buildings' ||
  key.startsWith('bld.') || key.startsWith('heritage.wall');
const modules = { ground, buildings, props, plugins: { ocean: buildOcean, heritage: buildHeritage } };

async function fixture(THREE, pose, landmarkTiles) {
  const { zone } = pose, [east, north] = project(zone, pose.lon, pose.lat);
  const atlas = createCoastAtlas(THREE), collision = new CollisionWorld();
  const world = { sampleGround(e, n) { return collision.ground(zone, e, n)?.h ?? null; } };
  const modelCatalog = createPropModels({ THREE, uniforms: { uNight: { value: 1 } }, settings: { quality: 'high' } });
  const scene = new THREE.Scene(), material = new THREE.MeshBasicMaterial();
  const groups = new Map(), tiles = [], objects = [];
  let builtTriangles = 0, landmarkMeshes = 0;
  const buildMs = performance.now();
  for (const node of tileLeaves(selectTiles(zone, east, north, 'high'))) {
    const path = new URL(`data/tiles-v10/${node.key}.bin.gz`, root);
    const size = TILE_SIZE[node.level];
    if (!existsSync(path)) {
      atlas.set(node.key, { ...node, size, sea: true });
      continue;
    }
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    await prepareOcean(tile);
    if (tile.level > 0) {
      atlas.set(node.key, { ...tile, plugins: { ocean: buildOcean(tile).data } });
      continue;
    }
    tiles.push(tile);
    const payload = await buildTilePayload({ ...node, quality: 'high' }, tile, modules);
    collision.add(payload);
    atlas.set(node.key, payload);
    const group = new THREE.Group(), fixtures = [], fixtureModels = [];
    group.position.set(tile.originX - east, 0, north - tile.originY);
    for (const mesh of payload.meshes) {
      if (!occluder(mesh.key)) continue;
      const geometry = new THREE.BufferGeometry();
      const position = mesh.key === 'gnd.terrain' ?
        lowerSeaFloor(mesh.positions, payload.plugins.ocean, tile.size) : mesh.positions;
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
      geometry.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
      geometry.computeBoundingBox();
      geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
      const object = new THREE.Mesh(geometry, material);
      object.userData.meshKey = mesh.key;
      group.add(object);
      builtTriangles += mesh.indices.length / 3;
    }
    for (const batch of payload.instances) {
      if (!batch.model.startsWith('lamp-')) continue;
      const { geometry, material } = modelCatalog[batch.model];
      const object = new THREE.InstancedMesh(geometry, material, batch.matrices.length / 16);
      object.instanceMatrix = new THREE.InstancedBufferAttribute(batch.matrices, 16);
      object.userData.meshKey = 'prop.' + batch.model;
      object.computeBoundingBox();
      const near = object.boundingBox.clone();
      const far = modelCatalog[batch.model + '@far'].geometry;
      object.geometry = far;
      object.computeBoundingBox();
      object.boundingBox.union(near);
      object.geometry = geometry;
      group.add(object);
      fixtures.push(object);
      fixtureModels.push({ object, near: geometry, far });
    }
    for (const { id, e, n, rotationDeg, heightRef, create } of landmarkTiles.get(node.key) ?? []) {
      const x = e - tile.originX, y = n - tile.originY;
      const groundZ = heightRef === 'sea' ? 0 : sampleTerrain(tile.terrain, tile.size, x, y);
      const model = create(id, { THREE, scene, settings: { quality: 'high' }, zone, e, n, groundZ });
      if (!model) continue;
      model.position.set(x, groundZ, -y);
      model.rotation.y -= (rotationDeg ?? 0) * Math.PI / 180;
      model.traverse(child => {
        if (!child.isMesh) return;
        child.userData.meshKey = 'landmark';
        landmarkMeshes++;
      });
      group.add(model);
    }
    scene.add(group);
    groups.set(node.key, { tile, group, fixtures, fixtureModels, far: false });
    objects.push({ key: node.key, payload, group });
  }
  scene.updateMatrixWorld(true);
  const camera = new THREE.PerspectiveCamera(67, 16 / 9, 0.1, 125000);
  camera.rotation.order = 'YXZ';
  const location = promenadeRoute(tiles, pose.ways, east, north);
  const eye = new THREE.Vector3(), local = new THREE.Vector3();
  const targetE = east - 380 * Math.sin(pose.yaw), targetN = north + 380 * Math.cos(pose.yaw);
  const groundStart = world.sampleGround(east, north) ?? 0;
  const heightOffset = pose.h !== undefined ? pose.h - groundStart : pose.eyeOffset;
  const tide = visualTide(new Date(pose.date));
  const wetPoints = location.filter(([e, n]) => collision.ground(zone, e, n)?.water).length;
  console.log('fixture', JSON.stringify({ zone, tiles: tiles.length, builtTriangles, landmarkMeshes,
    path: [location[0], location.at(-1)],
    height: groundStart + heightOffset, wetPoints, buildMs: performance.now() - buildMs }));
  return {
    atlas, world, objects, camera, east, north, tide,
    step(index) {
      const [e, n] = location[index];
      const h = (world.sampleGround(e, n) ?? groundStart) + heightOffset;
      camera.position.set(e - east, h, north - n);
      camera.rotation.set(pose.pitch, Math.atan2(e - targetE, targetN - n), 0);
      camera.updateMatrixWorld();
      for (const entry of groups.values()) {
        const detail = propDetail('high', distanceToTileBounds(e, n, entry.tile), entry.far);
        if (detail.far === entry.far) continue;
        entry.far = detail.far;
        for (const model of entry.fixtureModels) model.object.geometry = detail.far ? model.far : model.near;
      }
      cullStreetFixtures(groups, camera, 'high', eye, local);
      atlas.update(zone, e, n);
    },
  };
}

const summary = values => {
  const sorted = values.slice().sort((a, b) => a - b);
  return { mean: values.reduce((a, b) => a + b, 0) / sorted.length,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1], max: sorted.at(-1) };
};

async function run(THREE, pose, landmarkTiles, variants) {
  const { atlas, world, objects, camera, east, north, tide, step } = await fixture(THREE, pose, landmarkTiles);
  let triangles = 0, casts = 0;
  const originalTriangle = THREE.Ray.prototype.intersectTriangle;
  const originalCast = THREE.Raycaster.prototype.intersectObject;
  const contexts = variants.map(([name, create]) => {
    const lights = create(atlas, THREE, world);
    const t0 = performance.now();
    for (const { key, payload, group } of objects) lights.set(key, payload, group);
    console.log('selector set', name, (performance.now() - t0).toFixed(2) + ' ms');
    return { name, lights, timed: [], triangles: [], casts: [], selected: [], digests: [] };
  });
  function update(ctx, measure, captureWork) {
    const start = performance.now();
    ctx.lights.update(pose.zone, east, north, camera, tide, 1, 10.5, 'high');
    if (measure) ctx.timed.push(performance.now() - start);
    if (!captureWork) return;
    const { oMarinaLightCount, oMarinaLightLobes } = ctx.lights.uniforms;
    ctx.triangles.push(triangles);
    ctx.casts.push(casts);
    ctx.selected.push(oMarinaLightCount.value);
    ctx.digests.push(Array.from(oMarinaLightLobes.value.slice(0, oMarinaLightCount.value * 4)));
  }
  try {
    // Measure the real update without the counter inserted into each triangle call.
    for (let round = 0; round < 2; round++) {
      step(0);
      for (const ctx of contexts) update(ctx, false, false);
      for (let i = 1; i <= STEPS; i++) {
        step(i);
        for (let j = 0; j < contexts.length; j++) update(contexts[(i + j + round) % contexts.length], round === 1, false);
      }
    }
    THREE.Ray.prototype.intersectTriangle = function (...args) {
      triangles++;
      return originalTriangle.apply(this, args);
    };
    THREE.Raycaster.prototype.intersectObject = function (...args) {
      casts++;
      return originalCast.apply(this, args);
    };
    step(0);
    for (const ctx of contexts) update(ctx, false, false);
    for (let i = 1; i <= STEPS; i++) {
      step(i);
      for (const ctx of contexts) {
        triangles = casts = 0;
        update(ctx, false, true);
      }
    }
  } finally {
    THREE.Ray.prototype.intersectTriangle = originalTriangle;
    THREE.Raycaster.prototype.intersectObject = originalCast;
  }
  const base = contexts[0].timed;
  const reference = summary(base);
  for (const ctx of contexts) {
    const timing = summary(ctx.timed);
    const ratios = ctx.timed.map((value, i) => value / base[i]).sort((a, b) => a - b);
    console.log(ctx.name, JSON.stringify({ timing, ratioToPreW281: {
      mean: timing.mean / reference.mean, p95: timing.p95 / reference.p95,
      medianPaired: ratios[ratios.length / 2],
    }, triangles: summary(ctx.triangles), casts: summary(ctx.casts), selected: summary(ctx.selected) }));
  }
  const old = contexts.find(ctx => ctx.name === 'round-1');
  const current = contexts.find(ctx => ctx.name === 'current');
  if (old && current) console.log('matching column buffers', current.digests.filter((list, i) =>
    list.length === old.digests[i].length && list.every((value, j) => value === old.digests[i][j])).length, '/', STEPS);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [threePath, roundOnePath, siteName] = process.argv.slice(2);
  if (!threePath) throw new Error('Usage: node client/ocean/tools/marina-cpu.mjs <local three r170 module path> [round-one module path] [delgada|funchal]');
  const THREE = await import(pathToFileURL(threePath).href);
  assert.equal(THREE.REVISION, '170', 'Use the same Three.js revision as the game');
  const baseline = await oceanModules(true, 'b3a9cf3', false, ['marina-lights']);
  const variants = [['pre-W281', baseline.createMarinaLights]];
  if (roundOnePath && roundOnePath !== '-') {
    variants.push(['round-1', (await import(pathToFileURL(roundOnePath).href)).createMarinaLights]);
  }
  variants.push(['current', createMarinaLights]);
  const { byTile } = indexLandmarks(await loadLandmarkSources());
  for (const [site, pose] of Object.entries(marinaCpuPoses)) {
    if (siteName && siteName !== site) continue;
    console.log(site, 'Three.js r' + THREE.REVISION);
    await run(THREE, pose, byTile, variants);
  }
}
