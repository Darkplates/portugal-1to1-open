import test from 'node:test';
import assert from 'node:assert/strict';
import { ZONE, LC, PLACE, PT, ROAD, RF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { tileOf } from '../../shared/geo.js';
import { localTimeToUtc } from '../../client/engine/solar.js';
import { buildTilePayload, transferables } from '../../client/workers/tile-worker.js';
import { EVENT, createCalendar, easterSunday, eventsOnDay } from '../../client/events/calendar.js';
import { build, ROW } from '../../client/events/build.js';
import { SCENES, makeFixture } from '../../client/events/fixtures.js';
import { facingWalls, facadeIndex, roadSamples } from '../../client/events/placement.js';
import { scenery } from '../../client/events/scenery.js';
import { FIRE_FRAGMENT, FIRE_VERTEX, fireworkAttributes } from '../../client/events/particles.js';
import { createEventsPlugin } from '../../client/events/plugin.js';
import { FUNCHAL, TREES } from '../../client/events/sites.js';
import { lifecycleContext } from './three-double.js';

const day = text => new Date(text);
const d = Date.UTC;

test('calendar uses Portuguese civil time, inclusive fixed dates and the Gregorian computus', () => {
  for (const [year, month, date] of [[2024, 2, 31], [2025, 3, 20], [2026, 3, 5], [2027, 2, 28], [2038, 3, 25]]) {
    assert.equal(easterSunday(year), d(year, month, date));
  }
  const date = '2026-06-11';
  const calendar = createCalendar();
  const localMidnight = localTimeToUtc(date, 24, 'Europe/Lisbon');
  assert.equal(calendar(day(localMidnight - 1), 0).mask, EVENT.bloom);
  assert.equal(calendar(day(localMidnight), 0).mask, EVENT.bloom | EVENT.antonio);
  assert.equal(calendar(day(localMidnight), ZONE.AZORES_C).mask, EVENT.bloom);
  for (const [date, expected] of [['2026-11-30', 0], ['2026-12-01', EVENT.christmas], ['2027-01-06', EVENT.christmas],
    ['2027-01-07', 0], ['2026-05-20', 0], ['2026-05-21', EVENT.bloom], ['2026-06-13', EVENT.bloom | EVENT.antonio],
    ['2026-06-14', EVENT.bloom], ['2026-06-23', EVENT.bloom | EVENT.joao], ['2026-06-24', EVENT.bloom | EVENT.joao],
    ['2026-06-28', EVENT.bloom | EVENT.pedro], ['2026-06-29', EVENT.bloom | EVENT.pedro], ['2026-07-01', 0],
    ['2026-02-12', 0], ['2026-02-13', EVENT.torres], ['2026-02-14', EVENT.torres | EVENT.ovar],
    ['2026-02-17', EVENT.torres | EVENT.ovar], ['2026-02-18', EVENT.torres], ['2026-02-19', 0],
    ['2024-02-13', EVENT.torres | EVENT.ovar], ['2038-03-09', EVENT.torres | EVENT.ovar]]) {
    assert.equal(eventsOnDay(date), expected, date);
  }
  assert.equal(calendar(day(NaN), 0).mask, 0);
});

test('Funchal fireworks use absolute civil seconds, including seek and exact start and end', () => {
  const calendar = createCalendar();
  for (const [text, zone, expected] of [
    ['2026-12-31T23:59:59.999Z', 1, -1], ['2027-01-01T00:00:00Z', 0, -1],
    ['2027-01-01T00:00:00Z', 1, 0], ['2027-01-01T00:07:59.500Z', 1, 479.5],
    ['2027-01-01T00:08:00Z', 1, -1], ['2027-01-01T00:03:00.125Z', 1, 180.125],
  ]) assert.equal(calendar(day(text), zone).fireTime, expected, text);
});

test('building rays select the nearest facing edges and respect obstructions', () => {
  const { tile } = makeFixture('santos');
  const [x, y] = tile.roads[0].pts;
  const index = facadeIndex(tile.buildings, tile.size);
  const hits = facingWalls(index, x, y + 34, 1, 0, 8);
  assert.equal(hits[0].distance, -4.25);
  assert.equal(hits[1].distance, 4.25);
  assert.ok(hits.every(hit => hit.valid));
  const obstacle = { ...tile.buildings[0], id: 993, ring: Float32Array.of(x + 1, y + 33, x + 3, y + 33, x + 2, y + 36) };
  const blocked = facingWalls(facadeIndex([...tile.buildings, obstacle], tile.size), x, y + 34, 1, 0, 8);
  assert.ok(blocked[1].distance < 3);
  assert.equal(blocked[1].wall.building.id, obstacle.id);
});

test('absolute road sampling preserves spacing across tile edges and rejects malformed geometry', () => {
  const road = { id: 139, pts: Float32Array.of(488, 34, 512, 34), z: Float32Array.of(0, 3) };
  const neighbour = { ...road, pts: Float32Array.of(0, 34, 29, 34), z: Float32Array.of(3, 4) };
  const west = [...roadSamples(road, { originX: -512, originY: -1024, size: 512 }, 12)].map(p => p.x - 512);
  const east = [...roadSamples(neighbour, { originX: 0, originY: -1024, size: 512 }, 12)].map(p => p.x);
  assert.ok(west.length >= 2 && east.length >= 2);
  assert.ok(Math.abs(east[0] - west.at(-1) - 12) < 1e-8);
  assert.deepEqual([...roadSamples({ pts: Float32Array.of(0, 1, 2, 3) }, { size: 512 }, 12)], []);
});

test('festival, route and tree placement is bounded, deterministic and rendered in the matching season', () => {
  for (const id of ['santos', 'christmas', 'porto', 'carnival', 'bloom', 'village']) {
    const { tile } = makeFixture(id);
    const before = structuredClone(tile);
    const { data } = build(tile, { quality: 'high' });
    assert.deepEqual(data, build(tile).data);
    assert.deepEqual(tile, before);
    const active = eventsOnDay(SCENES[id].date);
    const draw = scenery(data, active);
    const quiet = scenery(data, 0);
    assert.equal(quiet.solid.positions.length + quiet.glow.positions.length, 0);
    for (const [key, stride] of Object.entries(ROW)) {
      if (!data[key]) continue;
      assert.equal(data[key].length % stride, 0, key);
      assert.ok(data[key].every(Number.isFinite), key);
    }
    assert.ok(draw.solid.positions.length + draw.glow.positions.length > 0, id);
    assert.ok(draw.solid.positions.every(Number.isFinite) && draw.glow.positions.every(Number.isFinite));
    if (id === 'santos') {
      assert.ok(data.pots.length > 0);
      assert.ok(data.stalls.length > 0);
      assert.ok(draw.smoke.length > 0);
      const { spans } = data;
      assert.ok(spans.length > 0);
      assert.equal(spans[0], EVENT.antonio);
      assert.ok(spans[4] - 12 >= 5.1);
      assert.equal(spans[8], -10_000);
      assert.equal(spans[9], -10_000);
    }
    if (id === 'bloom') {
      assert.ok(data.petals.length > 0);
      assert.ok(data.petals.filter((_, i) => i % 4 === 2).every(h => h === 12));
      assert.ok(build(tile, { quality: 'low' }).data.petals.length < data.petals.length);
    }
  }
});

test('landmark trees have a single owner at each supported LOD; coarse ocean and tunnel roads are inert', () => {
  for (const tree of TREES) for (const level of [0, 1, 2]) {
    const [x, y] = tileOf(level, tree.e, tree.n);
    const tile = emptyTile(tree.zone, level, x, y);
    tile.landcover.cls.fill(LC.PLAZA);
    assert.equal(build(tile).data?.trees?.length ?? 0, level < 2 ? ROW.trees : 0);
    assert.equal(build(emptyTile(tree.zone, level, x + 1, y)).data?.trees, undefined);
  }
  const { tile } = makeFixture('carnival');
  tile.roads[0].flags = RF.TUNNEL;
  assert.deepEqual(build(tile), {});
  tile.roads[0].flags = 0;
  tile.roads[0].cls = ROAD.RAIL;
  assert.deepEqual(build(tile), {});
  assert.deepEqual(build(emptyTile(4, 0, -5, -12)), {});
  const urban = makeFixture('santos').tile;
  const [x, y] = urban.roads[0].pts;
  urban.points.push({ kind: PT.PLACE_LABEL, attr: PLACE.VILLAGE, id: 880, x, y, z: 12, name: 'Historic place' });
  assert.equal(build(urban).data.panes, undefined);
});

test('W26 extension transports typed data for later calendar changes', async () => {
  const { tile } = makeFixture('santos');
  const { zone, level, x, y } = tile;
  const request = { zone, level, x, y, extension: true, key: 'test', quality: 'low' };
  const payload = await buildTilePayload(request, tile, { plugins: { events: build } });
  const { events } = payload.plugins;
  const buffers = transferables(payload);
  assert.ok(events.spans && events.petals);
  assert.ok(buffers.includes(events.spans.buffer) && buffers.includes(events.petals.buffer));
  const copy = structuredClone(payload, { transfer: buffers });
  assert.equal(copy.plugins.events.mask, EVENT.antonio | EVENT.bloom);
  assert.equal(events.spans.byteLength, 0);
});

test('particle input is static, deterministic and bounded across quality and year', () => {
  const low = fireworkAttributes(2027, 24, 3);
  const high = fireworkAttributes(2027, 64, 4);
  assert.deepEqual(low, fireworkAttributes(2027, 24, 3));
  assert.notDeepEqual(low, fireworkAttributes(2028, 24, 3));
  assert.equal(low.colors.length, 32 * (1 + 24 * 3));
  assert.equal(high.colors.length, 32 * (1 + 64 * 4));
  assert.ok(high.motion.every(Number.isFinite) && high.positions.every(Number.isFinite));
  assert.ok(high.timing.some((value, i) => i % 4 === 3 && value < 0));
  assert.ok(high.timing.some((value, i) => i % 4 === 3 && value > 0));
  assert.match(FIRE_VERTEX, /mod\(uShowTime/);
  assert.match(FIRE_FRAGMENT, /gl_PointCoord/);
});

test('main-thread date changes, night lights, tile replacement and disposal release owned resources', () => {
  const { tile, e, n, h } = makeFixture('santos');
  const ctx = lifecycleContext(e, n, h, tile.zone);
  const events = createEventsPlugin();
  events.init(ctx);
  const group = new ctx.THREE.Group();
  const prop = new ctx.THREE.Mesh(new ctx.THREE.BufferGeometry(), new ctx.THREE.MeshStandardMaterial());
  const original = prop.material;
  original.onBeforeCompile = shader => { shader.baseApplied = true; };
  prop.isInstancedMesh = true;
  prop.userData = { meshKey: 'prop.jacaranda@far' };
  group.add(prop);
  const payload = { ...tile, plugins: { events: build(tile).data } };
  ctx.settings.date = day('2026-04-04T20:00Z');
  events.onTileAdded('a', group, payload);
  events.update(.016, ctx);
  assert.equal(group.children.length, 1);
  assert.equal(prop.material, original);

  ctx.settings.date = day('2026-06-12T20:00Z');
  events.update(.016, ctx);
  const { children } = group.children.at(-1), [solid, glow, smoke] = children;
  assert.equal(smoke.name, 'events.smoke');
  assert.ok(smoke.geometry.getAttribute('aPuff').count > 0);
  assert.ok(glow.visible);
  assert.equal(events.selftest().tint, 1);
  const flower = prop.material;
  const shader = { vertexShader: '#include <color_vertex>' };
  flower.onBeforeCompile(shader);
  assert.ok(shader.baseApplied);
  assert.match(shader.vertexShader, /float foliage/);
  ctx.uniforms.uNight.value = 0;
  events.update(.016, ctx);
  assert.equal(glow.visible, false);

  events.onTileRemoved('a');
  assert.equal(prop.material, original);
  assert.ok(children.every(child => child.geometry.disposed));
  assert.equal(events.selftest().tiles, 0);
  assert.equal(solid.geometry.disposed, true);
  assert.equal(original.disposed, undefined);
  events.onTileAdded('a', group, payload);
  events.update(.016, ctx);
  assert.equal(prop.material, flower);
  ctx.settings.date = day('2026-07-01T10:00Z');
  events.update(.016, ctx);
  assert.equal(prop.material, original);
  assert.ok(flower.disposed);
  assert.equal(group.children.length, 1);
  events.dispose();
});

test('Funchal mount is independent of tiles, follows the origin and disposes after a clock seek', () => {
  const ctx = lifecycleContext(FUNCHAL.e, FUNCHAL.n + 3_900, 245, ZONE.MADEIRA);
  const events = createEventsPlugin();
  events.init(ctx);
  ctx.settings.date = day('2027-01-01T00:02:22Z');
  events.update(.016, ctx);
  const fire = ctx.scene.children[0];
  assert.equal(fire.position.z, 3_900);
  assert.equal(fire.material.uniforms.uShowTime.value, 142);
  assert.equal(events.selftest().fireworks, 32 * (1 + 64 * 4));
  ctx.origin.e += 2_500;
  ctx.camera.position.x = -2_500;
  events.update(.016, ctx);
  assert.equal(fire.position.x, -2_500);
  ctx.settings.date = day('2027-01-01T00:08:00Z');
  events.update(.016, ctx);
  assert.equal(ctx.scene.children.length, 0);
  assert.ok(fire.geometry.disposed && fire.material.disposed);
  events.dispose();
});
