import { test } from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { nearRoofPlan, emitNearRoof } from '../../client/buildings/near-roofs.js';
import { roofTileMaps, ROOF_MAP_SIZE, ROOF_MAP_LAYERS } from '../../client/buildings/roof-maps.js';
import { flightFinish } from '../../client/buildings/roof-flight.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { round26Cameras, savedBuildings, surfaceScene } from './round26-scene.mjs';
import { lojaReadback } from './round34-proof.mjs';
import { building } from './fixture.js';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

// These recorded geometry pins predate wall clutter (a High/Ultra detail-2 feature with its own
// budget, covered by wall-clutter.test.js), so they build with clutter off.
globalThis.PORTUGAL_WALL_CLUTTER = 0;
// Wall trim (wall-trim.js, covered by wall-trim.test.js) is likewise a later High/Ultra detail-2 pass.
globalThis.PORTUGAL_WALL_TRIM = 0;
// Quarter offices (quarter-offices.js, covered by quarter-offices.test.js) are a later High/Ultra content pass:
// these recorded pins keep the buildings as the tile maps them.
globalThis.PORTUGAL_QUARTER_OFFICES = 0;

test('packed clay and stone roof maps have deterministic albedo, normal and roughness', () => {
  const packed=roofTileMaps();
  const layerBytes=ROOF_MAP_SIZE**2*4;
  assert.equal(packed.length,layerBytes*ROOF_MAP_LAYERS);
  assert.deepEqual(packed,roofTileMaps());
  assert.notDeepEqual(packed,roofTileMaps(7));
  for(let layer=0;layer<ROOF_MAP_LAYERS;layer++){
    const current=packed.subarray(layer*layerBytes,(layer+1)*layerBytes);
    for(let channel=0;channel<4;channel++){
      const values=new Set(current.filter((_,i)=>i%4===channel));
      assert.ok(values.size>3,`${layer}/${channel}`);
    }
    if(layer) assert.notDeepEqual(current,packed.subarray((layer-1)*layerBytes,layer*layerBytes));
  }
});

test('near trim has regional eave courses and a ridge seated on the roof', () => {
  const ring=[[0,0],[10,0],[10,8],[0,8]];
  const a=[0,4,10], b=[10,4,10];
  const pitch={heightAt:([,y])=>10-Math.abs(4-y)/2,
    faces:[[...ring.slice(0,2).map(p=>[...p,8]),b,a],[a,b,...ring.slice(2).map(p=>[...p,8])]]};
  const geometry={pitch,ring,holes:[],min:0,eave:8,
    finish:{arch:ARCH.HISTORIC_TOWNHOUSE,style:STYLE.ALGARVE,rawSeed:1}};
  const south=nearRoofPlan({},geometry);
  const north=nearRoofPlan({}, {...geometry,finish:{...geometry.finish,style:STYLE.PORTO_HISTORIC}});
  assert.equal(south.courses,2);
  assert.equal(north.courses,1);
  assert.equal(south.edges.length,2);
  assert.equal(south.seams.length,1);
  const mesh={indexCount:0};
  const shoulders=[];
  const tris=emitNearRoof(mesh,south,8,8,0xd36132,50,(target,polygon)=>{
    shoulders.push(...polygon.filter(p=>Math.abs(p[1]-4)>.01));
    target.indexCount+=(polygon.length-2)*3;
  },target=>{target.indexCount+=30;});
  assert.ok(tris>6 && tris<=50);
  assert.ok(shoulders.every(p=>p[2]<pitch.heightAt(p)));
});

test('the existing Algarvian and Alentejo profiles emit their regional chimney geometry', () => {
  for(const [style,kind] of [[STYLE.ALGARVE,'pierced'],[STYLE.ALENTEJO_WHITE,'hearth']]){
    const buildings=Array.from({length:12},(_,i)=>building({
      id:77+i,ring:Float32Array.of(i*22,0,i*22+16,0,i*22+16,10,i*22,10),
      style,material:MAT.PLASTER,archetype:ARCH.RURAL_HOUSE,levels:1,flags:0,
    }));
    const chimney=[];
    buildBuildings({zone:0,x:0,y:0,level:0,size:512,originX:0,originY:0,buildings,points:[],roads:[]},{
      detail:1,quality:'high',infillPlan:[],onRegionalChimney:(_,type)=>chimney.push(type),
    });
    assert.ok(chimney.includes(kind),kind);
  }
});

export async function inspectRoofBudgets(control=process.env.W340_ROUND33) {
  const baseline=await savedBuildings(control);
  const archive=JSON.parse(readFileSync(new URL('./r34/geometry.json',import.meta.url)));
  const poses=JSON.parse(readFileSync(new URL('./r34/poses.json',import.meta.url)));
  return poses.slice(0,5).map(camera=>{
    const {e,n,owner,tiles}=surfaceScene(camera);
    const opts={quality:'high',detail:2,streamedFacadeRelief:true,detailCenter:[e-owner.originX,n-owner.originY],
      neighbours:tiles.filter(t=>t!==owner)};
    const totals=result=>({draws:result.length,triangles:result.reduce((a,b)=>a+b.indices.length/3,0)});
    return {
      name:camera.name,
      R33:baseline ? totals(baseline(owner,opts)) : archive.find(row=>row.name===camera.name).R33,
      R34:totals(buildBuildings(owner,opts)),
    };
  });
}
onlyWithBake('review owner cells preserve draw counts and the ten-percent roof geometry ceiling', async () => {
  const rows=await inspectRoofBudgets();
  assert.deepEqual(rows,JSON.parse(readFileSync(new URL('./r34/geometry.json',import.meta.url))));
  assert.ok(rows.some(row=>row.R34.triangles>row.R33.triangles));
  for(const row of rows){
    assert.equal(row.R34.draws,row.R33.draws,row.name);
    assert.ok(row.R34.triangles<=row.R33.triangles*1.10,row.name);
  }
});

test('historic clay defaults to canal and Lisbon suburbs default to Marseille', () => {
  const b={id:45,caop:{municipalityCode:'1106'},roofColor:-1};
  const resolve=(style,tags)=> {
    const finish={arch:ARCH.HISTORIC_TOWNHOUSE,style,rawSeed:441};
    flightFinish({...b,tags},{finish,pitch:{},roofShape:ROOF.HIPPED});
    return finish.marseille;
  };
  assert.equal(resolve(STYLE.LISBOA_ALFAMA_MOURARIA),false);
  assert.equal(resolve(STYLE.LISBOA_MODERN),true);
  assert.equal(resolve(STYLE.LISBOA_ALFAMA_MOURARIA,{'roof:material':'marselha'}),true);
  assert.equal(resolve(STYLE.LISBOA_MODERN,{'roof:material':'lusa'}),false);
});

test('the original Rua Augusta left-hand recesses retain illuminated stock at the street angle', () => {
  const values=lojaReadback();
  assert.ok(values.samples>6000);
  assert.ok(values.lit>=values.samples*.25, JSON.stringify(values));
  assert.ok(values.mean[1]-values.mean[0]>=8, JSON.stringify(values));
});
