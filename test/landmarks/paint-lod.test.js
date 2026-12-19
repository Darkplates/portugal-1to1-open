import test from 'node:test';
import assert from 'node:assert/strict';
import { HEADLESS_THREE } from './headless-three.js';
import { createLandmark, disposeLandmark, prepareLandmarkLevels } from '../../client/landmarks/models.js';
import { patchMaterial } from '../../client/sky/chunks.js';
import { CascadedShadows } from '../../client/render/shadows.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { project } from '../../shared/geo.js';
import poses from '../../tools/qa/cameras/polish-w341-r2.json' with { type: 'json' };

const april = 'ponte-25-de-abril';
const finishes = {
  bronze: 0x3c5143, yellow: 0xf2c04b, penaRed: 0xc35f59, azulejo: 0xffffff, mourosGranite: 0x756f64,
  white: 0xf2eee3, lighthouseRed: 0xbd4739,
  red: 0xb54b3d, concrete: 0xcac6ba, cable: 0x939e9e, iron: 0x4d5552,
  granite: 0x9b9185, glass: 0x436173, sandstone: 0xc4a97e, lioz: 0xe7d3b6,
  limestone: 0xc8b28c, weatheredLimestone: 0x8e877a, tile: 0xc37153,
  dark: 0x241e1a, marble: 0xedddc9, gold: 0xc4a556,
};
const siteColours = {
  'torre-de-belem': { lioz: 0xfff3d9, marble: 0xfffbea, dark: 0x403931 },
  'palacio-da-pena': { yellow: 0xffbd20, penaRed: 0xd5432c, granite: 0x78797e },
};
const palettes = {
  'torre-vasco-da-gama': ['white','glass','cable'],
  'templo-romano-de-evora': ['granite', 'marble'],
  'castelo-dos-mouros': ['granite', 'mourosGranite', 'sandstone', 'dark'],
  'palacio-da-pena': ['granite', 'yellow', 'penaRed', 'azulejo'],
  'torre-de-belem': ['lioz', 'marble', 'dark'],
  'monumento-a-luis-de-camoes': ['granite', 'lioz', 'bronze'],
  'convento-de-cristo-charola': ['sandstone', 'marble', 'dark', 'tile'],
  'torre-da-universidade-de-coimbra': ['lioz', 'marble', 'dark', 'bronze'],
  'cristo-rei': ['white', 'concrete', 'dark'],
  'bom-jesus-do-monte': ['granite', 'white', 'dark'],
  'mosteiro-dos-jeronimos': ['lioz', 'marble', 'tile', 'dark'],
  'basilica-do-bom-jesus': ['granite', 'white', 'tile', 'dark'],
  'mosteiro-da-batalha': ['limestone', 'weatheredLimestone', 'tile', 'dark'],
  'farol-do-cabo-de-sao-vicente': ['white', 'granite', 'lighthouseRed', 'glass'],
  'padrao-dos-descobrimentos': ['lioz', 'marble', 'dark'],
  'torre-dos-clerigos': ['granite', 'marble', 'dark', 'iron'],
  [april]: ['red','cable','concrete','iron'],
  'ponte-vasco-da-gama': ['concrete','cable'],
  'ponte-dom-luis-i': ['iron','granite'],
  'ponte-da-arrabida': ['concrete','iron'],
  'elevador-de-santa-justa': ['iron','granite','glass'],
  'aqueduto-das-aguas-livres': ['sandstone','granite','lioz'],
  'convento-de-cristo': ['limestone','weatheredLimestone','tile','dark'],
  'basilica-de-fatima': ['marble','tile','gold','glass'],
};

// These base models already omit a finish in the far silhouette.
const farOmission = {
  'castelo-dos-mouros': 'dark',
  'cristo-rei': 'dark',
};

// Real sky and shadow wrappers with the CPU geometry adapter.
class Material extends HEADLESS_THREE.MeshStandardMaterial {
  isMeshStandardMaterial = true;
  customProgramCacheKey() { return this.onBeforeCompile.toString(); }
  addEventListener() {}
  removeEventListener() {}
}
const THREE = {
  ...HEADLESS_THREE, Material, MeshStandardMaterial: Material,
  Matrix4: class {}, DirectionalLight: class {},
  ShaderChunk: { lights_fragment_begin: 'getDirectionalLightInfo( directionalLight, directLight );' },
};
function compile(material) {
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <project_vertex>\n#include <worldpos_vertex>',
    fragmentShader: ['common','packing','lights_pars_begin','emissivemap_fragment','lights_fragment_begin',
      'opaque_fragment','fog_fragment'].map(chunk => '#include <'+chunk+'>').join('\n'),
  };
  material.onBeforeCompile(shader);
  return shader;
}

function checkSteel(mesh, counts) {
  const name = mesh.material.name;
  assert.ok(!mesh.material.vertexColors && !mesh.geometry.attributes.color);
  assert.equal(Boolean(mesh.instanceColor),name === 'landmark.concrete');
  assert.ok(mesh.isInstancedMesh);
  for (let i=0; i<mesh.count; i++) {
    const m = mesh.instanceMatrix.array.subarray(i*16,i*16+16);
    const x = Math.abs(m[12]), y = m[13], z = Math.abs(m[14]);
    // Concrete road slab, tower footings and approach supports. The grey
    // metal batch carries the suspension system and four running rails.
    if (name === 'landmark.concrete') {
      const shade = mesh.instanceColor.array.subarray(i*3,i*3+3);
      assert.ok(shade.every(c => c >= .49 - 1e-6 && c <= 1));
      const anchorage = Math.abs(x-982)<=20 && y<72.4;
      const approach = Math.abs(x-1090)<=6.4 && y<72.4;
      assert.ok((m[0]===2277 && y>81 && y<82) || (y===4 && m[0]===27) ||
        anchorage || approach,
        'concrete on structural steel');
      if (!anchorage && !approach) assert.deepEqual([...shade],[1,1,1]);
    }
    if (name === 'landmark.cable') {
      assert.ok(y>81 && Math.abs(z-14.6)<.01, 'grey structural steel');
    }
    if (name === 'landmark.iron') {
      const saddle = x===982 && y>83 && z>=14;
      const aperture = Math.abs(x-982)<20 && y>38 && y<48;
      const rail = m[0]===2276 && y>72.9 && y<73.25;
      assert.ok(saddle || aperture || rail, 'dark steel outside the saddles, doors and running rails');
    }
    if (Math.abs(x-506.45)<.01 && m[5]===180.5) {
      assert.equal(name,'landmark.red');
      counts.legs++;
    }
    // Both end nodes sit 0.8 m inside the deck to fit the gusset plates.
    if (Math.abs(Math.abs(m[4])-(2277-1.6)/144)<.01 && Math.abs(Math.abs(m[5])-9.88)<.01) {
      assert.equal(name,'landmark.red');
      counts.diagonals++;
    }
  }
}

for (const [id,palette] of Object.entries(palettes)) test(id+' retains its painted finishes and shader chain across tiers', () => {
  const site = LANDMARKS.find(l => l.id===id);
  const [e,n] = project(0,site.lon,site.lat);
  const camera = new THREE.Object3D();
  camera.zoom = 1;
  if (id===april) {
    const pose = poses.find(p => p.name===id);
    const [ce,cn] = project(0,pose.lon,pose.lat);
    camera.position.set(ce-e,pose.h,n-cn);
  }
  const ctx = { THREE, e, n, groundZ:0, origin:{e,n}, world:{}, camera, settings:{quality:'high'},
    uniforms:{uNight:{value:0},uFogDensity:{value:.00005}}, services:{} };
  const shadows = new CascadedShadows(ctx);
  ctx.services.sky = { patchMaterial: material => patchMaterial(material,ctx) };
  ctx.services.render = { prepareTile: group => group.traverse(mesh => {
    if (mesh.isMesh) shadows.addMaterial(mesh.material);
  }) };
  const root = createLandmark(id,ctx);
  try {
    assert.equal(root.levels.length,3);
    if (id===april) assert.deepEqual(root.levels.map(l => l.distance),[0,820,1450]);
    assert.equal(root.getCurrentLevel(),0);
    // Initial staging goes through the engine. Later slots are built from
    // the same palette after the first level has already been patched.
    root.traverse(mesh => { if (mesh.isMesh) ctx.services.sky.patchMaterial(mesh.material); });
    ctx.services.render.prepareTile(root);
    const staged = new Map();
    root.traverse(mesh => {
      if (mesh.isMesh) staged.set(mesh.material,{hook:mesh.material.onBeforeCompile,
        key:mesh.material.customProgramCacheKey(),shader:compile(mesh.material)});
    });
    prepareLandmarkLevels(root);
    for (const night of [0,1]) {
      ctx.uniforms.uNight.value = night;
      for (const [i,{object,distance}] of root.levels.entries()) {
        camera.position.set(distance+1,0,0);
        camera.updateMatrixWorld(true);
        root.updateMatrixWorld(true);
        root.update(camera);
        assert.equal(root.getCurrentLevel(),i);
        const found = new Set(), counts = {legs:0,diagonals:0};
        object.traverseVisible(mesh => {
          if (!mesh.isMesh) return;
          const material = mesh.material, name = material.name.slice('landmark.'.length);
          assert.ok(palette.includes(name),material.name);
          assert.equal(material.color.value,siteColours[id]?.[name] ?? finishes[name]);
          if (id===april) checkSteel(mesh,counts);
          if (found.has(name)) return;
          found.add(name);
          const initial = staged.get(material);
          assert.ok(initial,material.name);
          const shader = compile(material);
          assert.equal(material.customProgramCacheKey(),initial.key);
          assert.equal(shader.uniforms.portugalFogDensity,ctx.uniforms.uFogDensity,material.name+' lost sky');
          assert.equal(shader.uniforms.w13CascadeCount,shadows.uniforms.w13CascadeCount);
          assert.equal(shader.uniforms.uLandmarkNight.value,night);
          assert.equal(shader.uniforms.uLandmarkOrigin,initial.shader.uniforms.uLandmarkOrigin);
          assert.equal(material.onBeforeCompile,initial.hook);
          if (name==='red') {
            assert.equal(material.map,null);
            assert.equal(shader.uniforms.uLandmarkReach.value,190.47);
            assert.equal(shader.uniforms.uLandmarkFlood.value,1.65);
          }
        });
        const omit = i===2 || (i===1 && id==='castelo-dos-mouros');
        const expected = omit ? palette.filter(name => name!==farOmission[id]) : palette;
        assert.deepEqual(found,new Set(expected));
        if (id===april) assert.deepEqual(counts,{legs:4,diagonals:576});
      }
    }
  } finally { disposeLandmark(root); }
});
