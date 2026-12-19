import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { terrainRange, seatBuilding } from '../../client/landmarks/ilhas/building-seating.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { THREE } from './three-fixture.mjs';
import plugin from '../../client/landmarks/ilhas/plugin.js';

test('Foundation sampling covers interior peaks, diagonal crossings and courtyard exclusions',()=>{
  const square=[[-2,-2],[2,-2],[2,2],[-2,2]];
  const hole=[[-.5,-.5],[-.5,.5],[.5,.5],[.5,-.5]];
  const peak=(x,y)=>x===0 && y===0 ? 9 : 2;
  assert.deepEqual(terrainRange([square],1,peak),{min:2,max:9});
  assert.deepEqual(terrainRange([square,hole],1,peak),{min:2,max:2});
  const sample=terrainSampler({size:1,terrain:{n:2,heights:[0,7,7,0]}});
  const range=terrainRange([[[.12,.22],[.81,.22],[.8,.74],[.12,.74]]],1,sample);
  assert.equal(range.max,7);
  assert.equal(terrainRange([square],1,()=>undefined),null);
});

test('Carapacho clears the sampled L0 hillside and remains planted after remounts',
  {skip:!existsSync('data/tiles-v10')},async t=>{
    const entry=LANDMARKS.find(e=>e.id==='termas-do-carapacho');
    const {id,zone,lon,lat,rotationDeg}=entry;
    const [e,n]=project(zone,lon,lat), tile=await tileReader()(zone,e,n);
    const sample=terrainSampler(tile), u=e-tile.originX, v=n-tile.originY;
    const groundZ=sample(u,v), ctx={THREE,services:{},settings:{quality:'high'}};
    plugin.init(ctx);
    const root=createLandmark(id,{...ctx,e,n,zone,groundZ});
    const group=new THREE.Group(), key=[zone,0,tile.x,tile.y].join('/');
    group.add(root);
    root.position.set(u,groundZ,-v);
    root.rotation.y=-rotationDeg*Math.PI/180;
    try {
      const initial=root.children.map(m=>m.position.y);
      const payload={...tile,plugins:{[plugin.id]:{claims:[id]}}};
      plugin.onTileAdded(key,group,payload);
      assert.ok(root.visible);
      const rise=root.children[0].position.y-initial[0];
      assert.ok(rise>0);
      t.diagnostic('Carapacho rise '+rise.toFixed(3)+' m');
      const c=Math.cos(root.rotation.y), s=Math.sin(root.rotation.y);
      for (const model of root.children) {
        const {rings:[ring],eave}=model.userData.foundation;
        assert.equal(model.position.y,root.children[0].position.y);
        let bottom=Infinity;
        for (const mesh of model.children) {
          const p=mesh.geometry.attributes.position.array;
          for(let j=1;j<p.length;j+=3) bottom=Math.min(bottom,p[j]);
        }
        for (let i=0;i<=64;i++) for (let j=0;j<=32;j++) {
          const coord=k=>((64-i)*((32-j)*ring[0][k]+j*ring[3][k])+
            i*((32-j)*ring[1][k]+j*ring[2][k]))/2048;
          const x=coord(0),z=coord(1);
          const y=sample(u+c*x+s*z,v+s*x-c*z)-groundZ-model.position.y;
          assert.ok(y<eave-.24 && y>bottom+.34);
        }
      }
      seatBuilding(root,payload);
      assert.equal(root.children[0].position.y,initial[0]+rise);
      seatBuilding(root,{size:tile.size,terrain:{n:2,heights:Array(4).fill(groundZ)}});
      assert.deepEqual(root.children.map(m=>m.position.y),initial);
      assert.equal(root.position.y,groundZ);
    } finally {
      plugin.onTileRemoved(key);
      disposeLandmark(root);
      plugin.dispose();
    }
  });
