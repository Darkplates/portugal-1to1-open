import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { assertRoofOnlyCompact, round56Build } from './round56-control.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

const root = new URL('../../', import.meta.url);
const cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/buildings-sample-r57.json', root)));
const mergeKey = mesh => mesh.key;
const roofMeshes = meshes => meshes.filter(mesh => mesh.key.startsWith('bld.roof.'));
const triangles = meshes => meshes.reduce((count,mesh)=>count+mesh.indices.length/3,0);

function digest(meshes) {
  const hash = createHash('sha256');
  for (const mesh of meshes) {
    hash.update(mesh.key + '\n');
    function add(label,value) {
      hash.update(label+':'+(value?.byteLength ?? -1)+'\n');
      if (value) hash.update(new Uint8Array(value.buffer,value.byteOffset,value.byteLength));
    }
    for (const key of ['positions','normals','uvs','colors','indices']) add(key,mesh[key]);
    for (const [key,{array,itemSize}] of Object.entries(mesh.attrs ?? {}).sort(([a],[b])=>a.localeCompare(b)))
      add(key+':'+itemSize,array);
  }
  return hash.digest('hex');
}

function workerInput(camera, level) {
  const zone = zoneForLonLat(camera.lon,camera.lat);
  const facadeEye = project(zone,camera.lon,camera.lat);
  const [x,y] = tileOf(level,...facadeEye);
  const readTile = (tx,ty) => {
    const file = new URL(`data/tiles-v10/${zone}/${level}/${tx}/${ty}.bin.gz`,root);
    if (existsSync(file)) return decodeTile(gunzipSync(readFileSync(file)));
  };
  const tile = readTile(x,y);
  assert.ok(tile,camera.name);
  const neighbours = [-1,0,1].flatMap(dx=>[-1,0,1].map(dy=>dx || dy ? readTile(x+dx,y+dy) : undefined)).filter(Boolean);
  const key = [zone,level,x,y].join('/');
  return {tile, request:{zone,level,x,y,key,facadeEye,distance:level ? 800 : 0,neighbours,pluginIds:['landscape']}};
}

onlyWithBake('roofscape review cells retain all reduced-tier buffers and use only existing draw groups in rich tiers', async t => {
  const changes = new Set();
  for (const camera of cameras) for (const level of [0,1,2]) {
    const {tile,request} = workerInput(camera,level);
    for (const quality of ['low','medium','high','ultra']) await buildTilePayload({...request,quality},tile,{
      ground:{buildTerrain:()=>[]}, styleRuralBuildings,
      buildings:{buildBuildings(input,opts) {
        const label = `${camera.name} ${request.key} ${quality}`;
        const before = round56Build(input,opts);
        const after = buildBuildings(input,opts);
        if (level===2 || quality==='low' || quality==='medium') {
          assert.equal(digest(after),digest(before),label);
          return after;
        }
        assert.deepEqual(after.map(mergeKey),before.map(mergeKey),label);
        if (level===1) assertRoofOnlyCompact(after,before,label);
        const previousRoofs = roofMeshes(before), currentRoofs = roofMeshes(after);
        if (digest(previousRoofs)!==digest(currentRoofs)) changes.add(quality+'/'+level);
        t.diagnostic(JSON.stringify({ camera:camera.name,key:request.key,quality,draws:after.length,
          roofTriangles:[triangles(previousRoofs),triangles(currentRoofs)] }));
        return after;
      }},
    });
  }
  assert.deepEqual([...changes].sort(),['high/0','high/1','ultra/0','ultra/1']);
});
