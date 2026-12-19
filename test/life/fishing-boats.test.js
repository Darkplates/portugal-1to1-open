import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, ROAD } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, prepare } from '../../client/life/build.js';
import { excludesFishingBoat, planFishingBoats } from '../../client/life/fishing-boats.js';
import { BOAT_MODELS, fishingBoatColor } from '../../client/life/fishing-geometry.js';
import { BOAT_DIMENSIONS, BOAT_STRIDE, BOAT_TYPE, FISHING_BOAT_EXCLUSIONS,
  FISHING_GROUNDS } from '../../client/life/fishing-grounds.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import { LifeModels } from '../../client/life/models.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { Group, THREE } from './three.mjs';

const ring = (w, s, e, n) => new Float32Array([w, s, e, s, e, n, w, n]);
const unpack = list => {
  const result = [];
  for (let i = 0; i < (list?.length ?? 0); i += BOAT_STRIDE) {
    const [x, y, h, yaw, scale, type, seed, beach] = list.subarray(i, i + BOAT_STRIDE);
    result.push({ x, y, h, yaw, scale, type, seed, beach });
  }
  return result;
};

function probes(boat) {
  const { x, y, yaw, type, scale } = boat, dim = BOAT_DIMENSIONS[type];
  const de = -Math.sin(yaw), dn = Math.cos(yaw);
  const points = [];
  for (const longitudinal of [-1, -.5, 0, .5, 1]) for (const lateral of [-1, 0, 1]) {
    const a = longitudinal * scale * dim.length / 2, b = lateral * scale * dim.beam / 2;
    points.push([x + a * de - b * dn, y + a * dn + b * de]);
  }
  return points;
}

test('fishing quay slots are deterministic and avoid road corridors, buildings and yacht berths', () => {
  const tile = emptyTile(0, 0, -1, -1);
  assert.equal(prepare(tile), undefined);
  const site = [{ source: [123], large: true, edges: [[1, -462, -412, -52, -412]] }];
  const water = { level: (_, y) => y > 100 && y < 145 ? 1.27 : -Infinity };
  const layOut = () => planFishingBoats(tile, water, () => .15, site);
  const before = unpack(layOut());
  tile.buildings.push({ ring: ring(111, 101, 156, 140), holes: [] });
  tile.roads.push({ cls: ROAD.SERVICE, flags: 0, width: 8, pts: new Float32Array([245, 100, 245, 143]) });
  tile.areas.push({ cls: AREA.MARINA, rings: [ring(323, 101, 363, 140)] });
  const records = layOut(), after = unpack(records);
  assert.deepEqual(records, layOut());
  assert.ok(after.length >= 5 && after.length < before.length);
  assert.equal(new Set(after.map(b => b.seed)).size, after.length);
  assert.ok(after.some(b => b.type === BOAT_TYPE.SEINER));
  for (const boat of after) {
    assert.ok(Math.abs(boat.h - 1.27) < 1e-6);
    for (const [x, y] of probes(boat)) {
      assert.equal(water.level(x, y), 1.27);
      assert.ok(x < 111 || x > 156 || y < 101 || y > 140);
      assert.ok(x < 241 || x > 249);
      assert.ok(x < 323 || x > 363 || y < 101 || y > 140);
    }
  }
});

test('beach boats require the approved sand polygon, clear terrain and the correct tile level', () => {
  const tile = emptyTile(0, 0, -1, -1);
  const site = [{ source: [456], beach: 42, traditional: true, edges: [[1, -462, -412, -60, -412]] }];
  const generate = (level = () => -Infinity) => planFishingBoats(tile, { level }, () => 1.2, site);
  tile.areas = [{ id: 43, cls: AREA.BEACH, rings: [ring(0, 100, 512, 122)] }];
  tile.landcover.cls.fill(LC.SAND);
  assert.equal(generate(), undefined);
  tile.areas[0].id = 42;
  assert.equal(generate(() => 1.2), undefined);
  const boats = unpack(generate());
  assert.ok(boats.length >= 5 && boats.some(b => b.type === BOAT_TYPE.XAVEGA));
  assert.ok(boats.every(b => b.beach && probes(b).every(([, y]) => y > 100 && y < 122)));
  tile.landcover.cls.fill(LC.BUILTUP);
  assert.equal(generate(), undefined);
  tile.level = 1;
  tile.landcover.cls.fill(LC.SAND);
  assert.equal(generate(), undefined);
});

test('the Câmara de Lobos landmark mask excludes generically moored craft', () => {
  const mask = FISHING_BOAT_EXCLUSIONS.find(m => m.landmark === 'baia-de-camara-de-lobos');
  assert.equal(excludesFishingBoat(mask.zone, mask.e, mask.n), true);
  assert.equal(excludesFishingBoat(0, mask.e, mask.n), false);
  assert.equal(excludesFishingBoat(mask.zone, mask.e + mask.radius + 1, mask.n), false);
  const x = Math.floor(mask.e / 512), y = Math.floor(mask.n / 512);
  const tile = emptyTile(mask.zone, 0, x, y);
  const local = mask.e - x * 512, left = Math.max(10, local - 72), top = Math.max(10, mask.n - y * 512 - 12);
  const site = [{ source: [789], edges: [[1, tile.originX + left, tile.originY + top,
    tile.originX + left + 110, tile.originY + top]] }];
  assert.ok(unpack(planFishingBoats({ ...tile, zone: 0 }, { level: () => 0 }, () => 0, site)).length >= 5);
  assert.equal(planFishingBoats(tile, { level: () => 0 }, () => 0, site), undefined);
});

test('one model per type and LOD fits the geometry budget, including the near xávega shadow', () => {
  const models = new LifeModels({ THREE, scene: new Group(), uniforms: {}, services: {} });
  for (const name of BOAT_MODELS) {
    const near = models.batch(name), far = models.batch(name + '@far');
    assert.ok(near.triangles <= 400 && far.triangles <= 200, name);
    assert.ok(far.triangles <= .75 * near.triangles);
    assert.equal(near.mesh.material, far.mesh.material);
  }
  assert.ok(40 * Math.max(...[...models.batches.values()].map(b => b.triangles)) < 40_000);
  models.dispose();
});

test('both xávega LODs retain the narrow swept stem, full-height paint and eyes on both beams', () => {
  const models = new LifeModels({ THREE, scene: new Group(), uniforms: {}, services: {} });
  try {
    const inks = [0x202c2e, 0xfff5dc, 0xdb3329, 0xffcb38].map(color => new THREE.Color(color).toArray());
    for (const name of ['xavega', 'xavega@far']) {
      const { position, color, lifeTint } = models.batch(name).mesh.geometry.attributes;
      const pupils = new Set(), bands = new Set(), stem = [];
      let sheer = 0, paintedArea = 0;
      for (let i = 0; i < position.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map(j => position.array.subarray((i + j) * 3, (i + j + 1) * 3));
        const rgb = color.array.subarray(i * 3, i * 3 + 3);
        const ink = inks.findIndex(value => value.every((v, k) => Math.abs(v - rgb[k]) < 1e-6));
        const faceX = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
        for (const [x, y, z] of [a, b, c]) {
          if (y > 2.7) stem.push([x, y, z]);
          if (Math.abs(z) < 1.15 && Math.abs(x) > 1.25) {
            sheer = Math.max(sheer, y);
            if (ink > 0) bands.add(ink);
          }
        }
        if (ink === 0) {
          assert.ok(a[2] < -3.2 && faceX * a[0] > 0, name);
          pupils.add(Math.sign(a[0]));
        }
        if (lifeTint.array[i] === 1 && a[0] > 0 && b[0] > 0 && c[0] > 0) paintedArea += faceX / 2;
      }
      assert.deepEqual(pupils, new Set([-1, 1]));
      assert.equal(bands.size, 3, name);
      assert.ok(stem.length && stem.every(([x, y, z]) => Math.abs(x) < .08 && y > sheer + 2 && z < -4.9), name);
      assert.ok(paintedArea > 2.5, `${name} primary strake projected area ${paintedArea}`);
    }
    const seeds = [11037693, 13027492, 6710792, 6496487];
    const palette = type => seeds.map(seed => fishingBoatColor(type, seed));
    const painted = palette(BOAT_TYPE.XAVEGA);
    assert.deepEqual(painted, palette(BOAT_TYPE.XAVEGA));
    assert.equal(new Set(painted).size, seeds.length);
    assert.ok(palette(BOAT_TYPE.BOTE).every(rgb => Math.max(rgb >> 16, rgb >> 8 & 255, rgb & 255) >= 180));
  } finally { models.dispose(); }
});

test('streamed fishing boats float, stay fixed on sand, change LOD, and leave with the tile', () => {
  const ctx = { THREE, scene: new Group(), origin: new FloatingOrigin(-512, -512),
    player: { zone: 0, e: -465, n: -414, h: 2 }, settings: { quality: 'high' },
    uniforms: {}, services: { ocean: { sampleSurface: () => .5 } } };
  const life = new LifeRuntime(ctx, []);
  const data = build(emptyTile(0, 0, -1, -1)).data;
  data.fishingBoats = new Float32Array([
    45, 80, 0, .7, 1, BOAT_TYPE.SEINER, 101, 0,
    50, 152, 2, 1.2, 1, BOAT_TYPE.XAVEGA, 102, 1,
  ]);
  const key = '0/0/-1/-1', payload = { plugins: { life: data } };
  assert.ok(transferables(payload).includes(data.fishingBoats.buffer));
  life.onTileAdded(key, payload);
  life.onTileAdded(key, payload);
  life.update(1 / 60);
  assert.equal(life.stats().instances, 2);
  assert.equal(life.models.batches.get('seiner').mesh.positions[0][1], .5);
  assert.equal(life.models.batches.get('xavega').mesh.positions[0][1], 2.46);
  ctx.player.h = 240;
  life.update(1 / 60);
  assert.equal(life.models.batches.get('seiner@far').used, 1);
  assert.equal(life.models.batches.get('xavega@far').used, 1);
  life.onTileRemoved(key);
  life.update(1 / 60);
  assert.equal(life.stats().instances, 0);
  life.dispose();
  assert.equal(ctx.scene.children.length, 0);
});

const v10 = new URL('../../data/tiles-v10/', import.meta.url);
test('surveyed v10 fishing ports and beaches meet the count, support and tile ownership checks', {
  skip: !existsSync(new URL('manifest.json', v10)) && 'The v10 national bake is unavailable',
}, async t => {
  const cache = new Map(), seeds = new Set(), perTile = new Map();
  const models = new LifeModels({ THREE, scene: new Group(), uniforms: {}, services: {} });
  const costs = BOAT_MODELS.map(name => {
    const { mesh, triangles } = models.batch(name);
    return triangles * (mesh.castShadow ? 4 : 1);
  });
  models.dispose();
  for (const site of FISHING_GROUNDS) {
    const east = site.edges.flatMap(edge => edge.filter((_, i) => i % 2 === 1));
    const north = site.edges.flatMap(edge => edge.filter((_, i) => i > 0 && i % 2 === 0));
    const instances = [];
    for (let x = Math.floor((Math.min(...east) - 25) / 512); x <= Math.floor((Math.max(...east) + 25) / 512); x++) {
      for (let y = Math.floor((Math.min(...north) - 25) / 512); y <= Math.floor((Math.max(...north) + 25) / 512); y++) {
        const key = `${site.zone}/0/${x}/${y}`;
        const path = new URL(key + '.bin.gz', v10);
        if (!existsSync(path)) continue;
        if (!cache.has(key)) {
          const tile = decodeTile(gunzipSync(readFileSync(path)));
          await prepare(tile);
          const water = waterSites(tile), height = terrainSampler(tile);
          cache.set(key, { tile, water, height });
          const records = build(tile).data.fishingBoats;
          perTile.set(key, unpack(records).reduce((sum, boat) => sum + costs[boat.type], 0));
          if (key === '0/0/-210/-67') {
            const request = { zone: tile.zone, level: 0, x, y, key, extension: true };
            const payload = await buildTilePayload(request, tile, { plugins: { life: build } },
              undefined, undefined, () => prepare(tile));
            const boats = payload.plugins.life.fishingBoats;
            assert.deepEqual(boats, records);
            assert.ok(boats.length && transferables(payload).includes(boats.buffer));
          }
        }
        const { tile, water, height } = cache.get(key);
        for (const boat of unpack(planFishingBoats(tile, water, height, [site]))) {
          assert.ok(!seeds.has(boat.seed), `${site.id} duplicate berth seed`);
          seeds.add(boat.seed);
          for (const [e, n] of probes(boat)) {
            assert.ok(e > 0 && n > 0 && e < 512 && n < 512);
            if (boat.beach) {
              assert.equal(tile.landcover.cls[Math.floor(n / 4) * 128 + Math.floor(e / 4)], LC.SAND);
              assert.equal(water?.level(e, n) ?? -Infinity, -Infinity);
            } else assert.ok(Math.abs(water.level(e, n) - boat.h) <= .3);
          }
          instances.push(boat);
        }
      }
    }
    assert.ok(instances.length <= 40, site.id);
    assert.ok(instances.length >= (site.beach ? 1 : 5), site.id);
    if (site.large || site.traditional) assert.ok(instances.some(b =>
      b.type === (site.large ? BOAT_TYPE.SEINER : BOAT_TYPE.XAVEGA)), site.id);
    t.diagnostic(`${site.id}: ${instances.length} boats, ${instances.filter(b => b.type === BOAT_TYPE.SEINER).length} seiners`);
  }
  const maximum = Math.max(...perTile.values());
  assert.ok(maximum < 40_000);
  t.diagnostic(`Worst tile at near LOD including three shadow cascades: ${maximum} triangles`);
});
