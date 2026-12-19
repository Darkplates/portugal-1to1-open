import assert from 'node:assert/strict';
import test from 'node:test';
import { cascadeFootprint, cascadeSlices, PRESETS, snapDelta } from './settings.js';
import { fitStreetShadow, isStreetShadowHeight, streetShadowSlices } from './street-shadows.js';

const lenses = [
  { fov: 45, aspect: 9 / 16 },
  { fov: 67, aspect: 16 / 9 },
  { fov: 100, aspect: 21 / 9 },
].map(({ fov, aspect }) => {
  const halfHeight = Math.tan(fov * Math.PI / 360);
  const halfWidth = halfHeight * aspect;
  return { fov, halfWidth, halfHeight, diagonal: Math.hypot(halfWidth, halfHeight) };
});

function fittedSlices(preset, diagonal, far = 125000, limit = 8192) {
  const slices = cascadeSlices(0.1, far, preset.splits);
  return slices.map((slice, index) => {
    const resolution = Math.min(preset.maps[index], limit);
    return { ...slice, resolution, ...cascadeFootprint(slices[index - 1]?.fade ?? slice.start,
      slice.end, diagonal, resolution) };
  });
}

test('street splits keep the snapped far maps and cover the new blend region', () => {
  for (const { diagonal } of lenses) {
    for (const preset of Object.values(PRESETS)) {
      const standard = fittedSlices(preset, diagonal);
      const street = streetShadowSlices(standard, diagonal);
      for (const [i, slice] of street.entries()) {
        assert.ok(slice.start < slice.fade && slice.fade < slice.end);
        assert.equal(slice.end, street[i + 1]?.start ?? standard.at(-1).end);
        if (i > 0) assert.deepEqual({ ...slice, start: standard[i].start }, standard[i]);
      }
      if (street === standard) continue;
      assert.equal(street[0].end, 22);
      for (const depth of [street[0].fade, street[1].end]) {
        const { offset, radius, texel } = street[1];
        assert.ok(Math.hypot(depth - offset, depth * diagonal) + texel * Math.SQRT1_2 < radius);
      }
    }
  }
  const { diagonal } = lenses[1];
  for (const [preset, far, limit] of [
    [PRESETS.low, 125000, 8192],
    [PRESETS.medium, 125000, 8192],
    [PRESETS.high, 12, 8192],
    [PRESETS.high, 125000, 1024],
  ]) {
    const standard = fittedSlices(preset, diagonal, far, limit);
    assert.equal(streetShadowSlices(standard, diagonal), standard);
  }
});

test('the tight square covers all near-frustum corners after snapping and filtering', () => {
  for (const { fov, halfWidth, halfHeight, diagonal } of lenses) {
    const standard = fittedSlices(PRESETS.high, diagonal);
    const street = streetShadowSlices(standard, diagonal);
    if (fov === 67) assert.notEqual(street, standard);
    if (street === standard) continue;
    const [slice] = street;
    for (let yaw = 0; yaw < 2 * Math.PI; yaw += 0.21) {
      for (const pitch of [-1.4, -0.5, 0, 0.36, 1.4]) {
        const right = { x: Math.cos(yaw), y: 0, z: Math.sin(yaw) };
        const up = { x: -Math.sin(yaw) * Math.sin(pitch), y: Math.cos(pitch), z: Math.cos(yaw) * Math.sin(pitch) };
        const fit = fitStreetShadow(slice, halfWidth, halfHeight, right, up);
        if (fov === 67) assert.ok(fit.texel <= 0.03, `5 m uses ${fit.texel} m texels`);
        for (const [axis, offset] of [[right, fit.rightOffset], [up, fit.upOffset]]) {
          for (const depth of [slice.start, 5, slice.end]) {
            for (const x of [-depth * halfWidth, depth * halfWidth]) {
              for (const y of [-depth * halfHeight, depth * halfHeight]) {
                const projected = axis.x * x + axis.y * y - axis.z * depth;
                assert.ok(Math.abs(projected - offset) + 2 * fit.texel <= fit.radius + 1e-10);
              }
            }
          }
        }
      }
    }
  }
});

test('street fits are grounded and an origin rebase retains the absolute texel phase', () => {
  assert.ok(isStreetShadowHeight(183.62, 181.92));
  assert.ok(isStreetShadowHeight(12.1, 10.4));
  assert.ok(!isStreetShadowHeight(155, 53.42));
  assert.ok(!isStreetShadowHeight(4, null));
  assert.ok(!isStreetShadowHeight(4, NaN));
  assert.ok(!isStreetShadowHeight(9, 10));
  const origin = 38413.37, centre = 17.12, shift = 2417.6, texel = 58 / 2048;
  assert.ok(Math.abs(snapDelta(centre, origin, texel) -
    snapDelta(centre - shift, origin + shift, texel)) < 1e-10);
});
