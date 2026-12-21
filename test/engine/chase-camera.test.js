import test from 'node:test';
import assert from 'node:assert/strict';
import { carPose, placeChaseCamera } from '../../client/engine/chase-camera.js';
import { Player } from '../../client/engine/player.js';

const place = (e, n, h) => [e, h, -n];
function camera() {
  return { position: { set(x, y, z) { Object.assign(this, { x, y, z }); } }, lookAt(...at) { this.at = at; } };
}
const driver = extra => Object.assign(new Player(), { mode: 'drive', spawning: false, yaw: 0, azimuth: 0, ...extra });
const open = { ground: () => ({ h: 0 }), collideCircle: (e, n) => ({ e, n, hit: false }) };

test('the camera sits behind and above the car and looks past it', () => {
  const view = camera();
  assert.equal(placeChaseCamera(view, driver(), open, place), true);
  assert.ok(view.position.z > 6 && view.position.y > 2 && Math.abs(view.position.x) < 1e-9);
  assert.ok(view.at[2] < -6);
});

test('it stays with the driver on foot, in flight and with the inside view', () => {
  for (const extra of [{ mode: 'walk' }, { mode: 'fly' }, { chase: false }, { spawning: true }]) {
    assert.equal(placeChaseCamera(camera(), driver(extra), open, place), false);
  }
});

test('a wall behind the car brings the camera closer, never into the car, and it returns slowly', () => {
  const player = driver(), view = camera();
  const walled = { ...open, collideCircle: (e, n) => ({ e, n, hit: n < -1 }) };
  placeChaseCamera(view, player, walled, place);
  const near = view.position.z;
  assert.ok(near > 2.4 && near < 3.5, String(near));
  placeChaseCamera(view, player, open, place, 1 / 60);
  assert.ok(view.position.z - near < 0.2);
  for (let i = 0; i < 300; i++) placeChaseCamera(view, player, open, place, 1 / 60);
  assert.ok(view.position.z > 6);
});

test('the car leans with the slope under its axles and ignores a drop beside the road', () => {
  const hill = { ...open, ground: (e, n) => ({ h: n / 10 }) };
  assert.ok(Math.abs(carPose(driver(), hill).grade - Math.atan(0.1)) < 1e-9);
  const cliff = { ...open, ground: e => ({ h: e > 0.5 ? -30 : 0 }) };
  assert.equal(carPose(driver(), cliff).roll, 0);
});
