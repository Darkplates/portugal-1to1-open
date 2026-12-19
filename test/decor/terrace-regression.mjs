import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { buildProps } from '../../client/props/build.js';
import * as buildings from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { prepareLakes } from '../../client/ocean/lake-mesh.js';
import { build } from '../../client/decor/build.js';
import { createDecorPlugin } from '../../client/decor/plugin.js';

// Replay the two terrace contracts on the same live ground. Round 8
// supplied anonymous tables, round 9 added a host ID and timed lights.
export async function terraceRegression(t,THREE,canvasFactory) {
  if (!existsSync('data/tiles-v10')) return t.skip('Local v10 tiles unavailable');
  const read=tileReader('data/tiles-v10');
  const cameras=round=>JSON.parse(readFileSync('tools/qa/cameras/polish-w353-r'+round+'.json'));
  const views=cameras(10);
  assert.deepEqual(views,cameras(9));
  for (const [subject,id,expected] of [['7659317960',7659317960,1],['7677828372',7677828372,2],
    ['almedina-square-night',2534386441,3]]) {
    const c=views.find(view=>view.name.includes(subject));
    const zone=zoneForLonLat(c.lon,c.lat),[e,n]=project(zone,c.lon,c.lat);
    const [x,y]=tileOf(0,e,n),tile=read(zone,x,y),key=[zone,0,x,y].join('/');
    const {originX,originY}=tile;
    const config={key,zone,x,y,level:0,quality:'high'};
    await Promise.all([prepareCoast(tile),ground.prepareWaterfront(tile),prepareLakes(tile)]);
    const {meshes}=await buildTilePayload(config,tile,{ground,buildings});
    const {instances}=buildProps(tile,{...config,detail:1,yards:false});
    const {data}=build(tile,config);
    const targets=data.placements.filter(p=>p.kind==='terrace' && p.pointId===id).map(p=>p.mounts[0].anchor);
    assert.equal(targets.length,expected,c.name);
    for (const round of [8,9]) {
      const group=new THREE.Object3D(),camera=new THREE.Object3D();
      group.position.set(originX-e,0,n-originY);
      camera.position.set(0,c.h,0);
      for (const {key,positions,indices} of meshes) group.add({userData:{meshKey:key},
        geometry:{attributes:{position:{array:positions}},index:{array:indices}}});
      const decor=round===9 ? data : {...data,placements:data.placements.map(p=>
        p.kind==='terrace' ? {...p,pointId:undefined} : p)};
      const plugin=createDecorPlugin({canvasFactory});
      const night=c.time===23 ? 1 : 0;
      const ctx={THREE,camera,settings:{quality:'high',date:new Date(c.date+'T'+(c.time-1)+':00:00Z')},
        uniforms:{uNight:{value:night}},services:{}};
      await plugin.init(ctx);
      plugin.onTileAdded(key,group,{...config,originX,originY,size:tile.size,instances,plugins:{decor}});
      const fitted=ctx.services.streetFurniture.decor(key);
      const tables=fitted.near.filter(q=>q.kind==='terrace' && targets.some(a=>
        Math.hypot(q.anchor.x-a.x,q.anchor.y-a.y)<.01));
      assert.equal(tables.length,expected,c.name);
      for (const light of [night,1-night,night]) {
        ctx.uniforms.uNight.value=light;
        plugin.update(0,ctx);
        const batches=group.children.slice(meshes.length);
        let visible=0;
        for (const table of tables) {
          const a=table.anchor,dx=a.x+originX-e,dy=a.y+originY-n;
          assert.ok(dy*Math.cos(c.yaw)-dx*Math.sin(c.yaw)>.6*Math.hypot(dx,dy));
          assert.ok(table.parasol && table.people.length===2);
          assert.equal(round===9,table.pointId===id);
          // Four feet, three umbrella parts, fourteen chair parts. The
          // square proxy top is collapsed and replaced by a round top.
          for (const [b,i] of table.refs.slice(1)) {
            const mesh=batches[b],m=mesh.instanceMatrix.array;
            if (mesh.visible && i<mesh.count && m[16*i+5]>.01) visible++;
          }
          const circles=batches.find(m=>m.name==='decor.cylinder' && m.visible);
          for (let i=0;i<circles.count*16;i+=16) {
            const m=circles.instanceMatrix.array;
            if (Math.abs(m[i+5]-.05)<.001 && Math.abs(m[i+13]-a.h-.72)<.001 &&
              Math.hypot(m[i+12]-a.x,m[i+14]+a.y)<.001) visible++;
          }
        }
        assert.equal(visible,22*expected,c.name+' r'+round);
        if (light!==night) t.diagnostic(c.name+' r'+round+' visible furniture instances '+visible);
      }
      plugin.onTileRemoved(key);
      plugin.dispose();
    }
  }
}
