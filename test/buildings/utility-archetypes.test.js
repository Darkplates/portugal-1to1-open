import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { ARCH, BF, ROOF, STYLE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { building } from './fixture.js';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

const opts = { detail:1, quality:'high', infillPlan:[] };
const tile = { level:0, zone:0, x:0, y:0, originX:0, originY:0, size:512 };
const rect = (x,y,w,d) => Float32Array.of(x,y,x+w,y,x+w,y+d,x,y+d);
const record = (archetype, overrides = {}) => building({ archetype, flags:0, style:STYLE.SUBURBAN_GENERIC,
  height:10, roofShape:ROOF.FLAT, roofHeight:0, ring:rect(0,0,50,40), ...overrides });
const build = (buildings, changes) => buildBuildings({...tile,buildings},{...opts,...changes});
const count = meshes => meshes.reduce((n,m)=>n+m.indices.length/3,0);
const wall = meshes => meshes.find(m=>m.attrs?.aFinish);
const roof = meshes => meshes.find(m=>m.key.startsWith('bld.roof.'));
const hash = data => createHash('sha256').update(JSON.stringify(data)).digest('hex');

for (const name of ['INDUSTRIAL_SHED','AGRICULTURAL','GARAGE_SHED','RETAIL_BOX','SPORTS_HALL',
  'SCHOOL','HOSPITAL','MARKET_HALL','TRANSPORT','HOTEL']) {
  test(name+' uses one entrance, retains footprint, material and top, and repeats exactly', () => {
    const b = record(ARCH[name]);
    const original = structuredClone(b);
    const reference = build([b],{utilityDetails:false});
    const result = build([b]);
    assert.deepEqual(result,build([b]));
    assert.deepEqual(b,original);
    const tags = wall(result).attrs.aFinish.array;
    assert.equal(tags.filter(n=>n&32).length,4);
    assert.ok(tags.some(n=>n&16));
    assert.deepEqual(tags.map(n=>n&15),wall(reference).attrs.aFinish.array);
    const footprint = m => wall(m).positions.filter((_,i)=>i%3!==1);
    assert.deepEqual(footprint(result),footprint(reference));
    if (name==='SPORTS_HALL') {
      assert.equal(roof(result).key,'bld.roof.tile');
      assert.ok(roof(result).positions.some((n,i)=>i%3===1 && n<30));
    }
    assert.equal(Math.max(...roof(result).positions.filter((_,i)=>i%3===1)),30);
    assert.ok(count(result)<=1.15*count(reference));
    const words = roof(result).attrs.aRoofFinish.array;
    if (name==='HOSPITAL') assert.ok(words.some(v=>v>=40000));
    if (/SHED|AGRICULTURAL|RETAIL|SPORTS|MARKET/.test(name)) assert.ok(words.some(v=>v>=34000 && v<40000));
    assert.deepEqual(build([b],{detail:0}),build([b],{detail:0,utilityDetails:false}));
    assert.deepEqual(build([b],{quality:'low'}),reference);
  });
}

test('small and courtyard hospitals have no helipad and protected buildings keep the old finish',()=>{
  for (const change of [{ring:rect(0,0,20,20)}, {holes:[Float32Array.of(20,15,20,25,30,25,30,15)]}]) {
    const meshes = build([record(ARCH.HOSPITAL,change)]);
    assert.ok(roof(meshes).attrs.aRoofFinish.array.every(v=>v<40000));
  }
  for (const flags of [BF.HISTORIC,BF.PART]) {
    const b = record(ARCH.HOTEL,{flags});
    assert.deepEqual(build([b]),build([b],{utilityDetails:false}));
  }
});

test('sawtooth and gable roofs preserve ridge heights and sheet cues',()=>{
  for (const shape of [ROOF.GABLED, ROOF.SAWTOOTH]) {
    const meshes = build([record(ARCH.INDUSTRIAL_SHED,{roofShape:shape,roofHeight:2})]);
    const r = roof(meshes);
    assert.equal(r.key,'bld.roof.tile');
    assert.ok(r.attrs.aRoofFinish.array.every(n=>n>=34000));
    assert.deepEqual([...new Set(r.positions.filter((_,i)=>i%3===1))].sort(),[28,30]);
  }
});

test('projecting canopies share the W340 clip anchor and respect the 250 metre boundary',()=>{
  const b = record(ARCH.SCHOOL);
  const neighbour = record(ARCH.GENERIC,{id:2,ring:rect(60,0,20,20)});
  const fitting = x => build([b,neighbour],{detailCenter:[x,0]}).find(m=>m.key==='bld.detail');
  const canopy = fitting(275);
  assert.ok(canopy.uvs.every((v,i)=>v===(i%2?0:25)));
  assert.ok(canopy.attrs.aRoofFinish.array.every(n=>n>32768));
  assert.equal(fitting(275.1),undefined);
});

test('residential digest including the W340 stream matches the pre-change capture',()=>{
  const buildings = Array.from({length:10},(_,archetype)=>building({archetype,id:archetype+1,flags:0,
    style:STYLE.LISBOA_MODERN,levels:5,height:15,roofShape:ROOF.FLAT,roofHeight:0,ring:rect(archetype*20,0,16,10)}));
  // Keep the original digest. R2 adds street bits and separates rooftop
  // anchors from balcony anchors, so also check the live utility boundary.
  assert.equal(hash(build(buildings,{modernPolish:false})),'113907d7ff9c6e7725b67bae8da45fa15c8df6fe20e8e64e6a2e7a0e6b633072');
  assert.equal(hash(build(buildings)),hash(build(buildings,{utilityDetails:false})));
});

test('industrial and public v10 sites fit the incremental High triangle budget', t=>{
  const sites = [[-83,340],[-79,339],[-142,-143],[-130,-235],[-130,-233],[22,-551],
    [33,-575],[35,-574],[37,-573],[-174,-198],[-79,330]];
  for (const [x,y] of sites) {
    const file = `data/tiles-v10/0/0/${x}/${y}.bin.gz`;
    if (!existsSync(file)) return t.skip('v10 sample unavailable');
    const local = decodeTile(gunzipSync(readFileSync(file)));
    const build = utilityDetails => buildBuildings(local,{detail:1,quality:'high',utilityDetails});
    const before = count(build(false)), after = count(build(true));
    t.diagnostic(`${x}/${y} ${before} -> ${after}`);
    assert.ok(after<=before*1.15);
  }
});

// Hash per-building indexed payloads rather than absolute vertex offsets.
// Extra utility vertices can move all subsequent records within the batch.
function residentialDigest(local, utilityDetails) {
  const ranges = [];
  const meshes = buildBuildings(local,{detail:1,quality:'high',utilityDetails,
    onGeometry(b,key,start,end) {
      if (b.archetype <= ARCH.TERRACED_HOUSE) ranges.push({id:b.id,key,start,end});
    },
  });
  const sha = createHash('sha256');
  const byKey = new Map(meshes.map(m=>[m.key,m]));
  for (const {id,key,start,end} of ranges) {
    const m = byKey.get(key);
    sha.update(JSON.stringify([id,key,end-start]));
    const indices = m.indices.subarray(start,end);
    let lo = Infinity, hi = -1;
    for (const i of indices) { lo = Math.min(i,lo); hi = Math.max(i,hi); }
    sha.update(indices.map(i=>i-lo));
    function take(array,size) {
      if (array) sha.update(array.subarray(lo*size,(hi+1)*size));
    }
    take(m.positions,3);
    take(m.normals,3);
    take(m.colors,3);
    take(m.uvs,2);
    for (const {array,itemSize} of Object.values(m.attrs ?? {})) take(array,itemSize);
  }
  return sha.digest('hex');
}

test('mixed city and dock tiles retain residential payloads with utility details enabled', t=>{
  for (const [v,z,x,y] of [[8,0,-172,-207],[8,0,-83,323],[8,0,-50,116],[8,1,-20,-44],[8,1,-21,-44],
    [10,0,-219,-211],[10,0,-172,-208],[10,0,-178,-209]]) {
    const path = `data/tiles-v${v}/${z}/0/${x}/${y}.bin.gz`;
    if (!existsSync(path)) return t.skip('City sample unavailable');
    const local = decodeTile(gunzipSync(readFileSync(path)));
    assert.equal(residentialDigest(local,true),residentialDigest(local,false),path);
  }
});
