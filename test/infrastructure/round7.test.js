import test from 'node:test';
import assert from 'node:assert/strict';
import {project} from '../../shared/geo.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {sites} from '../../client/infrastructure/sites.js';
import {equipment} from '../../client/infrastructure/equipment.js';
import {model} from '../../client/infrastructure/models.js';
import fittings from '../../client/infrastructure/survey/fittings.js';
import shots from '../../tools/qa/cameras/polish-w356-r7.json' with {type:'json'};

function harness(){
  const scene=new THREE.Group(),plugin=createInfrastructure();
  const ctx={THREE,scene,player:{zone:0,e:0,n:0},origin:{e:0,n:0}};
  plugin.init(ctx);
  return {scene,plugin,move(e,n,zone=0){
    ctx.player={e,n,zone};
    plugin.update(0,ctx);
    return scene.children.filter(m=>m.visible!==false);
  }};
}

test('Round 7 overlap decisions are stable across tile order, rebases and removal',()=>{
  const row=(k,x,y,a=0)=>[k,x,y,0,a,1,1,1,0];
  const tiles={
    a:[row('mast',510,20),row('platform',506,55),row('crossing',510,80),row('gantry',508,120)],
    b:[row('mast',515,21),row('platform',515,55),row('platform',515,62),row('crossing',515,81),
       row('gantry',514,120),row('gantry',514,126)]
  };
  for(const order of ['ab','ba']){
    const {plugin,move}=harness();
    for(const key of order)plugin.onTileAdded(key,null,{zone:0,plugins:{infrastructure:tiles[key]}});
    const result=x=>Object.fromEntries(move(x,35).map(m=>[m.name.split('.')[1],
      Array.from({length:m.count},(_,i)=>m.instanceMatrix.array[i*16+12]).sort()]));
    for(const x of [400,620])assert.deepEqual(result(x),{
      mast:[510],platform:[506,515],crossing:[510],gantry:[508,514]
    });
    plugin.onTileRemoved('a');
    assert.deepEqual(result(620),{mast:[515],platform:[515,515],crossing:[515],gantry:[514,514]});
    plugin.dispose();
  }
});

test('Round 7 distant container profiles keep their near skyline and retaining edges',()=>{
  for(let variant=0;variant<4;variant++){
    const near=model('stack',variant,true),far=model('stack',variant&1,false);
    assert.ok(far.indices.length<near.indices.length);
    for(const g of [near,far]){
      assert.equal(Math.min(...g.positions.filter((_,i)=>i%3===1)),-2.8);
    }
    function roof(g,x,z){
      for(let i=0;i<g.positions.length;i+=12){
        const p=g.positions.slice(i,i+12);
        if(p[1]<=0||![4,7,10].every(j=>p[j]===p[1]))continue;
        if(p[0]<x&&x<p[3]&&p[8]<z&&z<p[2])return [p[1],...g.colors.slice(i,i+3)];
      }
    }
    for(const x of [-15,-9,-3,3,9,15])for(const z of [-5,-2,0,2,5]){
      const cell=roof(near,x,z);
      assert.ok(cell);
      assert.deepEqual(cell,roof(far,x,z));
    }
  }
});

test('Round 7 port and apron controls stay bounded without losing surveyed placements',()=>{
  const {plugin,move}=harness();
  const rows=sites.filter(s=>s.z===0).flatMap(s=>s.objects).concat(equipment.filter(r=>r[8]===0));
  const controls=[...shots.map(s=>project(0,s.lon,s.lat)),
    ...rows.filter((r,i)=>i%8===0).map(r=>r.slice(1,3))];
  for(const [e,n] of controls){
    // A zone switch forces reevaluation at the exact sample.
    move(0,0,4);
    const meshes=move(e,n);
    const expected=rows.filter(([k,x,y])=>{
      const limit=['ship','tanker','crane'].includes(k)?3600:k==='tank'?1800:
        k==='beacon'?900:k==='van'?700:k==='jetway'?1100:2300;
      return Math.hypot(e-x,n-y)<=limit;
    });
    assert.equal(meshes.reduce((s,m)=>s+m.count,0),expected.length,[e,n].join('/'));
    assert.ok(meshes.length<=12);
    assert.ok(meshes.reduce((s,m)=>s+m.count*m.geometry.index.count/3,0)<30000);
  }
  plugin.dispose();
});

test('Round 7 camera axes and conservative relay spacing',()=>{
  assert.equal(new Set(shots.map(s=>s.name)).size,36);
  for(const shot of shots){
    assert.ok(!('eye' in shot));
    const [e,n]=project(0,shot.lon,shot.lat),[x,y]=project(0,shot.target.lon,shot.target.lat);
    const d=Math.hypot(x-e,y-n);
    assert.ok(Math.hypot(x-e+d*Math.sin(shot.yaw),y-n-d*Math.cos(shot.yaw),
      shot.target.h-shot.h-d*Math.tan(shot.pitch))<.02,shot.name);
  }
  const relays=Object.values(fittings).flat().filter(o=>o[0]==='relay').sort((a,b)=>a[1]-b[1]);
  for(let i=0;i<relays.length;i++)for(let j=i+1;j<relays.length&&relays[j][1]-relays[i][1]<110;j++)
    assert.ok(Math.hypot(relays[i][1]-relays[j][1],relays[i][2]-relays[j][2])>=110);
});
