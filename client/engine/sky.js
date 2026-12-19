import { project } from '../../shared/geo.js';
import { solarPosition } from './solar.js';
import { applyWorldLook, tintFogColor, worldLookNeutral } from './sky-look.js';

const smooth = (lo, hi, value) => {
  const t = Math.max(0, Math.min(1, (value - lo) / (hi - lo)));
  return t * t * (3 - 2 * t);
};

export function createSky(THREE, scene, uniforms) {
  const horizon = uniforms.uFogColor.value;
  const zenith = { value: new THREE.Color() };
  const sunColor = uniforms.uSunColor;
  const sunGlow = { value: 0 };
  const palette = Object.fromEntries(Object.entries({
    nightHorizon: 0x141e35, twilightHorizon: 0xcf9180, dayHorizon: 0xb9cbd3,
    nightZenith: 0x030916, twilightZenith: 0x4d637f, dayZenith: 0x4b84b5,
    warmSun: 0xffaa74, daySun: 0xfff1d8,
  }).map(([name, value]) => [name, new THREE.Color(value)]));
  const domeVertex = `
      varying vec3 vDirection;
      void main() {
        vDirection = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `;
  const domeFragment = `
      uniform vec3 uHorizon, uZenith, uSunDir, uSunColor;
      uniform float uGlow;
      varying vec3 vDirection;
      void main() {
        vec3 ray = normalize(vDirection);
        float altitude = clamp(ray.y, 0.0, 1.0);
        float alignment = max(dot(ray, uSunDir), 0.0);
        vec3 sky = mix(uHorizon, uZenith, pow(altitude, 0.5));
        float aureole = pow(alignment, 60.0) * 0.26;
        float disk = smoothstep(0.999982, 0.999989, alignment);
        gl_FragColor = vec4(sky + uSunColor * (aureole + disk * 2.0) * uGlow, 1.0);
        #include <colorspace_fragment>
      }
    `;
  const domeGeometry = new THREE.SphereGeometry(105_000, 32, 16);
  const dome = new THREE.Mesh(domeGeometry, new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uHorizon: uniforms.uFogColor, uZenith: zenith, uSunDir: uniforms.uSunDir, uSunColor: sunColor, uGlow: sunGlow },
    vertexShader: domeVertex,
    fragmentShader: domeFragment,
  }));
  dome.frustumCulled = false;
  dome.userData.meshKey = 'sky.fallback';
  dome.renderOrder = -1_000;
  const fill = new THREE.HemisphereLight(0xe4eeff, 0x9b8064, 1.3);
  const sun = new THREE.DirectionalLight(0xffefd7, 2.2);
  sun.castShadow = true;
  const extent = 115;
  const shadowResolution = 2_048;
  sun.shadow.mapSize.set(shadowResolution, shadowResolution);
  Object.assign(sun.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent, near: 30, far: 520 });
  sun.shadow.camera.updateProjectionMatrix();
  sun.shadow.normalBias = 0.14;
  sun.shadow.bias = -0.00015;
  scene.fog = new THREE.FogExp2(horizon, 0.000055);
  scene.add(dome, fill, sun, sun.target);
  const right = new THREE.Vector3(), up = new THREE.Vector3(), worldUp = new THREE.Vector3(0, 1, 0);
  const anchor = new THREE.Vector3();
  let lastLat = Infinity, lastLon = Infinity, lastUtc = Infinity, lastZone;
  let elevation = 0;

  // World-lighting look (see client/render/looks.js). Neutral values are exact no-ops.
  const look = worldLookNeutral();
  const baseHorizon = new THREE.Color().copy(horizon);
  let fillBase = fill.intensity;
  let sunStrength = 0;
  let renderer = null;

  // Image-based lighting: the same dome, rendered through PMREM. Built lazily, only while look.ibl > 0.
  const ENV_INTERVAL_MS = 1_000, ENV_SUN_COS = Math.cos(2 * Math.PI / 180);
  const ENV_COLOR_DELTA = 0.02, ENV_CLOUD_DELTA = 0.05;
  const env = {
    pmrem: null, target: null, scene: null, mesh: null, material: null, lastBuild: -Infinity,
    sunDir: new THREE.Vector3(), horizon: new THREE.Color(), zenith: new THREE.Color(), cloud: 0, wet: 0,
    ground: { value: new THREE.Color() }, builds: 0,
  };
  const now = () => (typeof performance === 'undefined' ? Date.now() : performance.now());
  const colorDelta = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);

  function releaseEnvironment() {
    if (env.target) {
      if (scene.environment === env.target.texture) {
        scene.environment = null;
        scene.environmentIntensity = 1;
      }
      env.target.dispose();
      env.target = null;
    }
    env.pmrem?.dispose();
    env.pmrem = null;
    env.lastBuild = -Infinity;
    if (env.scene) {
      env.material.dispose();
      env.scene = env.mesh = env.material = null;
    }
  }

  function buildEnvironment() {
    if (!env.scene) {
      // Same shader as the dome, but with a darker, warmer lower hemisphere (ground bounce) and only a hint of
      // the sun aureole, so the DirectionalLight stays the sole source of the sun's specular highlight.
      env.material = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          uHorizon: uniforms.uFogColor, uZenith: zenith, uSunDir: uniforms.uSunDir, uSunColor: sunColor,
          uGlow: { value: 0.25 }, uGround: env.ground,
        },
        vertexShader: domeVertex,
        fragmentShader: domeFragment
          .replace('uniform float uGlow;', 'uniform float uGlow;\n      uniform vec3 uGround;')
          .replace('float aureole', 'sky = mix(sky, uGround, smoothstep(0.0, -0.25, ray.y));\n        float aureole'),
      });
      env.mesh = new THREE.Mesh(domeGeometry, env.material);
      env.mesh.frustumCulled = false;
      env.scene = new THREE.Scene();
      env.scene.add(env.mesh);
    }
    env.ground.value.copy(horizon).multiply(new THREE.Color(0.75, 0.62, 0.48));
    env.pmrem ??= new THREE.PMREMGenerator(renderer);
    // Default 256 px cube (packed CubeUV ~786k texels, half float). The dome radius is 105 km.
    const target = env.pmrem.fromScene(env.scene, 0, 1, 300_000);
    const previous = env.target;
    env.target = target;
    scene.environment = target.texture;
    scene.environmentIntensity = look.ibl;
    previous?.dispose();
    env.sunDir.copy(uniforms.uSunDir.value);
    env.horizon.copy(horizon);
    env.zenith.copy(zenith.value);
    env.cloud = uniforms.uCloudCover?.value ?? 0;
    env.wet = uniforms.uWetness?.value ?? 0;
    env.lastBuild = now();
    env.builds++;
  }

  // Rebuild when the sun moved > 2 degrees, the sky colours or cloud cover/wetness changed, at most once a second.
  function updateEnvironment() {
    if (look.ibl <= 0 || !renderer) return;
    scene.environmentIntensity = look.ibl;
    if (env.target && scene.environment !== env.target.texture) scene.environment = env.target.texture;
    if (env.target) {
      if (now() - env.lastBuild < ENV_INTERVAL_MS) return;
      const stale = env.sunDir.dot(uniforms.uSunDir.value) < ENV_SUN_COS
        || colorDelta(env.horizon, horizon) > ENV_COLOR_DELTA || colorDelta(env.zenith, zenith.value) > ENV_COLOR_DELTA
        || Math.abs(env.cloud - (uniforms.uCloudCover?.value ?? 0)) > ENV_CLOUD_DELTA
        || Math.abs(env.wet - (uniforms.uWetness?.value ?? 0)) > ENV_CLOUD_DELTA;
      if (!stale) return;
    }
    buildEnvironment();
  }

  // Accepts a preset name or look object (resolved and clamped here). `rendererForIbl` is only needed for ibl > 0.
  function setLook(nameOrObject, rendererForIbl) {
    applyWorldLook(look, nameOrObject);
    if (rendererForIbl) renderer = rendererForIbl;
    fill.intensity = fillBase * look.fillScale;
    if (look.ibl <= 0) releaseEnvironment();
    else updateEnvironment();
  }

  function update(camera, player, lat, lon, utc, shadows) {
    if (player.zone !== lastZone || Math.floor(utc / 1_000) !== Math.floor(lastUtc / 1_000) ||
        Math.abs(lat - lastLat) + Math.abs(lon - lastLon) > 0.002) {
      const solar = solarPosition(lat, lon, utc);
      elevation = solar.elevation;
      const [x, y] = project(player.zone, lon, lat);
      const [nx, ny] = project(player.zone, lon, lat + 0.001);
      const gridNorth = Math.atan2(nx - x, ny - y);
      const azimuth = solar.azimuth * Math.PI / 180 + gridNorth;
      const sin = Math.sin(elevation * Math.PI / 180), cos = Math.cos(elevation * Math.PI / 180);
      uniforms.uSunDir.value.set(Math.sin(azimuth) * cos, sin, -Math.cos(azimuth) * cos);
      const twilight = smooth(-13, 0, elevation);
      const daylight = smooth(-2, 20, elevation);
      uniforms.uNight.value = 1 - smooth(-7, 4, elevation);
      baseHorizon.copy(palette.nightHorizon).lerp(palette.twilightHorizon, twilight).lerp(palette.dayHorizon, daylight);
      zenith.value.copy(palette.nightZenith).lerp(palette.twilightZenith, twilight).lerp(palette.dayZenith, daylight);
      sunColor.value.copy(palette.warmSun).lerp(palette.daySun, daylight);
      sunGlow.value = smooth(-8, 2, elevation);
      sun.color.copy(sunColor.value);
      sunStrength = smooth(-0.75, 12, elevation);
      sun.intensity = sunStrength * 2;
      uniforms.uSunIntensity.value = sun.intensity;
      const year = new Date(utc).getUTCFullYear();
      const jan = Date.UTC(year, 0, 1);
      uniforms.uSeason.value = (utc - jan) / (Date.UTC(year + 1, 0, 1) - jan);
      fillBase = 0.19 + 1.12 * smooth(-11, 12, elevation);
      lastLat = lat;
      lastLon = lon;
      lastUtc = utc;
      lastZone = player.zone;
    }
    const direction = uniforms.uSunDir.value;
    // horizon is also uniforms.uFogColor, so the dome, scene.fog and custom shaders all see the same tinted colour.
    horizon.copy(baseHorizon);
    tintFogColor(horizon, sunColor.value, look.fogSunTint * sunStrength);
    fill.intensity = fillBase * look.fillScale;
    dome.position.copy(camera.position);
    uniforms.uFogDensity.value = 0.000054 / (1 + Math.max(0, camera.position.y) / 5_000) * look.fogScale;
    scene.fog.color.copy(horizon);
    scene.fog.density = uniforms.uFogDensity.value;
    sun.castShadow = shadows && elevation > 2 && player.h < 1_200;
    anchor.copy(camera.position);
    // Snap the anchor in the shadow camera's plane so motion does not swim
    // across the shadow-map texel grid.
    right.crossVectors(worldUp, direction).normalize();
    up.crossVectors(direction, right).normalize();
    const texel = (2 * extent) / shadowResolution;
    for (const axis of [right, up]) {
      const offset = anchor.dot(axis);
      anchor.addScaledVector(axis, Math.round(offset / texel) * texel - offset);
    }
    sun.target.position.copy(anchor);
    sun.position.copy(anchor).addScaledVector(direction, 230);
    updateEnvironment();
  }
  return {
    update,
    setLook,
    getLook: () => ({ ...look }),
    getEnvironmentStats: () => ({ active: Boolean(env.target), builds: env.builds }),
    dispose() {
      releaseEnvironment();
      scene.remove(dome, fill, sun, sun.target);
      dome.geometry.dispose();
      dome.material.dispose();
      sun.shadow.dispose();
    },
  };
}
