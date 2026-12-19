import { civilTime } from '../../engine/solar.js';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const qualityScale = { low: 0.72, medium: 0.85, high: 1, ultra: 1.15 };
export const MAX_STEAM_LAYERS = 8;

export function furnasSteamLOD(distance, quality = 'high') {
  const scale = qualityScale[quality] ?? 1;
  const range = Math.max(0, distance) / scale;
  const fade = clamp((680 - range) / 240);
  if (!(fade > 0)) return { layers: 0, fade: 0 };
  const near = quality === 'low' ? 5 : quality === 'medium' ? 6 : quality === 'ultra' ? 8 : 7;
  return { layers: range < 120 ? near : range < 380 ? Math.min(near - 1, 5) : 3, fade };
}

export function furnasSteamStrength(date, { wetness = 0, fog = 0, humidity } = {}) {
  const valid = Number.isFinite(date?.getTime());
  const { day, hour } = valid ? civilTime(date, 4) : { day: '2026-07-01', hour: 12 };
  const month = Number(day.slice(5, 7));
  const cold = 0.5 + 0.5 * Math.cos((month - 1) * Math.PI / 6);
  const dawn = 1 - clamp(Math.abs(hour - 7) / 5);
  const moist = humidity ?? clamp(0.35 + wetness * 0.58 + fog * 360);
  return 0.86 + cold * 0.12 + moist * (0.17 + dawn * (0.10 + 0.22 * cold));
}

const vertexShader = /* glsl */ `
uniform float uTime;
uniform vec2 uSteamWind;
uniform float uSteamWindSpeed;
uniform float uSteamLayers;
uniform float uSteamStrength;
uniform float uSteamFade;
attribute vec4 aSteam;
varying vec2 vSteamUV;
varying float vSteamAlpha;
varying float vSteamPhase;
varying float vSteamDepth;
void main() {
  float height = clamp(aSteam.y * (0.83 + 0.19 * uSteamStrength), 5.0, 20.0);
  float speed = 1.0 / (5.0 + 0.24 * height);
  float age = fract(uTime * speed + aSteam.w + (aSteam.x - 1.0) / max(1.0, uSteamLayers - 1.0));
  bool source = aSteam.x < 0.5;
  if (source) age = 0.065 + 0.026 * sin(uTime * 2.0 + aSteam.w * 19.0);
  float rise = height * (1.0 - pow(1.0 - age, 1.35));
  float bend = (1.0 + min(uSteamWindSpeed, 24.0) * 0.64) * age * age;
  vec3 centre = (modelMatrix * vec4(position, 1.0)).xyz;
  centre.xz += uSteamWind * bend;
  float phase = aSteam.w * 43.1 + age * 5.0;
  centre.xz += vec2(sin(phase + uTime * 0.67), cos(phase - uTime * 0.56)) * (0.18 + age * 1.5);
  centre.y += rise;
  vec4 view = viewMatrix * vec4(centre, 1.0);
  vec2 corner = uv * 2.0 - 1.0;
  vec2 viewWind = (viewMatrix * vec4(uSteamWind.x, 0.0, uSteamWind.y, 0.0)).xy;
  view.xy += (corner + viewWind * (corner.y * age * 0.42)) *
    (aSteam.z * (0.83 + age * 2.85)) * vec2(1.0, 1.25);
  gl_Position = projectionMatrix * view;
  vSteamUV = corner;
  vSteamPhase = phase;
  vSteamDepth = -view.z;
  float life = smoothstep(0.0, 0.085, age) * (1.0 - smoothstep(0.48, 1.0, age));
  vSteamAlpha = uSteamFade * min(uSteamStrength * 0.80, 0.96) * (source ? 0.87 : life);
}
`;

const fragmentShader = /* glsl */ `
uniform float uNight;
uniform float uFogDensity;
uniform vec3 uFogColor;
varying vec2 vSteamUV;
varying float vSteamAlpha;
varying float vSteamPhase;
varying float vSteamDepth;
void main() {
  vec2 q = vSteamUV;
  float billows = sin(q.x * 6.1 + q.y * 3.4 + vSteamPhase) *
    sin(q.y * 7.7 - q.x * 2.2 - vSteamPhase * 0.72);
  float r = length(q) + 0.13 * billows;
  float coverage = 1.0 - smoothstep(0.18, 0.98, r);
  float alpha = vSteamAlpha * coverage * (0.81 + 0.19 * billows);
  if (alpha < 0.011) discard;
  float fog = 1.0 - exp(-max(uFogDensity, 0.0) * max(vSteamDepth, 0.0));
  vec3 vapor = mix(vec3(0.80, 0.83, 0.86), vec3(0.13, 0.16, 0.21), clamp(uNight, 0.0, 1.0));
  gl_FragColor = vec4(mix(vapor, uFogColor, fog), alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

export function createFurnasSteam(ctx, vents, trace = false) {
  const { THREE, settings } = ctx;
  const position = [], uv = [], input = [];
  const corners = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
  for (let layer = 0; layer < MAX_STEAM_LAYERS; layer++) {
    for (const { x, y, z, height, radius, phase } of vents) {
      for (const corner of corners) {
        position.push(x, y, z);
        uv.push(...corner);
        input.push(layer, height, radius, phase);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('aSteam', new THREE.Float32BufferAttribute(input, 4));
  const shared = ctx.uniforms;
  const uniforms = {
    uTime: shared?.uTime ?? { value: 0 },
    uSteamWind: shared?.uWindDir ?? { value: new THREE.Vector2(0.68, 0.73) },
    uSteamWindSpeed: shared?.uWindSpeed ?? { value: 4 },
    uSteamLayers: { value: MAX_STEAM_LAYERS },
    uSteamStrength: { value: 1 },
    uSteamFade: { value: 1 },
    uNight: shared?.uNight ?? { value: 0 },
    uFogColor: shared?.uFogColor ?? { value: new THREE.Color(0x9ea8b0) },
    uFogDensity: shared?.uFogDensity ?? { value: 0 },
  };
  const traceVertex = trace ? vertexShader
    .replace('5.0, 20.0', '0.6, 3.0')
    .replace('(1.0 + min(uSteamWindSpeed, 24.0) * 0.64)', '(0.35 + min(uSteamWindSpeed, 16.0) * 0.19)')
    .replace('(0.18 + age * 1.5)', '(0.05 + age * 0.23)') : vertexShader;
  const material = new THREE.ShaderMaterial({ uniforms, vertexShader: traceVertex, fragmentShader,
    transparent: true, depthWrite: false });
  material.name = 'landmarks-ilhas.steam';
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.userData.furnasSteam = true;
  const initialY = vents.map(vent => vent.y);
  mesh.userData.seatVents = offsets => {
    const position = geometry.attributes.position;
    for (let i = 0; i < position.count; i++) {
      const vent = Math.floor(i / 6) % vents.length;
      position.array[3 * i + 1] = initialY[vent] + offsets[vent];
    }
    position.needsUpdate = true;
    vents.forEach((vent, i) => { vent.y = initialY[i] + offsets[i]; });
  };
  let lastClimateTick, previousLayers;
  mesh.onBeforeRender = (_renderer, _scene, camera) => {
    const world = mesh.matrixWorld.elements, eye = camera.matrixWorld.elements;
    let distance = Infinity;
    for (const { x, y, z } of vents) {
      distance = Math.min(distance, Math.hypot(
        world[0] * x + world[4] * y + world[8] * z + world[12] - eye[12],
        world[1] * x + world[5] * y + world[9] * z + world[13] - eye[13],
        world[2] * x + world[6] * y + world[10] * z + world[14] - eye[14]));
    }
    const lod = furnasSteamLOD(distance, settings?.quality);
    const layers = trace ? Math.min(4, lod.layers) : lod.layers;
    if (layers !== previousLayers) {
      previousLayers = layers;
      geometry.setDrawRange(0, layers * vents.length * 6);
      uniforms.uSteamLayers.value = layers;
    }
    uniforms.uSteamFade.value = trace ? 0.28 * clamp((230 - distance) / 140) : lod.fade;
    const climateTick = Math.floor(uniforms.uTime.value * 2);
    if (climateTick !== lastClimateTick) {
      lastClimateTick = climateTick;
      uniforms.uSteamStrength.value = furnasSteamStrength(settings?.date, {
        wetness: shared?.uWetness?.value, fog: uniforms.uFogDensity.value,
      });
    }
  };
  return mesh;
}
