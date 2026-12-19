import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { AREA, TILE_SIZE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { ROAD_DATA_SCALE } from '../../client/ground/buffers.js';
import { contains, ringBounds } from '../../client/ground/water-footprint.js';
import { build, prepare } from '../../client/life/build.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { BEACH } from '../../client/life/outdoor-layout.js';
import { beachTurnout, OutdoorLife } from '../../client/life/outdoor-runtime.js';
import cameras from '../../tools/qa/cameras/polish-w354-r25.json' with { type: 'json' };
import { makeWalkProbe, walks } from './promenade-r25-audit.mjs';
import { surroundingTiles } from './promenade-r25-survey.mjs';

const camera = site => cameras.find(view => view.name === `w354-r25-${site}`);
const walk = site => walks.find(row => row[0] === site);

test('Estoril mounts stone at the mapped apron and keeps the tagged paved cycle route neutral', async t => {
  const view = camera('cascais-estoril'), [e, n] = project(0, view.lon, view.lat);
  const ids = new Set([1138379604, 495845273, 451689175, 1454967053]);
  const shardSize = TILE_SIZE[2], x = Math.floor(e / shardSize), y = Math.floor(n / shardSize);
  const data = gunzipSync(readFileSync(`data/features-v4/0/${x}_${y}.ndjson.gz`)).toString();
  const tags = new Map(data.trim().split('\n').map(line => JSON.parse(line))
    .filter(feature => ids.has(feature.id)).map(feature => [feature.id, feature.tags]));
  assert.equal(tags.get(1454967053).surface, 'paving_stones');
  assert.equal(tags.get(1138379604).highway, 'pedestrian');
  assert.equal(tags.get(1138379604).surface, 'concrete');
  assert.equal(tags.get(495845273).highway, 'footway');
  assert.equal(tags.get(495845273).surface, 'concrete');
  assert.equal(tags.get(451689175).highway, 'cycleway');
  assert.equal(tags.get(451689175).surface, 'paved');
  for (const tag of tags.values()) assert.equal(tag['cycleway:colour'] ?? tag.colour ?? tag.cycleway, undefined);

  const probe = await makeWalkProbe(walk('cascais-estoril'));
  try {
    const { meshes, tile } = probe.tileAt(e, n);
    const payload = { originX: tile.originX, originY: tile.originY, meshes };
    const surface = material => laneSurface(payload, null, mesh =>
      mesh.key === material ? [0, mesh.indices.length] : undefined)?.(e, n, -Infinity);
    const stone = surface('gnd.calcada');
    assert.ok(stone > surface('gnd.asphalt'));
    assert.ok(Math.abs(stone + 1.65 - view.h) < 1e-5);
    assert.ok(meshes.some(mesh => mesh.key === 'gnd.concrete'));
    let neutral = 0;
    for (const { key, attrs } of meshes) {
      if (key !== 'gnd.asphalt') continue;
      const { array } = attrs.aGroundPacked ?? attrs.aGround;
      const scale = attrs.aGroundPacked ? ROAD_DATA_SCALE[2] : 1;
      for (let i = 2; i < array.length; i += 4) {
        if (array[i] / scale === 52.125) neutral++;
      }
    }
    assert.ok(neutral > 50, 'The paved cycle route still carries neutral bicycle markings');
    t.diagnostic(`Stone at ${stone.toFixed(3)} m and ${neutral} neutral cycle marking vertices in the client tile.`);
  } finally { probe.close(); }
});

test('Foz beach-life submits on dry mapped sand during the current civil opening hours', async t => {
  const view = camera('foz-do-douro'), [e, n] = project(0, view.lon, view.lat);
  const runtime = new OutdoorLife(), player = { zone: 0, e, n, h: view.h };
  const weather = { preset: view.weather, rain: 0, wind: 5 };
  const tiles = surroundingTiles(0, e, n, 700);
  for (const tile of tiles) {
    await prepare(tile);
    runtime.add(`${tile.x}/${tile.y}`, build(tile).data);
  }
  const probe = await makeWalkProbe(walk('foz-do-douro'));
  try {
    const forwardE = -Math.sin(view.yaw), forwardN = Math.cos(view.yaw);
    const inView = pose => (pose.e - e) * forwardE + (pose.n - n) * forwardN >
      Math.cos(0.65) * Math.hypot(pose.e - e, pose.n - n);
    function at(hour) {
      const items = [];
      runtime.submit({ putOutdoor(animal, kind, far, pose) {
        if (!animal && (kind === BEACH.PARASOL || kind === BEACH.TOWEL)) items.push({ kind, ...pose });
      } }, player, 'high', inView, beachTurnout(7, hour, {}, weather), {
        sampleSurface: (x, y) => probe.sample(x, y).water,
      }, 0, hour, view.date);
      return items;
    }
    assert.equal(at(9.5).length, 0);
    const visible = at(view.time);
    const parasols = visible.filter(item => item.kind === BEACH.PARASOL).length;
    const towels = visible.filter(item => item.kind === BEACH.TOWEL).length;
    assert.ok(parasols >= 5 && towels >= 2, JSON.stringify({ parasols, towels }));
    assert.deepEqual(visible, at(view.time));
    for (const item of visible) {
      const { tile } = probe.tileAt(item.e, item.n);
      const x = item.e - tile.originX, y = item.n - tile.originY;
      const sand = tile.areas.some(area => area.cls === AREA.BEACH &&
        contains({ ...ringBounds(area.rings), rings: area.rings }, x, y));
      const surface = probe.sample(item.e, item.n);
      assert.ok(sand && !surface.wet && item.h > surface.paving + 0.02);
    }
    t.diagnostic(`09:30: zero. ${view.time}:00: ${parasols} parasols and ${towels} towels on dry beach polygons.`);
  } finally { probe.close(); }
});
