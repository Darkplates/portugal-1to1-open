import assert from 'node:assert/strict';
import test from 'node:test';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { patchIslandPaving } from '../../client/ground/paving.js';
import { createWaterMaterial } from '../../client/ground/water-material.js';
import { isStreetSurface, patchStreetPools } from '../../client/render/night-lighting.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { CascadedShadows } from '../../client/render/shadows.js';
import { patchMaterial } from '../../client/sky/chunks.js';

function samplers(source) {
  const declarations = /\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g;
  const found = new Map();
  for (const [, fields] of source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').matchAll(declarations)) {
    for (const field of fields.split(',')) {
      const [, name, length] = field.trim().match(/^(\w+)(?:\s*\[\s*(\w+)\s*\])?$/) ?? [];
      assert.ok(name, `Unrecognized sampler declaration: ${field}`);
      const size = length && (/^\d+$/.test(length) ? Number(length) :
        Number(source.match(new RegExp(`^\\s*#define\\s+${length}\\s+(\\d+)\\b`, 'm'))?.[1]));
      assert.ok(!length || size > 0, `Unresolved array length for sampler ${name}`);
      found.set(name, size || 1);
    }
  }
  return found;
}

const threeMaps = ['map', 'alphaMap', 'aoMap', 'lightMap', 'emissiveMap', 'bumpMap', 'normalMap',
  'displacementMap', 'roughnessMap', 'metalnessMap'];

test('all patched Ground materials stay within their WebGL2 sampler budgets', t => {
  const ctx = { THREE: auditThree, player: { zone: 0 }, services: {}, uniforms: { uNight: { value: 0 } } };
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const shadows = new CascadedShadows(ctx);
  const ground = createGroundMaterials(ctx);
  patchIslandPaving(ground['gnd.calcada'], ctx.player);
  const materials = {
    ...ground,
    'gnd.terrain.painted': createTerrainMaterial(ctx, { width: 512, height: 720 }),
    'gnd.water.inland': createWaterMaterial(ctx, { strictDepth: true }),
  };
  const usage = {};
  for (const [key, material] of Object.entries(materials)) {
    const shader = material.isShaderMaterial
      ? { uniforms: {}, vertexShader: material.vertexShader, fragmentShader: material.fragmentShader }
      : standardShader();
    if (material.isMeshStandardMaterial) {
      // The audit source carries a stand-in for this Three r170 chunk.
      shader.fragmentShader = shader.fragmentShader.replace('uniform sampler2D map;', '');
      ctx.services.sky.patchMaterial(material);
      if (isStreetSurface(material)) patchStreetPools(material, ctx.uniforms.uNight);
      shadows.addMaterial(material);
    }
    material.onBeforeCompile(shader);
    const fragment = samplers(shader.fragmentShader), vertex = samplers(shader.vertexShader);
    if (material.isMeshStandardMaterial) {
      assert.equal(fragment.get('w13ShadowMaps'), 4, `${key}: render patch missing`);
      fragment.set('envMap', 1); // PMREM on every standard material using the shared sky.
      for (const map of threeMaps.filter(name => material[name])) {
        (map === 'displacementMap' ? vertex : fragment).set(map, 1);
      }
    }
    const count = stage => [...stage.values()].reduce((sum, size) => sum + size, 0);
    usage[key] = [count(vertex), count(fragment)];
    t.diagnostic(`${key}: ${usage[key].join(' vertex / ')} fragment texture units`);
    assert.ok(usage[key].every(total => total <= 16), `${key} exceeds 16 texture units in one shader stage`);
  }
  // Pin programs with spare units too, so another sampler requires an
  // explicit review even when the minimum WebGL2 limit still has headroom.
  assert.deepEqual(usage, {
    'gnd.terrain': [0, 15], 'gnd.terrain.painted': [0, 16],
    'gnd.asphalt': [0, 7], 'gnd.sett': [0, 7], 'gnd.calcada': [0, 7],
    'gnd.dirt': [0, 7], 'gnd.kerb': [0, 7], 'gnd.rail': [0, 7], 'gnd.grass': [0, 7],
    'gnd.sand': [0, 11], 'gnd.platform': [0, 11], 'gnd.bank': [0, 7],
    // Water reads the cloud dome of the sky beside its sky-view table.
    'gnd.water': [0, 7], 'gnd.water.inland': [0, 7], 'gnd.solar': [0, 7],
  });
});
