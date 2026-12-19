import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { RELIEF_BACK, RELIEF_SOLID, RICH_REVEAL_FRONT } from '../../client/buildings/facade-relief.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { sizes } from './fixture.js';
import { round24Sources } from './round24-scene.mjs';
import { assertRoofOnlyCompact, round56Build } from './round56-control.mjs';

const root = new URL('../../', import.meta.url);
const oldSource = JSON.parse(gunzipSync(readFileSync(new URL('./r54/round53-source.json.gz', import.meta.url))));
const control = round24Sources(file => oldSource[file], 53);
const { buildBuildings: round53 } = await import(control.previous('build.js'));
control.deregister();
const approvedSource = JSON.parse(gunzipSync(readFileSync(new URL('./r55/round54-source.json.gz', import.meta.url))));
const approved = round24Sources(file => approvedSource[file], 54);
const { buildBuildings: round54 } = await import(approved.previous('build.js'));
approved.deregister();
const review = JSON.parse(readFileSync(new URL('tools/qa/cameras/buildings-sample-r54.json', root)));
const controls = new Set([
  'amadora-rua-macau-facades-street', 'odivelas-facades-street', 'porto-bonfim-street',
  'guimaraes-rainha-maria-street', 'tavira-candido-dos-reis-street', 'setubal-bela-vista-estate-street',
]);

function readTile(zone, level, x, y) {
  const file = new URL(`data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
}

function meshDigest(meshes) {
  const digest = createHash('sha256');
  for (const mesh of meshes) {
    digest.update(mesh.key);
    for (const key of ['positions', 'normals', 'uvs', 'colors', 'indices']) {
      const value = mesh[key];
      digest.update(value ? key+':'+value.byteLength+'\n' : key+':absent\n');
      if (value) digest.update(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    for (const [name, { itemSize, array }] of Object.entries(mesh.attrs ?? {}).sort(([a],[b]) => a.localeCompare(b))) {
      digest.update(name + itemSize).update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
    }
  }
  return digest.digest('hex');
}

async function workerControls(camera, level, quality, check) {
  const zone = zoneForLonLat(camera.lon, camera.lat);
  const eye = project(zone, camera.lon, camera.lat);
  const [x, y] = tileOf(level, ...eye);
  const tile = readTile(zone, level, x, y);
  assert.ok(tile, camera.name + ' owner must exist');
  const neighbours = [-1,0,1].flatMap(dx => [-1,0,1].map(dy =>
    dx || dy ? readTile(zone, level, x+dx, y+dy) : undefined)).filter(Boolean);
  const key = [zone,level,x,y].join('/');
  await buildTilePayload({ zone, x, y, level, key, quality, distance:level ? 800 : 0,
    facadeEye:eye, neighbours, pluginIds:['landscape'] }, tile, {
    styleRuralBuildings,
    ground:{ buildTerrain:() => [] },
    buildings:{ buildBuildings(input, opts) { return check(input, opts, key); } },
  });
}

onlyWithBake('Low and Medium retain the exact approved Round 53 and 54 geometry', async () => {
  for (const camera of review.filter(pose => controls.has(pose.name))) {
    for (const quality of ['low','medium']) await workerControls(camera,0,quality,(tile,opts,key) => {
      const before = round53(tile,opts);
      const after = buildBuildings(tile,opts);
      assert.equal(meshDigest(after),meshDigest(before),quality+' '+key+' '+camera.name);
      assert.equal(meshDigest(after),meshDigest(round54(tile,opts)),quality+' '+key+' '+camera.name);
      return after;
    });
  }
});

onlyWithBake('High and Ultra physically cover their requested L0 apertures and preserve draw groups', async t => {
  const streetPasses = new Map(['high','ultra'].map(quality => [quality,new Set()]));
  for (const camera of review.filter(pose => controls.has(pose.name))) {
    let high, highOpenings;
    for (const quality of ['high','ultra']) await workerControls(camera,0,quality,(tile,opts,key) => {
      high ??= sizes(round53(tile,{ ...opts, quality:'high' }));
      let street, openings, previousOpenings;
      let auditedFaces = 0;
      const tiledBonfimBalconies = [];
      const before = sizes(round54(tile,{
        ...opts, onNearWindowRevealBudget(report) { previousOpenings=report; },
      }));
      const meshes = buildBuildings(tile,{
        ...opts,
        onStreetGeometry(building,kind,{key,first,end}) {
          assert.ok(end>first && (end-first)%3===0,kind);
          streetPasses.get(quality).add(kind);
          if (building.id===1012048249 && kind==='balconies')
            tiledBonfimBalconies.push([key,(end-first)/3]);
        },
        onStreetGeometryBudget(report) { street=report; },
        onWindowFacadeCandidate(_building, wall, frontage, _cost, admitted) {
          if (quality==='high' && !(frontage.priority>0)) return;
          auditedFaces++;
          assert.ok(admitted,`${quality} did not admit facade ${wall.a.join(',')}`);
        },
        onNearWindowRevealBudget(report) { openings=report; },
      });
      const after = sizes(meshes);
      assert.equal(after.groups,before.groups,quality+' '+key);
      assert.ok(street && street.used<=street.allowance,quality+' '+key);
      assert.ok(openings && openings.used<=openings.allowance,quality+' '+key);
      assert.ok(auditedFaces>0,quality+' '+key);
      if (camera.name==='porto-bonfim-street')
        assert.deepEqual(tiledBonfimBalconies,[['bld.roof.tile',quality==='high' ? 34 : 44]]);
      assert.ok(openings.selectedOpenings>=previousOpenings.selectedOpenings,quality+' '+key);
      assert.ok(openings.requestedOpenings>0 && openings.requestedOpenings<=openings.eligibleOpenings,quality+' '+key);
      assert.equal(openings.selectedOpenings+openings.coveredOpenings,openings.requestedOpenings,quality+' '+key);
      if (quality==='ultra') assert.equal(openings.requestedOpenings,openings.eligibleOpenings,quality+' '+key);
      const front = meshes.find(mesh=>mesh.key==='bld.facade').attrs.aAppearance.array;
      const frontDepth = word => !(word & (RELIEF_BACK | RELIEF_SOLID)) && (word & RICH_REVEAL_FRONT);
      assert.ok(front.some((word,i)=>i%4===0 && frontDepth(word)),quality+' '+key);
      if (quality==='high') highOpenings=openings.selectedOpenings;
      else assert.ok(openings.selectedOpenings>=highOpenings,quality+' '+key);
      const { eligibleOpenings, requestedOpenings, selectedOpenings, coveredOpenings, dedicatedTriangles,
        effectiveMultiplier } = openings;
      t.diagnostic(JSON.stringify({ camera:camera.name,key,quality,before,after,street,
        trianglesVsRound53High:after.triangles/high.triangles,
        openings:{ eligibleOpenings,requestedOpenings,selectedOpenings,coveredOpenings,dedicatedTriangles,effectiveMultiplier } }));
      return meshes;
    });
  }
  for (const [quality,kinds] of streetPasses)
    assert.deepEqual([...kinds].sort(),['balconies','bands','doors','roofEdges'],quality);
});

onlyWithBake('Round 56 replays the approved compact geometry and rich tiers change only L1 roofs', async () => {
  const camera = review.find(pose => pose.name==='odivelas-facades-street');
  for (const level of [1,2]) for (const quality of ['high','ultra'])
    await workerControls(camera,level,quality,(tile,opts,key) => {
      const before = round54(tile,opts);
      const after = buildBuildings(tile,opts);
      assert.equal(meshDigest(round56Build(tile,opts)),meshDigest(before),quality+' '+key);
      if (level===2) assert.equal(meshDigest(after),meshDigest(before),quality+' '+key);
      else assertRoofOnlyCompact(after,before,quality+' '+key);
      return after;
    });
});
