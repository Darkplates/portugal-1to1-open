import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {project} from '../../shared/geo.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {THREE as geometryChecks} from '../life/three.mjs';
import {indexSites,tileSites} from '../../client/energy/turbines.js';
import wind from '../../client/energy/wind-turbines.json' with {type:'json'};
import {prepare,build} from '../../client/infrastructure/build.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {model} from '../../client/infrastructure/models.js';
import fittings from '../../client/infrastructure/survey/fittings.js';
import shots from '../../tools/qa/cameras/polish-w356-r6.json' with {type:'json'};
import earlier from '../../tools/qa/cameras/polish-w356-r4.json' with {type:'json'};

test('Round 6 fittings remain deterministic, bounded and unique per tile',()=>{
  const counts={},seen=new Set();
  for(const [key,rows] of Object.entries(fittings)){
    const [zone,i,j]=key.split('/').map(Number);
    for(const [kind,x,y,h,a] of rows){
      counts[kind]=(counts[kind]??0)+1;
      assert.ok(Number.isFinite(x+y+h+a));
      assert.equal(Math.floor(x/512),i);
      assert.equal(Math.floor(y/512),j);
      const id=[zone,x,y].join('/');
      assert.ok(!seen.has(id));
      seen.add(id);
    }
  }
  assert.deepEqual(counts,{relay:1123,buffer:568,seating:63,sock:28,approach:52,runlight:501,taxilight:203});
  for(const k of Object.keys(counts)){
    const g=model(k,0,true);
    assert.deepEqual(g,model(k,0,true));
    const geometry=new geometryChecks.BufferGeometry();
    geometry.setAttribute('position',new geometryChecks.Float32BufferAttribute(g.positions,3));
    geometry.setAttribute('color',new geometryChecks.Float32BufferAttribute(g.colors,3));
    geometry.setIndex(g.indices);
    geometry.computeVertexNormals();
    assert.ok(g.indices.length/3<300);
  }
  assert.notDeepEqual(model('taxilight',0,true).colors,model('runlight',0,true).colors);
});

test('Round 6 absolute views resolve loaded instances and frame the entire Ceidao rotor',async t=>{
  if(!existsSync('data/tiles-v10/0'))return t.skip('Requires local national v10');
  const turbines=indexSites(wind.turbines);
  assert.equal(shots.length,8);
  for(const shot of [...shots,earlier.find(c=>c.name==='w356-access')]){
    const [e,n]=project(0,shot.lon,shot.lat);
    const [x,y]=project(0,shot.target.lon,shot.target.lat);
    const kind=shot.name.slice(5);
    const r=Math.hypot(e-x,n-y,shot.h-shot.target.h);
    assert.ok(Math.hypot(e-x-r*Math.cos(shot.pitch)*Math.sin(shot.yaw),
      n-y+r*Math.cos(shot.pitch)*Math.cos(shot.yaw),shot.h-shot.target.h+r*Math.sin(shot.pitch))<.01);
    const scene=new THREE.Group(),p=createInfrastructure();
    const ctx={THREE,scene,player:{zone:0,e,n},origin:{e,n}};
    p.init(ctx);
    let turbine;
    for(let i=Math.floor(e/512)-1;i<=Math.floor(e/512)+1;i++)
      for(let j=Math.floor(n/512)-1;j<=Math.floor(n/512)+1;j++){
        const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
        if(!existsSync(path))continue;
        const tile=decodeTile(gunzipSync(readFileSync(path)));
        await prepare(tile);
        const {data}=build(tile);
        assert.deepEqual(data,build(tile).data);
        p.onTileAdded(path,null,{zone:0,plugins:{infrastructure:data}});
        turbine??=tileSites(turbines,tile).find(site=>Math.hypot(site.e-x,site.n-y)<6);
      }
    p.update(0,ctx);
    const meshes=scene.children.filter(m=>m.visible!==false&&!m.name.includes('-'));
    const triangles=meshes.reduce((s,m)=>s+m.count*m.geometry.index.count/3,0);
    assert.ok(meshes.length<=8&&triangles<=24000);
    console.log(shot.name,meshes.length,triangles);
    if(kind==='ceidao'||kind==='access'){
      const {base,hub,radius}=turbine;
      if(kind==='ceidao')assert.ok(Math.abs(base+hub-shot.target.h)<.01);
      // Conservative rotating disc bound with nacelle offset at 60 degree vertical FoV.
      const distance=Math.hypot(turbine.e-e,turbine.n-n,base+hub-shot.h);
      const miss=Math.hypot(turbine.e-x,turbine.n-y,base+hub-shot.target.h);
      assert.ok(miss+Math.hypot(radius,6)<distance*.5,shot.name);
    }else{
      assert.ok(Math.abs(r-(kind.endsWith('light')?15:50))<.01);
      const m=meshes.find(m=>m.name==='infrastructure.'+kind);
      assert.ok(m,kind);
      const q=m.instanceMatrix.array;
      let found=false;
      for(let i=0;i<16*m.count;i+=16)found||=Math.hypot(q[i+12]-x,q[i+14]+y)<.04;
      assert.ok(found,kind);
    }
    p.dispose();
  }
});
