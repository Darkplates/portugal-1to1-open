import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyTile } from '../../shared/tilecodec.js';
import { PT, ROAD, LC } from '../../shared/enums.js';
import { streetSites } from '../../client/props/street-sites.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { paidParking } from '../../client/props/paid-parking.js';

const point=(id,kind,x,y)=>({id,kind,x,y,z:0,dir:-1,attr:0});
const house=(id,x,y)=>({id,groundZ:0,baseZ:0,height:12,ring:[x,y,x+16,y,x+16,y+12,x,y+12]});
function town(x=-171,y=-207) {
  const tile=emptyTile(0,0,x,y);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads=[{name:'Rua Pio XII',cls:ROAD.PEDESTRIAN,width:8,id:17,flags:0,
    pts:[30,120,420,120],z:[0,0]}];
  tile.buildings=Array.from({length:18},(_,i)=>house(i+1,30+21*i,129));
  return tile;
}

test('both tiers of all street tablets fit a 90 by 35 cm envelope and a short post',()=>{
  for(const [name,build] of Object.entries(FURNITURE)) {
    if(!/^(plate|wall)-/.test(name))continue;
    for(const far of [false,true]) {
      const m=new Mesh();
      build(m,far);
      const xs=[],ys=[];
      for(let i=0;i<m.positions.length;i+=3) {
        const [x,y]=m.positions.slice(i,i+2);
        if(name.startsWith('plate-') && Math.abs(x)<.05)continue;
        xs.push(x);ys.push(y);
      }
      const w=Math.max(...xs)-Math.min(...xs),h=Math.max(...ys)-Math.min(...ys);
      assert.ok(w>=.6 && w<=.9 && h>=.25 && h<=.35,name);
      if(name.startsWith('plate-')) assert.ok(Math.max(...ys)<=1.81,name);
    }
  }
});

test('a corner address wins over the post and needs the matching road',()=>{
  const t=town();
  t.buildings[5].address={street:'Rua Pio XII'};
  const a=streetSites(t).filter(p=>p.model.endsWith('-pio'));
  assert.equal(a.length,1);
  assert.equal(a[0].model,'wall-pio');
  assert.equal(a[0].y,129);
  assert.ok(a[0].z>=2.5 && a[0].z+.3<=3.5);
  t.buildings[5].address.street='Rua do Carmo';
  assert.ok(!streetSites(t).some(p=>p.model.startsWith('wall-')));
});

test('the 3 m exclusion is evaluated at the actual pole, beyond the street end search',()=>{
  const t=town();
  t.buildings=[];
  t.roads[0].pts=[30,120,510,120];
  // Block every candidate except the last northern one.
  t.points=[];
  for(const d of [5,8,11,14,18,22,26])for(const side of [-1,1]) {
    if(d===26 && side===1)continue;
    t.points.push(point(100+t.points.length,PT.BENCH,30+d,120+side*5.28));
  }
  t.buildings.push(house(90,485,129));
  const posts=()=>streetSites(t).filter(s=>s.model==='plate-pio');
  assert.equal(posts()[0].x,56);
  t.buildings.push(house(91,55,128.24));
  assert.deepEqual(posts(),[]);
  t.buildings[1]=house(91,55,128.35);
  assert.equal(posts().length,1);
});

test('operator-only machine IDs no longer qualify for a parking meter',()=>{
  const t=town();
  t.roads[0].cls=ROAD.RESIDENTIAL;
  t.points=[point(11092506609,PT.POI_OTHER,50,126),point(14015745551,PT.POI_OTHER,82,126)];
  assert.ok(!paidParking.has(11092506609) && paidParking.has(14015745551));
  assert.deepEqual(streetSites(t).filter(p=>p.model==='parking-meter').map(p=>p.x),[82]);
});

test('town spacing reserves existing bins and posts, with a per-tile budget',()=>{
  for(const [x,y,model] of [[-171,-207,'lisbon-post'],[-79,321,'bollard-stone']]) {
    const t=town(x,y);
    t.points=[point(1,PT.WASTE_BASKET,60,125),point(2,PT.BOLLARD,35,124)];
    const items=streetSites(t);
    assert.deepEqual(items,streetSites(t));
    for(const [key,min,cap,p] of [['waste-basket',48,8,t.points[0]],[model,2.45,20,t.points[1]]]) {
      const rows=items.filter(v=>v.model===key);
      assert.ok(rows.length && rows.length<=cap,key);
      for(const [i,a] of rows.entries())for(const b of [p,...rows.slice(0,i)])
        assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>=min,key);
    }
    t.roads[0].width=6;
    if(model==='lisbon-post')assert.ok(!streetSites(t).some(p=>p.model===model));
    t.landcover.cls.fill(LC.WATER);
    assert.ok(!streetSites(t).some(p=>[model,'waste-basket'].includes(p.model)));
  }
});

test('ecopontos group nearby collection points and kiosks require a mapped Lisbon point',()=>{
  const t=town();
  t.roads[0].cls=ROAD.RESIDENTIAL;
  t.points=[point(10,PT.RECYCLING,80,113),point(11,PT.RECYCLING,140,113),
    point(12,PT.RECYCLING,195,113),point(13,PT.KIOSK,268,113)];
  const a=buildProps(t,{yards:false}).instances;
  assert.equal(a.find(b=>b.model==='ecoponto').matrices.length,32);
  assert.equal(a.find(b=>b.model==='lisbon-kiosk').matrices.length,16);
  const porto=town(-79,321);
  porto.points=[t.points.at(-1)];
  assert.equal(buildProps(porto,{yards:false}).instances.find(b=>b.model==='kiosk').matrices.length,16);
  t.points=[];
  assert.ok(!buildProps(t,{yards:false}).instances.some(b=>['lisbon-kiosk','ecoponto'].includes(b.model)));
});
