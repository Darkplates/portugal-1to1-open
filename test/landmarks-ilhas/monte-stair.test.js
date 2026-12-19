import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { grounding } from '../../client/landmarks/ilhas/w221-survey.js';
import { zoneFrame } from '../../client/landmarks/ilhas/w221-survey.mjs';
import { l2CellOf } from '../../shared/geo.js';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { heightOn } from './evidence.mjs';

const id = 'igreja-do-monte';
const { stair, stairEdges } = grounding[id];
const record = LANDMARKS.find(row => row.id === id);
const toZone = zoneFrame(record);
const [bx, by] = l2CellOf(...toZone([0, 0]));
const bucket = new URL(`../../data/features-v4/1/${bx}_${by}.ndjson.gz`, import.meta.url);
const ctx = { THREE, settings: { quality: 'high' } };

test('All Monte tiers span the documented 7.8 m envelope at every mapped stair station', () => {
  const root = createLandmark(id, ctx);
  try {
    for (const { object } of root.levels) {
      const walk = partsFor(object, false).filter(({ name }) => name === 'stair: walk');
      assert.equal(walk.length, 1);
      for (const [[x, z], [west, east]] of stair.map((p, i) => [p, stairEdges[i]])) {
        assert.ok(Math.abs(east - west - 7.8) < .001);
        assert.ok(Math.abs(x - west - .68) < .001);
        const row = walk[0].points.filter(p => Math.abs(p[2] - z) < .001).map(p => p[0]);
        assert.ok(Math.abs(Math.min(...row) - west) < .001);
        assert.ok(Math.abs(Math.max(...row) - east) < .001);
      }
      for (let i = 1; i < stair.length; i++) {
        const z = (stair[i - 1][1] + stair[i][1]) / 2;
        const west = (stairEdges[i - 1][0] + stairEdges[i][0]) / 2;
        for (const offset of [.05, 2, 4, 6, 7.75]) assert.ok(Number.isFinite(heightOn(walk, west + offset, z)));
      }
    }
  } finally { disposeLandmark(root); }
});

test('Monte source way fits every modeled station and maps steps as a line without measured width',
  { skip: !existsSync(bucket) && 'Monte OSM feature bucket is absent' }, () => {
    const features = gunzipSync(readFileSync(bucket)).toString().trim().split('\n').map(line => JSON.parse(line));
    const line = features.find(({ id }) => id === 117220999);
    assert.equal(line.t, 'l');
    assert.equal(line.tags.highway, 'steps');
    assert.equal(line.tags.width, undefined);
    assert.equal(line.pts.length, stair.length);
    const points = line.pts[0][1] > line.pts.at(-1)[1] ? [...line.pts].reverse() : line.pts;
    for (const [i, [x, z]] of stair.entries()) {
      const [e, n] = toZone([x, z]);
      assert.ok(Math.hypot(e - points[i][0], n - points[i][1]) < .02);
    }
  });

