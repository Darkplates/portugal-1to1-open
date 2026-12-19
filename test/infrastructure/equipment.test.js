import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {project} from '../../shared/geo.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';
import {equipment} from '../../client/infrastructure/equipment.js';
import {createInfrastructure} from '../../client/infrastructure/plugin.js';
import {model} from '../../client/infrastructure/models.js';
import {sites} from '../../client/infrastructure/sites.js';

test('Round 3 equipment uses unique OSM features and existing port-side aircraft doors',()=>{
  assert.equal(new Set(equipment.map(o=>o[9])).size,equipment.length);
  const byKind=Object.groupBy(equipment,o=>o[0]);
  assert.equal(byKind.tank.length,281);
  assert.equal(byKind.beacon.length,32);
  assert.equal(byKind.jetway.length,4);
  for(const [i,a] of byKind.tank.entries()){
    assert.ok(a[6]>0 && a[7]>0);
    for(const b of byKind.tank.slice(0,i))
      assert.ok(Math.hypot(a[1]-b[1],a[2]-b[2])>1.022*(a[6]+b[6]));
  }
  for(const [,x,y,a,h,,length] of byKind.jetway){
    assert.ok(length>15 && length<=40 && Number.isFinite(a+h));
    assert.ok(sites.some(s=>s.objects.some(([kind,e,n,yaw])=>kind==='jet' &&
      Math.hypot(e-1.86*Math.cos(yaw)-11*Math.sin(yaw)-x,n-1.86*Math.sin(yaw)+11*Math.cos(yaw)-y)<.01)));
  }
  for(const kind of ['tank','beacon','jetway','van'])for(const near of [false,true]){
    const g=model(kind,0,near);
    assert.deepEqual(g,model(kind,0,near));
    assert.ok(g.positions.every(Number.isFinite) && g.colors.length===g.positions.length);
    assert.ok(g.indices.every(i=>i>=0 && i<g.positions.length/3));
  }
});

test('Round 3 camera targets and total static submission budgets',()=>{
  const scene=new THREE.Group(),p=createInfrastructure();
  p.init({scene,THREE});
  const shots=JSON.parse(readFileSync('tools/qa/cameras/polish-w356-r3.json'));
  assert.equal(shots.length,9);
  for(const c of shots){
    const [e,n]=project(0,c.lon,c.lat);
    p.update(0,{origin:{e,n},player:{zone:0,e,n}});
    const tris=scene.children.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
    console.log(c.name,scene.children.length,tris);
    assert.ok(scene.children.length<=12 && tris<30000);
    if(/grid|insulators/.test(c.name))continue;
    const kind=/tanks/.test(c.name)?'tank':/mouth|mole/.test(c.name)?'beacon':
      /service/.test(c.name)?'van':'jetway';
    const [x,y]=project(0,c.target.lon,c.target.lat);
    assert.ok(scene.children.some(m=>{
      if(!m.name.startsWith('infrastructure.'+kind+'-'))return false;
      const data=m.instanceMatrix.array;
      for(let i=0;i<data.length;i+=16){
        const t=kind==='jetway'?.5:0;
        if(Math.hypot(e+m.position.x+data[i+12]+t*data[i]-x,n-m.position.z-data[i+14]-t*data[i+2]-y)<.02)return true;
      }
      return false;
    }),c.name);
  }
  p.dispose();
});
