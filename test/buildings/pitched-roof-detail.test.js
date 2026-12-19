import assert from 'node:assert/strict';
import test from 'node:test';
import { BF, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { ceramicRoofCode, emitPitchedDetail, pitchedDetailPlan, PITCHED_CERAMIC,
  PITCHED_CERAMIC_END } from '../../client/buildings/pitched-roof-detail.js';
import { pitchedRoof } from '../../client/buildings/roofs.js';
import { building } from './fixture.js';

const ring = [[20,20],[36,20],[36,29],[20,29]];
const row = building({id: 44,ring: Float32Array.from(ring.flat())});
const geometry = (style, shape = ROOF.HIPPED) => ({
  ring, holes: [], area: 144, roofShape: shape, eave: 30,
  pitch: pitchedRoof(ring,shape,-1,30,3,false), finish: { style, rawSeed: 20, arch: row.archetype },
});
const code = (g, b = row, style = {}) => ceramicRoofCode(b,g,style,undefined,false,false,false);

test('ordinary old rows keep their clay while tagged protected or non-ceramic roofs are excluded', () => {
  const south = geometry(STYLE.ALGARVE), north = geometry(STYLE.PORTO_HISTORIC);
  assert.ok(code(south) >= PITCHED_CERAMIC && code(south) < PITCHED_CERAMIC_END);
  assert.equal((code(south) - PITCHED_CERAMIC) & 7,0);
  assert.equal((code(north,row,{marselha:true}) - PITCHED_CERAMIC) & 7,5);
  assert.equal(code(north,{...row,flags:row.flags | BF.LANDMARK}),0);
  assert.equal(code(north,{...row,tags:{heritage:'2'}}),0);
  assert.equal(code(north,{...row,tags:{'roof:material':'metal'}}),0);
  assert.equal(ceramicRoofCode(row,north,{},undefined,true,false,false),0);
});

test('hip and ridge cap segments are real faces and each beirado course penetrates the wall', () => {
  const south = geometry(STYLE.ALGARVE);
  const plan = pitchedDetailPlan(row,south,code(south),false);
  assert.equal(plan.courses,3);
  assert.equal(plan.edges.length,4);
  assert.equal(plan.seams.filter(({a,b}) => Math.abs(a[2]-b[2]) < .02).length,1);
  assert.equal(plan.seams.filter(({a,b}) => Math.abs(a[2]-b[2]) > 1).length,4);
  const faces = [];
  emitPitchedDetail({},plan,south.eave,0xaf7252,(_,face)=>faces.push(face));
  assert.equal(faces.reduce((total,face)=>total+face.length-2,0),plan.cost);
  assert.ok(faces.flat(2).every(Number.isFinite));
  assert.ok(faces.some(face=>face.filter(p=>p[2] > 33).length === 2));
  assert.ok(faces.some(face=>face.some(p=>p[2] < south.eave-.20) &&
    face.some(p=>p[1] > 20) && face.some(p=>p[1] < 20)));
  const gable = geometry(STYLE.PORTO_HISTORIC,ROOF.GABLED);
  const simpler = pitchedDetailPlan(row,gable,code(gable),true);
  assert.equal(simpler.courses,1);
  assert.equal(simpler.edges.length,2);
  assert.equal(simpler.seams.length,1);
});

test('rich L0 and L1 use the existing roof draw and lower tiers keep compact packets unchanged', () => {
  for (const [level,detail] of [[0,2],[1,0]]) {
    const tile = { zone:0,level,size:level ? 2048 : 512,originX:0,originY:0,buildings:[row] };
    const opts = { detail, residentRoofscape:true };
    const ranges = [];
    const rich = buildBuildings(tile,{...opts,quality:'high',onPitchedRoofDetail(_,plan,range){
      ranges.push({cost:plan.cost,...range});
    }});
    const repeated = buildBuildings(tile,{...opts,quality:'high'});
    const legacy = buildBuildings(tile,{...opts,quality:'medium'});
    assert.deepEqual(rich,repeated);
    assert.deepEqual(rich.map(mesh=>mesh.key),legacy.map(mesh=>mesh.key));
    const key = level ? 'bld.roof.tile.far' : 'bld.roof.tile';
    const packed = rich.find(mesh=>mesh.key===key).attrs?.aRoofFinish.array;
    assert.ok(packed.some(value=>value>=PITCHED_CERAMIC && value<PITCHED_CERAMIC_END));
    assert.ok(packed.some(value=>value>=PITCHED_CERAMIC && ((value-PITCHED_CERAMIC) & 2) !== 0));
    assert.ok(ranges.length && ranges.every(range=>range.key===key && (range.end-range.first)/3<=range.cost));
    if (level) assert.equal(legacy.find(mesh=>mesh.key===key).attrs?.aRoofFinish,undefined);
  }
});
