import assert from 'node:assert/strict';
import test from 'node:test';
import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { TREE_LEAF_OUT, treeSeason } from '../../client/props/tree-season.js';
import { bindCrownShadows, crownSeasonPatch } from '../../client/props/seasonal-crown.js';
import { createCrownMaterial } from '../../client/props/crown-material.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES } from '../../client/props/trees.js';

const season = date => (Date.parse(`2026-${date}T11:00:00Z`) - Date.UTC(2026, 0, 1)) / (365 * 86400_000);
const [e, n] = project(ZONE.MAINLAND, -6.755524, 41.802797);
const braganca = { e, n, h: 680 };
const deciduous = ['broadleaf', 'plane', 'celtis', 'linden', 'jacaranda', 'fig', 'ramada', 'chestnut', 'oak', 'poplar'];

test('every tree model has a leaf habit and only deciduous foliage or seasonal twigs are tagged', () => {
  assert.deepEqual(Object.keys(TREE_LEAF_OUT).sort(), Object.keys(TREES).sort());
  assert.deepEqual(Object.keys(TREE_LEAF_OUT).filter(name => TREE_LEAF_OUT[name]).sort(), deciduous.toSorted());
  for (const [name, build] of Object.entries(TREES)) for (const far of [false, true]) {
    const mesh = new Mesh();
    build(mesh, far);
    if (!TREE_LEAF_OUT[name]) {
      assert.equal(mesh.seasonParts.length, 0, name);
      continue;
    }
    let leaves = 0, wood = 0, twigs = 0;
    for (let i = 0; i < mesh.paint.length; i += 3) {
      const part = mesh.seasonParts[i];
      assert.equal(part, mesh.seasonParts[i + 1], name);
      assert.equal(part, mesh.seasonParts[i + 2], name);
      if (!part) {
        assert.equal(mesh.paint[i], 0, `untagged foliage: ${name}`);
        wood++;
      } else {
        assert.ok(part.every(Number.isFinite));
        leaves++;
        if (mesh.winterParts[i]) {
          for (let j = i; j < i + 3; j++) {
            assert.ok(mesh.winterParts[j].every(Number.isFinite));
            assert.ok(mesh.winterParts[j][3] > 0 && mesh.paint[j] > 0, name);
          }
          twigs++;
        }
      }
    }
    assert.ok(leaves && wood, name);
    if (name !== 'ramada') assert.ok(twigs >= 20, `branched silhouette: ${name}`);
  }
});

test('Bragança colours and sheds leaves gradually, stays bare in winter and leafs out in spring', () => {
  for (const name of deciduous) {
    const state = date => treeSeason(season(date), { ...braganca, leafOut: TREE_LEAF_OUT[name] });
    const winter = state('12-21'), april = state('04-15'), autumn = state('11-01');
    assert.equal(winter.leaves, 0, name);
    assert.equal(state('01-05').leaves, 0, name);
    assert.equal(state('03-19').leaves, 0, name);
    assert.ok(april.leaves > 0 && april.leaves < 0.6, name);
    assert.ok(state('05-15').leaves > april.leaves, name);
    assert.ok(autumn.leaves > 0 && autumn.leaves < 0.75 && autumn.autumn > 0.8, name);
    assert.ok(state('11-20').leaves < autumn.leaves, name);
    for (const date of ['06-01', '06-21', '07-15', '07-31']) {
      assert.deepEqual(state(date), { leaves: 1, autumn: 0 }, name);
      assert.deepEqual(treeSeason(season(date), { ...braganca, h: 2000, variation: 1,
        leafOut: TREE_LEAF_OUT[name] }), { leaves: 1, autumn: 0 }, name);
    }
  }
});

test('north-east and elevation delay leaf-out, and evergreens and islands retain full crowns', () => {
  const april = season('04-15'), winter = season('12-21');
  const low = treeSeason(april, { ...braganca, h: 50 }).leaves;
  assert.ok(treeSeason(april, braganca).leaves < low);
  assert.ok(low < treeSeason(april, { e: -70000, n: -100000, h: 50 }).leaves);
  for (const model of ['cork-oak', 'holm-oak', 'laurel', 'olive', 'eucalyptus', 'maritime-pine', 'palm']) {
    assert.deepEqual(treeSeason(winter, { ...braganca, leafOut: TREE_LEAF_OUT[model] }), { leaves: 1, autumn: 0 });
  }
  for (const zone of [ZONE.MADEIRA, ZONE.AZORES_E, ZONE.AZORES_C, ZONE.AZORES_W]) {
    assert.deepEqual(treeSeason(winter, { ...braganca, zone }), { leaves: 1, autumn: 0 });
  }
  assert.deepEqual(treeSeason(NaN), { leaves: 1, autumn: 0 });
  assert.equal(treeSeason(-0.02).leaves, treeSeason(0.98).leaves);
});

class EventSource extends EventTarget {
  dispose() { this.dispatchEvent(new Event('dispose')); }
}

test('the first tile attachment binds depth and point shadow passes to the same live crown deformation', () => {
  const scene = new EventSource(), uSeason = { value: season('07-15') }, uTime = { value: 3 };
  const player = { zone: ZONE.MAINLAND }, origin = { e, n };
  const THREE = { MeshStandardMaterial: EventSource, MeshDepthMaterial: EventSource, MeshDistanceMaterial: EventSource };
  const camera = { position: { x: 1, y: 2, z: 3 } };
  const ctx = { scene, THREE, player, origin, camera, uniforms: { uSeason, uTime } };
  const atlas = { name: 'leaf atlas' };
  const patch = crownSeasonPatch(ctx), material = createCrownMaterial(THREE, patch, uTime, atlas);
  bindCrownShadows(ctx, material, patch, atlas);
  // The renderer may have given a crown its plain depth material first; a material with its own shape is left alone.
  const own = {};
  const mesh = { material, customDepthMaterial: { userData: { plain: true } } }, other = { material: {} };
  const shaped = { material, customDepthMaterial: own };
  const child = { userData: { tileKey: '0/0/1/1' }, children: [mesh, other, shaped] };
  const showTile = () => scene.dispatchEvent(Object.assign(new Event('childadded'), { child }));
  showTile();
  assert.ok(mesh.customDepthMaterial && mesh.customDistanceMaterial);
  assert.ok(!mesh.customDepthMaterial.userData?.plain);
  assert.equal(shaped.customDepthMaterial, own);
  assert.equal(other.customDepthMaterial, undefined);
  const makeShader = () => ({ vertexShader: '#include <begin_vertex>', fragmentShader: '#include <alphatest_fragment>' });
  const shaders = [material, mesh.customDepthMaterial, mesh.customDistanceMaterial].map(mat => {
    const shader = makeShader();
    if (mat === material) shader.fragmentShader += '\n#include <normal_fragment_maps>';
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uTreeSeason, uSeason);
    assert.equal(shader.uniforms.uPropCrownTime, uTime);
    assert.equal(shader.uniforms.tPropLeafClusters.value, atlas);
    assert.match(shader.vertexShader, /1.0 - smoothstep\(1024.0, 3600.0, propCrownDistance2\)/);
    assert.match(shader.vertexShader, /propLeafSway\(propTreePosition, leaves, propRoot\)/);
    assert.match(shader.vertexShader, /transformed \+= aCrownPositionDelta.xyz \* propCrownBase;[\s\S]*transformed = aTreeSeasonPart.xyz \+ \(transformed - aTreeSeasonPart.xyz\) \* size/);
    if (mat !== material) {
      assert.equal(shader.uniforms.uPropCrownEye.value, camera.position);
      assert.match(shader.vertexShader, /\(modelMatrix \* root\).xyz - uPropCrownEye/);
    }
    return shader;
  });
  assert.match(shaders[0].fragmentShader, /if \(vTreeCoat.x > 0.0\)/);
  assert.match(shaders[1].vertexShader, /transformed = mix\(aTreeSeasonPart.xyz, aTreeWinterPart.xyz, exposed\)/);
  assert.equal(shaders[1].vertexShader, shaders[2].vertexShader);
  assert.equal(shaders[1].fragmentShader, shaders[2].fragmentShader);
  assert.match(shaders[1].fragmentShader, /if \(vPropLeafCard.z > 0.0\) propLeafSample\(propCardDx, propCardDy\);/);
  uSeason.value = season('12-21');
  player.zone = ZONE.MADEIRA;
  origin.e += 2048;
  for (const shader of shaders) {
    assert.equal(shader.uniforms.uTreeSeason.value, season('12-21'));
    assert.equal(shader.uniforms.uTreeMainland.value, 0);
    assert.equal(shader.uniforms.uTreeOrigin.value.x, e + 2048);
  }
  let disposed = 0;
  mesh.customDepthMaterial.addEventListener('dispose', () => disposed++);
  mesh.customDistanceMaterial.addEventListener('dispose', () => disposed++);
  material.dispose();
  child.children.push({ material });
  showTile();
  assert.equal(disposed, 2);
  assert.equal(child.children.at(-1).customDepthMaterial, undefined);
});
