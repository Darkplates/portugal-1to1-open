import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import assert from 'node:assert/strict';
import { LC } from '../../shared/enums.js';
import { loadHeadland, renderMeshes } from './headland-audit.mjs';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { shelfFraction, jointRelief } from '../../client/landscape/cliff-relief.js';
import before from '../../tools/qa/cameras/polish-w356-r13.json' with {type:'json'};
import after from '../../tools/qa/cameras/polish-w356-r14.json' with {type:'json'};

test('W356 plateau contacts stay ordered through changes of height and tessellation', () => {
  for (let bands=4; bands<=16; bands++) for (let dry=9; dry<=70; dry+=.5) {
    for (const wet of [-1.35,.4]) {
      const row = i => shelfFraction(i,bands,wet,dry, -69000+dry*23,-288320);
      assert.equal(row(0),0);
      assert.equal(row(bands),1);
      for (let i=1;i<=bands;i++) assert.ok(row(i)>row(i-1),[bands,dry,i].join('/'));
      assert.ok(Math.abs(wet+(dry-wet)*row(1)-1.45)<1e-6);
      assert.ok(Math.abs((dry-wet)*(1-row(bands-1))-.54)<1e-6);
    }
  }
});

test('W356 tidal recesses and projecting ribs break up both coastal orientations', () => {
  for (const [dx,dy] of [[1,0],[0,1]]) {
    let count=0, previous=0, shadow=0, projection=0;
    for(let i=0;i<512;i++){
      const depth=y=>jointRelief(-69000+dx*i,-288320+dy*i,y,42);
      assert.equal(Math.abs(depth(0)),0);
      assert.equal(Math.abs(depth(42)),0);
      if(previous<0 && depth(15)>=0) count++;
      previous=depth(15);
      shadow=Math.max(shadow,depth(1.45)-depth(5));
      projection=Math.min(projection,previous);
    }
    assert.ok(count>=8 && count<=24 && shadow>3 && projection< -1.6);
  }
});

test('W356 dry rock aprons are deterministic, supported, budgeted and absent on open sea', () => {
  const tile=emptyTile(0,0,0,0);
  tile.terrain.heights.fill(1.25);
  tile.landcover.cls.fill(LC.ROCK);
  const mesh=buildTerrain(tile).meshes[0];
  const profiles=Array.from({length:34},(_,i)=>({id:'coastal',rock:CLIFF_ROCK.SCHIST,
    x:251.75,y:520-16*i,ux:0,uy:-1,a:28,b:28,toeA:1.25,toeB:1.25,span:16,shelf:false}));
  const render=()=>buildCliffPatch(mesh,tile,'high',undefined,[{profiles,formations:[],sand:[]}],null);
  const patch=render(), p=patch.face.positions;
  assert.deepEqual(p,render().face.positions);
  assert.ok(p.length/9+(patch.ground.indices.length-mesh.indices.length)/3<=3198);
  const lastCluster = p.slice(-216);
  for(let i=0;i<216;i+=72){
    assert.ok(lastCluster[i+1]>1.25 && lastCluster[i+10]<1.25);
    for(let j=18;j<72;j+=18) assert.deepEqual(lastCluster.slice(i,i+3),lastCluster.slice(i+j,i+j+3));
  }
  tile.landcover.cls.fill(LC.SEA);
  assert.notDeepEqual(render().face.positions.slice(-216),lastCluster);
});

onlyWithBake('W356 Odeceixe v10 supports two separated groups above the beach overlay', async () => {
  const shot=after.find(c=>c.name.endsWith('-odeceixe'));
  const {tiles}=await loadHeadland(shot.target,0);
  const surface=tiles.get('-116/-483');
  const p=renderMeshes(surface).find(m=>m.rock===CLIFF_ROCK.SCHIST).positions.slice(-432);
  assert.ok(Math.hypot(p[0]-p[216],p[2]-p[218])>=22);
  for(let i=0;i<432;i+=72){
    assert.ok(p[i+1]>.62 && p[i+10]<.56);
    for(let j=18;j<72;j+=18) assert.deepEqual(p.slice(i,i+3),p.slice(i+j,i+j+3));
  }
});

test('W356 retains the original eighteen poses and adds four absolute-height close views', () => {
  assert.deepEqual(after.slice(0,18),before.map(c=>({...c,name:c.name.replace('r13','r14')})));
  assert.equal(after.length,22);
  assert.equal(new Set(after.map(c=>c.name)).size,22);
  for(const c of after.slice(18)){
    assert.match(c.name,/-(sagres|vicente)-(water|rim)$/);
    assert.ok(c.h>0 && c.h<100 && c.eye===undefined);
  }
});
