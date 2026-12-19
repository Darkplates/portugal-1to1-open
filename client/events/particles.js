import { project } from '../../shared/geo.js';
import { hash32, mulberry32 } from '../../shared/hash.js';
import { FUNCHAL } from './sites.js';

const TAU = 2 * Math.PI;
const PALETTE = [0xff4c55, 0xffc864, 0x7ec5ff, 0x63ffb7, 0xf38efa, 0xffeee0];
// Scenic elevations and distributed viewpoints. These are authored positions.
const STATIONS = [
  [-16.931, 32.635, 0], [-16.920, 32.634, 0], [-16.908, 32.636, 0], [-16.899, 32.638, 0],
  [-16.890, 32.642, 0], [-16.917, 32.642, 10], [-16.905, 32.644, 8], [-16.893, 32.647, 15],
  [-16.918, 32.649, 75], [-16.909, 32.652, 91], [-16.898, 32.653, 98], [-16.886, 32.651, 70],
  [-16.924, 32.655, 140], [-16.911, 32.661, 190], [-16.900, 32.659, 156], [-16.889, 32.656, 134],
];

const POINT_VERTEX = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  #include <fog_pars_vertex>
  uniform float uPixelHeight;
  varying float vOpacity;
  varying vec3 vTint;
  void placeParticle(vec3 p, float diameter, float maxPx) {
    vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = clamp(diameter * projectionMatrix[1][1] * uPixelHeight /
                         (2.0 * max(1.0, -mvPosition.z)), 1.0, maxPx);
    #include <logdepthbuf_vertex>
    #include <fog_vertex>
  }
`;

const POINT_FRAGMENT = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  #include <fog_pars_fragment>
  varying float vOpacity;
  varying vec3 vTint;
  void main() {
    if (vOpacity <= 0.001) discard;
    #include <logdepthbuf_fragment>
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r2 = dot(p, p);
    if (r2 >= 1.0) discard;
    SHAPE
    gl_FragColor = vec4(vTint, vOpacity * alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    FOG
  }
`;

export const FIRE_VERTEX = POINT_VERTEX + `
  attribute vec4 aTiming;
  attribute vec4 aMotion;
  attribute vec3 aTint;
  uniform float uShowTime;
  void main() {
    float cycle = floor((uShowTime + aTiming.x) / aTiming.y);
    float age = mod(uShowTime + aTiming.x, aTiming.y) - aTiming.z;
    float shift = sin(cycle * 1.139 + aTiming.x);
    float height = aMotion.w * (1.0 + 0.14 * shift);
    vec3 p = position;
    float diameter;
    if (aTiming.w < 0.0) {
      float t = clamp((age + aTiming.z) / aTiming.z, 0.0, 1.0);
      p.y += height * (1.4 * t - 0.4 * t * t);
      diameter = 1.85;
      vOpacity = age < 0.0 ? smoothstep(0.0, 0.2, t) : 0.0;
      vTint = vec3(8.0, 4.7, 1.5);
    } else {
      float t = age - aTiming.w;
      float travel = (1.0 - exp(-1.25 * max(0.0, t))) / 1.25;
      vec3 drift = aMotion.xyz * travel;
      drift.xz += vec2(shift * 5.0, 2.0) * t;
      p += vec3(drift.x, height + drift.y - 7.5 * t * t, drift.z);
      diameter = mix(5.2, 2.0, min(1.0, aTiming.w * 2.3));
      float fade = 1.0 - smoothstep(0.12, 2.38, t);
      vOpacity = t < 0.0 ? 0.0 : fade * (1.0 - .78 * min(1.0, aTiming.w * 2.4));
      float shimmer = 0.77 + 0.23 * sin(21.0 * t + aMotion.x * 2.3);
      vTint = mix(aTint, aTint.gbr, .26 * (shift + 1.0)) * (2.5 * shimmer);
    }
    placeParticle(p, diameter, 23.0);
  }
`;
export const FIRE_FRAGMENT = POINT_FRAGMENT.replace('SHAPE',
  'float alpha = pow(1.0 - r2, 2.0) * .75 + pow(1.0 - r2, 8.0) * .25;')
  .replace('FOG', '');

export const SMOKE_VERTEX = POINT_VERTEX + `
  attribute vec3 aPuff;
  uniform float uSmokeTime;
  uniform vec2 uDrift;
  void main() {
    float age = fract(uSmokeTime / 3.8 + aPuff.x);
    vec3 p = position + vec3(uDrift.x * age * age + aPuff.y * age, 2.8 * age,
                              uDrift.y * age * age + aPuff.z * age);
    vOpacity = 0.23 * smoothstep(0.0, 0.11, age) * (1.0 - smoothstep(0.25, 1.0, age));
    vTint = mix(vec3(0.49, 0.46, 0.41), vec3(.64, .62, .60), age);
    placeParticle(p, 0.19 + age * 1.42, 84.0);
  }
`;
export const SMOKE_FRAGMENT = POINT_FRAGMENT.replace('SHAPE',
  'float alpha = (1.0 - r2) * (1.0 - r2) * (0.82 + 0.18 * sin(6.0 * p.x + 5.0 * p.y));')
  .replace('FOG', '#include <fog_fragment>');

export const BALLOON_VERTEX = POINT_VERTEX + `
  attribute vec4 aBalloon;
  attribute vec3 aTint;
  uniform float uTime;
  void main() {
    float life = fract(uTime * aBalloon.y / 62.0 + aBalloon.x);
    float rise = life * (42.0 + 16.0 * fract(aBalloon.z * 3.0));
    vec3 p = position + vec3(
      sin(uTime * 0.42 + aBalloon.z * 6.283) * (1.2 + 2.4 * life) + sin(life * 7.0 + aBalloon.z * 11.0) * 1.3,
      rise,
      cos(uTime * 0.37 + aBalloon.z * 4.7) * (1.0 + 2.1 * life));
    float fade = smoothstep(0.0, 0.09, life) * (1.0 - smoothstep(0.72, 1.0, life));
    vOpacity = fade * 0.95;
    vTint = aTint * (1.5 + 0.9 * sin(uTime * 1.7 + aBalloon.z * 8.0));
    placeParticle(p, aBalloon.w, 40.0);
  }
`;
export const BALLOON_FRAGMENT = POINT_FRAGMENT.replace('SHAPE',
  'float alpha = smoothstep(1.0, 0.78, r2) * (0.72 + 0.4 * smoothstep(0.45, 0.0, length(p - vec2(-0.28, -0.3))));')
  .replace('FOG', '#include <fog_fragment>');

export function balloonAttributes(count) {
  const rand = mulberry32(hash32(0x62616c61, count));
  const palette = [0xffd166, 0xff6b6b, 0x74c7ff, 0x8ef0a8, 0xff9ee0, 0xfff0c2];
  const positions = [], params = [], colors = [];
  for (let i = 0; i < count; i++) {
    const angle = rand() * TAU, radius = Math.sqrt(rand()) * 130;
    positions.push(Math.cos(angle) * radius, rand() * 3.5, Math.sin(angle) * radius);
    params.push(rand(), 0.65 + rand() * 0.75, rand(), 0.55 + rand() * 0.45);
    colors.push(palette[Math.floor(rand() * palette.length)]);
  }
  return { positions, params, colors };
}

export function makeBalloons(THREE, count) {
  const { positions, params, colors } = balloonAttributes(count);
  const tint = new THREE.Color();
  const linear = [];
  for (const color of colors) {
    tint.setHex(color);
    linear.push(tint.r, tint.g, tint.b);
  }
  const material = new THREE.ShaderMaterial({
    name: 'events.balloons', vertexShader: BALLOON_VERTEX, fragmentShader: BALLOON_FRAGMENT,
    transparent: true, depthWrite: false, fog: true, blending: THREE.AdditiveBlending,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uPixelHeight: { value: 720 }, uTime: { value: 0 } },
  });
  const object = points(THREE, 'events.balloons', positions,
    [['aBalloon', params, 4], ['aTint', linear, 3]], material);
  object.geometry.computeBoundingSphere();
  object.geometry.boundingSphere.radius += 190;
  object.renderOrder = 7;
  return object;
}

export function fireworkAttributes(year, sparkCount, trailCount) {
  const positions = [], timing = [], motion = [], colors = [];
  for (let i = 0; i < STATIONS.length; i++) {
    const [lon, lat, ground] = STATIONS[i];
    const [e, n] = project(FUNCHAL.zone, lon, lat);
    const rand = mulberry32(hash32(year, i, 0x66697265));
    for (let shell = 0; shell < 2; shell++) {
      const period = 8.2 + 3.8 * rand();
      const rise = 1.65 + 1.0 * rand();
      // Stagger the first volley so the show is already recognisable at 00:00.
      const phase = shell === 0 && i % 3 === 0 ? rise + .25 + rand() * .65 : rand() * period;
      const burstHeight = (ground ? 85 : 130) + 71 * rand();
      const color = PALETTE[(i + 2 * shell + year) % PALETTE.length];
      const add = (dx, dy, dz, delay) => {
        positions.push(e - FUNCHAL.e, ground, FUNCHAL.n - n);
        timing.push(phase, period, rise, delay);
        motion.push(dx, dy, dz, burstHeight);
        colors.push(color);
      };
      add(0, 0, 0, -1);
      const rotation = rand() * TAU;
      for (let j = 0; j < sparkCount; j++) {
        const u = 1 - 2 * (j + .5) / sparkCount;
        const radial = Math.sqrt(1 - u * u);
        const angle = j * 2.39996323 + rotation;
        const speed = 41 + 32 * rand();
        const x = Math.cos(angle) * radial * speed, y = u * speed, z = Math.sin(angle) * radial * speed;
        for (let trail = 0; trail < trailCount; trail++) add(x, y, z, trail * .128);
      }
    }
  }
  return { positions, timing, motion, colors };
}

function points(THREE, name, positions, extras, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  for (const [key, values, n] of extras) geometry.setAttribute(key, new THREE.Float32BufferAttribute(values, n));
  const object = new THREE.Points(geometry, material);
  object.name = name;
  return object;
}

export function makeFireworks(THREE, year, config) {
  const { positions, timing, motion, colors } = fireworkAttributes(year, config.sparks, config.sparks > 50 ? 4 : 3);
  const tint = new THREE.Color();
  const linear = [];
  for (const color of colors) {
    tint.setHex(color);
    linear.push(tint.r, tint.g, tint.b);
  }
  const material = new THREE.ShaderMaterial({
    name: 'events.fireworks', vertexShader: FIRE_VERTEX, fragmentShader: FIRE_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uPixelHeight: { value: 720 }, uShowTime: { value: 0 } },
  });
  const object = points(THREE, 'events.fireworks', positions,
    [['aMotion', motion, 4], ['aTiming', timing, 4], ['aTint', linear, 3]], material);
  object.geometry.computeBoundingSphere();
  object.geometry.boundingSphere.radius += 300;
  object.renderOrder = 8;
  return object;
}

export function makeSmokeMaterial(THREE) {
  return new THREE.ShaderMaterial({
    name: 'events.smoke', vertexShader: SMOKE_VERTEX, fragmentShader: SMOKE_FRAGMENT,
    transparent: true, depthWrite: false, fog: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
      uPixelHeight: { value: 720 }, uSmokeTime: { value: 0 }, uDrift: { value: new THREE.Vector2(.6, .3) } },
  });
}

export function makeSmoke(THREE, material, emitters, count) {
  const positions = [], puff = [];
  emitters.forEach((start, i) => {
    const rand = mulberry32(hash32(i, Math.round(start[0] * 100), Math.round(start[2] * 100)));
    for (let j = 0; j < count; j++) {
      positions.push(...start);
      puff.push((j + rand() * .46) / count, rand() - .5, rand() - .5);
    }
  });
  const smoke = points(THREE, 'events.smoke', positions, [['aPuff', puff, 3]], material);
  smoke.geometry.computeBoundingSphere();
  smoke.geometry.boundingSphere.radius += 5;
  smoke.renderOrder = 4;
  return smoke;
}
