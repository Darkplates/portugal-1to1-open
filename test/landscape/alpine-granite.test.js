import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { LC, ROAD, ZONE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { alpineGraniteWeight, sampleAlpineGranite } from '../../client/landscape/alpine-granite.js';
import { build, MODEL, STRIDE, UPLAND_TOR_MODELS } from '../../client/landscape/build.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter, QUALITY } from '../../client/landscape/plugin.js';
import { transferables } from '../../client/workers/tile-worker.js';
import { appearance, cameras, contact, loadPose, slopeBouldersInView, stackProfile } from './granite-fixture.mjs';

const catalogue = modelData();

test('granite scatter is deterministic and seats two LODs on both slope axes', t => {
  const [x, y] = tileOf(0, ...project(0, -7.58, 40.33));
  const tile = emptyTile(0, 0, x, y);
  tile.landcover.cls.fill(LC.ROCK);
  const { n, heights } = tile.terrain;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    heights[j * n + i] = 1780 + 0.62 * i + 0.71 * j + 1.7 * Math.sin(i / 3.2) * Math.cos(j / 5.3);
  }
  tile.roads.push({ cls: ROAD.RESIDENTIAL, width: 7, pts: Float32Array.of(256, 20, 256, 492) });
  const { data } = build(tile);
  assert.deepEqual(build(tile).data, data);
  const transfers = transferables({ plugins: { landscape: data } });
  for (const { model, values, tilts } of data.groups) {
    if (!UPLAND_TOR_MODELS.includes(model) && model !== MODEL.GRANITE_BOULDER) continue;
    assert.equal(tilts.length, values.length / STRIDE * 2);
    assert.ok(transfers.includes(tilts.buffer));
    for (let i = 0; i < values.length; i += STRIDE) {
      if (values[i + 2] > -20 || values[i + 2] < -492) continue;
      assert.ok(Math.abs(values[i] - 256) > values[i + 4] * 0.5 + 3.5);
    }
  }
  const result = contact([tile], [data], catalogue);
  t.diagnostic(JSON.stringify(result));
  assert.ok(result.upland > 10 && result.boulders > 10);
  assert.ok(result.gap < -0.02 && result.uplandGap < -0.02);
  assert.ok(result.tilt > 5 && result.tilt < 12.5);
  assert.ok(result.hidden < (result.upland + result.boulders) * 0.1);
  const { data: low } = build(tile, { quality: 'low' });
  const lowResult = contact([tile], [low], catalogue);
  assert.ok(lowResult.gap < -0.12, 'the sole clears the render-resolution tolerance');
  assert.equal(lowResult.upland, result.upland);
  assert.equal(lowResult.boulders, result.boulders);
});

test('the plateau finish rolls on with elevation and keeps its projected detail out of protected cover', () => {
  const [e, n] = project(0, -7.605, 40.331);
  const args = { e, n, h: 1880, slope: 0.1, cover: [1, 0, 0, 0.1] };
  assert.equal(alpineGraniteWeight(e, n, 1600), 0);
  assert.ok(alpineGraniteWeight(e, n, 1700) > 0 && alpineGraniteWeight(e, n, 1700) < 1);
  assert.equal(alpineGraniteWeight(e, n, 1800), 1);
  assert.equal(alpineGraniteWeight(e + 30_000, n, 1800), 0);
  assert.equal(sampleAlpineGranite({ ...args, cover: [0, 1, 1, 0] }).weight, 0);
  assert.deepEqual(sampleAlpineGranite({ ...args, footprint: 18 }),
    sampleAlpineGranite({ ...args, e: e + 2, n: n - 4, footprint: 18 }));
  assert.notDeepEqual(sampleAlpineGranite(args), sampleAlpineGranite({ ...args, e: e + 2, n: n - 4 }));
  assert.notDeepEqual(sampleAlpineGranite(args), sampleAlpineGranite({ ...args, h: args.h + 0.75 }));

  const lowland = emptyTile(ZONE.MAINLAND, 0, 5, 5);
  lowland.terrain.heights.fill(230);
  lowland.landcover.cls.fill(LC.ROCK);
  const { groups } = build(lowland).data;
  assert.ok(groups.some(group => group.model === MODEL.BOULDER));
  assert.ok(!groups.some(group => group.tilts));
  assert.equal(catalogue[MODEL.BOULDER].tris, 20);
});

test('Estrela v10 geometry and eye-level appearance match the regression fixture', {
  skip: !existsSync(new URL('../../data/tiles-v10/manifest.json', import.meta.url)) && 'The v10 bake is unavailable',
}, t => {
  const camera = cameras.find(shot => shot.name === 'estrela-plateau-eye');
  const { tiles, observer } = loadPose(camera);
  const entries = tiles.map(tile => build(tile).data);
  const geometry = contact(tiles, entries, catalogue);
  const stacks = stackProfile(tiles, entries, catalogue);
  const ground = appearance(camera, tiles, entries, observer);
  const high = planScatter(entries, observer, 'high', catalogue);
  const foreground = slopeBouldersInView(high, camera, observer);
  t.diagnostic(JSON.stringify({ geometry, stacks, ground, foreground, draws: high.draws, triangles: high.triangles }));
  assert.ok(geometry.gap <= 0.002 && geometry.capGap <= 0.002);
  assert.ok(geometry.upland > 200 && geometry.boulders > 200 && geometry.slopeBoulders > 200);
  assert.ok(stacks.target > 0.62 && stacks.ratios.median > 0.60 && stacks.ratios.max < 1.2);
  assert.ok(stacks.ratios.min < 0.35 && stacks.overhang > 0.03 && stacks.overhang < 0.25);
  assert.ok(geometry.juniper > 10 && geometry.broom > 10);
  assert.ok(high.triangles <= QUALITY.high.budget);
  assert.ok(foreground >= 3);
  assert.ok(high.groups[MODEL.GRANITE_BOULDER_NEAR].length > 0);
  assert.ok(ground.samples > 500 && ground.current.variance > ground.filtered.variance);
  assert.ok(ground.current.variance > ground.previous.variance * 1.8);
  assert.ok(ground.relief.variance > 0.00005);
});
