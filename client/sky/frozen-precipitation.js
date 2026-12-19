import { RAIN_FRAGMENT, RAIN_VERTEX } from './display.js';

export const FROZEN_VOLUME = Object.freeze({ width: 34, height: 22, snowSpeed: 1.15, sleetSpeed: 3.6, windDrift: 0.19 });

const VERTEX = /* glsl */ `
uniform vec2 skyFrozenPhase, skyFrozenClock, skyFrozenWind;
uniform vec3 skyFrozenAnchor;
varying float vFrozen;
`;

const FROZEN_POINTS = /* glsl */ `
  vFrozen = 0.0;
  // Reuse the rain point budget. The phase draw is independent of aDrop,
  // which still culls points by precipitation intensity.
  float phase = fract(position.x * 13.71);
  if (phase < skyFrozenPhase.x + skyFrozenPhase.y) {
    bool sleet = phase < skyFrozenPhase.x;
    float fall = sleet ? skyFrozenClock.y : skyFrozenClock.x;
    float sway = (sleet ? 0.15 : 0.77) * sin(fall * 0.285599 + position.z * 24.0);
    vec3 local;
    local.xz = mod(position.xz * 34.0 + skyFrozenWind + vec2(sway, -0.65 * sway) -
      skyFrozenAnchor.xz + 17.0, 34.0) - 17.0;
    local.y = mod(position.y * 22.0 - fall - skyFrozenAnchor.y + 11.0, 22.0) - 11.0;
    vec4 view = viewMatrix * vec4(cameraPosition + local, 1.0);
    float distance = max(1.0, -view.z);
    float focalPixels = 0.5 * skyRainViewportHeight * projectionMatrix[1][1];
    float diameter = (sleet ? 0.044 : 0.066) * mix(0.55, 1.45, fract(position.y * 8.73));
    gl_PointSize = clamp(focalPixels * diameter / distance, 1.1, sleet ? 6.0 : 10.0);
    vFrozen = sleet ? 1.0 : 2.0;
    vDrop = smoothstep(0.85, 2.5, distance) * (1.0 - smoothstep(13.0, 26.0, distance)) *
      smoothstep(0.0, 0.85, cameraPosition.y + local.y - skyRainFloor) * mix(0.46, 0.84, skyRain);
    vTilt = clamp((mat3(viewMatrix) * vec3(skyWindVelocity.x * 0.19, -3.6, skyWindVelocity.y * 0.19)).x,
      -3.0, 3.0) / 4.0;
    vStreak = vec3(0.0);
    gl_Position = projectionMatrix * view;
    if (view.z >= 0.0 || aDrop > skyRain) gl_Position = vec4(3.0, 3.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>
    return;
  }
`;

const FROZEN_FRAGMENT = /* glsl */ `
  if (vFrozen > 0.5) {
    vec2 p = uv;
    if (vFrozen < 1.5) p = vec2((uv.x - uv.y * vTilt) * 1.42, uv.y * 0.89);
    float core = 1.0 - smoothstep(0.10, 0.49, length(p));
    float opacity = core * vDrop * (vFrozen < 1.5 ? 0.62 : 0.88);
    if (opacity <= 0.002) discard;
    #include <logdepthbuf_fragment>
    vec3 light = mix(vec3(0.40, 0.44, 0.49), vec3(0.026, 0.032, 0.042), skyNight) +
      clamp(skyCloudAmbient, 0.0, 1.0) * 0.43;
    gl_FragColor = vec4(light, opacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
`;

export const FROZEN_VERTEX = VERTEX + RAIN_VERTEX.replace('void main() {', 'void main() {\n' + FROZEN_POINTS);
export const FROZEN_FRAGMENT_SHADER = 'varying float vFrozen;\n' +
  RAIN_FRAGMENT.replace('vec2 uv = gl_PointCoord-0.5;', 'vec2 uv = gl_PointCoord-0.5;\n' + FROZEN_FRAGMENT);
