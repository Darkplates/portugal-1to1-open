import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { fitWorldGround } from '../../client/landmarks/centro/w344-round26-ground.js';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import round28Baseline from './w344-r28-baseline.json' with { type: 'json' };
import round30Baseline from './w344-r30-baseline.json' with { type: 'json' };
import round31Baseline from './w344-r31-baseline.json' with { type: 'json' };

// Round 26 High triangles and draw calls at all three fixed tiers.
const budgets = {
  "paco-das-escolas": [[18531,12],[13519,9],[8117,6]],
  "biblioteca-joanina": [[8873,11],[4873,8],[2337,6]],
  "se-velha-de-coimbra": [[13672,12],[11440,9],[6270,6]],
  "mosteiro-de-santa-cruz": [[18201,12],[13493,9],[6797,6]],
  "mosteiro-santa-clara-a-velha": [[11290,13],[6030,10],[3012,7]],
  "castelo-de-montemor-o-velho": [[6722,12],[6510,9],[6240,6]],
  "casino-da-figueira-da-foz": [[5879,12],[4739,11],[2899,8]],
  "castelo-e-muralhas-de-obidos": [[64704,18],[55016,15],[34100,11]],
  "ascensor-da-nazare": [[11984,13],[10344,10],[7872,8]],
  "castelo-de-leiria": [[13104,11],[11136,8],[8700,6]],
  "se-de-viseu": [[10348,12],[7102,9],[4338,6]],
  "aldeia-de-monsanto": [[12675,11],[9435,9],[5463,6]],
  "castelo-de-monsanto": [[10666,12],[9906,9],[8896,7]],
  "castelo-de-belmonte": [[3522,9],[3318,7],[2704,5]],
  "aldeia-do-piodao": [[7752,21],[3108,19],[2052,15]],
  "torre-da-serra-da-estrela": [[2824,7],[2368,6],[1912,5]],
  "mosteiro-santa-clara-a-nova": [[20583,12],[14759,9],[10175,6]],
  "castelo-de-pombal": [[9991,10],[8695,8],[5391,5]],
  "castelo-de-linhares-da-beira": [[7276,13],[5932,11],[5252,7]],
  "mosteiro-de-alcobaca": [[22482,12],[18002,9],[14280,6]],
  "castelo-de-ourem": [[7192,10],[5440,8],[3536,5]],
  "paco-dos-condes-de-ourem": [[10633,12],[7725,9],[3997,7]],
  "igreja-da-graca-santarem": [[12994,12],[8846,9],[3900,6]],
  "portas-do-sol-santarem": [[12484,13],[10756,10],[7060,7]],
  "fortaleza-de-peniche": [[14146,10],[10294,8],[7726,7]],
  "forte-sao-joao-baptista-berlenga": [[16398,12],[13966,9],[12062,7]],
  "miradouro-do-sitio-da-nazare": [[3268,12],[2116,10],[1516,8]],
  "se-nova-de-coimbra": [[16360,14],[12112,11],[7122,8]],
  "jardim-botanico-de-coimbra": [[5278,11],[4390,10],[3502,9]],
  "estadio-cidade-de-coimbra": [[6375,9],[6243,8],[5883,7]],
  "mosteiro-de-celas": [[13290,11],[9538,8],[4774,6]],
  "fabrica-da-vista-alegre": [[17514,11],[11650,8],[7026,6]],
  "castelo-rodrigo": [[13139,16],[10871,14],[7565,11]],
  "castelo-de-marialva": [[14464,14],[12948,11],[11092,8]],
  "muralhas-e-portas-de-trancoso": [[35526,12],[29330,8],[23882,6]],
  "catedral-de-idanha-a-velha": [[3792,12],[2824,9],[1668,7]],
  "santa-maria-maior-covilha": [[10115,13],[6463,10],[3485,7]],
  "chales-das-penhas-douradas": [[10597,9],[6757,7],[4237,6]],
  "castelo-de-porto-de-mos": [[11202,11],[7758,9],[3922,6]],
  "castelo-de-abrantes": [[19298,13],[15266,11],[11924,7]],
  "mosteiro-de-lorvao": [[12217,12],[11625,9],[7727,6]],
  "museu-do-caramulo": [[15425,11],[8825,8],[3257,6]],
  "anfiteatro-romano-de-bobadela": [[8937,13],[6625,9],[2513,6]],
  "praca-de-touros-da-nazare": [[21348,10],[20244,8],[10328,5]],
};
const controls = {
  'castelo-de-abrantes': [127654558, 742627797],
  'castelo-de-montemor-o-velho': [761039904, 767835079, 761039918],
  'castelo-rodrigo': [1355093051, 1355092551],
  'castelo-de-marialva': [1434695506],
};

const tiles = 'data/tiles-v10';
const skip = !existsSync(tiles);
const world = skip ? undefined : createWorld(tileReader(tiles));

function placement(id) {
  const { zone, lat, lon, rotationDeg, heightRef } = LANDMARKS.find(site => site.id === id);
  const [e, n] = project(zone, lon, lat);
  const angle = -(rotationDeg ?? 0) * Math.PI / 180;
  const c = Math.cos(angle), s = Math.sin(angle);
  const ground = (x, z) => world.ground(zone, e + x * c + z * s, n + x * s - z * c).h;
  const groundZ = heightRef === 'sea' ? 0 : ground(0, 0);
  return { ground, ctx: { THREE, zone, e, n, groundZ, settings: { quality: 'high' } } };
}

function snapshot(model) {
  const hash = createHash('sha256');
  let triangles = 0, draws = 0;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const geometry = mesh.geometry;
    const positions = geometry.attributes.position;
    assert.ok(positions.array.every(Number.isFinite));
    triangles += (geometry.index?.count ?? positions.count) / 3 * (mesh.count ?? 1);
    draws++;
    hash.update(mesh.material.name);
    for (const attr of Object.values(geometry.attributes)) hash.update(new Float32Array(attr.array));
    if (geometry.index) hash.update(new Uint32Array(geometry.index.array));
    if (mesh.isInstancedMesh) {
      assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
      hash.update(new Float32Array(mesh.instanceMatrix.array));
    }
    hash.update(new Float32Array([mesh.position.x, mesh.position.y, mesh.position.z]));
  });
  return { digest: hash.digest('hex'), triangles, draws };
}

test('the four priority curtain profiles meet the v10 ground without changing their plan', { skip }, () => {
  for (const [id, refs] of Object.entries(controls)) {
    const { ground, ctx } = placement(id);
    const original = getLandmarkParts(id);
    const after = fitWorldGround(original, ctx);
    for (const ref of refs) {
      const expected = original.find(part => part.id === ref);
      const fixed = after.find(part => part.id === ref);
      assert.ok(fixed.grounded27, ref + ' must use its v10 profiles');
      for (const [x, , z] of expected.path) {
        assert.ok(fixed.path.some(([u, , v]) => Math.hypot(u - x, v - z) < .001), ref + ' moved an OSM control');
      }
      for (let i = 1; i < fixed.path.length; i++) {
        const [x, y, z] = fixed.path[i - 1], [u, v, w] = fixed.path[i];
        const segments = Math.max(1, Math.ceil(Math.hypot(x - u, z - w) * 2));
        for (let j = 0; j <= segments; j++) {
          const t = j / segments;
          const clearance = ctx.groundZ + y + (v - y) * t - ground(x + (u - x) * t, z + (w - z) * t);
          assert.ok(Math.abs(clearance) < 1.65, ref + ' has excessive terrain clearance: ' + clearance);
        }
      }
    }
  }
});

const supersedingBudgets = new Map(round28Baseline.map(row => [row.id,
  row.tier.map(tier => [Math.floor(tier.triangles * 1.25), tier.draws])]));
const estrelaBudget = round30Baseline.find(row => row.id === 'torre-da-serra-da-estrela').tier
  .map(tier => [Math.floor(tier.triangles * 1.25), tier.draws]);
const villageBudgets = new Map(round31Baseline.filter(row =>
  row.id === 'aldeia-de-monsanto' || row.id === 'aldeia-do-piodao').map(row =>
  [row.id, row.tier.map(tier => [Math.floor(tier.triangles * 1.25), tier.draws])]));
for (const [id, originalTiers] of Object.entries(budgets)) {
  const updatedSummit = id === 'torre-da-serra-da-estrela';
  const tiers = villageBudgets.get(id) ?? (updatedSummit ? estrelaBudget : supersedingBudgets.get(id) ?? originalTiers);
  const round = villageBudgets.has(id) ? '31' : updatedSummit ? '30' : supersedingBudgets.has(id) ? '28' : '26';
  test(id + ' has deterministic geometry within its Round ' + round + ' budget', { skip }, () => {
    const { ctx } = placement(id);
    const original = JSON.stringify(getLandmarkParts(id));
    for (const [tier, [triangleBudget, drawBudget]] of tiers.entries()) {
      const one = createLandmark(id, ctx, tier), two = createLandmark(id, ctx, tier);
      try {
        const stats = snapshot(one);
        assert.deepEqual(stats, snapshot(two));
        assert.ok(stats.triangles <= triangleBudget, 'LOD ' + tier + ' triangles ' + stats.triangles + ' > ' + triangleBudget);
        assert.ok(stats.draws <= drawBudget, 'LOD ' + tier + ' draws ' + stats.draws + ' > ' + drawBudget);
      } finally {
        disposeLandmark(one);
        disposeLandmark(two);
      }
    }
    assert.equal(JSON.stringify(getLandmarkParts(id)), original);
  });
}
