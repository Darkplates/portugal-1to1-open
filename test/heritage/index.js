import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, MAT, PT, RF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { decodeTile, emptyTile, encodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { inPolygon } from '../../client/engine/collision.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { LANDMARKS as southernLandmarks } from '../../client/landmarks/sul/registry.js';
import { build, findFacade, MATERIAL, PRESETS, stations } from '../../client/heritage/build.js';
import { demoTile } from '../../client/heritage/demo.js';
import { resolveLayeredWalls } from '../../client/heritage/layered-walls.js';
import { createHeritagePlugin, patchRotor } from '../../client/heritage/plugin.js';
import { footprint, paletteAt, roadIndex } from '../../client/heritage/site.js';
import { selection, SITES } from '../../client/heritage/sites.js';
import { CASTLE_WALLS, OTHER_FAITHS, PILLORIES } from '../../client/heritage/source-features.js';
import { deduplicateWallSegments, landmarkForWall, wallFragments, wallMeshPrefix } from '../../client/heritage/wall-masks.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';

const flat = (...values) => Float32Array.from(values);
const road = (id, cls, width, pts, flags = 0) => ({
  id, cls, width, pts: Float32Array.from(pts), z: new Float32Array(pts.length / 2), flags,
});
const simpleTile = (data = {}) => ({ zone: 0, level: 0, x: 0, y: 0, size: 512, ...data });

function assertGeometry(mesh) {
  const { positions, normals, colors, indices, attrs } = mesh;
  assert.ok(positions.length > 0);
  assert.equal(positions.length, normals.length);
  assert.equal(positions.length, colors.length);
  assert.equal(indices.length % 3, 0);
  assert.ok(positions.every(Number.isFinite));
  assert.ok(normals.every(Number.isFinite));
  const vertices = positions.length / 3;
  assert.ok(indices.every(index => index < vertices));
  for (let i = 0; i < normals.length; i += 3) {
    assert.ok(Math.abs(Math.hypot(normals[i], normals[i + 1], normals[i + 2]) - 1) < 1e-6);
  }
  for (const { array, itemSize } of Object.values(attrs ?? {})) {
    assert.equal(array.length, vertices * itemSize);
    assert.ok(array.every(Number.isFinite));
  }
}

test('all archetypes, point features, gates and LODs emit bounded meshes', () => {
  const tile = demoTile();
  tile.buildings.push({ ...tile.buildings[1], archetype: ARCH.WINDMILL, id: -17 });
  const expected = ['church', 'chapel', 'monastery', 'fortification', 'windmillBuilding',
    'windmillPoint', 'pillory', 'cityWall'];
  for (const [quality, preset] of Object.entries(PRESETS)) {
    const result = build(tile, { quality });
    for (const kind of expected) assert.equal(result.data.counts[kind], 1, kind);
    assert.equal(result.data.gates, 1);
    assert.ok(result.meshes.length <= 2);
    assert.ok(result.meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0) <= preset.limit);
    assert.ok(result.data.triangles.church <= 2000);
    assert.ok(result.data.triangles.chapel <= 650);
    assert.ok(result.data.triangles.monastery <= 900);
    assert.ok(result.data.triangles.fortification <= 1800);
    assert.ok(result.data.triangles.windmillBuilding <= 850);
    assert.ok(result.data.triangles.windmillPoint <= 850);
    assert.ok(result.data.triangles.pillory <= 320);
    assert.ok(result.data.triangles.cityWall <= 5000);
    assert.equal(result.meshes.some(mesh => mesh.key === MATERIAL.rotor), quality !== 'low');
    for (const mesh of result.meshes) assertGeometry(mesh);
  }
  const far = build(tile, { level: 1 });
  assert.equal(far.meshes.length, 1);
  assert.deepEqual(Object.keys(far.data.counts), ['church', 'chapel', 'monastery', 'fortification', 'windmillBuilding', 'cityWall']);
  const near = build(tile).data.triangles;
  for (const [kind, tris] of Object.entries(far.data.triangles)) assert.ok(tris < near[kind], kind);
  assert.deepEqual(build(tile, { level: 2 }), {});
});

test('street-facing end is stable across reversed winding and beats a closer side street', () => {
  const ring = flat(0, 0, 10, 0, 10, 24, 0, 24);
  const reverse = flat(0, 0, 0, 24, 10, 24, 10, 0, 0, 0);
  const roadAlong = road(2, ROAD.FOOTWAY, 2, [-1, 0, -1, 24]);
  const south = road(1, ROAD.RESIDENTIAL, 4, [-6, -6, 20, -6]);
  const north = road(1, ROAD.RESIDENTIAL, 4, [-6, 29, 20, 29]);
  for (const footprint of [ring, reverse]) {
    assert.equal(findFacade(footprint, roadIndex([roadAlong, south])).ny, -1);
    assert.equal(findFacade(footprint, roadIndex([roadAlong, north])).ny, 1);
    assert.equal(findFacade(footprint, roadIndex([south]), (x, y) => y > 24).ny, 1);
  }
  const oblique = flat(2, 1, 10, 7, -4.4, 26.2, -12.4, 20.2);
  const f = findFacade(oblique, roadIndex([road(3, ROAD.PEDESTRIAN, 2, [0, -4, 15, 7.25])]));
  assert.ok(f.nx > 0.59 && f.ny < -0.79);
  assert.equal(findFacade(flat(0, 0, 1, 1, 2, 2)), null);
});

test('gate contour has a passage and excludes bridges, tunnels and other layers', () => {
  const wall = road(100, ROAD.CITY_WALL, 2, [10, 20, 25, 20, 40, 20]);
  const path = road(200, ROAD.RESIDENTIAL, 4, [25, 10, 25, 20, 25, 30]);
  const withGate = build(simpleTile({ roads: [wall, path] }));
  assert.equal(withGate.data.gates, 1);
  const top = withGate.meshes[0].positions;
  let crown = false;
  for (let i = 0; i < top.length; i += 3) {
    if (Math.abs(top[i] - 25) >= 0.015 || Math.abs(top[i + 2] + 20) > 1.1) continue;
    assert.ok(top[i + 1] > 3.2);
    if (top[i + 1] < 4.4) crown = true;
  }
  assert.ok(crown, 'there must be a curved soffit vertex above the passage');
  for (const edit of [{ flags: RF.BRIDGE }, { flags: RF.TUNNEL }, { layer: 1 }]) {
    assert.equal(build(simpleTile({ roads: [wall, { ...path, ...edit }] })).data.gates, 0);
  }
  assert.deepEqual(build(simpleTile({ roads: [wall, path] }), { landmarkWallIds: [100] }), {});
});

test('merlons have uniform pitch and half-open ownership at a tile seam', () => {
  assert.deepEqual(stations(10, 2.5, 1), [1, 3.5, 6, 8.5]);
  assert.deepEqual(stations(10, 2.5, -0.4, 0.6).map(x => Math.round(x * 10)), [-4, 21, 46, 71, 96]);
  const tops = (originX, start, end) => {
    const walls = [road(91, ROAD.CITY_WALL, 2, [start, 12, end, 12])];
    const { positions, normals } = build(simpleTile({ originX, originY: 0, roads: walls })).meshes[0];
    const coords = new Set();
    for (let i = 0; i < positions.length; i += 3) {
      const h = positions[i + 1];
      if (h > 6.56 && h < 7.16 && normals[i + 1] > 0.99 && Math.abs(positions[i + 2] + 10.98) < 0.001)
        coords.add(Math.round((originX + positions[i]) * 1000));
    }
    return [...coords].filter(x => x !== 0);
  };
  const whole = tops(-512, 495, 527);
  assert.ok(whole.length >= 40, 'the seam comparison must include actual merlon tops');
  assert.deepEqual([...tops(-512, 495, 512), ...tops(0, 0, 15)].sort((a, b) => a - b),
    whole.sort((a, b) => a - b));
  assert.deepEqual(build(simpleTile({ roads: [road(91, ROAD.CITY_WALL, 2, [512, 0, 512, 12])] })), {});
});

test('landmark footprints and duplicate windmill points preserve the landmark and base renderer', () => {
  const tile = demoTile();
  for (const b of tile.buildings) b.flags |= BF.LANDMARK;
  tile.roads = [];
  tile.points = [];
  assert.deepEqual(build(tile), {});
  const mill = { ...tile.buildings[1], archetype: ARCH.WINDMILL };
  tile.buildings = [mill];
  tile.points = [{ id: 8, x: 239, y: 258, z: 0, kind: PT.WINDMILL, dir: 0 }];
  const landmark = build(tile);
  assert.deepEqual(landmark.meshes, []);
  assert.equal(landmark.data.replacesWindmillProps, true);
  mill.flags = 0;
  const result = build(tile);
  assert.deepEqual(result.data.counts, { windmillBuilding: 1 });
  assert.deepEqual(build(tile), result);
  assert.equal(mill.ring[0], 236, 'the source footprint must stay untouched');
});

test('regional masonry, mill rigging and pillory provenance are reproducible', () => {
  const originless = { zone: 0 };
  assert.notEqual(paletteAt(originless, 0, 0, 1, STYLE.MINHO_GRANITE).stone,
    paletteAt(originless, 0, 0, 1, STYLE.COIMBRA).stone);
  assert.notEqual(paletteAt(originless, 0, 0, 1, STYLE.ALENTEJO_WHITE).barra,
    paletteAt(originless, 0, 0, 3, STYLE.ALENTEJO_WHITE).barra);
  assert.ok(paletteAt({ zone: 4, originX: 0, originY: 0 }, 0, 0, 0).island);
  assert.equal(CASTLE_WALLS['0/346365692'], 18);
  assert.equal(Object.values(PILLORIES).flat().length, 496);
  assert.ok(OTHER_FAITHS.has('0/135069843'));
  const synagogue = { ...demoTile().buildings[0], id: 135069843 };
  assert.deepEqual(build(simpleTile({ buildings: [synagogue] })), {});
  const fixture = simpleTile({ roads: [road(346365692, ROAD.WALL, 0.4, [40, 20, 55, 20])] });
  assert.ok(build(fixture).meshes[0].positions.some((h, i) => i % 3 === 1 && h > 17));
  assert.deepEqual(build(fixture, { mock: true }), {});
});

test('budget is transactional and degenerate records do not produce invalid buffers', () => {
  const tile = demoTile();
  const invalid = { ...tile.buildings[0], ring: flat(0, 0, 0, 0, NaN, 1) };
  tile.buildings = [invalid, { ...invalid, ring: flat(0, 0, 0, 0, 1, 1) },
    ...Array.from({ length: 60 }, (_, i) => ({ ...tile.buildings[0], id: i + 10, seed: i }))];
  tile.roads.push(road(19, ROAD.CITY_WALL, 2, [0, 0, 0, 0, 0, 0]));
  const { meshes, data } = build(tile, { quality: 'low' });
  const actual = meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  assert.ok(actual <= PRESETS.low.limit);
  assert.ok(data.omitted > 0);
  assert.equal(actual, Object.values(data.triangles).reduce((a, b) => a + b, 0));
  for (const mesh of meshes) assertGeometry(mesh);
});

test('tile-worker extension transfers both batches, including GPU rotor attributes', async () => {
  const tile = demoTile();
  const payload = await buildTilePayload({ ...tile, key: 'preview', extension: true, quality: 'high' },
    tile, { plugins: { heritage: build } });
  assert.equal(payload.meshes.length, 2);
  assert.equal(payload.plugins.heritage.gates, 1);
  const buffers = transferables(payload);
  const moved = structuredClone(payload, { transfer: buffers });
  const rotor = moved.meshes.find(mesh => mesh.key === MATERIAL.rotor);
  assertGeometry(rotor);
  assert.equal(rotor.attrs.aHeritagePivot.itemSize, 4);
  assert.equal(rotor.attrs.aHeritageAxis.itemSize, 2);
  assert.ok(buffers.every(buffer => buffer.byteLength === 0));
});

test('plug-in shares time, registers two materials and hides the replaced prop until tile removal', () => {
  const time = { value: 3 }, registrations = new Map(), disposed = [];
  class Material {
    constructor(params) { Object.assign(this, params); }
    dispose() { disposed.push(this.name); }
  }
  const ctx = { THREE: { MeshStandardMaterial: Material }, uniforms: { uTime: time }, services: { materials: {
    register(key, material) { registrations.set(key, material); return () => registrations.delete(key); },
  } } };
  const plugin = createHeritagePlugin();
  plugin.init(ctx);
  const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>' };
  registrations.get(MATERIAL.rotor).onBeforeCompile(shader);
  assert.equal(shader.uniforms.uHeritageTime, time);
  assert.match(shader.vertexShader, /objectNormal = heritageRotate/);
  assert.match(shader.vertexShader, /transformed = aHeritagePivot.xyz \+ heritageRotate/);
  const windmill = { isInstancedMesh: true, count: 2, userData: { meshKey: 'prop.windmill' } };
  plugin.onTileAdded('a', { children: [windmill] }, { plugins: { heritage: { replacesWindmillProps: true } } });
  assert.equal(windmill.count, 0);
  plugin.onTileRemoved('a');
  assert.equal(windmill.count, 2);
  assert.ok(plugin.selftest().ok);
  plugin.dispose();
  assert.equal(registrations.size, 0);
  assert.equal(disposed.length, 2);
  assert.doesNotThrow(() => patchRotor({}, time));
});

test('only active L0 models hide reviewed curtain batches, including batches in adjacent tiles', async () => {
  const tile = { ...emptyTile(0, 0, -1, -1), roads: [
    road(157691212, ROAD.CITY_WALL, 2, [20, 20, 40, 20]),
    road(157691213, ROAD.CITY_WALL, 2, [20, 30, 40, 30]),
  ] };
  const key = wallMeshPrefix + 'monsaraz';
  const payload = await buildTilePayload({ ...tile, extension: true }, tile, { plugins: { heritage: build } });
  assert.deepEqual(payload.meshes.map(mesh => mesh.key), [MATERIAL.solid, key]);
  assert.equal(build(tile, { level: 1, landmarkWallIds: [157691212] }).data.counts.cityWall, 2);
  assert.deepEqual(build(tile, { level: 1 }).meshes.map(mesh => mesh.key), [MATERIAL.solid]);
  assert.deepEqual(build(tile, { mock: true }).meshes.map(mesh => mesh.key), [MATERIAL.solid]);

  const registrations = new Map(), services = { materials: {
    register(id, value) { registrations.set(id, value); return () => registrations.delete(id); },
  } };
  class Material { constructor(params) { Object.assign(this, params); } dispose() {} }
  const plugin = createHeritagePlugin();
  plugin.init({ THREE: { MeshStandardMaterial: Material }, services });
  assert.equal(registrations.get(key), registrations.get(MATERIAL.solid));
  const fallback = { visible: true, userData: { meshKey: key } };
  const generic = { visible: true, userData: { meshKey: MATERIAL.solid } };
  const root = { visible: true, userData: { landmark: 'monsaraz' } };
  plugin.onTileAdded('walls', { children: [fallback, generic] }, payload);
  plugin.onTileAdded('parent', { children: [root] }, { level: 1 });
  assert.ok(fallback.visible);
  const revision = services.heritage.revision;
  plugin.onTileAdded('castle', { children: [root] }, { level: 0 });
  assert.ok(services.heritage.revision > revision);
  const mask = services.heritage.maskedLineIds(0);
  assert.ok(mask.has(157691212));
  assert.ok(!mask.has(157691213) && !mask.has(135069846));
  mask.clear();
  assert.ok(services.heritage.maskedLineIds(0).has(157691212));
  assert.deepEqual([...services.heritage.maskedLineIds(0, 1)], []);
  assert.deepEqual([...services.heritage.maskedLineIds(1)], []);
  assert.ok(!fallback.visible && fallback.castShadow && generic.visible);
  plugin.onTileRemoved('castle');
  assert.ok(fallback.visible);
  plugin.onTileAdded('castle', { children: [root] }, { level: 0 });
  assert.ok(!fallback.visible);
  plugin.dispose();
  assert.ok(fallback.visible);
  assert.equal(services.heritage, undefined);
  assert.equal(registrations.size, 0);
});

test('Elvas and Santa Catarina hide only their surveyed walls while their models are mounted', () => {
  const elvas = 'muralhas-seiscentistas-de-elvas';
  const catarina = 'fortaleza-de-santa-catarina';
  const control = 'monsaraz';
  const sites = [elvas, catarina].map(id => {
    const { zone, lineIds } = southernLandmarks.find(entry => entry.id === id);
    assert.equal(zone, 0);
    return { id, lineIds };
  });
  sites.push({ id: control, lineIds: [157691212] });

  class Material { dispose() {} }
  const services = {};
  const plugin = createHeritagePlugin();
  plugin.init({ THREE: { MeshStandardMaterial: Material }, services });
  try {
    const walls = sites.map(({ id, lineIds }, siteIndex) => {
      const ids = [...lineIds, -(siteIndex + 1)];
      const tile = simpleTile({ roads: ids.map((way, i) =>
        road(way, ROAD.CITY_WALL, 2, [20, 20 + i * 4, 30, 20 + i * 4])) });
      const key = wallMeshPrefix + id;
      const { meshes, data } = build(tile);
      assert.deepEqual(meshes.map(mesh => mesh.key), [MATERIAL.solid, key]);
      const children = meshes.map(mesh => ({ visible: true, userData: { meshKey: mesh.key } }));
      plugin.onTileAdded(`${id}-walls`, { children }, { level: 0 });
      return { ids, lineIds, tile, children, before: data.counts.cityWall };
    });
    const visibleCounts = () => {
      const mask = services.heritage.maskedLineIds(0);
      return walls.map(({ ids, lineIds, tile, children }) => {
        const hidden = ids.filter(way => mask.has(way));
        assert.deepEqual(hidden, children[1].visible ? [] : lineIds);
        assert.ok(children[0].visible);
        return build(tile, { landmarkWallIds: mask }).data.counts.cityWall;
      });
    };
    const mount = (id, level) => plugin.onTileAdded(id, { children: [
      { visible: true, userData: { landmark: id } },
    ] }, { level });

    assert.deepEqual(walls.map(({ before }) => before), [18, 2, 2]);
    mount(elvas, 1);
    assert.deepEqual(visibleCounts(), [18, 2, 2]);
    mount(elvas, 0);
    assert.deepEqual(visibleCounts(), [1, 2, 2]);
    mount(catarina, 0);
    assert.deepEqual(visibleCounts(), [1, 1, 2]);
    assert.deepEqual([...services.heritage.maskedLineIds(0)], sites.slice(0, 2).flatMap(({ lineIds }) => lineIds));
    assert.deepEqual([...services.heritage.maskedLineIds(1)], []);
    plugin.onTileRemoved(elvas);
    assert.deepEqual(visibleCounts(), [18, 1, 2]);
    plugin.onTileRemoved(catarina);
    assert.deepEqual(visibleCounts(), [18, 2, 2]);
  } finally {
    plugin.dispose();
  }
});

test('split the partially modelled Monsaraz way without hiding the village arc', () => {
  const originX = 65536, originY = -136192;
  const line = road(135069846, ROAD.CITY_WALL, 2, [70.82, 460.46, 56.19, 429.86,
    54.19, 424.38, 133.25, 377.07, 138.76, 381.57, 142.4, 384.53]);
  const tile = simpleTile({ originX, originY, roads: [line] });
  const fragments = wallFragments(tile, line);
  assert.deepEqual(fragments.map(piece => piece.owner), [undefined, 'monsaraz', undefined]);
  assert.deepEqual(fragments[0].line.pts.slice(-2), line.pts.slice(2, 4));
  assert.deepEqual(fragments[1].line.pts.slice(-2), line.pts.slice(-4, -2));
  assert.equal(build(tile).meshes.length, 2);
  assert.equal(landmarkForWall(0, 346365692), undefined);
  assert.equal(landmarkForWall(3, 169221629), 'fortaleza-do-monte-brasil');
  assert.equal(landmarkForWall(0, 169221629), undefined);
});

test('surveyed duplicate edges are trimmed only when the matching curtain can replace them', () => {
  const owner = 'castelo-e-muralhas-de-obidos';
  const keep = { owner, line: road(64880896, ROAD.CITY_WALL, 2, [30, 25, 30, 15]) };
  const circuit = { owner, line: road(475653576, ROAD.CITY_WALL, 2, [20, 15, 30, 15, 30, 25, 40, 25]) };
  const { walls, removed } = deduplicateWallSegments(0, [circuit, keep]);
  assert.equal(removed, 1);
  assert.deepEqual(walls.map(({ line }) => [...line.pts]), [[20, 15, 30, 15], [30, 25, 40, 25], [30, 25, 30, 15]]);
  assert.equal(deduplicateWallSegments(0, [{ ...circuit, owner: undefined }, keep]).removed, 0);
  assert.equal(deduplicateWallSegments(0, [circuit]).removed, 0);
  assert.equal(deduplicateWallSegments(0, [circuit, { ...keep, line: { ...keep.line, layer: 1 } }]).removed, 0);
});

test('consume native heritage tags from PTT1 and use the legacy pillory only when needed', () => {
  const [tileKey, [legacy]] = Object.entries(PILLORIES)[0];
  const [zone, x, y] = tileKey.split('/').map(Number);
  const [id, xCm, yCm] = legacy;
  const tile = emptyTile(zone, 0, x, y);
  tile.roads = [{ ...road(123, ROAD.WALL, 2, [20, 35, 40, 35]),
    lanes: 0, surface: 1, layer: 0, name: '', tags: { wall: 'castle_wall' } }];
  tile.points = [{ id, kind: PT.POI_OTHER, x: xCm / 100, y: yCm / 100, z: 40,
    dir: -1, attr: 0, name: '', tags: { historic: 'pillory' } }];
  const decoded = decodeTile(encodeTile(tile));
  assert.equal(decoded.roads[0].tags.wall, 'castle_wall');
  assert.equal(decoded.points[0].tags.historic, 'pillory');
  const native = build(decoded);
  assert.equal(native.data.counts.cityWall, 1);
  assert.equal(native.data.counts.pillory, PILLORIES[tileKey].length);
  assert.ok(native.meshes[0].positions.some((n, i) => i % 3 === 1 && n > 40));
  assert.deepEqual(build({ ...decoded, points: [{ ...decoded.points[0], z: NaN }] }),
    build({ ...decoded, points: [] }));
  assert.equal(build({ ...decoded, points: [], roads: [] }).data.counts.pillory, PILLORIES[tileKey].length);
});

test('a PTT1 windmill tag supports generic older building classifications', () => {
  const tile = emptyTile(0, 0, 0, 0);
  const mill = { ...demoTile().buildings[0], id: 4018, archetype: ARCH.GENERIC, tags: { man_made: 'windmill' } };
  tile.buildings = [mill];
  const decoded = decodeTile(encodeTile(tile));
  assert.equal(build(decoded).data.counts.windmillBuilding, 1);
  assert.deepEqual(build({ ...decoded, buildings: [{ ...decoded.buildings[0], tags: undefined }] }), {});
});

test('layered wall cuts retain exposed ends, holes and a full footprint over a negative tile seam', async () => {
  const tile = emptyTile(0, 0, -2, -1);
  const template = { baseZ: 5, groundZ: 5, height: 10, roofHeight: 2, roofShape: ROOF.GABLED,
    flags: 0, archetype: ARCH.GENERIC };
  const rect = (x0, y0, x1, y1) => flat(x0, y0, x1, y0, x1, y1, x0, y1);
  const wall = { ...template, id: 239020089, ring: rect(474, 10, 527, 18), holes: [] };
  const split = { ...template, id: 2, ring: rect(501, 6, 515, 20) };
  const interior = { ...template, id: 3, ring: rect(483, 12, 488, 16) };
  const suspended = { ...template, id: 4, minHeight: 12, height: 20, ring: rect(490, 10, 495, 18) };
  tile.buildings = [wall, split, interior, suspended];
  const prepared = resolveLayeredWalls(tile);
  const pieces = prepared.buildings.filter(b => b.id === wall.id);
  assert.equal(pieces.length, 2);
  assert.equal(pieces.reduce((sum, b) => sum + b.holes.length, 0), 1);
  assert.deepEqual(prepared.buildings.slice(0, 3), [split, interior, suspended]);
  const withinWall = (x, y) => pieces.some(b => inPolygon(b.ring, b.holes, x, y));
  assert.ok(withinWall(476, 14) && withinWall(519, 14) && withinWall(492, 14));
  assert.ok(!withinWall(484, 14) && !withinWall(508, 14) && !withinWall(514, 14));
  assert.ok(pieces.every(b => b.material === MAT.GRANITE && b.height === 8 && b.roofShape === ROOF.FLAT));
  assert.strictEqual(tile.buildings[0], wall);
  let renderTile;
  const buildingBuilder = { buildBuildings(input) { renderTile = input; return buildBuildings(input); } };
  const payload = await buildTilePayload({ ...tile, baseOnly: true, pluginIds: ['landscape', 'heritage'] }, tile,
    { buildings: buildingBuilder, styleRuralBuildings });
  assert.deepEqual(renderTile, prepared);
  assert.ok(payload.meshes.some(mesh => mesh.key === 'bld.facade'));
  assert.ok(payload.colliders.some(item => item.ring.includes(527)));
});

test('Ribeira L0 uses audited zone outlines when a neighbouring footprint is absent', t => {
  const tiles = ['data/tiles-v3/0/0/-79/319.bin.gz', 'data/tiles-v4/0/0/-79/319.bin.gz'].filter(existsSync);
  if (!tiles.length) return t.skip('Ribeira tiles are not present');
  for (const path of tiles) {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const wall = tile.buildings.find(b => b.id === 239020089);
    const house = tile.buildings.find(b => b.id === 1079535133);
    const prepared = resolveLayeredWalls(tile);
    const missingNeighbours = resolveLayeredWalls({ ...tile, buildings: [wall] });
    assert.ok(prepared.buildings.includes(house));
    for (const pieces of [prepared.buildings.filter(b => b.id === wall.id), missingNeighbours.buildings]) {
      assert.equal(pieces.length, 2);
      const rendered = buildBuildings({ ...tile, buildings: pieces });
      assert.ok(rendered.length > 1);
      for (const mesh of rendered) for (let i = 0; i < mesh.indices.length; i += 3) {
        const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => index * 3);
        const x = (mesh.positions[a] + mesh.positions[b] + mesh.positions[c]) / 3;
        const y = -(mesh.positions[a + 2] + mesh.positions[b + 2] + mesh.positions[c + 2]) / 3;
        // Margins allow triangles on the shared boundary, including the small roof coping.
        const interior = [-0.08, 0.08].every(dx => [-0.08, 0.08].every(dy =>
          inPolygon(house.ring, [], x + dx, y + dy)));
        assert.ok(!interior, 'masonry triangle inside the measured house');
      }
    }
  }
});

test('national preview sites contain actual heritage vectors when baked tiles are present', t => {
  const expected = ['cityWall', 'cityWall', 'cityWall', 'windmillPoint', 'church'];
  for (const [i, site] of SITES.entries()) {
    const { zone, coordinates } = selection(site, 0);
    let hasData = false, found = 0;
    let subjectFound = false;
    for (const [x, y] of coordinates) {
      const path = `${zone}/0/${x}/${y}.bin.gz`;
      const source = [`data/tiles-v2/${path}`, `client/heritage/.wave4-preview-tiles/${path}`].find(existsSync);
      if (!source) continue;
      hasData = true;
      const tile = decodeTile(gunzipSync(readFileSync(source)));
      const { meshes = [], data } = build(tile);
      for (const mesh of meshes) assertGeometry(mesh);
      if (i === 0) {
        const church = tile.buildings.find(b => b.id === 135069838);
        if (church) {
          const hints = tile.buildings.filter(b => b.id === 1545393916 || b.id === 1545393917).map(b => footprint(b.ring));
          const face = findFacade(church.ring, roadIndex(tile.roads), undefined, hints);
          assert.ok(face.nx < -0.8);
          assert.equal(face.towers.length, 2);
          subjectFound = true;
        }
      } else if (i === 2) {
        const walls = tile.roads.filter(line => line.id === 346365692);
        if (walls.length) {
          assert.ok(build({ ...tile, roads: walls, buildings: [], points: [] }).data.counts.cityWall > 0);
          subjectFound = true;
        }
      }
      found += data?.counts[expected[i]] ?? 0;
    }
    if (!hasData) t.diagnostic(`Skipping ${site.name}: no national tile or local preview rebuild`);
    else {
      assert.ok(found, site.name);
      if (i === 0 || i === 2) assert.ok(subjectFound, `Could not find principal fixture for ${site.name}`);
    }
  }
});
