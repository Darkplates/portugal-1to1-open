import assert from 'node:assert/strict';
import test from 'node:test';
import { seaHorizon, seaHorizonDistance, seaLowSunHazeWeight, seaViewGLSL, SKY_GROUND_RADIUS } from '../../client/ocean/horizon.js';
import { marineFloorFragment, marineFloorVertex, MARINE_FLOOR_Z } from '../../client/ocean/marine-floor.js';
import { surfaceFragment } from '../../client/ocean/shaders.js';

for (const h of [0, 100, 1250]) {
  test(`the water proxy reaches geometric tangency at ${h} m`, () => {
    const { distance, sinDip } = seaHorizon(h);
    assert.ok(Math.abs(seaHorizonDistance(h, sinDip) - distance) < 0.02);
    assert.equal(seaHorizonDistance(h, sinDip + 0.00001), Infinity);
    assert.ok(seaHorizonDistance(h, sinDip - 0.00001) <= distance);
    assert.ok(Math.abs(seaHorizonDistance(h, -1) - h) < 1e-10);
    assert.ok(Math.abs(Math.hypot(distance, SKY_GROUND_RADIUS) - (SKY_GROUND_RADIUS + h)) < 1e-8);
    if (h === 1250) assert.ok(distance > 125000 && distance < 127000);
  });
}

test('both ocean draws use a homogeneous view vector and a shared horizon intersection', () => {
  for (const fragment of [surfaceFragment, marineFloorFragment]) {
    assert.ok(fragment.includes(seaViewGLSL));
    assert.match(fragment, /seaViewHit\(height, ray\)/);
    assert.match(fragment, /seaHorizonAir\(ray, seaRay.y\)/);
  }
  assert.match(marineFloorVertex, /vMarineFloor = vec4\(position, 0\.0\)/);
  assert.match(marineFloorFragment, /normalize\(seaViewVector\(vMarineFloor\)\)/);
  assert.match(marineFloorFragment, /if \(seaRay\.x <= 0\.0 \|\| seaHorizonAir\(ray, seaRay\.y\) > 0\.0\) discard;/);
});

test('low-sun horizon haze grows towards tangency and preserves the near, tall and storm views', () => {
  const { sinDip } = seaHorizon(110);
  const sunY = Math.sin(9.2 * Math.PI / 180);
  const weight = offset => seaLowSunHazeWeight(seaHorizonDistance(110, sinDip - offset), offset, 110, sunY, 0);
  assert.equal(weight(0), 1);
  assert.ok(weight(0.016) > weight(0.022) && weight(0.022) > 0);
  assert.equal(weight(0.06), 0);
  assert.equal(seaLowSunHazeWeight(1500, 0, 110, sunY, 0), 0);
  assert.equal(seaLowSunHazeWeight(125_000, 0, 1250, sunY, 0), 0);
  assert.equal(seaLowSunHazeWeight(10_000, 0, 110, sunY, 1), 0);
  assert.equal(seaLowSunHazeWeight(10_000, 0, 20, Math.sin(18.4 * Math.PI / 180), 0), 0);
  assert.equal(seaLowSunHazeWeight(10_000, 0, 110, 0.7, 0), 0);
  assert.equal(seaLowSunHazeWeight(10_000, 0, 110, -0.07, 0), 0);
});

test('the projective floor stays inside the curved sea horizon from 2 to 3,000 m', t => {
  let rays = 0, near = 0, surfaceOnly = 0, clipped = 0, oldMismatch = 0;
  for (const altitude of [2, 10, 40, 95, 240, 690, 1250, 2000, 3000]) {
    for (const tide of [-0.9, 0, 0.9]) {
      const height = altitude - tide;
      const { sinDip } = seaHorizon(height);
      for (let pitch = -0.6; pitch <= 0.100001; pitch += 0.05) {
        for (const sx of [-1, -0.25, 0, 0.45, 1]) for (let row = -200; row <= 200; row++) {
          const sy = row / 200 * 0.66;
          const dir = [sx, Math.sin(pitch) + sy * Math.cos(pitch), -Math.cos(pitch) + sy * Math.sin(pitch)];
          const ray = dir.map(value => value / Math.hypot(...dir));
          if (ray[1] >= 0) continue;
          const floorDist = (altitude - MARINE_FLOOR_Z) / -ray[1];
          const floorW = 1 / Math.max(12_800, floorDist);
          const eye = [2047, altitude, -1031];
          // A common perspective-correct scale does not change direction.
          // Use Float32 world varyings and a small w for the projective floor.
          const point = [0, 1, 2].map(axis => Math.fround((eye[axis] + ray[axis] * floorDist) * floorW));
          const view = point.map((value, i) => value - eye[i] * Math.fround(floorW));
          const floorY = view[1] / Math.hypot(...view);
          const prev = [point[0] / Math.max(floorW, 1e-6) - eye[0], MARINE_FLOOR_Z - eye[1],
            point[2] / Math.max(floorW, 1e-6) - eye[2]];
          const surfaceHit = seaHorizonDistance(height, ray[1]) < Infinity;
          const floorHit = seaHorizonDistance(height, floorY) < Infinity &&
            sinDip - floorY >= Math.max(0.00012, -0.5 * sinDip);
          if (floorHit) {
            assert.ok(surfaceHit, `floor escaped at ${altitude} m, ${pitch} pitch, ${ray[1]} ray`);
            near++;
          } else if (surfaceHit) surfaceOnly++;
          else {
            clipped++;
            if (seaHorizonDistance(height, prev[1] / Math.hypot(...prev)) < Infinity) oldMismatch++;
          }
          rays++;
        }
      }
    }
  }
  assert.ok(near && surfaceOnly && clipped);
  // Reach nearly horizontal rays where the old w clamp pulls the floor
  // position back towards the eye while leaving its world elevation fixed.
  const tinyW = 2e-10, altitude = 1250, planarX = 100_000_000;
  const oldY = (MARINE_FLOOR_Z - altitude) / Math.hypot(planarX * tinyW / 1e-6, MARINE_FLOOR_Z - altitude);
  assert.ok(oldY < seaHorizon(altitude).sinDip);
  assert.equal(seaHorizonDistance(altitude, (MARINE_FLOOR_Z - altitude) / planarX), Infinity);
  t.diagnostic(`${rays} downward rays; ${near} floor, ${surfaceOnly} surface only, ${clipped} sky; ${oldMismatch} old disagreements in the raster sweep`);
});
