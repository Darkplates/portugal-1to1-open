import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createSky } from '../../client/engine/sky.js';

// Minimal THREE stub: enough for createSky/update/setLook without WebGL.
class Color {
  constructor(hex = 0) { this.set(hex); }
  set(hex) { this.r = (hex >> 16 & 255) / 255; this.g = (hex >> 8 & 255) / 255; this.b = (hex & 255) / 255; return this; }
  copy(c) { this.r = c.r; this.g = c.g; this.b = c.b; return this; }
  lerp(c, t) { this.r += (c.r - this.r) * t; this.g += (c.g - this.g) * t; this.b += (c.b - this.b) * t; return this; }
  multiply(c) { this.r *= c.r; this.g *= c.g; this.b *= c.b; return this; }
}
class Vector3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v) { return this.set(v.x, v.y, v.z); }
  dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; }
  length() { return Math.hypot(this.x, this.y, this.z); }
  normalize() { const l = this.length() || 1; return this.set(this.x / l, this.y / l, this.z / l); }
  crossVectors(a, b) { return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); }
  addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
}
class Object3D {
  constructor() { this.position = new Vector3(); this.children = []; this.userData = {}; }
  add(...items) { this.children.push(...items); }
  remove(...items) { this.children = this.children.filter(c => !items.includes(c)); }
}
const disposable = () => ({ dispose() { this.disposed = true; } });
const targets = [];
const THREE = {
  Color, Vector3, Object3D, Scene: class extends Object3D { constructor() { super(); this.environment = null; this.environmentIntensity = 1; } },
  Mesh: class extends Object3D { constructor(geometry, material) { super(); this.geometry = geometry; this.material = material; } },
  SphereGeometry: class { dispose() {} },
  ShaderMaterial: class { constructor(o) { Object.assign(this, o); } dispose() { this.disposed = true; } },
  FogExp2: class { constructor(color, density) { this.color = new Color().copy(color); this.density = density; } },
  HemisphereLight: class extends Object3D { constructor(a, b, intensity) { super(); this.intensity = intensity; } },
  DirectionalLight: class extends Object3D {
    constructor(c, intensity) {
      super(); this.color = new Color(c); this.intensity = intensity; this.target = new Object3D();
      this.shadow = { mapSize: new Vector3(), camera: { updateProjectionMatrix() {} }, dispose() {} };
    }
  },
  BackSide: 1,
  PMREMGenerator: class {
    fromScene() { const target = { texture: { id: targets.length }, ...disposable() }; targets.push(target); return target; }
    dispose() { this.disposed = true; }
  },
};
const makeUniforms = () => Object.fromEntries(Object.entries({
  uNight: 0, uSunDir: new Vector3(0, 1, 0), uSunColor: new Color(0xffffff), uSunIntensity: 2, uFogColor: new Color(0xb9cbd3),
  uFogDensity: 0.000054, uWetness: 0, uCloudCover: 0, uSeason: 0,
}).map(([k, value]) => [k, { value }]));
const UTC = Date.UTC(2026, 5, 21, 15, 0, 0);
const camera = { position: new Vector3(0, 2, 0) };
const player = { zone: 0, h: 0 };

function run(setup, steps = 1) {
  const scene = new THREE.Scene(), uniforms = makeUniforms();
  const sky = createSky(THREE, scene, uniforms);
  setup?.(sky, scene, uniforms);
  for (let i = 0; i < steps; i++) sky.update(camera, player, 38.71, -9.14, UTC + i * 1_000, true);
  const [, fill] = scene.children;
  return { scene, uniforms, sky, fill };
}

test('neutral look leaves fill, fog density and fog colour identical to the unset path', () => {
  const a = run(), b = run(sky => sky.setLook('current'));
  assert.equal(b.fill.intensity, a.fill.intensity);
  assert.equal(b.scene.fog.density, a.scene.fog.density);
  assert.deepEqual({ ...b.scene.fog.color }, { ...a.scene.fog.color });
  assert.equal(b.uniforms.uFogDensity.value, a.uniforms.uFogDensity.value);
  assert.equal(b.scene.environment, null);
});

test('fillScale, fogScale and fogSunTint act on the fill, fog and shared uFogColor', () => {
  const base = run();
  const look = run(sky => sky.setLook({ fillScale: 0.5, fogScale: 2, fogSunTint: 0.5 }));
  assert.equal(look.fill.intensity, base.fill.intensity * 0.5);
  assert.equal(look.scene.fog.density, base.scene.fog.density * 2);
  assert.equal(look.uniforms.uFogDensity.value, look.scene.fog.density);
  assert.notDeepEqual({ ...look.scene.fog.color }, { ...base.scene.fog.color });
  assert.deepEqual({ ...look.uniforms.uFogColor.value }, { ...look.scene.fog.color });
});

test('ibl needs a renderer, then builds, rebuilds on change at most once a second, and releases', t => {
  targets.length = 0;
  const { scene, sky, uniforms } = run((s) => s.setLook({ ibl: 1.2 }));
  assert.equal(scene.environment, null, 'no renderer: no environment');
  sky.setLook({ ibl: 1.2 }, {});
  assert.equal(scene.environment, targets[0].texture);
  assert.equal(scene.environmentIntensity, 1.2);
  let wall = 0;
  t.mock.method(performance, 'now', () => wall);
  sky.update(camera, player, 38.71, -9.14, UTC, true);
  assert.equal(targets.length, 1, 'unchanged sky does not rebuild');
  uniforms.uCloudCover.value = 0.6;
  wall += 500;
  sky.update(camera, player, 38.71, -9.14, UTC, true);
  assert.equal(targets.length, 1, 'throttled to one rebuild per second');
  wall += 1_000;
  sky.update(camera, player, 38.71, -9.14, UTC, true);
  assert.equal(targets.length, 2);
  assert.equal(targets[0].disposed, true);
  assert.equal(scene.environment, targets[1].texture);
  sky.setLook('current');
  assert.equal(scene.environment, null);
  assert.equal(scene.environmentIntensity, 1);
  assert.equal(targets[1].disposed, true);
});

test('main.js forwards looks to render and sky, and the dome shader stays untouched', () => {
  const main = readFileSync(new URL('../../client/main.js', import.meta.url), 'utf8');
  assert.match(main, /setLook: applyLook/);
  assert.match(main, /applyLook\(lookParam\)/);
  assert.match(main, /services\.render\?\.setLook\(look\)/);
  assert.match(main, /sky\?\.setLook\(look, renderer\)/);
  const sky = readFileSync(new URL('../../client/engine/sky.js', import.meta.url), 'utf8');
  assert.match(sky, /vec3 sky = mix\(uHorizon, uZenith, pow\(altitude, 0\.5\)\);\r?\n\s+float aureole/);
});
