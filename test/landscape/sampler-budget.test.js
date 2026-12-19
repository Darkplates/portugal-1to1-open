import assert from 'node:assert/strict';
import test from 'node:test';
import { createGroundMaterials, createTerrainMaterial } from '../../client/ground/materials.js';
import { CLIFF_ROCK, createCliffMaterial } from '../../client/landscape/cliff-lithology.js';
import { createScatterMaterial } from '../../client/landscape/materials.js';
import { CascadedShadows } from '../../client/render/shadows.js';
import { patchMaterial } from '../../client/sky/chunks.js';

class Material {
  isMeshStandardMaterial = true;
  constructor(options) { Object.assign(this, options); }
  onBeforeCompile() {}
  customProgramCacheKey() { return this.name; }
  addEventListener() {}
}

const THREE = {
  Material, MeshStandardMaterial: Material, ShaderMaterial: Material,
  Texture: class {}, Color: class {}, Vector2: class {}, Vector3: class {}, Vector4: class {},
  Matrix4: class {}, DirectionalLight: class {},
  ShaderChunk: { lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );' },
};

function fragmentSamplers(source) {
  const samplers = new Map();
  const declarations = /\buniform\s+(?:(?:lowp|mediump|highp)\s+)?[iu]?sampler\w+\s+([^;]+);/g;
  for (const [, fields] of source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '').matchAll(declarations)) {
    for (const field of fields.split(',')) {
      const [, name, size] = field.trim().match(/^(\w+)(?:\s*\[\s*(\d+)\s*\])?$/);
      samplers.set(name, size ? Number(size) : 1);
    }
  }
  return samplers;
}

test('production landscape fragment programs fit the 16-unit WebGL2 budget', t => {
  const ctx = { THREE, services: {} };
  ctx.services.sky = { patchMaterial: material => patchMaterial(material, ctx) };
  const shadows = new CascadedShadows(ctx);
  const ground = createGroundMaterials(ctx);
  const materials = [
    ['gnd.terrain (painted)', createTerrainMaterial(ctx, { width: 512, height: 512 })],
    ...Object.entries(ground).filter(([, material]) => material.terrainEffects?.landscape),
    ...[true, false].map(crowns => {
      const material = createScatterMaterial(ctx, crowns);
      return [material.name, material];
    }),
    ...Object.values(CLIFF_ROCK).map(rock => {
      const material = createCliffMaterial(ctx, rock);
      return [material.name, material];
    }),
  ];
  const failures = [];
  for (const [name, material] of materials) {
    ctx.services.sky.patchMaterial(material);
    shadows.addMaterial(material);
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <begin_vertex>\n#include <worldpos_vertex>',
      fragmentShader: `#include <common>
        #include <packing>
        #include <lights_pars_begin>
        #include <map_fragment>
        #include <color_fragment>
        #include <roughnessmap_fragment>
        #include <normal_fragment_maps>
        #include <lights_fragment_begin>
        #include <lights_fragment_end>
        #include <opaque_fragment>`,
    };
    material.onBeforeCompile(shader);
    const samplers = fragmentSamplers(shader.fragmentShader);
    assert.equal(samplers.get('w13ShadowMaps'), 4, `${name}: cascade patch missing`);
    if (material.terrainEffects?.landscape) assert.ok(samplers.has('lsMask'), `${name}: landscape patch missing`);
    // Three r170 MeshStandardMaterial adds the PMREM environment and any
    // material maps. In the cascaded pass Render disables Three's sun shadow.
    const builtIns = ['envMap', ...['map', 'alphaMap', 'aoMap', 'lightMap', 'emissiveMap', 'bumpMap', 'normalMap',
      'roughnessMap', 'metalnessMap'].filter(property => material[property])];
    const patched = [...samplers.values()].reduce((total, size) => total + size, 0);
    const total = patched + builtIns.length;
    const detail = `${name}: ${total} fragment samplers (${patched} patched + ${builtIns.length} Three: ${builtIns.join(', ')})`;
    t.diagnostic(detail);
    if (total > 16) failures.push(detail);
  }
  assert.deepEqual(failures, [], 'WebGL2 guarantees 16 fragment texture units');
});
