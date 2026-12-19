import test from 'node:test';
import assert from 'node:assert/strict';
import { LC, ROAD, STYLE, SURF, ARCH } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { project, tileOf } from '../../shared/geo.js';
import { build, ROW, QUALITY } from '../../client/events/build.js';
import { EVENT, eventsOnDay } from '../../client/events/calendar.js';
import { makeFixture } from '../../client/events/fixtures.js';
import { scenery } from '../../client/events/scenery.js';
import { facadeIndex, openGround } from '../../client/events/placement.js';
import { SANTOS, JOAO_SITES } from '../../client/events/sites.js';
import { balloonAttributes, makeBalloons, BALLOON_VERTEX, BALLOON_FRAGMENT } from '../../client/events/particles.js';
import { createEventsPlugin } from '../../client/events/plugin.js';
import { lifecycleContext } from './three-double.js';

function spotTile(site) {
  const [tx, ty] = tileOf(0, site.e, site.n);
  const tile = emptyTile(0, 0, tx, ty);
  tile.terrain.heights.fill(12);
  tile.landcover.cls.fill(LC.PLAZA);
  const x = Math.min(420, Math.max(100, site.e - tile.originX));
  const y = Math.min(420, Math.max(100, site.n - tile.originY));
  const box = (id, x0, y0, x1, y1) => tile.buildings.push({
    id, ring: Float32Array.of(x0, y0, x1, y0, x1, y1, x0, y1), holes: [], height: 10,
    roofHeight: 1.05, baseZ: 12, groundZ: 12, minHeight: 0, levels: 3,
    archetype: ARCH.HISTORIC_TOWNHOUSE, style: STYLE.LISBOA_ALFAMA_MOURARIA,
    facadeColor: -1, roofColor: -1, seed: id * 117_011, flags: 0,
  });
  for (let k = -4; k <= 4; k++) {
    const yr = y + k * 11;
    box(100 + k, x - 18, yr, x - 4.25, yr + 11);
    box(200 + k, x + 4.25, yr, x + 16, yr + 11);
  }
  tile.roads.push({ id: 304, name: 'Rua do Bairro', width: 5.2, cls: ROAD.LIVING_STREET,
    surface: SURF.CALCADA, flags: 0, pts: Float32Array.of(x, y - 55, x, y + 62), z: Float32Array.of(12, 12) });
  tile.roads.push({ id: 305, name: 'Largo do Bairro', width: 5, cls: ROAD.PEDESTRIAN,
    surface: SURF.CALCADA, flags: 0, pts: Float32Array.of(x - 40, y - 55, x - 40, y + 52), z: Float32Array.of(12, 12) });
  return tile;
}

function rows(data, name) {
  const stride = ROW[name], out = [];
  for (let i = 0; data[name] && i < data[name].length; i += stride) {
    out.push(Array.from(data[name].subarray(i, i + stride)));
  }
  return out;
}

function segmentDistance(px, py, road) {
  let best = Infinity;
  const p = road.pts;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1];
    const t = Math.max(0, Math.min(1, ((px - p[i]) * dx + (py - p[i + 1]) * dy) / (dx * dx + dy * dy)));
    best = Math.min(best, Math.hypot(p[i] + t * dx - px, p[i + 1] + t * dy - py));
  }
  return best;
}

test('Santos Populares placement is deterministic and confined to the active season', () => {
  const { tile } = makeFixture('santos');
  const a = build(tile, { quality: 'high' }).data;
  const b = build(tile, { quality: 'high' }).data;
  assert.deepEqual(a, b);
  assert.equal(a.mask, EVENT.antonio | EVENT.bloom);
  const drawA = scenery(a, eventsOnDay('2026-06-12'));
  const drawB = scenery(a, eventsOnDay('2026-06-12'));
  assert.deepEqual(drawA.solid.positions, drawB.solid.positions);
  assert.deepEqual(drawA.glow.colors, drawB.glow.colors);
  assert.equal(scenery(a, 0).solid.positions.length, 0);
  assert.equal(scenery(a, EVENT.christmas).solid.positions.length, 0);
  for (const name of ['spans', 'pots', 'stalls', 'tables']) {
    assert.ok(a[name]?.length > 0, name);
  }
  for (const span of rows(a, 'spans')) {
    assert.equal(span[0], EVENT.antonio);
    assert.ok(span[1] === -1 || span[1] === -2, 'Santos motif');
  }
  const arches = rows(a, 'spans').filter(span => span[1] === -2);
  assert.ok(arches.length >= 1 && arches.length <= 2);
  assert.deepEqual(build(tile, { quality: 'low' }).data.mask, build(tile, { quality: 'ultra' }).data.mask);
});

test('density by neighbourhood covers every Santos Populares mask with bounded rows', () => {
  const seen = new Set();
  for (const site of SANTOS) {
    const data = build(spotTile(site), { quality: 'high' }).data;
    assert.ok(data, 'site data');
    const spans = rows(data, 'spans');
    assert.ok(spans.length >= 3, `spans at ${site.lon},${site.lat}`);
    assert.ok((data.pots?.length ?? 0) >= ROW.pots, 'sills');
    assert.ok((data.stalls?.length ?? 0) >= ROW.stalls, 'stalls');
    assert.ok((data.tables?.length ?? 0) >= ROW.tables, 'tables');
    assert.ok(spans.length <= QUALITY.high.spans);
    assert.ok(spans.every(span => span[0] === site.mask));
    assert.ok(rows(data, 'stalls').every(row => row[0] === site.mask));
    assert.ok(rows(data, 'tables').every(row => row[0] === site.mask));
    seen.add(site.mask);
  }
  assert.deepEqual([...seen].sort(), [EVENT.antonio, EVENT.joao, EVENT.pedro].sort());
  assert.equal(JOAO_SITES.length, 5);
  const { tile } = makeFixture('santos');
  const low = build(tile, { quality: 'low' }).data;
  const high = build(tile, { quality: 'high' }).data;
  assert.ok(rows(low, 'spans').length <= rows(high, 'spans').length);
  assert.ok(rows(low, 'tables').length <= rows(high, 'tables').length);
  assert.ok(rows(low, 'stalls').length <= configStalls('high'));
});

function configStalls(quality) {
  return QUALITY[quality].stalls;
}

test('garlands, stalls and tables leave doorways and the walking line clear', () => {
  const { tile, h } = makeFixture('santos');
  const data = build(tile, { quality: 'high' }).data;
  const index = facadeIndex(tile.buildings, tile.size);
  for (const span of rows(data, 'spans')) {
    const [, motif, , , ha, , , hb] = span;
    assert.ok(ha - h >= 5.1 && hb - h >= 5.1, `clearance ${motif}`);
    const length = Math.hypot(span[5] - span[2], span[6] - span[3]);
    assert.ok(length > 3 && length <= 14);
  }
  for (const pool of ['stalls', 'tables']) {
    for (const row of rows(data, pool)) {
      const [, x, y, height] = row;
      assert.ok(Math.abs(height - h) < .85);
      assert.ok(openGround(index, x, y, 1.2), `${pool} away from facades`);
      const clear = Math.min(...tile.roads.map(road =>
        segmentDistance(x, y, road) - (road.width || 3.5) * .5));
      assert.ok(clear >= 1.5, `${pool} clear of walking line (${clear})`);
    }
  }
  for (const [, , , height] of rows(data, 'pots')) {
    assert.ok(height - h >= 2.5, 'sill pot above ground-floor doors');
  }
  const draw = scenery(data, EVENT.antonio);
  assert.ok(draw.smoke.length === rows(data, 'stalls').length);
  const triangles = (draw.solid.positions.length + draw.glow.positions.length) / 9;
  assert.ok(triangles > 3000 && triangles < 12000, `fixture triangles ${triangles}`);
});

test('São João balloons are deterministic, night-only, local and bounded', () => {
  const low = balloonAttributes(16), high = balloonAttributes(36);
  assert.deepEqual(low, balloonAttributes(16));
  assert.notDeepEqual(low, high);
  assert.equal(low.positions.length, 16 * 3);
  assert.equal(low.params.length, 16 * 4);
  assert.equal(low.colors.length, 16);
  assert.ok(low.positions.every(Number.isFinite) && low.params.every(Number.isFinite));
  assert.match(BALLOON_VERTEX, /uTime/);
  assert.match(BALLOON_FRAGMENT, /gl_FragColor/);

  const site = JOAO_SITES[0];
  const ctx = lifecycleContext(site.e, site.n, 18, 0);
  const events = createEventsPlugin();
  events.init(ctx);
  ctx.settings.date = new Date('2026-06-23T21:00:00Z');
  events.update(.016, ctx);
  assert.equal(events.selftest().balloons, Math.max(12, Math.round(QUALITY.high.sparks * .56)));
  const cloud = ctx.scene.children.at(-1);
  assert.equal(cloud.name, 'events.balloons');
  assert.equal(cloud.geometry.getAttribute('position').count, events.selftest().balloons);
  assert.equal(cloud.material.uniforms.uPixelHeight.value, 720);

  ctx.settings.date = new Date('2026-06-13T21:00:00Z');
  events.update(.016, ctx);
  assert.equal(events.selftest().balloons, 0);

  ctx.settings.date = new Date('2026-06-23T21:00:00Z');
  events.update(.016, ctx);
  assert.ok(events.selftest().balloons > 0);
  ctx.uniforms.uNight.value = 0;
  events.update(.016, ctx);
  assert.equal(events.selftest().balloons, 0);
  assert.equal(cloud.geometry.disposed, true);
  assert.equal(cloud.material.disposed, true);

  ctx.uniforms.uNight.value = 1;
  ctx.origin.e = 0;
  ctx.origin.n = 0;
  events.update(.016, ctx);
  assert.equal(events.selftest().balloons, 0);
  events.dispose();
});

test('scenery materials sway spans with one shared pair and dispose cleanly', () => {
  const { tile, e, n, h } = makeFixture('santos');
  const ctx = lifecycleContext(e, n, h, tile.zone);
  const events = createEventsPlugin();
  events.init(ctx);
  const group = new ctx.THREE.Group();
  const payload = { ...tile, plugins: { events: build(tile, { quality: 'high' }).data } };
  events.onTileAdded('a', group, payload);
  ctx.settings.date = new Date('2026-06-12T20:00:00Z');
  events.update(.016, ctx);
  const node = group.children.at(-1);
  const solid = node.children.find(child => child.name === 'events.scenery');
  assert.ok(solid.geometry.getAttribute('aEventsPaint'));
  const shader = { vertexShader: '#include <begin_vertex>', uniforms: {} };
  solid.material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /uEventsTime/);
  assert.ok(shader.uniforms.uEventsTime.value >= 0);
  events.dispose();
  assert.equal(solid.geometry.disposed, true);
  assert.equal(solid.material.disposed, true);
});
