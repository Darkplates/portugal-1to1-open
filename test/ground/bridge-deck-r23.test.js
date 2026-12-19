import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { bridgeSpanGrade, spanAxis, spanHeight } from '../../client/ground/bridge-span-grade.js';
import { bridgeRays } from './bridge-contact-mesh.mjs';
import { bridgeHit } from './bridge-contact-cameras.mjs';
import { chooseCurve, gradeStats } from './bridge-deck-r23.mjs';
import { ROAD } from '../../shared/enums.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { readBridgeTile } from './bridge-contact-screen.mjs';
import { clientReader } from './w354-r10-client.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import views from '../../tools/qa/cameras/polish-w354-r23.json' with { type: 'json' };

const root = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${root}/manifest.json`) && 'The v10 bake is unavailable' };

test('a passage under a deck admits one crest while keeping both terminal elevations', () => {
  const axis = spanAxis([[0, 0], [100, 0]]);
  const points = [[0, 0, -6, -6], [25, 4, -2, -2], [50, 0.6, -5, -5], [75, 4, -2, -2], [100, 0, -6, -6]];
  const curve = chooseCurve(axis, points, [[50, 2]], ROAD.SECONDARY, false);
  assert.equal(curve.blocked, undefined);
  assert.equal(spanHeight(curve, 0), 0);
  assert.equal(spanHeight(curve, 100), 0);
  assert.ok(spanHeight(curve, 50) >= 2);
  const samples = Array.from({ length: 101 }, (_, s) => [s, spanHeight(curve, s)]);
  assert.ok(gradeStats(samples).maxGradePct < 15);
  const slopes = samples.slice(1).map(([, h], i) => h - samples[i][1]);
  assert.ok(slopes.every((slope, i) => i === 0 || slope <= slopes[i - 1] + 1e-10));
  assert.ok(chooseCurve(axis, points, [[50, 9]], ROAD.SECONDARY, false).blocked);
});

test('absolute poses cover the named decks and both São Gonçalo bank approaches', () => {
  validateCameras(views);
  for (const suffix of ['passadeiras', 'vista-alegre', 'marmelal-en222', 'fabrica-das-palavras',
    'vila-formosa-en369-control', 'sao-goncalo-west', 'sao-goncalo-east']) {
    assert.ok(views.some(view => view.name === 'w354-r23-' + suffix));
  }
  assert.ok(views.every(view => view.eye === undefined && view.h > view.target.h));
});

test('the real worker mounts the named smooth decks on their shared runtime profiles', requireBake, async t => {
  const read = clientReader();
  for (const [site, id] of [
    ['passadeiras', 98309514], ['vista-alegre', 299167390], ['marmelal-en222', 127350640],
    ['fabrica-das-palavras', 677662111], ['vila-formosa-en369-control', 142011029],
  ]) {
    const view = views.find(v => v.name.endsWith(site));
    const zone = zoneForLonLat(view.lon, view.lat);
    const [e, n] = project(zone, view.target.lon, view.target.lat);
    const [x, y] = tileOf(0, e, n);
    const tile = readBridgeTile(root, `${zone}/${x}/${y}`);
    const hit = bridgeHit(tile, id, e, n);
    const curve = bridgeSpanGrade(zone, id);
    if (site.includes('control')) assert.equal(curve, undefined);
    else assert.ok(curve && curve.length > 35);
    assert.ok(hit && Math.hypot(hit.e - e, hit.n - n) < 0.1);
    const payload = await read(x, y, 0, zone);
    const point = { x: e - payload.originX, y: n - payload.originY, expected: hit.h + ROAD_LIFT, rail: false };
    bridgeRays(payload.meshes, [point], 0.3);
    assert.ok(point.error < 0.3, `${site} running surface`);
    t.diagnostic(`${site} running height ${point.h.toFixed(3)} m, residual ${point.error.toFixed(3)} m`);
  }
});
