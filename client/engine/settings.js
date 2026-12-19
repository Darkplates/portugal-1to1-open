import { budgetTiers } from './quality-budgets.js';
import { LOOKS } from '../render/looks.js';

export const SETTINGS_KEY = 'portugal.settings.v2';
export const QUALITY = Object.freeze({ low: 0.65, medium: 0.85, high: 1, ultra: 1 });
// Tile cache budget (estimated GPU bytes). A Lisbon view needs ~250 MB of L0 and ~250 MB of L1.
export const TILE_BUDGET_MB = budgetTiers({ low: 512, medium: 896, high: 1536 });
export const MIN_SCALE = 0.5;
export const MAX_SCALE = 1.5;

const range = (value, min, max, fallback) => Number.isFinite(value)
  ? Math.max(min, Math.min(max, value)) : fallback;

export function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 100) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function normalize(value = {}) {
  const quality = typeof value.quality === 'string' && Object.hasOwn(QUALITY, value.quality) ? value.quality : null;
  return {
    quality,
    renderScale: range(value.renderScale, MIN_SCALE, MAX_SCALE, QUALITY[quality] ?? 1),
    fov: range(value.fov, 45, 100, 67),
    day: validDay(value.day) ? value.day : null,
    hour: range(value.hour, 0, 1439 / 60, null),
    timeScale: range(value.timeScale, 0, 600, 0),
    weather: typeof value.weather === 'string' && value.weather.length <= 64 ? value.weather : null,
    volume: range(value.volume, 0, 1, 0.7),
    muted: value.muted === true,
    // A pinned look preset name, or null for Auto (the per-quality default).
    look: typeof value.look === 'string' && Object.hasOwn(LOOKS, value.look) ? value.look : null,
  };
}

export function loadSettings(storage) {
  try { return normalize(JSON.parse(storage?.getItem(SETTINGS_KEY)) ?? {}); }
  catch { return normalize(); }
}

export function saveSettings(storage, values) {
  try {
    if (!storage) return false;
    storage.setItem(SETTINGS_KEY, JSON.stringify(normalize(values)));
    return true;
  } catch { return false; }
}

export function qualityForBenchmark(samples, maxTextureSize) {
  if (samples.length < 3 || samples.some(ms => !Number.isFinite(ms) || ms < 0)) return 'medium';
  const median = [...samples].sort((a, b) => a - b)[Math.floor(samples.length / 2)];
  if (maxTextureSize < 4096 || median > 11) return 'low';
  if (maxTextureSize < 8192 || median > 5.5) return 'medium';
  return median > 2.2 || maxTextureSize < 16384 ? 'high' : 'ultra';
}

export function benchmarkQuality(THREE, renderer, now = () => performance.now()) {
  const target = new THREE.WebGLRenderTarget(640, 360);
  const scene = new THREE.Scene(), camera = new THREE.Camera();
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: `
      varying vec2 vUV;
      void main() {
        vUV = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 vUV;
      void main() {
        vec3 p = vec3(vUV, 0.4);
        for (int i = 0; i < 32; i++) {
          p = 0.65 + 0.35 * sin(p.zxy * 5.3 + p.yzx * 2.9 + float(i) * 0.07);
        }
        gl_FragColor = vec4(p, 1.0);
      }
    `,
  });
  const quad = new THREE.Mesh(geometry, material);
  quad.frustumCulled = false;
  scene.add(quad);
  const previous = renderer.getRenderTarget();
  const gl = renderer.getContext();
  try {
    renderer.setRenderTarget(target);
    const samples = [];
    for (let frame = 0; frame < 4; frame++) {
      const start = now();
      renderer.render(scene, camera);
      gl.finish();
      const duration = now() - start;
      if (frame) samples.push(duration);
      if (frame && duration > 100) return 'low';
    }
    return qualityForBenchmark(samples, renderer.capabilities.maxTextureSize);
  } catch {
    return 'medium';
  } finally {
    renderer.setRenderTarget(previous);
    geometry.dispose();
    material.dispose();
    target.dispose();
  }
}

export function createClock(settings, instant) {
  settings.date = new Date(instant);
  return {
    set(utc) {
      instant = utc;
      settings.date = new Date(instant);
    },
    advance(dt) {
      if (dt === 0 || settings.timeScale === 0) return;
      this.set(instant + dt * settings.timeScale * 1_000);
    },
  };
}
