import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {project} from '../../shared/geo.js';
import {ROAD,RF} from '../../shared/enums.js';
import {decodeTile,emptyTile} from '../../shared/tilecodec.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {THREE as geometryChecks} from '../life/three.mjs';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {build,prepare} from '../../client/infrastructure/build.js';
import {model} from '../../client/infrastructure/models.js';
import ids from '../../client/infrastructure/survey/rail.js';
import {indexSites,tileSites} from '../../client/energy/turbines.js';
import wind from '../../client/energy/wind-turbines.json' with {type:'json'};
import shots from '../../tools/qa/cameras/polish-w356-r4.json' with {type:'json'};

test('Round 4 solids are deterministic, nondegenerate and finite',()=>{
  for(const name of ['via','signvia','toll','signtoll','gantry','signgantry','screen','platform',
    'pole','contact','crossing','mast','waterTower','access']){
    const g=model(name,0,true);
    assert.deepEqual(g,model(name,0,true));
    const geo=new geometryChecks.BufferGeometry();
    geo.setIndex(g.indices);
    geo.setAttribute('position',new geometryChecks.Float32BufferAttribute(g.positions,3));
    geo.setAttribute('color',new geometryChecks.Float32BufferAttribute(g.colors,3));
    geo.computeVertexNormals();
  }
});

test('Only surveyed electric rails receive grade-following contact spans and shared poles',()=>{
  const tile=emptyTile(0,0,-1,-1);
  const r={cls:ROAD.RAIL,id:ids[0],pts:[0,50,40,50,80,50],z:[1,2,3],flags:RF.TUNNEL};
  tile.roads=[r];
  assert.equal(build(tile).data,undefined);
  r.flags=RF.BRIDGE;
  assert.equal(build(tile).data,undefined);
  r.flags=0;
  const data=build(tile).data;
  assert.equal(data.length,2);
  assert.equal(data[0][8],.025);
  assert.deepEqual(data,build(tile).data);
  r.id=-1;
  assert.equal(build(tile).data,undefined);
  const scene=new THREE.Group(),p=createInfrastructure();
  const ctx={THREE,scene,player:{e:-500,n:-500,zone:0},origin:{e:-500,n:-500}};
  p.init(ctx);
  p.onTileAdded('a',null,{zone:0,plugins:{infrastructure:data}});
  p.update(0,ctx);
  const pole=scene.children.find(m=>m.name==='infrastructure.pole');
  assert.equal(pole.count,3);
  ctx.origin.n=325;
  p.update(0,ctx);
  assert.equal(pole.position.z,325);
  p.onTileRemoved('a');
  p.update(0,ctx);
  assert.equal(pole.visible,false);
  p.dispose();
  assert.equal(scene.children.length,0);
});

test('Round 4 absolute cameras retain their target in a streamed v10 neighbourhood',t=>{
  if(!existsSync('data/tiles-v10/0'))return t.skip('Requires local national v10');
  return checkCameras();
});

async function checkCameras(){
  const turbines=indexSites(wind.turbines);
  for(const c of shots){
    const [e,n]=project(0,c.lon,c.lat),[x,y]=project(0,c.target.lon,c.target.lat);
    const kind=c.name.slice(5);
    const scene=new THREE.Group(),p=createInfrastructure();
    const ctx={THREE,scene,player:{zone:0,e,n},origin:{e,n}};
    p.init(ctx);
    let target=false;
    for(let i=Math.floor(e/512)-1;i<=Math.floor(e/512)+1;i++)
      for(let j=Math.floor(n/512)-1;j<=Math.floor(n/512)+1;j++){
        const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
        if(!existsSync(path))continue;
        const tile=decodeTile(gunzipSync(readFileSync(path)));
        await prepare(tile);
        const {data}=build(tile);
        assert.deepEqual(data,build(tile).data);
        p.onTileAdded(path,null,{zone:0,plugins:{infrastructure:data}});
        if(['caramulo','montemuro'].includes(kind))
          target ||= tileSites(turbines,tile).some(s=>Math.hypot(s.e-x,s.n-y,s.base+s.hub-c.target.h)<.1);
      }
    p.update(0,ctx);
    const active=scene.children.filter(m=>m.visible!==false);
    for(const m of active){
      if(m.name.toLowerCase()!=='infrastructure.'+kind)continue;
      const q=m.instanceMatrix.array;
      for(let i=0;i<16*m.count;i+=16){
        const dx=kind==='signvia'?-6.5:0;
        target ||= Math.hypot(q[i+12]+q[i]*dx-x,q[i+14]+q[i+2]*dx+y)<.1;
      }
    }
    const additions=active.filter(m=>!m.name.includes('-'));
    const tris=additions.reduce((sum,m)=>sum+m.geometry.index.count*m.count/3,0);
    console.log(c.name,additions.length,tris,target);
    assert.ok(target,c.name);
    assert.ok(tris<=24000 && additions.length<=8);
    assert.ok(Math.abs(c.h+Math.tan(c.pitch)*Math.hypot(x-e,y-n)-c.target.h)<.01);
    p.dispose();
  }
}
