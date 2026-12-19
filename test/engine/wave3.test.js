import assert from 'node:assert/strict';
import test from 'node:test';
import { emptyTile } from '../../shared/tilecodec.js';
import { project } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { LISBON_BENCH_PATH, sampleBenchPath, tileAnchor, timingSummary } from '../../client/engine/bench.js';
import { createFrameRenderer } from '../../client/engine/frame.js';
import { selectTiles, spawnRefinement, spawnTiles, tileLeaves } from '../../client/engine/lod.js';
import { MapPlaceStore } from '../../client/engine/map-data.js';
import { Multiplayer } from '../../client/engine/multiplayer.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { distanceToTileBounds, propDetail, showStaticProp, staticPropKind } from '../../client/engine/prop-lod.js';
import { World } from '../../client/engine/world.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { mergeTileMeshes, mergeTileInstances } from '../../client/workers/merge.js';

test('a detached photo camera anchors tile selection through negative zone coordinates and rebases', () => {
  const player = { e: -90_110, n: -105_887 };
  const origin = new FloatingOrigin(-90_000, -106_000);
  const camera = { position: { x: 2_500, y: 120, z: -990 } };
  assert.deepEqual(tileAnchor(player, origin, { active: true, camera }), [-87_500, -105_010]);
  assert.deepEqual(tileAnchor(player, origin, { active: false, camera }), [player.e, player.n]);
  origin.rebase(-87_500, -105_010, true);
  Object.assign(camera.position, { x: 0, z: 0 });
  assert.deepEqual(tileAnchor(player, origin, { active: true, camera }), [-87_500, -105_010]);
  camera.position.z = NaN;
  assert.deepEqual(tileAnchor(player, origin, { active: true, camera }), [player.e, player.n]);
});

test('quality reduces refinement distances and preserves the spawn parent at every preset', () => {
  const [e, n] = project(0, -9.1432, 38.7107);
  const count = quality => tileLeaves(selectTiles(0, e, n, quality)).length;
  assert.ok(count('low') < count('medium'));
  assert.ok(count('medium') < count('high'));
  assert.ok(count('high') < count('ultra'));
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const leaves = new Set(tileLeaves(selectTiles(0, e, n, quality)).map(tile => tile.key));
    assert.ok(spawnTiles(0, e, n).every(tile => leaves.has(tile.key)));
  }
});

test('the first L0 families use the base payload and cached tiles rebuild at a new quality', () => {
  let send, requests;
  const events = [];
  const adapter = {
    extend(tile, payload) { tile.payload.plugins = payload.plugins; events.push(['extend', tile.key]); },
    mount(tile) { events.push(['mount', tile.key, tile.quality]); },
    show(tile, visible) { if (tile) events.push([visible ? 'show' : 'hide', tile.key, tile.quality]); },
    dispose(tile) { events.push(['dispose', tile.key, tile.quality]); }, position() {},
    pluginIds: () => ['decor', 'landscape'],
  };
  const world = new World({ adapter, origin: new FloatingOrigin(), quality: 'high',
    createPool: receive => {
      send = receive;
      return { sync(value) { requests = value; }, pending: 0, close() {} };
    },
  });
  const [e, n] = project(0, -9.1432, 38.7107);
  const deliver = (request, payload = {}) => send(request, { type: 'tile', payload: {
    key: request.key, level: request.level, zone: request.zone, meshes: [], colliders: [], places: [],
    originX: request.x * TILE_SIZE[request.level], originY: request.y * TILE_SIZE[request.level], ...payload,
  } });
  world.beginSpawn(e, n, 0);
  world.update(e, n, 15, 0);
  const focus = spawnRefinement(selectTiles(0, e, n, 'high'));
  const early = [...requests.values()].filter(request => request.priority > 0 && request.level === 0);
  assert.equal(early.length, focus.bases.size);
  assert.ok(early.every(request => request.level === 0 && request.baseOnly && request.quality === 'high'));
  const home = early.find(request => request.distance === 0);
  deliver(home);
  world.update(e, n, 15, 16);
  assert.equal(world.stats().startup.firstL0Ms, 16);
  for (const request of early) if (request !== home) deliver(request);
  for (let i = 0; i < Math.ceil(early.length / 3); i++) world.update(e, n, 15, 32 + i, Infinity);
  assert.equal(world.stats().startup.pending, 0);
  assert.ok(world.stats().startup.ringMs >= 32);
  assert.equal(world.stats().startup.firstVisible9Ms, null);
  const root = [...requests.values()].find(request => request.level === 3 && request.distance === 0);
  deliver(root);
  world.update(e, n, 15, 48);
  world.setQuality('low');
  world.update(e, n, 15, 5_064);
  const replacement = requests.get(root.key);
  assert.equal(replacement.quality, 'low');
  assert.equal(replacement.extension, false);
  deliver(root); // A result from the old quality races with the replacement.
  world.update(e, n, 15, 5_080);
  assert.equal(world.cache.peek(root.key).quality, 'high');
  deliver(replacement, { plugins: { decor: { new: true } } });
  world.update(e, n, 15, 5_096);
  assert.equal(world.cache.peek(root.key).quality, 'low');
  assert.deepEqual(world.cache.peek(root.key).payload.plugins.decor, { new: true });
  assert.ok(events.some(event => event[0] === 'show' && event[1] === root.key && event[2] === 'low'));
  world.close();
});

test('static props use near and far detail with hysteresis and only cast close shadows', () => {
  const tile = { originX: -512, originY: -512, size: 512 };
  assert.equal(distanceToTileBounds(-200, -124, tile), 0);
  assert.equal(distanceToTileBounds(30, 40, tile), 50);
  assert.deepEqual(propDetail('high', 140), { far: false, castShadow: true });
  assert.deepEqual(propDetail('high', 181), { far: true, castShadow: false });
  assert.equal(propDetail('high', 155, true).far, true);
  assert.equal(propDetail('high', 140, true).far, false);
  assert.equal(propDetail('low', 0).castShadow, false);
  assert.equal(showStaticProp('high', staticPropKind('van', true), 431), false);
  assert.equal(showStaticProp('high', staticPropKind('bench', false), 215, true), false);
  assert.equal(showStaticProp('high', staticPropKind('stone-pine', false), 1_000), true);
});

test('workers pass quality and rural finishes, with a staged plugin extension that keeps base data', async () => {
  const tile = emptyTile(0, 0, -3, -4);
  const calls = [];
  const modules = {
    ground: { buildTerrain(input, opts) { calls.push(['terrain', input.terrain.n, opts.quality]); return []; } },
    buildings: { buildBuildings(input) { calls.push(['buildings', input.style]); return []; } },
    styleRuralBuildings(input) { return { ...input, style: 'rural' }; },
    props: { buildProps(_tile, opts) { calls.push(['props', opts.quality]); return { instances: [] }; } },
    plugins: {
      ocean() { return { data: { coast: true } }; },
      decor(_tile, opts) { calls.push(['decor', opts.quality]); return { data: { quality: opts.quality } }; },
    },
  };
  const request = { ...tile, key: '0/0/-3/-4', quality: 'low', pluginIds: ['ocean', 'decor', 'landscape'] };
  const base = await buildTilePayload({ ...request, baseOnly: true }, tile, modules);
  assert.deepEqual(calls, [['terrain', 33, 'low'], ['buildings', 'rural']]);
  assert.equal(base.terrain.n, 129);
  assert.deepEqual(base.plugins, { ocean: { coast: true } });
  calls.length = 0;
  const extension = await buildTilePayload({ ...request, extension: true }, tile, modules);
  assert.deepEqual(calls, [['props', 'low'], ['decor', 'low']]);
  assert.deepEqual(extension.plugins, { decor: { quality: 'low' } });
  assert.equal(extension.terrain, undefined);
  calls.length = 0;
  await buildTilePayload({ ...request, pluginIds: ['decor'] }, tile, modules);
  assert.deepEqual(calls[1], ['buildings', undefined]);
  calls.length = 0;
  tile.terrain.heights[1] = 4;
  await buildTilePayload({ ...request, quality: 'high' }, tile, modules);
  assert.deepEqual(calls[0], ['terrain', 129, 'high']);
});

test('tile batching preserves attribute layouts, index offsets, colors and sea visibility', () => {
  const mesh = (value, seaSurface = false) => ({
    key: 'ex.mesh', seaSurface, positions: new Float32Array(9).fill(value), normals: new Float32Array(9),
    indices: new Uint32Array([0, 1, 2]), attrs: { aFlag: { array: new Uint8Array(3).fill(value), itemSize: 1 } },
  });
  const [a, b, sea] = [mesh(1), mesh(2), mesh(3, true)];
  const merged = mergeTileMeshes([a, b, sea, { ...a, uvs: new Float32Array(6) }]);
  assert.equal(merged.length, 3);
  assert.deepEqual([...merged[0].indices], [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([...merged[0].attrs.aFlag.array], [1, 1, 1, 2, 2, 2]);
  assert.equal(merged[1], sea);
  const packed = { ...a, normals: new Int8Array(9), indices: new Uint16Array(a.indices) };
  assert.equal(mergeTileMeshes([a, packed]).length, 2);
  assert.ok(mergeTileMeshes([packed, packed])[0].indices instanceof Uint16Array);
  const batch = { model: 'car', matrices: new Float32Array(16), colors: new Float32Array([0.5, 0.25, 0]) };
  const instances = mergeTileInstances([batch, { ...batch, colors: undefined }, batch]);
  assert.equal(instances.length, 2);
  assert.equal(instances[0].matrices.length, 32);
  assert.deepEqual([...instances[0].colors], [0.5, 0.25, 0, 0.5, 0.25, 0]);
});

test('remote actors receive appearance from the initial roster and late join information', () => {
  const saved = new Map(['WebSocket', 'location', 'document'].map(key =>
    [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  const install = (key, value) => Object.defineProperty(globalThis, key, { configurable: true, value });
  let socket;
  class Socket extends EventTarget {
    static OPEN = 1;
    readyState = Socket.OPEN;
    sent = [];
    constructor() { super(); socket = this; }
    send(json) { this.sent.push(JSON.parse(json)); }
    close() { this.dispatchEvent(new Event('close')); }
    receive(message) { this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) })); }
  }
  class Node {
    position = { set() {} };
    rotation = {};
    add() {}
    removeFromParent() {}
    dispose() {}
  }
  install('WebSocket', Socket);
  install('location', { href: 'http://localhost/', protocol: 'http:' });
  install('document', { createElement: () => ({ remove() {} }) });
  const calls = [];
  const characters = {
    appearanceCode: 'local-code',
    createRemote(id, code) {
      calls.push(['create', id, code]);
      return { object: { traverse() {} }, setPose() {},
        setAppearance(value) { calls.push(['appearance', id, value]); },
        dispose() { calls.push(['dispose', id]); } };
    },
  };
  let service;
  const scene = new Node(), capsules = [];
  scene.add = node => capsules.push(node);
  let multiplayer;
  try {
    multiplayer = new Multiplayer({ THREE: { Vector3: Node, Group: Node, Mesh: Node, CapsuleGeometry: Node,
      BoxGeometry: Node, MeshLambertMaterial: Node }, scene, camera: {},
    labelLayer: { append() {} }, getCharacters: () => service });
    const pose = { zone: 0, e: 0, n: 0, h: 0, yaw: 0, mode: 'walk' }, origin = new FloatingOrigin();
    multiplayer.tick(0, pose, origin);
    service = characters;
    socket.dispatchEvent(new Event('open'));
    assert.deepEqual(socket.sent[0], { type: 'hello', name: 'Explorer', appearance: 'local-code' });
    socket.receive({ type: 'welcome', id: 'local', players: [{ id: 'peer', name: 'Peer', appearance: 'roster-code' }] });
    socket.receive({ type: 'snap', players: [{ id: 'peer', ...pose }] });
    service = undefined;
    multiplayer.tick(105, pose, origin);
    assert.equal(capsules[0].visible, true);
    service = characters;
    multiplayer.tick(110, pose, origin);
    assert.equal(capsules[0].visible, false);
    socket.receive({ type: 'join', id: 'peer', name: 'Peer', appearance: 'later-code' });
    socket.receive({ type: 'leave', id: 'peer' });
    socket.receive({ type: 'snap', players: [{ id: 'peer', ...pose }] });
    multiplayer.tick(220, pose, origin);
    socket.receive({ type: 'join', id: 'peer', name: 'Peer', appearance: 'before-close' });
    socket.close();
    const reconnectAt = performance.now() + 16_000;
    multiplayer.tick(reconnectAt, pose, origin);
    socket.dispatchEvent(new Event('open'));
    socket.receive({ type: 'welcome', id: 'local', players: [{ id: 'peer', name: 'New peer' }] });
    socket.receive({ type: 'snap', players: [{ id: 'peer', ...pose }] });
    multiplayer.tick(reconnectAt + 100, pose, origin);
    assert.deepEqual(calls, [
      ['create', 'peer', 'roster-code'], ['appearance', 'peer', 'later-code'],
      ['dispose', 'peer'], ['create', 'peer', undefined],
      ['appearance', 'peer', 'before-close'], ['dispose', 'peer'], ['create', 'peer', undefined],
    ]);
  } finally {
    multiplayer?.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  }
});

test('map labels request a bounded zone and keep the server order while panning locally', async () => {
  let resolvePaint, requests = 0;
  const changed = new Promise(resolve => { resolvePaint = resolve; });
  const store = new MapPlaceStore(resolvePaint, async url => {
    requests++;
    const params = new URL(url, 'http://localhost').searchParams;
    assert.equal(params.get('zone'), '2');
    assert.equal(params.get('limit'), '500');
    const [west, south, east, north] = params.get('bbox').split(',').map(Number);
    assert.ok(west < -20 && south < -25 && east > -20 && north > -25);
    return { ok: true, json: async () => [
      { z: 2, n: 'First', x: -20, y: -25 }, { z: 2, n: 'Second', x: -20, y: -20 },
      { z: 1, n: 'Other zone', x: -20, y: -25 },
    ] };
  });
  try {
    const view = { zone: 2, e: -20, n: -25, scale: 1 };
    assert.deepEqual(store.sync(view, 100, 100), []);
    await changed;
    assert.deepEqual(store.sync({ ...view, e: -10 }, 100, 100).map(place => place.name), ['First', 'Second']);
    assert.equal(requests, 1);
  } finally { store.close(); }
});

test('per-pass renderer counts track each light frustum and restore visible tile roots', () => {
  class Matrix4 { multiplyMatrices(view) { this.view = view; } }
  class Box3 {
    copy(box) { this.x = box.x; return this; }
    translate(position) { this.x += position.x; return this; }
  }
  class Frustum {
    setFromProjectionMatrix(matrix) { this.range = matrix.view; }
    copy(other) { this.range = other.range; return this; }
    intersectsBox(box) { return box.x >= this.range[0] && box.x <= this.range[1]; }
  }
  const tile = (x, level, visible = true) => ({
    level, node: { visible, position: { x } },
    renderBounds: { x: 0, isEmpty: () => false },
    source: { userData: { meshKey: level === 0 ? 'bld.facade' : 'gnd.terrain' } },
  });
  const tiles = [tile(0, 0), tile(15, 0), tile(3, 1), tile(0, 0, false)];
  const camera = { projectionMatrix: [-5, 5], updateWorldMatrix() {} };
  const scene = { children: [] }, occlusion = { children: [{ material: { name: 'render.occlusion' } }] };
  const post = { children: [] };
  const light = (index, range) => ({ name: `render.cascade${index}`, shadow: {
    autoUpdate: true, updateMatrices() {}, getViewportCount: () => 1, getFrustum: () => new Frustum().copy({ range }),
  } });
  const lights = [light(1, [-5, 5]), light(2, [10, 20])];
  const info = { autoReset: true, render: {}, reset() { Object.assign(this.render, { calls: 0, triangles: 0 }); } };
  const renderer = {
    info,
    shadowMap: { enabled: true, autoUpdate: true, render(activeLights) {
      assert.equal(activeLights.length, 1);
      for (const tile of tiles) if (tile.node.visible) renderer.renderBufferDirect(null, null, null, null, tile.source);
    } },
    renderBufferDirect() { info.render.calls++; info.render.triangles += 2; },
    render(target) {
      if (target === scene) {
        const projected = tiles.filter(tile => tile.node.visible);
        this.shadowMap.render(lights, scene, camera);
        for (const tile of projected) this.renderBufferDirect(null, null, null, null, tile.source);
      } else {
        this.renderBufferDirect(null, null, null, target.children[0]?.material);
      }
    },
  };
  const originalRender = renderer.render, originalShadows = renderer.shadowMap.render;
  const run = createFrameRenderer({ THREE: { Matrix4, Box3, Frustum }, renderer, scene }, () => tiles);
  const result = run(() => {
    renderer.render(scene, camera);
    renderer.render(occlusion, camera);
    renderer.render(post, camera);
  }, true);
  assert.deepEqual(Object.fromEntries(Object.entries(result.passes).map(([name, value]) => [name, value.draws])),
    { Main: 2, 'Shadow 1': 1, 'Shadow 2': 1, SSAO: 1, Post: 1 });
  assert.deepEqual(result.byPrefix.bld, { draws: 3, tris: 6 });
  assert.deepEqual(result.byPrefix.gnd, { draws: 1, tris: 2 });
  assert.equal(result.draws, 6);
  assert.equal(result.tris, 12);
  assert.deepEqual(tiles.map(tile => tile.node.visible), [true, true, true, false]);
  assert.equal(info.autoReset, true);
  assert.equal(renderer.render, originalRender);
  assert.equal(renderer.shadowMap.render, originalShadows);
  // A view that asks for the whole streamed scene is not masked by tile: all three streamed tiles are drawn.
  const whole = run(() => renderer.render(scene, { ...camera, userData: { wholeScene: true } }), true);
  assert.equal(whole.passes.Main.draws, 3);
  assert.deepEqual(tiles.map(tile => tile.node.visible), [true, true, true, false]);
});

test('the Lisbon benchmark path is deterministic and interpolates yaw across the short arc', () => {
  const frames = sampleBenchPath();
  assert.equal(frames.length, 181);
  assert.deepEqual(frames, sampleBenchPath());
  assert.deepEqual([frames[0].e, frames[0].n], project(0, LISBON_BENCH_PATH[0].lon, LISBON_BENCH_PATH[0].lat));
  assert.equal(frames.at(-1).h, LISBON_BENCH_PATH.at(-1).height);
  const [a, b] = LISBON_BENCH_PATH;
  const samples = sampleBenchPath([{ ...a, yaw: Math.PI - 0.1 }, { ...b, yaw: -Math.PI + 0.1 }], 2);
  assert.ok(Math.abs(samples[1].yaw - Math.PI) < 1e-8);
  assert.throws(() => sampleBenchPath([a]), RangeError);
  assert.deepEqual(timingSummary([3, 1, 2, 4]), { mean: 2.5, p50: 2, p95: 4, p99: 4, max: 4 });
});
