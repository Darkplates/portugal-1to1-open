import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { fitWorldGroundNazare } from '../../client/landmarks/centro/w344-r27-nazare.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { adapter as elevation, partsFor } from '../landmarks/elevations.mjs';

const THREE = { ...elevation };
for (const name of ['BoxGeometry', 'CylinderGeometry', 'SphereGeometry', 'LatheGeometry', 'ExtrudeGeometry']) {
  THREE[name] = class extends elevation[name] {
    clone() {
      const copy = super.clone();
      copy.elevationTriangles = this.elevationTriangles;
      return copy;
    }
  };
}

const tiles = 'data/tiles-v10';
const skip = !existsSync(tiles);
const world = skip ? undefined : createWorld(tileReader(tiles));

function fixture(id) {
  const site = LANDMARKS.find(row => row.id === id);
  const [e, n] = project(site.zone, site.lon, site.lat);
  const angle = site.rotationDeg * Math.PI / 180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const terrain = (x, z) => world.ground(site.zone, e + x * cos - z * sin, n - x * sin - z * cos).h;
  const groundZ = terrain(0, 0), ctx = { THREE, e, n, groundZ, zone: site.zone, settings: { quality: 'high' } };
  return { ctx, terrain };
}

function supportNear(points, terrain, datum, x, z, radius) {
  return points.filter(([a, , b]) => Math.hypot(a - x, b - z) < radius)
    .map(([a, y, b]) => datum + y - terrain(a, b));
}

function checkTiers(id, budgets, inspect) {
  const { ctx, terrain } = fixture(id);
  for (const [tier, budget] of budgets.entries()) {
    const model = createLandmark(id, ctx, tier);
    try {
      const parts = partsFor(model), points = parts.flatMap(part => part.points);
      assert.ok(points.every(point => point.every(Number.isFinite)));
      assert.ok(parts.reduce((count, part) => count + part.triangles.length, 0) <= budget);
      inspect(points, terrain, ctx.groundZ);
    } finally { disposeLandmark(model); }
  }
}

test('Nazaré upper terminus and exposed tracks meet the v10 hillside', { skip }, () => {
  const id = 'ascensor-da-nazare', { ctx } = fixture(id);
  const parts = getLandmarkParts(id), fitted = fitWorldGroundNazare(id, parts, ctx);
  const upper = fitted.find(part => part.role === 'upper-station');
  assert.ok(Math.abs(ctx.groundZ + upper.y - 117.92) < .02);
  for (const [index, path] of fitted.entries()) {
    if (!path.path) continue;
    assert.deepEqual(path.path.map(([x, , z]) => [x, z]), parts[index].path.map(([x, , z]) => [x, z]));
  }
  checkTiers(id, [11984, 10344, 7872], (points, terrain, datum) => {
    const station = supportNear(points, terrain, datum, .8, -17.46, 10);
    const track = supportNear(points, terrain, datum, 0, 19.9, 1.5);
    assert.ok(Math.max(...station) > 5.3, 'upper-station tile roof is above the platform');
    assert.ok(station.some(gap => Math.abs(gap) < .6), 'the terminus meets the ground');
    assert.ok(track.some(gap => Math.abs(gap) < .6), 'the exposed uphill track meets the tunnel mouth');
  });
});

test('Nazaré lookout parapets remain above the local surveyed terraces', { skip }, () => {
  checkTiers('miradouro-do-sitio-da-nazare', [3268, 2116, 1516], (points, terrain, datum) => {
    for (const [x, z] of [[-76.33, -41.15], [-81.49, -31.92]]) {
      const course = supportNear(points, terrain, datum, x, z, 1.25);
      assert.ok(Math.max(...course) > .85, 'the coping stands above the upper terrace');
      assert.ok(course.some(gap => Math.abs(gap) < .65), 'the parapet starts near the terrace');
    }
  });
});

test('Bobadela ring and axial returns follow grade while keeping their relief', { skip }, () => {
  checkTiers('anfiteatro-romano-de-bobadela', [8937, 6625, 2513], (points, terrain, datum) => {
    for (const [x, z] of [[12.988, -30.728], [5.688, -32.788], [-21.662, 3.702]]) {
      const wall = supportNear(points, terrain, datum, x, z, 1.25);
      assert.ok(Math.max(...wall) > 2.45 && Math.max(...wall) < 3.65, 'the ring crown stays above grade');
      assert.ok(Math.min(...wall) < 0 && Math.min(...wall) > -.9, 'the footing overlaps the terrain');
    }
  });
});
