import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync,existsSync } from 'node:fs';
import { AREA,LC,PT } from '../../shared/enums.js';
import { project,tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { anchors } from '../../client/props/amenity-data.js';
import { streetSites } from '../../client/props/street-sites.js';
import { EQUIPMENT } from '../../client/props/equipment.js';
import { Mesh } from '../../client/props/mesh.js';

const box=(x,y,r)=>[x-r,y-r,x+r,y-r,x+r,y+r,x-r,y+r];
function fixture(name) {
  const [key,[[id,,x,y]]]=Object.entries(anchors).find(([,a])=>a.length===1 && a[0][1]===name &&
    a[0][0]>0 && a[0].slice(2).every(v=>v>20 && v<490));
  const [zone,i,j]=key.split('/').map(Number);
  const t=emptyTile(zone,0,i,j);
  t.landcover.cls.fill(LC.BUILTUP);
  t.areas=[{cls:AREA.PARK,rings:[box(x,y,16)]}];
  t.points=name==='street-gym'||name==='play-slide'?[]:[{kind:PT.POI_OTHER,id,x,y,z:0}];
  return {t,x,y,items:()=>streetSites(t).filter(p=>p.model===name)};
}

test('market rows need a tagged site, a paved square or frontage, and three free positions',()=>{
  const {t,x,y,items}=fixture('market-stall');
  assert.deepEqual(items(),[]);
  t.landcover.cls.fill(LC.GRASS);
  t.areas=[{cls:AREA.PLAZA,rings:[box(x,y,10)]}];
  assert.deepEqual(items(),[]);
  t.landcover.cls.fill(LC.PLAZA);
  const a=items();
  assert.equal(a.length,3);
  assert.deepEqual(a,items());
  for(const p of a.slice(1))assert.ok(Math.abs(Math.hypot(p.x-x,p.y-y)-3.36)<1e-6);
  t.points.push({kind:PT.TREE,id:17,x:x+3.36,y,z:0},{kind:PT.BENCH,id:18,x,y:y-3.36,z:0});
  assert.deepEqual(items(),[]);
  t.points.length=1;
  t.areas.push({cls:AREA.FARMLAND,rings:[box(x,y,10)]});
  assert.deepEqual(items(),[]);
  t.areas=[];
  t.mock=true;
  assert.deepEqual(items(),[]);
});

test('Chouto keeps its original camera without any isolated stall', {
  skip:!existsSync('data/tiles-v10/manifest.json')
},()=>{
  const c=JSON.parse(readFileSync('tools/qa/cameras/polish-w355-r5.json')).find(c=>c.name==='fair-market-stall');
  const t=tileReader('data/tiles-v10')(0,...tileOf(0,...project(0,c.target.lon,c.target.lat)));
  assert.ok(t);
  assert.ok(!streetSites(t).some(p=>p.model==='market-stall'));
});

test('rental, charging and recreation anchors require a positive source and free dry ground',()=>{
  for(const name of ['cycle-dock','charge-post','street-gym','play-slide']){
    const {t,x,y,items}=fixture(name);
    assert.deepEqual(items().map(p=>[p.x,p.y]),[[x,y]],name);
    if(t.points.length) {
      t.points[0].id++;
      assert.deepEqual(items(),[]);
      t.points[0].id--;
    }
    t.buildings=[{id:14,ring:box(x,y,3),height:6,baseZ:0,groundZ:0}];
    assert.deepEqual(items(),[]);
    t.buildings=[];
    t.landcover.cls.fill(LC.WATER);
    assert.deepEqual(items(),[]);
    t.landcover.cls.fill(LC.BUILTUP);
    t.mock=true;
    assert.deepEqual(items(),[]);
  }
});

test('only mapped phones and sufficiently large playground polygons get equipment',()=>{
  const t=emptyTile(0,0,0,0);
  t.landcover.cls.fill(LC.PARK);
  t.points=[{kind:PT.TELEPHONE,id:28,x:128,y:205,z:0},{kind:PT.POI_OTHER,id:4252064697,x:80,y:205,z:0}];
  t.areas=[{cls:AREA.PLAYGROUND,rings:[box(150,160,6)]}];
  assert.deepEqual(streetSites(t).map(p=>p.model),['public-phone','play-slide']);
  t.areas[0].rings=[box(150,160,10)];
  assert.deepEqual(streetSites(t).map(p=>p.model),['public-phone','play-slide','play-swings']);
  t.points[0].kind=PT.POI_OTHER;
  t.areas[0].rings.push(box(150,160,1));
  assert.deepEqual(streetSites(t),[]);
  t.areas[0].rings=[box(150,160,1)];
  assert.deepEqual(streetSites(t),[]);
  t.areas[0]={cls:AREA.PARK,rings:[box(150,160,6)]};
  assert.deepEqual(streetSites(t),[]);
});

test('street equipment retains a lighter proxy, opaque contrasting geometry and bounded triangle counts',()=>{
  for(const [name,build] of Object.entries(EQUIPMENT)) {
    const meshes=[false,true].map(far=>{
      const a=new Mesh(),b=new Mesh();
      build(a,far);build(b,far);
      assert.deepEqual(a.positions,b.positions);
      assert.deepEqual(a.colors,b.colors);
      assert.ok(a.positions.every(Number.isFinite));
      assert.ok(new Set(a.colors).size>=5);
      assert.ok(a.positions.length/9<=500,name);
      return a;
    });
    assert.ok(meshes[0].positions.length>meshes[1].positions.length,name);
  }
});
