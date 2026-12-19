import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {project} from '../../shared/geo.js';
import {decodeTile} from '../../shared/tilecodec.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {THREE as checks} from '../life/three.mjs';
import {build,prepare} from '../../client/infrastructure/build.js';
import {model} from '../../client/infrastructure/models.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import shots from '../../tools/qa/cameras/polish-w356-r5.json' with {type:'json'};
import {raster} from './raster.mjs';

const reference=process.env.W356_R4_MODEL?
  (await import(pathToFileURL(process.env.W356_R4_MODEL))).model:null;

test('Round 5 opaque solids stay deterministic and within per-instance budgets',()=>{
  for(const [name,budget] of Object.entries({beacon:560,substation:2000,contact:96,pole:108,crossing:510})){
    const g=model(name,0,true);
    assert.deepEqual(g,model(name,0,true));
    const geometry=new checks.BufferGeometry();
    geometry.setAttribute('position',new checks.Float32BufferAttribute(g.positions,3));
    geometry.setAttribute('color',new checks.Float32BufferAttribute(g.colors,3));
    geometry.setIndex(g.indices);
    geometry.computeVertexNormals();
    assert.ok(g.indices.length<=budget*3);
    if(name==='substation')for(let i=0;i<g.positions.length;i+=3){
      assert.ok(Math.abs(g.positions[i])<=16&&Math.abs(g.positions[i+2])<=11);
    }
  }
  assert.notDeepEqual(model('beacon',0,true).colors,model('beacon',1,true).colors);
});

// Apply the actual submitted transforms around the target. Include the two
// endpoint supports even if the neighbouring spans share their instances.
function isolate(parts,source){
  const positions=[],indices=[],colors=[];
  for(const {name,variant,m} of parts){
    if(source===reference&&name==='substation')continue;
    const g=source(name,variant,true),base=positions.length/3;
    for(let i=0;i<g.positions.length;i+=3){
      const [x,y,z]=g.positions.slice(i,i+3);
      for(let j=0;j<3;j++)positions.push(x*m[j]+y*m[j+4]+z*m[j+8]+m[12+j]);
    }
    for(const i of g.indices)indices.push(i+base);
    colors.push(...g.colors);
  }
  return {positions,indices,colors};
}

test('Round 5 cameras submit the surveyed target and retain contrast at 50 m',async t=>{
  if(!existsSync('data/tiles-v10/0'))return t.skip('Requires local national v10');
  assert.equal(shots.length,11);
  for(const shot of shots){
    const [e,n]=project(0,shot.lon,shot.lat);
    const [x,y]=project(0,shot.target.lon,shot.target.lat);
    const range=Math.hypot(e-x,n-y,shot.h-shot.target.h);
    assert.ok(Math.abs(range-(shot.name.endsWith('centro')?200:50))<.01);
    assert.ok(Math.hypot(e-x-range*Math.cos(shot.pitch)*Math.sin(shot.yaw),
      n-y+range*Math.cos(shot.pitch)*Math.cos(shot.yaw),
      shot.h-shot.target.h+range*Math.sin(shot.pitch))<.01);
    const scene=new THREE.Group(),p=createInfrastructure();
    const ctx={THREE,scene,player:{zone:0,e,n},origin:{e:x,n:y}};
    p.init(ctx);
    for(let i=Math.floor(e/512)-1;i<=Math.floor(e/512)+1;i++)
      for(let j=Math.floor(n/512)-1;j<=Math.floor(n/512)+1;j++){
        const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
        if(!existsSync(path))continue;
        const tile=decodeTile(gunzipSync(readFileSync(path)));
        await prepare(tile);
        const {data}=build(tile);
        assert.deepEqual(data,build(tile).data);
        p.onTileAdded(path,null,{zone:0,plugins:{infrastructure:data}});
      }
    p.update(0,ctx);
    const kind=shot.name.includes('light-')?'beacon':shot.name.includes('cross-')?'crossing':
      shot.name.includes('yard-')?'substation':'contact';
    let draws=0,tris=0;
    const parts=[],poles=[];
    for(const mesh of scene.children){
      if(mesh.visible===false)continue;
      if(!mesh.name.includes('-')){draws++;tris+=mesh.count*mesh.geometry.index.count/3;}
      const [name,v]=mesh.name.slice('infrastructure.'.length).split('-');
      if(name!==kind&&name!=='pole')continue;
      const data=mesh.instanceMatrix.array;
      for(let i=0;i<mesh.count;i++){
        const m=Array.from(data.slice(i*16,i*16+16));
        m[12]+=mesh.position.x;m[13]+=mesh.position.y-shot.target.h;m[14]+=mesh.position.z;
        if(name==='pole')poles.push({name,m,variant:0});
        else if(Math.hypot(m[12],m[14])<.1)parts.push({name,m,variant:Number(v)||0});
      }
    }
    assert.ok(draws<=8&&tris<=24000);
    assert.equal(parts.length,1,shot.name);
    if(kind==='contact'){
      const m=parts[0].m;
      for(const sign of [-20,20]){
        const pole=poles.find(p=>Math.hypot(p.m[12]-sign*m[0],p.m[14]-sign*m[2])<.12);
        assert.ok(pole,shot.name);
        parts.push(pole);
      }
    }
    const after=isolate(parts,model),before=reference&&isolate(parts,reference);
    const counts=[10,50,200].map(d=>{
      const view=[0,0,0,shot.yaw,-shot.pitch],pixels=raster(view,d,after);
      const old=before&&raster(view,d,before);
      const count=pixels.reduce((sum,c,i)=>sum+(c!==(old?.[i]??0)),0);
      assert.ok(count>0,shot.name+' '+d);
      if(d===50){
        const painted=pixels.filter(c=>c!==0);
        const tones=new Set(painted);
        assert.ok(painted.length>100&&tones.size>=3,shot.name);
      }
      return (100*count/pixels.length).toFixed(4);
    });
    console.log(shot.name,draws,tris,before?'delta':'coverage',...counts);
    p.dispose();
  }
});
