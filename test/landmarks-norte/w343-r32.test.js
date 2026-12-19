import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/norte/index.js';
import { project } from '../../shared/geo.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as THREE, bounds3, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { digest } from './w343-checks.mjs';
import { auditNorte } from './w343-r28-audit.mjs';

const read = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const baseline = read('./w343-r32-baseline.json');
const cameras = read('../../tools/qa/cameras/polish-w343-r32.json');
const tiles = 'data/tiles-v11';
const skip = !existsSync(tiles + '/manifest.json') && 'The L0 v11 terrain is unavailable';
const world = skip ? null : createWorld(tileReader(tiles));

for (const [id, { levels }] of Object.entries(baseline)) {
  const site = LANDMARKS.find(record => record.id === id);
  test(id + ' has deterministic geometry within its previous height and LOD budgets', { skip }, () => {
    const [e, n] = project(0, site.lon, site.lat);
    const ctx = { THREE, groundZ: world.ground(0, e, n).h, settings: { quality: 'high' } };
    let previous = Infinity;
    for (const [tier, limit] of levels.entries()) {
      const build = inspect => {
        const model = createLandmark(id, ctx, tier);
        try {
          return inspect(model, partsFor(model));
        } finally {
          disposeLandmark(model);
        }
      };
      const first = build((model, parts) => {
        const { triangles, draws } = meshStats(model);
        assert.ok(triangles <= limit.triangles * 1.25, JSON.stringify({ tier, triangles, limit }));
        assert.ok(triangles < previous, JSON.stringify({ tier, triangles, previous }));
        assert.ok(draws <= limit.draws, JSON.stringify({ tier, draws, limit }));
        previous = triangles;
        const { minX, maxX, bottom, top, minY, maxY } = bounds3(parts);
        for (const [i, value] of [minX, maxX, bottom, top, minY, maxY].entries()) {
          const tolerance = i === 2 || i === 3 ? .001 : .03;
          assert.ok(Math.abs(value - limit.bounds[i]) < tolerance, JSON.stringify({ tier, i, value, limit }));
        }
        return digest(parts);
      });
      assert.equal(first, build((_, parts) => digest(parts)));
    }
  });
}

test('all terrain audit extrema and both surveyed church foundations are preserved', { skip }, () => {
  const ids = Object.keys(baseline);
  const actual = auditNorte(world, new Set(ids));
  const history = read('./w343-r28-results.json');
  for (const id of ids) {
    const previous = history.models.find(model => model.id === id);
    for (const [tier, { bases, findings }] of actual[id].entries()) {
      const expected = baseline[id].levels[tier].bases;
      if (expected) {
        assert.deepEqual([bases.count, bases.above, bases.below, bases.span, bases.deepest.min, bases.worst.max],
          expected, id);
      }
      // The raw pass also samples upper trim and basement projections.
      // Recut faces change the sample count without changing the grade.
      for (const [column, key] of history.rawColumns.entries()) {
        const metres = findings[key]?.worst.metres ?? 0;
        const [, limit] = previous.lod[tier].rawAfter[column];
        assert.ok(metres <= limit, JSON.stringify({ id, tier, key, metres, limit }));
      }
    }
  }
});

test('each monument has one clear facade pose at absolute altitude', { skip }, () => {
  const shots = validateCameras(cameras, { complete: true });
  assert.deepEqual(shots.map(shot => shot.name), Object.keys(baseline).map(id => 'r32-' + id));
  for (const shot of shots) {
    const [e, n] = project(0, shot.lon, shot.lat);
    const [x, y] = project(0, shot.target.lon, shot.target.lat);
    const distance = Math.hypot(e - x, n - y);
    assert.ok(distance >= 11 && distance <= 44, shot.name);
    assert.ok(Number.isFinite(shot.h) && shot.eye === undefined, shot.name);
    assert.ok(Math.abs(shot.yaw - Math.atan2(e - x, y - n)) < 1e-6, shot.name);
    assert.ok(Math.abs(shot.pitch - Math.atan2(shot.target.h - shot.h, distance)) < 1e-6, shot.name);
    assert.equal(checkPose(world, shot).before.bad, false, shot.name);
  }
});
