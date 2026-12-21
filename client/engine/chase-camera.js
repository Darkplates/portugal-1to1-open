// Camera behind the car. It follows the view direction of the player, so the mouse can look around while driving.
import { WALK_HEIGHT } from './player.js';

const BACK = 6.4, UP = 2.1, TARGET = 1.15, AHEAD = 7;
// Share of the distance that is always kept: closer than this the view would be inside the car.
const NEAREST = 0.42;

/**
 * Places `camera` behind the driver. `place(e, n, h)` gives scene coordinates. A wall behind the car brings the camera
 * closer at once; it moves back out slowly, so that lamp posts passing behind the car do not shake the view.
 * Returns false, leaving the camera alone, when the player does not use this view.
 */
export function placeChaseCamera(camera, player, world, place, dt = Infinity) {
  if (player.mode !== 'drive' || player.spawning || !player.chase) {
    player.chaseReach = undefined;
    return false;
  }
  const pitch = Math.max(-1.2, Math.min(0.5, player.pitch));
  const back = BACK * Math.cos(pitch), up = UP - BACK * Math.sin(pitch) * 0.8;
  const east = Math.sin(player.yaw), north = -Math.cos(player.yaw);
  const base = player.h + TARGET + player.eye - 1.35;
  let reach = 1;
  for (let i = 1; i <= 12; i++) {
    const t = i / 12, e = player.e + east * back * t, n = player.n + north * back * t, h = base + (up - TARGET + 0.4) * t;
    const ground = world.ground(e, n);
    if (ground && h < ground.h + 0.4 || world.collideCircle(e, n, 0.25, h - 0.2, h + 0.2).hit) {
      reach = (i - 1) / 12;
      break;
    }
  }
  reach = Math.max(NEAREST, reach);
  const previous = player.chaseReach ?? reach;
  reach = previous + (reach - previous) * (1 - Math.exp(-(reach < previous ? 14 : 1.8) * dt));
  player.chaseReach = reach;
  camera.position.set(...place(player.e + east * back * reach, player.n + north * back * reach,
    base + (up - TARGET + 0.4) * reach));
  camera.lookAt(...place(player.e - east * AHEAD, player.n - north * AHEAD, base + Math.sin(pitch) * AHEAD));
  return true;
}

/** Pose of the visible car: position on the ground plus the slope under its axles. */
export function carPose(player, world) {
  const c = Math.cos(player.azimuth), s = Math.sin(player.azimuth);
  const at = (forward, right) => {
    const height = world.ground(player.e - s * forward + c * right, player.n + c * forward + s * right)?.h;
    return Number.isFinite(height) && Math.abs(height - player.h) < WALK_HEIGHT / 2 ? height : player.h;
  };
  return { e: player.e, n: player.n, h: player.h + player.eye - 1.35, yaw: player.azimuth,
    grade: Math.atan((at(1.3, 0) - at(-1.3, 0)) / 2.6), roll: Math.atan((at(0, 0.75) - at(0, -0.75)) / 1.5) };
}
