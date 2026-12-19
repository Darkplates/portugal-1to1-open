import assert from 'node:assert/strict';
import test from 'node:test';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import {
  FLOODLIGHT_FOOTING_ATTRIBUTE, floodlightWeights, makeMaterials,
} from '../../client/landmarks/materials.js';
import { centroMaterials } from '../../client/landmarks/centro/materials.js';
import { islandMaterials } from '../../client/landmarks/ilhas/materials.js';
import { regionalMaterials as lisboaMaterials } from '../../client/landmarks/lisboa/materials.js';
import { norteMaterials } from '../../client/landmarks/norte/materials.js';
import { regionalMaterials as sulMaterials } from '../../client/landmarks/sul/materials.js';
import { HEADLESS_THREE as THREE } from './headless-three.js';

const wallNormal = [0, 0, 1];
const weight = (station, height, normal = wallNormal, metresPerPixel = 0) => {
  const { fill, direct } = floodlightWeights(station, height, normal, 1, 13, metresPerPixel);
  return fill + direct;
};

function compile(material) {
  const shader = {
    uniforms: {},
    vertexShader: '#include <project_vertex>',
    fragmentShader: '#include <map_fragment>\n#include <emissivemap_fragment>\n#include <opaque_fragment>',
  };
  material.onBeforeCompile(shader);
  return shader;
}

test('regional finishes keep their albedo and use the shared pools and elevation datum', t => {
  const night = { value: 0 };
  const uniforms = { uNight: night, uWetness: { value: 0.6 } };
  const ctx = { THREE, uniforms };
  const palettes = [
    ['Centro', centroMaterials('santuario-da-nazare', ctx, 2, 'white').stone, 0xf0ebdc, 0.26],
    ['Sul', sulMaterials(ctx, ['redStone']).redStone, 0xab5640, 0.27],
    ['Ilhas', islandMaterials(ctx, ['basalt'], 2, 'church-machico').basalt, 0x686366, 0.13],
    ['Lisboa', lisboaMaterials(THREE, ['pink'], night).pink, 0xd6958c, 0.27],
    ['Norte', norteMaterials(THREE, ['blue'], uniforms, {}, 2).blue, 0x306594, 0.17],
  ];
  for (const [region, material, hex, strength] of palettes) {
    assert.equal(material.color.value, hex, region);
    const builder = new ModelBuilder(THREE, { wall: material }, region);
    builder.box('wall', 0, 0, 0, 24, 10, 1);
    const root = builder.finish();
    root.position.set(123, 80, -45);
    root.updateMatrixWorld(true);
    const mesh = root.children[0];
    const { uniforms: light, fragmentShader } = compile(mesh.material);
    mesh.onBeforeRender();
    assert.deepEqual(light.uLandmarkOrigin.value, { x: 123, y: -45 });
    assert.equal(light.uLandmarkBase.value, 80);
    assert.equal(light.uLandmarkNight, night);
    assert.equal(light.uLandmarkFlood.value, strength);
    assert.equal(light.uLandmarkMaxIncidence.value, 1);
    assert.match(fragmentShader, /totalEmissiveRadiance = vec3\(0\.0\);\s*if \(uLandmarkNight > 0\.0/);
    assert.match(fragmentShader, /diffuseColor\.rgb \* vec3/);
    const contribution = (station, height, normal, time) => {
      const { direct, fill } = floodlightWeights(station, height, normal, time, light.uLandmarkReach.value);
      return strength * (direct + fill);
    };
    const peak = contribution(0, 0, wallNormal, 1);
    assert.ok(peak > 0, region);
    assert.equal(contribution(0, 0, wallNormal, night.value), 0);
    assert.equal(contribution(12, 0, wallNormal, 1), peak);
    assert.ok(contribution(6, 0, wallNormal, 1) / peak < 0.17);
    assert.ok(contribution(0, 8, wallNormal, 1) / peak < 0.22);
    for (const sign of [-1, 1]) assert.ok(contribution(0, 0, [0, sign, 0], 1) / peak <= 0.12);
    t.diagnostic(`${region}: base/gap/8 m/horizontal weights × strength = ${[
      peak, contribution(6, 0, wallNormal, 1), contribution(0, 8, wallNormal, 1),
      contribution(0, 0, [0, 1, 0], 1),
    ].map(value => value.toFixed(4)).join('/')}`);
  }
});

test('terracotta, slate and thatch are capped at grazing incidence on pitched roofs', () => {
  const ctx = { THREE, uniforms: { uNight: { value: 1 } } };
  const tile = sulMaterials(ctx, ['tile', 'timber']);
  const slate = centroMaterials('aldeia-do-piodao', ctx, 2).roof;
  const { thatch, wood } = islandMaterials(ctx, ['thatch', 'wood'], 2, 'thatch');
  for (const material of [tile.tile, slate, thatch]) {
    assert.equal(compile(material).uniforms.uLandmarkMaxIncidence.value, 0.12);
  }
  for (const material of [tile.timber, wood]) {
    assert.equal(compile(material).uniforms.uLandmarkMaxIncidence.value, 1);
  }
  const normal = [0, 0.6, 0.8];
  const roof = floodlightWeights(0, 0, normal, 1, 13, 0, true);
  const wall = floodlightWeights(0, 0, wallNormal, 1);
  assert.ok((roof.direct + roof.fill) / (wall.direct + wall.fill) <= 0.12);
});

test('noon retains the material inputs and the floodlight contributes exactly zero', () => {
  const night = { value: 0 };
  const { lioz } = makeMaterials(THREE, ['lioz'], night);
  const shader = compile(lioz);
  assert.equal(shader.uniforms.uLandmarkNight, night);
  assert.equal(shader.uniforms.uLandmarkReach.value, 13);
  assert.equal(shader.uniforms.uLandmarkFlood.value, 0.29);
  assert.equal(lioz.color.value, 0xe7d3b6);
  assert.equal(lioz.roughness, 0.82);
  assert.equal(lioz.metalness, 0);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance = vec3\(0\.0\);\s*if \(uLandmarkNight > 0\.0/);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= clamp\(uLandmarkNight, 0\.0, 1\.0\);\s*#include <opaque_fragment>/);
  assert.equal(shader.vertexShader.match(/#include <project_vertex>/g).length, 1);
  assert.equal(shader.fragmentShader.match(/#include <map_fragment>/g).length, 1);
  for (const height of [0, 4, 10]) {
    for (const station of [-18, -12, -6, 0, 3, 6, 12]) {
      assert.deepEqual(floodlightWeights(station, height, wallNormal, night.value), { fill: 0, direct: 0 });
    }
  }
});

test('the 12 m wall pools overlap softly and dim below a third by 6–10 m', t => {
  const base = weight(0, 0);
  assert.equal(weight(12, 0), base);
  assert.equal(weight(-12, 0), base);
  assert.equal(weight(-3, 0), weight(3, 0));
  assert.ok(base > weight(3, 0) && weight(3, 0) > weight(6, 0) && weight(6, 0) > 0);
  assert.ok(Math.abs(weight(6, 0) / base - 0.16) < 1e-12);
  assert.ok(weight(0, 6) / base < 0.33);
  assert.ok(weight(0, 8) / base < 0.22);
  assert.ok(weight(0, 10) / base < 0.15);
  assert.ok(Math.abs(weight(6 - 1e-5, 0) - weight(6 + 1e-5, 0)) < 1e-9);
  assert.equal(weight(0, 0, wallNormal, 6), weight(6, 0, wallNormal, 6));
  assert.ok(weight(0, 0, [0, 1, 0]) / base < 0.12, 'Upward-facing roof');
  assert.ok(weight(0, 0, [-1, 0, 0]) / base < 0.65, 'Turned-away return');
  t.diagnostic(`Relative wall weight at 0/3/6/12 m along the base: ${[0, 3, 6, 12]
    .map(x => (weight(x, 0) / base).toFixed(3)).join('/')}.`);
  t.diagnostic(`Relative weight under a pool at 0/6/8/10 m height: ${[0, 6, 8, 10]
    .map(y => (weight(0, y) / base).toFixed(3)).join('/')}.`);
});

test('floodlight phase follows the model through a floating-origin rebase', () => {
  const night = { value: 1 };
  const materials = makeMaterials(THREE, ['lioz'], night);
  const builder = new ModelBuilder(THREE, materials, 'Wall');
  builder.box('lioz', -13, -3, 4, 18, 8, 2, Math.PI / 3);
  const wall = builder.finish();
  const [mesh] = wall.children;
  assert.ok(mesh.isInstancedMesh);
  assert.equal(mesh.count, 1);
  assert.ok(mesh.geometry.attributes[FLOODLIGHT_FOOTING_ATTRIBUTE].array.every(value => value === 1));
  const shader = compile(mesh.material);
  assert.match(shader.vertexShader, /min\(0\.0, instanceMatrix\[3\]\.y - 0\.5 \* instanceMatrix\[1\]\.y\)/);
  const tile = new THREE.Group();
  tile.add(wall);
  wall.position.set(45, 70, -21);
  wall.rotation.y = Math.PI / 3;
  function drawFrom(x, z) {
    tile.position.set(x, 0, z);
    tile.updateMatrixWorld(true);
    mesh.onBeforeRender();
    const uniforms = shader.uniforms;
    assert.deepEqual(uniforms.uLandmarkOrigin.value, { x: x + 45, y: z - 21 });
    assert.equal(uniforms.uLandmarkBase.value, 70);
    const world = mesh.matrixWorld.elements, origin = uniforms.uLandmarkOrigin.value;
    return [world[12] - origin.x, world[13] - uniforms.uLandmarkBase.value, world[14] - origin.y];
  }
  assert.deepEqual(drawFrom(2164, -1088), drawFrom(-514, 2744));
  assert.equal(shader.uniforms.uLandmarkNight, night);
});

test('downhill curtain-wall triangles use the same local datum along the shared diagonal', () => {
  const materials = makeMaterials(THREE, ['sandstone']);
  const builder = new ModelBuilder(THREE, materials, 'Curtain wall');
  const corners = [[0, -20, 0], [0, -12, 0], [12, -7, 0], [12, -15, 0]];
  const positions = Float32Array.from([0, 1, 2, 0, 2, 3].flatMap(index => corners[index]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  builder.mesh('sandstone', geometry);
  const wall = builder.finish();
  assert.equal(wall.children.length, 1);
  assert.deepEqual(geometry.attributes.position.array, positions);
  const footing = geometry.attributes[FLOODLIGHT_FOOTING_ATTRIBUTE].array;
  assert.deepEqual([...footing], [-20, -20, -15, -20, -15, -15]);
  assert.deepEqual([...footing].map((base, vertex) => positions[vertex * 3 + 1] - base), [0, 8, 8, 0, 8, 0]);
});
