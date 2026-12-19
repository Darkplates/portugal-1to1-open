import assert from 'node:assert/strict';
import test from 'node:test';
import { LC, PT } from '../../shared/enums.js';
import { addPublicArt } from '../../client/decor/public-art.js';
import { collector, PRESETS, TRIANGLES } from '../../client/decor/batches.js';
import { makeSites } from '../../client/decor/sites.js';
import { fitDecor, statueMask } from '../../client/decor/placement.js';

function run(points,extra={},config=PRESETS.high) {
  const tile={points,roads:[],buildings:[],mock:true,...extra};
  const out=collector(config);
  addPublicArt(tile,makeSites(tile),out);
  return out.finish();
}
const point=(id,form,x=20+id*4,y=30)=>({id,x,y,z:8,kind:PT.POI_OTHER,
  tags:{tourism:'artwork',artwork_type:form}});
const wall={id:101,baseZ:8,groundZ:8,height:9,ring:[20,30,40,30,40,40,20,40]};

test('Art stays on the mapped face and a plaque carries only its OSM name',()=>{
  const plaque={...point(2,null,37,29.89),kind:PT.MEMORIAL,
    tags:{historic:'memorial',memorial:'plaque',name:'A Luís de Camões',description:'omit'}};
  const points=[point(1,'mural'),plaque,point(3,'graffiti',31,29.65),
    point(4,'street_art',40,40),point(5,'mural',50,30)];
  const data=run(points,{buildings:[wall]});
  assert.deepEqual(data.placements.map(p=>[p.pointId,p.hostId,p.wallMounted]),[[1,101,true],[2,101,true]]);
  assert.deepEqual(data.labels.map(l=>[l.title,l.subtitle]),[['A Luís de Camões','']]);
  assert.equal(data.placements[0].width,6.4);
  assert.equal(fitDecor(data,()=>-Infinity).artwork.length,2);
  assert.equal(run(points).draws,0);
});

test('Mapped forms, dimensions, blank plaques and exclusions survive permutations',()=>{
  const points=['statue','bust','sculpture','fountain'].map((type,i)=>point(i+1,type));
  points[0].tags.width='2.35';
  points.push({...point(5,'bust'),kind:PT.CROSS},{...point(6),tags:{historic:'wayside_cross'}},
    {...point(7),tags:{historic:'memorial'}},{...point(8,'bust'),tags:{...points[1].tags,indoor:'yes'}},
    {...point(9),kind:PT.MEMORIAL,tags:undefined});
  const data=run(points);
  assert.deepEqual(data,run([...points].reverse()));
  assert.deepEqual(data.placements.map(p=>p.type),['statue','bust','sculpture','memorial']);
  assert.equal(data.placements[0].width,2.35);
  assert.equal(data.labels.length,0);
  assert.equal(run(points,{landcover:{n:1,cls:[LC.WATER]}}).draws,0);
});

test('Plinth and inscription move together, rejection leaves no claim or orphan label',()=>{
  const data=run([{...point(1,'bust'),kind:PT.STATUE,name:'OSM'}]);
  const before=structuredClone(data);
  const fit=fitDecor(data,()=>8.25);
  assert.equal(fit.labels[0].h,data.labels[0].h+.25);
  assert.deepEqual(fit.artwork[0].proxy,{x:24,y:30});
  for (const bad of [fitDecor(data,()=>-Infinity),fitDecor(data,()=>8,()=>false)]) {
    assert.equal(bad.draws,0);
    assert.equal(bad.triangles,0);
    assert.equal(bad.artwork,undefined);
  }
  assert.deepEqual(data,before);
});

test('Props replacement is reversible and keeps unrelated instance colours and source arrays intact',()=>{
  const source=new Float32Array(32);
  source[12]=24; source[14]=-30; source[28]=53; source[30]=-60;
  const colors=new Uint8Array([0,1,2,3,4,5]);
  const mesh={userData:{meshKey:'prop.statue'},count:2,instanceMatrix:{array:source,itemSize:16},
    instanceColor:{array:colors,itemSize:3}};
  const mask=statueMask({children:[mesh]},[{proxy:{x:24,y:30}}]);
  for (let i=0;i<2;i++) {
    mask(true);
    assert.equal(mesh.count,1);
    assert.equal(mesh.instanceMatrix.array[12],53);
    assert.equal(mesh.instanceColor.array[0],3);
    assert.equal(source[12],24);
    assert.equal(colors[0],0);
    mask(false);
    assert.equal(mesh.count,2);
    assert.equal(mesh.instanceMatrix.array,source);
    assert.equal(mesh.instanceColor.array,colors);
  }
});

test('Art admission respects the shared instance, draw and atlas budgets',()=>{
  const points=Array.from({length:25},(_,i)=>({...point(i,'statue'),name:'OSM'}));
  for (const preset of Object.values(PRESETS)) {
    const data=run(points,{},preset);
    assert.equal(data.placements.length,12);
    assert.ok(data.draws<=20 && data.triangles<=preset.triangles && data.labels.length<=preset.labels);
    assert.equal(data.triangles,data.batches.reduce((n,b)=>n+TRIANGLES[b.model]*b.matrices.length/16,data.labels.length*2));
  }
  assert.equal(run(points,{},{...PRESETS.low,triangles:80}).draws,0);
});
