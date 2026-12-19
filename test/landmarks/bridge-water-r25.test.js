import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { serialize } from 'node:v8';
import { hasBake, hasHistory, test } from './bake.mjs';
import { project, tileOf } from '../../shared/geo.js';
import {
  behindBridgeWater, bridgeCameras, comparePixels, makeRevisionReader, MASTER, replayBridge,
} from './bridge-r25-evidence.mjs';

// The comparison replays the master revision from Git history, which a source-only copy does not have.
const history=hasBake && hasHistory;
const skip=!history && 'Needs the v10 bake and the Git history of the master revision';
const before=history ? await makeRevisionReader(MASTER) : null;
const after=history ? await makeRevisionReader() : null;

function waterDigest(meshes) {
  const hash=createHash('sha256');
  const bytes=array=>hash.update(ArrayBuffer.isView(array)
    ? Buffer.from(array.buffer,array.byteOffset,array.byteLength) : '-');
  for(const mesh of meshes.filter(mesh=>mesh.key==='gnd.water' || mesh.key.startsWith('ocean.'))) {
    hash.update(mesh.key);
    for(const field of ['positions','normals','indices','uvs'])bytes(mesh[field]);
    for(const [name,value] of Object.entries(mesh.attrs??{}).sort()) {
      hash.update(name+'/'+value.itemSize+'/'+Boolean(value.normalized));
      bytes(value.array);
    }
  }
  return hash.digest('hex');
}

test('round 22 crossings preserve the master water buffers from L0 through L2', { skip }, async t=>{
  for(const pose of bridgeCameras.filter(c=>c.name.includes('-near-'))) {
    const [e,n]=project(0,pose.target.lon,pose.target.lat);
    let sampledWater=0;
    for(let level=0;level<=2;level++) {
      const [tx,ty]=tileOf(level,e,n);
      for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++) {
        const master=await before(x,y,level), candidate=await after(x,y,level);
        assert.equal(waterDigest(candidate.meshes),waterDigest(master.meshes),pose.name+' tile '+[level,x,y]);
        // The coastal source has unrelated changes in the Douro parent
        // atlas. The Tagus and Guadiana problem views have local L0 water.
        if (level===0 && /carmona|leziria|guadiana/.test(pose.name))
          assert.ok(serialize(candidate.payload.plugins.ocean).equals(serialize(master.payload.plugins.ocean)),
            pose.name+' ocean coverage '+[level,x,y]);
        if(master.meshes.some(mesh=>mesh.key==='gnd.water'))sampledWater++;
      }
    }
    assert.ok(sampledWater>3,pose.name+' water fixtures');
    t.diagnostic(pose.name+' retains '+sampledWater+' native water tiles');
  }
});

const openBays = [
  [[304,212],[336,214],[352,210],[416,211],[448,214],[480,212]],
  [[336,213],[368,213],[384,214],[400,214],[416,211],[464,212]],
];

for (const [view,pose] of bridgeCameras.filter(c=>c.name.includes('carmona')).entries()) {
  test(pose.name+' keeps master water colour beyond the truss and through open bays',{ skip },async t=>{
    const base=await replayBridge(pose,before), current=await replayBridge(pose,after,{candidate:true});
    // A solid member can project several hundred metres behind its real
    // station on the water seen by the camera. The distant sample begins
    // beyond the independently bounded 19 m steel silhouette.
    const distant=behindBridgeWater(pose,base,view===0?437:238);
    assert.ok(distant.length>400);
    const gaps=openBays[view].map(([x,y])=>y*base.width+x);
    for(const i of gaps) assert.equal(base.surfaceKeys[base.hits[i]],'water','open-bay water reference');
    const result=comparePixels(base,current,[...distant,...gaps]);
    assert.equal(result.covered,0,'opaque surface outside the legitimate steelwork');
    assert.ok(result.max<=2,'water RGB difference '+result.max+'/255');
    t.diagnostic(result.total+' water pixels, maximum difference '+result.max+'/255');
  });
}
