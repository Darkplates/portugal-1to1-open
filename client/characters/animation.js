import { applyIdlePerformance } from './idle.js';

const TAU = 2 * Math.PI;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const lerp = (a, b, t) => a + (b - a) * t;
const expBlend = (dt, rate) => 1 - Math.exp(-dt * rate);
const smooth = t => t * t * (3 - 2 * t);
const fraction = value => value - Math.floor(value);
const safe = (value, fallback = 0) => Number.isFinite(value) ? value : fallback;

const GAITS = [
  // speed, frequency per leg, stance fraction, toe clearance, arm swing, lean
  [0, 0.62, 0.68, 0, 0, 0],
  [1.4, 0.91, 0.65, 0.095, 0.27, 0.045],
  [3.8, 1.37, 0.54, 0.24, 0.64, 0.13],
  [6, 1.67, 0.48, 0.33, 0.89, 0.22],
];

export function newMotion() {
  return { time: 0, phase: 0.2, speed: 0, turn: 0, airborne: 0, sit: 0,
    vertical: 0, landing: 0, grounded: true, emote: '', emoteTime: 0 };
}

export function playEmote(motion, name) {
  if (name !== 'wave' && name !== 'point') return false;
  motion.emote = name;
  motion.emoteTime = 0;
  return true;
}

function gaitAt(speed) {
  let index = 1;
  while (index < GAITS.length - 1 && speed > GAITS[index][0]) index++;
  const a = GAITS[index - 1], b = GAITS[index];
  const t = clamp((speed - a[0]) / (b[0] - a[0]), 0, 1);
  return a.map((value, i) => lerp(value, b[i], t));
}

export function stepMotion(motion, dt, input = {}) {
  dt = clamp(safe(dt), 0, 1);
  const grounded = input.grounded !== false;
  if (grounded && !motion.grounded) motion.landing = clamp(-motion.vertical * 0.027 + 0.035, 0.055, 0.19);
  motion.grounded = grounded;
  const easing = expBlend(dt, 13);
  motion.sit = lerp(motion.sit, Number(Boolean(input.sit)), easing);
  motion.speed = lerp(motion.speed, clamp(safe(input.speed), 0, 6), easing);
  motion.turn = lerp(motion.turn, clamp(safe(input.turn), -4, 4), easing);
  motion.vertical = lerp(motion.vertical, clamp(safe(input.verticalSpeed), -15, 15), easing);
  motion.airborne = lerp(motion.airborne, Number(!grounded), expBlend(dt, 17));
  motion.time += dt;
  const moving = clamp(motion.speed / 0.26, 0, 1);
  const turning = smooth(clamp(Math.abs(motion.turn) / 2.4, 0, 1)) * (1 - moving);
  const [, frequency, stance, clearance, arms, lean] = gaitAt(motion.speed);
  motion.phase = fraction(motion.phase + dt * (frequency * moving + 1.27 * turning) * (1 - motion.sit * 0.86));
  const stride = motion.speed / frequency;
  const strideHalf = Math.min(0.53, stride * stance * 0.5);
  const landDip = motion.landing;
  motion.landing *= Math.exp(-dt * 10);
  const breath = Math.sin(motion.time * 2.9);
  const gaitBob = Math.cos(motion.phase * TAU * 2);
  const jumping = clamp((motion.vertical + 1) / 4.5, 0, 1);
  const bodyDrop = (-0.024 + 0.007 * breath) * (1 - moving) - moving * (0.046 + 0.027 * gaitBob);
  const pose = {
    pelvisY: lerp(bodyDrop - landDip + motion.airborne * 0.018, -0.435, motion.sit),
    lean: lerp(lean + landDip * 1.1 + (0.14 - 0.22 * jumping) * motion.airborne, 0.11, motion.sit),
    twist: Math.sin(motion.phase * TAU) * moving * 0.11 + motion.turn * 0.048,
    tilt: Math.cos(motion.phase * TAU) * moving * 0.055 + 0.011 * breath,
    legs: [], arms: [],
    label: motion.sit > 0.5 ? 'sit' : !grounded ? (motion.vertical >= -0.3 ? 'jump' : 'fall')
      : landDip > 0.028 ? 'land' : motion.speed > 5.0 ? 'sprint' : motion.speed > 2.45 ? 'run'
        : motion.speed > 0.18 ? 'walk' : turning > 0.10 ? 'turn' : 'idle',
  };
  if (motion.emote) motion.emoteTime += dt;
  const duration = motion.emote === 'wave' ? 1.75 : 1.45;
  const emote = motion.emote
    ? smooth(clamp(motion.emoteTime / 0.23, 0, 1)) * smooth(clamp((duration - motion.emoteTime) / 0.25, 0, 1))
    : 0;
  if (motion.emoteTime >= duration) motion.emote = '';
  for (let i = 0; i < 2; i++) {
    const sign = i === 0 ? 1 : -1;
    const phase = fraction(motion.phase + 0.5 * i);
    const swing = clamp((phase - stance) / (1 - stance), 0, 1);
    const lift = Math.sin(swing * Math.PI);
    const footForward = phase <= stance
      ? lerp(strideHalf, -strideHalf, phase / stance)
      : lerp(-strideHalf, strideHalf, smooth(swing));
    const turnStep = turning * Math.sin(swing * Math.PI) * sign * Math.sign(motion.turn);
    pose.legs.push({
      offsetX: turnStep * 0.070 + motion.sit * sign * 0.048,
      forward: lerp(lerp(footForward, (0.10 + sign * 0.12) * jumping - 0.09, motion.airborne),
        0.335, motion.sit),
      lift: lerp(lift * (clearance + turning * 0.094), 0.065 + jumping * (0.17 + sign * 0.062), motion.airborne)
        * (1 - motion.sit),
      plantar: ((phase <= stance ? -0.13 * (phase / stance) ** 4 : -0.13 + 0.38 * lift) * moving
        + 0.20 * motion.airborne) * (1 - motion.sit),
      contact: (1 - motion.airborne) * (1 - motion.sit * 0.95),
    });
    const armSwing = Math.cos(phase * TAU) * arms;
    const upperX = lerp(lerp(armSwing, 0.52 * jumping - 0.39, motion.airborne), 0.63, motion.sit);
    const elbow = lerp(0.13 + arms * (0.65 + 0.35 * Math.sin(phase * TAU)), 0.62, motion.sit);
    const upperZ = sign * (0.10 + moving * 0.045 + 0.28 * motion.airborne);
    const wave = i === 1 && motion.emote === 'wave' ? emote : 0;
    const point = i === 1 && motion.emote === 'point' ? emote : 0;
    pose.arms.push({
      pitch: lerp(lerp(upperX, -0.59, wave), 1.39, point),
      spread: lerp(lerp(upperZ, sign * 1.63, wave), sign * 0.10, point),
      elbow: lerp(lerp(elbow, 0.93, wave), 0.08, point),
      elbowSpread: wave * sign * 0.64,
      wrist: wave * (0.19 + 0.52 * Math.sin(motion.emoteTime * 18)),
      finger: 1.32 * (1 - point - wave * 0.7),
    });
  }
  if (input.activity && grounded && !motion.emote && motion.speed < 0.18) {
    applyIdlePerformance(pose, input.activity, safe(input.activityTime, motion.time), safe(input.activitySeed));
  }
  return pose;
}

export function lookAngles(x, y, z) {
  const yaw = Math.atan2(-safe(x), -safe(z, -1));
  const pitch = Math.atan2(safe(y), Math.max(0.001, Math.hypot(safe(x), safe(z, -1))));
  return [clamp(yaw, -1.02, 1.02), clamp(pitch, -0.57, 0.56)];
}

// Analytic two-link IK, with a knee pole in the same frame as the endpoints.
export function solveTwoBone(hip, target, upper, lower, pole = [0, 0, -1]) {
  const [hx, hy, hz] = hip;
  let dx = target[0] - hx, dy = target[1] - hy, dz = target[2] - hz;
  let distance = Math.hypot(dx, dy, dz);
  if (distance < 1e-8) {
    dx = 0; dy = -1; dz = 0; distance = 1;
  }
  dx /= distance; dy /= distance; dz /= distance;
  const reach = clamp(Math.hypot(target[0] - hx, target[1] - hy, target[2] - hz),
    Math.abs(upper - lower) + 1e-5, upper + lower - 1e-5);
  const along = (upper * upper + reach * reach - lower * lower) / (2 * reach);
  const height = Math.sqrt(Math.max(0, upper * upper - along * along));
  const dot = pole[0] * dx + pole[1] * dy + pole[2] * dz;
  let px = pole[0] - dx * dot, py = pole[1] - dy * dot, pz = pole[2] - dz * dot;
  let length = Math.hypot(px, py, pz);
  if (length < 1e-7) {
    const alternate = Math.abs(dx) < 0.8 ? [1, 0, 0] : [0, 1, 0];
    const projection = alternate[0] * dx + alternate[1] * dy;
    px = alternate[0] - dx * projection; py = alternate[1] - dy * projection; pz = -dz * projection;
    length = Math.hypot(px, py, pz);
  }
  return {
    knee: [hx + dx * along + px * height / length, hy + dy * along + py * height / length,
      hz + dz * along + pz * height / length],
    ankle: [hx + dx * reach, hy + dy * reach, hz + dz * reach],
  };
}
