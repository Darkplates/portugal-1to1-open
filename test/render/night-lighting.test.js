import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { BLOOM_DOWN, DISPLAY, EXPOSURE } from '../../client/render/shaders.js';
import { createPavingLightSampler, cullStreetFixtures, patchStreetPools, pavingAreaLuminance, streetPavingLuminance,
  streetPoolAt } from '../../client/render/night-lighting.js';
import { buildAreas } from '../../client/ground/areas.js';
import { PAVING } from '../../client/ground/styles.js';
import { buildProps } from '../../client/props/build.js';
import { linearRGB } from '../../client/props/catalog.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { bindFloodlightOrigin, floodlightFalloff, makeMaterials } from '../../client/landmarks/materials.js';
import { createLandmark } from '../../client/landmarks/models.js';
import { createLandmark as createLisboaLandmark } from '../../client/landmarks/lisboa/index.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';

const night = { value: 0 };
const mockShader = () => ({ uniforms: {}, vertexShader: '#include <begin_vertex>\n#include <project_vertex>',
  fragmentShader: '#include <emissivemap_fragment>' });

test('soft street pools are off at noon and preserve the road colour at night', () => {
  assert.equal(streetPoolAt(0, 0), 0);
  assert.equal(streetPoolAt(0, 1), 1);
  assert.equal(streetPoolAt(5 ** 2, 1), 0.5);
  assert.ok(streetPoolAt(8 ** 2, 1) > streetPoolAt(10 ** 2, 1));
  assert.equal(streetPoolAt(12 ** 2, 1), 0);
  const material = { onBeforeCompile: shader => { shader.baseHookRan = true; }, customProgramCacheKey: () => 'road' };
  patchStreetPools(material, night);
  patchStreetPools(material, night);
  const shader = mockShader();
  material.onBeforeCompile(shader);
  assert.equal(shader.uniforms.uStreetPoolNight, night);
  assert.equal(shader.baseHookRan, true);
  assert.match(shader.fragmentShader, /vec3 pavingLight = [^;]*diffuseColor/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \+= pavingLight \* power/);
  assert.equal(material.customProgramCacheKey(), 'road:street-pools-v2');
  assert.deepEqual(material.defaultAttributeValues.aStreetPools, Array(4).fill(-32768));
});

test('only the three paved ground materials use the W317 shader and cache key', () => {
  for (const [name, flagged, irradiance] of [
    ['gnd.asphalt', false, true], ['gnd.calcada', false, true], ['gnd.sett', false, true],
    ['gnd.calcada', true, false], ['gnd.sand', false, false],
  ]) {
    const material = { name, isMeshStandardMaterial: true, userData: { streetSurface: flagged },
      defaultAttributeValues: { aGroundStyle: [-1] }, onBeforeCompile() {}, customProgramCacheKey: () => name };
    patchStreetPools(material, night);
    patchStreetPools(material, night);
    const shader = mockShader();
    material.onBeforeCompile(shader);
    const suffix = flagged ? 'street-pools-v2-after-emissive' : `street-pools-v2${irradiance ? ':w317' : ''}`;
    assert.equal(material.customProgramCacheKey(), `${name}:${suffix}`);
    assert.deepEqual(material.defaultAttributeValues.aGroundStyle, [-1]);
    assert.deepEqual(material.defaultAttributeValues.aPavingPool, [0]);
    assert.deepEqual(material.defaultAttributeValues.aStreetProfiles, irradiance ? [0, 0] : undefined);
    assert.deepEqual(material.defaultAttributeValues.aStreetIrradiance, irradiance ? [0, 0, 0] : undefined);
    assert.match(shader.vertexShader, /vPavingPool = aPavingPool/);
    assert.equal(shader.uniforms.uStreetPoolNight, night);
    assert.equal(shader.fragmentShader.includes('totalEmissiveRadiance += diffuseColor.rgb * streetIrradiance'), irradiance);
    assert.equal(shader.fragmentShader.includes('totalEmissiveRadiance += pavingLight * power'), !irradiance);
  }
});

test('street centreline retains ambient fill at a gap with at least 5:1 peak luminance', () => {
  const fill = 0.011;
  const asphalt = [0.0976, 0.0908, 0.0976];
  const luminance = (along, across) => streetPavingLuminance(asphalt, fill, along ** 2 + across ** 2, 1);
  const peak = luminance(0, 2.55), gap = luminance(15, 2.55);
  assert.ok(Math.abs((peak - fill) - 0.0563332913) < 1e-9);
  assert.ok(gap > 0 && peak / gap >= 5, `${peak} / ${gap}`);
  assert.ok(luminance(0, 4.38) / luminance(15, 4.38) >= 4);
});

test('plaza sampler projects the model beam and declines other elevations', () => {
  const matrices = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 20, 12, -30, 1);
  const sample = createPavingLightSampler([{ model: 'lamp-modern', matrices }]);
  assert.deepEqual(sample([20, 12, -34, 20, 12, -39, 20, 20, -34, 20, 12, -48]),
    Uint8Array.of(255, 128, 0, 0));
  assert.equal(sample([0, 0, 0]), undefined);
});

test('plaza lighting keeps the same noon and asphalt response and preserves limestone pool centres', () => {
  const limestone = linearRGB(0xdad7ca);
  const asphalt = linearRGB(0x585558);
  const fill = 0.011;
  for (const albedo of [limestone, asphalt]) assert.equal(pavingAreaLuminance(albedo, fill, 1, 0), fill);
  for (const distanceSquared of [0, 2.55 ** 2, 25, 144]) {
    assert.equal(pavingAreaLuminance(asphalt, fill, streetPoolAt(distanceSquared, 1), 1),
      streetPavingLuminance(asphalt, fill, distanceSquared, 1));
  }
  const peak = pavingAreaLuminance(limestone, fill, 1, 1);
  const shoulder = pavingAreaLuminance(limestone, fill, 0.5, 1);
  assert.ok(peak - fill > 2 * (streetPavingLuminance(asphalt, fill, 2.55 ** 2, 1) - fill));
  assert.ok(shoulder - fill < (peak - fill) * 0.5);
  for (const weight of [0.01, 0.1, 0.5, 1]) {
    let previous = 0;
    for (let scale = 0; scale <= 1; scale += 0.025) {
      const current = pavingAreaLuminance(limestone.map(channel => channel * scale), fill, weight, 1);
      assert.ok(current > previous, `Paving brightness at albedo scale ${scale} and pool weight ${weight}`);
      previous = current;
    }
  }
});

// Use the same normalized byte and barycentric interpolation as the draw.
function rossioWeight(mesh, weights, x, y) {
  const { positions, indices, attrs } = mesh;
  let height = -Infinity, weight;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    if (attrs.aGroundStyle.array[a] !== PAVING.ROSSIO) continue;
    const ax = positions[3 * a], ay = -positions[3 * a + 2];
    const ux = positions[3 * b] - ax, uy = -positions[3 * b + 2] - ay;
    const vx = positions[3 * c] - ax, vy = -positions[3 * c + 2] - ay;
    const det = ux * vy - uy * vx;
    if (Math.abs(det) < 1e-8) continue;
    const wb = ((x - ax) * vy - (y - ay) * vx) / det;
    const wc = (ux * (y - ay) - uy * (x - ax)) / det;
    const wa = 1 - wb - wc;
    if (Math.min(wa, wb, wc) < -1e-7) continue;
    const h = wa * positions[3 * a + 1] + wb * positions[3 * b + 1] + wc * positions[3 * c + 1];
    if (h <= height) continue;
    height = h;
    weight = (wa * weights[a] + wb * weights[b] + wc * weights[c]) / 255;
  }
  return weight;
}

const rossioTile = new URL('../../data/tiles-v8/0/0/-171/-206.bin.gz', import.meta.url);
test('Rossio v8 calçada between its near lamps stays below 18% of the lit paving', {
  skip: !existsSync(rossioTile) && 'National tiles-v8 bake is absent',
}, t => {
  const tile = decodeTile(gunzipSync(readFileSync(rossioTile)));
  const [e, n] = project(0, -9.1394, 38.7139);
  const { lamps, nearest } = planStreetLamps(tile);
  const [lamp] = nearest(e - tile.originX, n - tile.originY, 9.84, 6);
  assert.ok(lamp);
  const mesh = buildAreas(tile).find(mesh => mesh.key === 'gnd.calcada');
  assert.ok(mesh);
  assert.equal(mesh.attrs.aStreetPools, undefined);
  const sample = createPavingLightSampler(buildProps(tile, { detail: 1, quality: 'high' }).instances);
  const weights = sample(mesh.positions);
  const others = lamps.filter(other => other !== lamp &&
    rossioWeight(mesh, weights, other.poolX, other.poolY) > 0.75);
  const [adjacent] = others.sort((a, b) => Math.hypot(a.poolX - lamp.poolX, a.poolY - lamp.poolY) -
    Math.hypot(b.poolX - lamp.poolX, b.poolY - lamp.poolY));
  assert.ok(adjacent);
  const under = rossioWeight(mesh, weights, lamp.poolX, lamp.poolY);
  const between = rossioWeight(mesh, weights, (lamp.poolX + adjacent.poolX) / 2, (lamp.poolY + adjacent.poolY) / 2);
  const foreground = rossioWeight(mesh, weights, e - tile.originX, n - tile.originY + 3);
  assert.ok(under > 0.75 && between > 0 && between < 0.2 && foreground > 0.5);
  const fill = 0.011;
  for (const [stone, albedo] of [['limestone', linearRGB(0xdad7ca)], ['basalt', [0.092, 0.085, 0.079]]]) {
    const before = weight => fill + (streetPavingLuminance(albedo, 0, 0, 1) * weight);
    const after = weight => pavingAreaLuminance(albedo, fill, weight, 1);
    if (stone === 'limestone') {
      assert.ok(after(between) / after(under) < 0.18);
      assert.ok(after(foreground) < before(foreground) * 0.34);
    } else {
      assert.deepEqual([under, between, foreground].map(after), [under, between, foreground].map(before));
    }
    t.diagnostic(`${stone}, scene-linear Y under/between/3 m ahead: ${[under, between, foreground]
      .map(weight => `${before(weight).toFixed(4)} → ${after(weight).toFixed(4)}`).join(', ')}`);
  }
});

test('night exposure rolls off highlights and prefilters bloom without changing daylight', () => {
  assert.match(EXPOSURE, /mix\(2\.4, 1\.25, uNight\)/);
  assert.match(BLOOM_DOWN, /smoothstep\(0\.28, 0\.76, dot\(color, luma\)\)/);
  assert.match(DISPLAY, /uBloom \* \(1\.0 - uNight\)/);
});

test('fixture bounds use camera height and local frame for quality culling', () => {
  const eye = { y: 0 };
  const local = { copy(other) { this.y = other.y; return this; } };
  const camera = { getWorldPosition(out) { out.y = 361; } };
  const meshes = [['prop.lamp-modern', 330], ['prop.lamp-wall', 230]].map(([meshKey, distance]) => ({
    userData: { meshKey },
    boundingBox: { distanceToPoint(point) { return distance + point.y; } },
  }));
  const group = { worldToLocal(point) { point.y -= 360; } };
  const tiles = new Map([['tile', { group, fixtures: meshes }]]);
  cullStreetFixtures(tiles, camera, 'high', eye, local);
  assert.deepEqual(meshes.map(mesh => mesh.visible), [true, false]);
  cullStreetFixtures(tiles, camera, 'ultra', eye, local);
  assert.deepEqual(meshes.map(mesh => mesh.visible), [true, true]);
});

test('floodlight has height falloff, textured albedo and a datum bound to the landmark root', () => {
  assert.deepEqual([0, 13, 26, 39].map(h => floodlightFalloff(h)), [1, 0.5, 0.2, 0.1]);
  const material = makeMaterials(THREE, ['lioz'], night).lioz;
  const shader = mockShader();
  material.onBeforeCompile(shader);
  const root = { matrixWorld: { elements: new Float32Array(16) } };
  root.matrixWorld.elements[13] = 123;
  const mesh = { material };
  bindFloodlightOrigin(mesh, root);
  mesh.onBeforeRender();
  assert.equal(shader.uniforms.uLandmarkBase.value, 123);
  assert.equal(shader.uniforms.uLandmarkNight, night);
  assert.match(shader.vertexShader, /instanceMatrix \* landmarkPosition/);
  assert.match(shader.fragmentShader, /diffuseColor\.rgb.*vec3\(1\.0, 0\.51, 0\.22\)/);
});

for (const id of ['torre-de-belem', 'mosteiro-dos-jeronimos', 'torre-dos-clerigos', 'se-de-lisboa', 'castelo-de-sao-jorge']) {
  test(`${id} inherits the shared grazing light on its stone meshes`, () => {
    const create = id === 'castelo-de-sao-jorge' ? createLisboaLandmark : createLandmark;
    const root = create(id, { THREE, uniforms: { uNight: night }, settings: { quality: 'high' } });
    const tested = new Set();
    root.traverse(mesh => {
      if (!mesh.isMesh || tested.has(mesh.material)) return;
      tested.add(mesh.material);
      const shader = mockShader();
      mesh.material.onBeforeCompile(shader);
      assert.equal(shader.uniforms.uLandmarkNight, night);
      assert.ok(shader.uniforms.uLandmarkReach.value > 0);
      assert.match(shader.fragmentShader, /grazing/);
      assert.equal(typeof mesh.onBeforeRender, 'function');
    });
    assert.ok(tested.size > 1);
  });
}
