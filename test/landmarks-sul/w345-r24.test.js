import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { finishes, fortMasonry, fortStoneMipmaps } from '../../client/landmarks/sul/fort-masonry.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/sul/index.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';
import { changedIds } from './w345-r24-cameras.mjs';
import { auditGeometry, footing, stretched } from './w345-r24-audit.mjs';
import baseline from './w345-r24-budget.json' with { type: 'json' };
import polish from './w345-r25-before.json' with { type: 'json' };
import polish27 from './w345-r27-before.json' with { type: 'json' };
import polish28 from './w345-r28-before.json' with { type: 'json' };
import polish26 from './w345-r26-before.json' with { type: 'json' };
import emberR1 from './ember-r1-before.json' with { type: 'json' };
import reviewed from '../../tools/qa/cameras/polish-w345-r23.json' with { type: 'json' };
import cameras from '../../tools/qa/cameras/polish-w345-r24.json' with { type: 'json' };

const polishCaps = new Map([...polish,...polish26,...polish27,...polish28,...emberR1].map(row=>[row.id,row.budget]));
const instructions = { skip: !existsSync('data/tiles-v10') };
const retainedBatter = {
  'muralhas-seiscentistas-de-elvas': ['battered scarp', -6.35, -1.06, 1490],
  'fortaleza-de-santa-catarina': ['battered scarp', -7.43, -5.06, 98],
  'forte-de-santo-antonio-de-belixe': ['Belixe curtain', -22.59, -1.66, 30],
};

test('A wall with supported ends can still span a terrain depression', () => {
  const frame = { base: 0, world: (x, z) => [x, z] };
  const world = { ground: (_zone, e) => ({ h: 5 * Math.abs(e - 4) / 4 }) };
  const bridge = footing([0, 5, 0], [8, 5, 0], frame, world);
  assert.equal(bridge.low, 0);
  assert.equal(bridge.high, 5);
  assert.deepEqual(bridge.worst, [4, 5, 0]);
  const buried = footing([0, 2, 0], [2, 2, 0], frame, { ground: () => ({ h: 5 }) });
  assert.equal(buried.high, -3);
  assert.equal(stretched([0, 0, 0], [81, 0, 0], [40, .005, 0]), true);
  assert.equal(stretched([0, 0, 0], [79, 0, 0], [40, .005, 0]), false);
  assert.equal(stretched([0, 0, 0], [81, 0, 0], [40, 4, 0]), false);
});

test('Santa Luzia has level bed joints and Beja retains its light granite and marble trim', () => {
  const kind = fortMasonry['forte-de-santa-luzia'].sandstone;
  const { data, width } = fortStoneMipmaps(kind)[0];
  const row = Math.round(width / 6);
  const pixels = (x, y) => data[(y * width + x) * 4];
  const positions = [];
  for (let x = 0; x < width; x += 2) {
    let best = row;
    for (let y = row - 6; y <= row + 6; y++) if (pixels(x, y) < pixels(x, best)) best = y;
    positions.push(best);
  }
  assert.ok(positions.filter(y => Math.abs(y - row) <= 1).length >= positions.length * .9);
  const beja = fortMasonry['torre-de-beja'];
  assert.ok(finishes[beja.lioz].color >= 0xe0dcd5);
  assert.equal(beja.marble, 'marble');
});

test('All Sul geometry stays within the R23 triangle caps and has stable grounded profiles', instructions, () => {
  const world = createWorld(tileReader('data/tiles-v10'));
  const report = auditGeometry(world);
  assert.deepEqual(Object.keys(report), Object.keys(baseline));
  let samples = 0;
  for (const [id, levels] of Object.entries(report)) {
    assert.equal(levels.length, baseline[id].length, id);
    const buried = retainedBatter[id];
    let retained = 0;
    for (const [tier, result] of levels.entries()) {
      samples += result.testedFootings;
      const cap = polishCaps.has(id) ? Math.floor(polishCaps.get(id)[tier].triangles * 1.25) : baseline[id][tier];
      assert.ok(result.triangles <= cap, id + ' triangle count');
      assert.equal(result.highVertex, undefined, id + ' above declared top');
      assert.deepEqual(result.slivers, [], id + ' long stretched triangles');
      const deliberateBurial = ({ role, high, low }) => {
        const valid = buried && role === buried[0] && low >= buried[1] && high <= buried[2];
        if (valid) retained++;
        return valid;
      };
      assert.deepEqual(result.segments.filter(segment => !deliberateBurial(segment)), [], id + ' footing clearance');
    }
    if (buried) assert.equal(retained, buried[3], id + ' buried retaining sections');
  }
  assert.ok(samples >= 12270, String(samples));
  for (const id of ['fortaleza-de-santa-catarina', 'castelo-de-montemor-o-novo', 'forte-de-almadena',
    'forte-de-santo-antonio-da-pedra-da-gale', 'forte-da-ponta-da-bandeira', 'castelo-de-loule',
    'forte-de-santo-alberto-do-pessegueiro']) assert.ok(report[id].every(result => result.testedFootings > 0), id);
  assert.deepEqual(auditGeometry(world, LANDMARKS.filter(site => changedIds.includes(site.id))),
    Object.fromEntries(Object.entries(report).filter(([id]) => changedIds.includes(id))));
});

test('Corrected approaches are clear and have the specified model clearance', instructions, () => {
  const world = createWorld(tileReader('data/tiles-v10'));
  assert.deepEqual(cameras.map(camera => camera.name), changedIds.map(id => id + '-foundation'));
  const old = reviewed.filter(camera => ['forte-da-graca-masonry', 'forte-de-santa-luzia-masonry'].includes(camera.name));
  assert.equal(old.length, 2);
  for (const camera of [...old, ...cameras]) {
    const id = camera.name.replace(/-(masonry|foundation)$/, '');
    const site = LANDMARKS.find(row => row.id === id);
    const frame = placement(site, world);
    const root = createLandmark(id, { THREE: adapter, settings: { quality: 'high' } }, 0);
    try {
      const [e, n] = project(0, camera.lon, camera.lat);
      const clearance = approachDistance(partsFor(root), ...frame.local(e, n));
      const cap = camera.name.endsWith('masonry') ? 30 : 40;
      assert.ok(clearance >= 15 && clearance <= cap, camera.name + ' ' + clearance);
      assert.ok(Math.abs(camera.h - world.ground(0, e, n).h - 1.65) < .001, camera.name);
      assert.equal(checkPose(world, camera).before.bad, false, camera.name);
    } finally { disposeLandmark(root); }
  }
});
