import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {project} from '../../shared/geo.js';
import {decodeTile} from '../../shared/tilecodec.js';
import {createGrid,gridModel,spanMatrix} from '../../client/energy/grid.js';
import rows from '../../client/energy/grid.json' with {type:'json'};
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';

test('Grid contains distinct surveyed towers, unique spans and opaque deterministic solids',()=>{
  assert.equal(rows.length,21322);
  const pairs=new Set();
  for(const [i,[x,y,a,links]] of rows.entries()){
    assert.ok(Number.isFinite(x+y+a));
    for(const j of links){
      assert.ok(i!==j && rows[j]);
      const key=Math.min(i,j)+'/'+Math.max(i,j);
      assert.ok(!pairs.has(key));
      pairs.add(key);
    }
  }
  assert.equal(pairs.size,20479);
  for(const kind of ['tower','distant','wire']){
    const g=gridModel(kind);
    assert.deepEqual(g,gridModel(kind));
    assert.ok(g.positions.every(Number.isFinite) && g.colors.length===g.positions.length);
    assert.ok(g.indices.every(i=>i>=0 && i<g.positions.length/3));
  }
});

test('Catenary passes through opposed suspension points with midspan sag',()=>{
  const a={e:0,n:0,base:2,angle:0}, b={e:0,n:-320,base:18,angle:Math.PI};
  const m=spanMatrix(a,b,1,27);
  assert.ok(Math.abs(m[8])<1e-10);
  assert.equal(m[12],7.6);
  assert.equal(m[10],320);
  const wire=gridModel('wire');
  for(const [i,expected] of [[0,26.4],[6,24.4],[12,42.4]]){
    let height=0;
    for(let k=0;k<4;k++){
      const j=12*i+3*k;
      height+=(wire.positions[j+1]*m[5]+wire.positions[j+2]*m[9]+m[13])/4;
    }
    assert.ok(Math.abs(height-expected)<1e-6);
  }
  assert.equal(spanMatrix(a,a,1,27),null);
});

test('Grid handles signed tile boundaries, missing ends, LOD replacement and rebasing',()=>{
  const scene=new THREE.Group(),grid=createGrid({THREE,scene},[[-150,10,0,[1]], [150,10,0,[]]]);
  const ctx={origin:{e:0,n:0},player:{zone:0,e:0,n:0}};
  const tile=(x,level,h)=>({zone:0,level,size:512,originX:x,originY:0,terrain:{n:2,heights:[h,h,h,h]}});
  grid.add('a',tile(-512,1,10));grid.update(ctx);
  assert.equal(scene.children.length,1);
  grid.add('b',tile(0,0,5));grid.add('near',tile(-512,0,11));grid.update(ctx);
  const [tower,wire]=scene.children;
  assert.equal(tower.count,2);
  assert.equal(wire.count,6);
  assert.equal(tower.instanceMatrix.array[13],11);
  ctx.origin.e=-1024;grid.update(ctx);
  assert.equal(wire.position.x,1024);
  grid.remove('near');grid.remove('b');grid.update(ctx);
  assert.equal(tower.instanceMatrix.array[13],10);
  assert.equal(wire.visible,false);
  ctx.player.zone=1;grid.update(ctx);
  assert.equal(tower.visible,false);
  grid.dispose();
  assert.equal(scene.children.length,0);
});

test('Dense substation approach stays bounded without orphaned conductors',()=>{
  const scene=new THREE.Group(),grid=createGrid({THREE,scene},rows);
  const player={zone:0,e:-55000,n:-185000};
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
    const size=8192;
    grid.add(i+'/'+j,{level:2,zone:0,size,originX:(Math.floor(player.e/size)+i)*size,
      originY:(Math.floor(player.n/size)+j)*size,terrain:{n:2,heights:[30,30,30,30]}});
  }
  for(let i=0;i<5;i++){
    player.e+=61;
    grid.update({player,origin:player});
    const tris=scene.children.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
    assert.ok(tris<=30000);
    const wires=scene.children.find(m=>m.name==='energy.wire');
    assert.ok(wires.count>0 && wires.count%6===0);
    const towers=scene.children.filter(m=>m!==wires);
    for(let k=0;k<wires.count*16;k+=16)for(const t of [0,1]){
      const m=wires.instanceMatrix.array;
      const x=m[k+12]+t*m[k+8],z=m[k+14]+t*m[k+10];
      assert.ok(towers.some(batch=>{
        const q=batch.instanceMatrix.array;
        for(let l=0;l<batch.count*16;l+=16)
          if(Math.abs(Math.hypot(q[l+12]-x,q[l+14]-z)-7.6)<.04)return true;
        return false;
      }));
    }
  }
  grid.dispose();
});

test('Grid cameras load actual v10 spans in three instanced batches',t=>{
  if(!existsSync('data/tiles-v10/0'))return t.skip('Local v10 tiles required');
  const scene=new THREE.Group(),grid=createGrid({THREE,scene},rows);
  const shots=JSON.parse(readFileSync('tools/qa/cameras/polish-w356-r3.json'));
  for(const c of shots.filter(c=>/grid|insulators/.test(c.name))){
    const [e,n]=project(0,c.lon,c.lat);
    for(let x=Math.floor((e-2000)/512);x<=Math.floor((e+2000)/512);x++)
      for(let y=Math.floor((n-2000)/512);y<=Math.floor((n+2000)/512);y++){
        const path='data/tiles-v10/0/0/'+x+'/'+y+'.bin.gz';
        if(existsSync(path))grid.add(path,decodeTile(gunzipSync(readFileSync(path))));
      }
    grid.update({origin:{e,n},player:{zone:0,e,n}});
    const cost=scene.children.reduce((sum,m)=>sum+m.count*m.geometry.index.count/3,0);
    console.log(c.name,scene.children.map(m=>m.count),cost);
    assert.equal(scene.children.length,3);
    assert.ok(cost<20000 && scene.children.every(m=>m.visible && m.instanceMatrix.array.every(Number.isFinite)));
  }
  grid.dispose();
});
