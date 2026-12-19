import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, ROAD } from '../../shared/enums.js';
import { build } from '../../client/decor/build.js';
import { shutterParts } from '../../client/decor/closeup.js';
import { makeDemoTile } from '../../client/decor/demo.js';
import { dimDisplay, shopClock, shutterClosed, weeklyHours } from '../../client/decor/trading.js';
import { condenser, dryingPlaces, windowLine } from '../../client/decor/upper.js';

test('Both condenser brackets penetrate the facade and contact the housing',()=>{
  const wall={x:0,y:0,dx:1,dy:0,nx:0,ny:-1,length:10};
  const bay={at:4,centre:7,halfH:.72,pitch:2.6};
  const [unit,...parts]=condenser(wall,bay);
  assert.ok(-unit[2]-unit[6]/2<=0);
  for (const i of [0,2]) {
    const foot=parts[i], back=parts[i+1];
    assert.ok(-back[2]-back[6]/2<0 && -foot[2]-foot[6]/2<0);
    assert.equal(foot[1],back[1]);
    assert.ok(Math.abs(foot[3]+foot[5]/2-(unit[3]-unit[5]/2))<1e-6);
  }
  const line=windowLine(wall,bay,3,[0xffffff,0x555555]);
  assert.deepEqual(line,windowLine(wall,bay,3,[0xffffff,0x555555]));
  assert.equal(line.filter(p=>p[0]==='cloth' && p[6]<.1).length,4);
  assert.ok(line.every(p=>p[0]==='cloth' || Math.min(p[4],p[5])<.04));
});

test('Terracotta pot bases rest inside a supporting slab, including the June pots',()=>{
  let count=0;
  for (const scene of ['baixa','alfama']) {
    const solids=[];
    for (const {model,matrices:m,colors:c} of build(makeDemoTile(scene).tile).data.batches) {
      for (let i=0,k=0;i<m.length;i+=16,k+=3) {
        const width=Math.hypot(m[i],m[i+2]);
        solids.push({model,rgb:c[k]*65536+c[k+1]*256+c[k+2],x:m[i+12],h:m[i+13],z:m[i+14],
          w:width,height:m[i+5],d:Math.hypot(m[i+8],m[i+10]),cos:m[i]/width,sin:-m[i+2]/width});
      }
    }
    for (const p of solids.filter(s=>s.model==='cylinder' && s.rgb===0xa8563a)) {
      count++;
      assert.ok(solids.some(s=>{
        if (s.model!=='box' || Math.abs(s.h+s.height/2-p.h+p.height/2)>.001) return false;
        const dx=p.x-s.x,dz=p.z-s.z;
        return Math.abs(dx*s.cos-dz*s.sin)+p.w/2<=s.w/2+.001 &&
          Math.abs(dx*s.sin+dz*s.cos)+p.d/2<=s.d/2+.001;
      }));
    }
  }
  assert.ok(count>0);
});

test('dim displays use two lamps behind the closed grille on about two fifths of shops', t => {
  const sample = Array.from({length:10000},(_,i)=>({pointId:i+1,shutter:i%100}));
  const selected = sample.filter(dimDisplay);
  assert.ok(selected.length>3800 && selected.length<4200);
  t.diagnostic(selected.length+' of '+sample.length);
  assert.deepEqual(sample.reverse().filter(dimDisplay).reverse(),selected);
  const item = {width:3,fasciaY:2.6,anchor:{x:0,y:0,yaw:0,h:0}};
  const lights = shutterParts(item,true).filter(p=>p[0]==='lamp');
  assert.equal(lights.length,2);
  assert.ok(lights.every(p=>-p[2]<.14 && p[8]===0x563e28));
  assert.ok(!shutterParts(item,false).some(p=>p[0]==='lamp'));
});

test('service closes at local midnight and respects weekly split, overnight and 24/7 schedules', () => {
  const instant = new Date('2026-06-19T23:00:00Z');
  const mainland = shopClock(instant,0), azores = shopClock(instant,4);
  assert.deepEqual(mainland,{day:6,minute:0});
  assert.deepEqual(azores,{day:5,minute:1380});
  const {tile} = makeDemoTile('baixa');
  for (const p of tile.points) {
    if (p.tags?.amenity==='cafe') p.tags.opening_hours='Mo-Fr 09:00-14:00,18:00-02:00; Su off';
    if (p.tags?.shop==='butcher') p.tags.opening_hours='24/7';
  }
  const fronts = build(tile).data.placements.filter(p=>p.kind==='front');
  const pharmacy = fronts.find(p=>p.shop==='pharmacy');
  const cafe = fronts.find(p=>p.shop==='cafe');
  const closed = (front,clock)=>shutterClosed(front,59,1,clock);
  assert.ok(closed(pharmacy,mainland) && !closed(pharmacy,azores));
  assert.ok(!closed(cafe,mainland) && closed(cafe,{day:6,minute:120}));
  assert.ok(closed(cafe,{day:5,minute:930}) && !closed(cafe,{day:5,minute:1080}));
  assert.ok(!closed(fronts.find(p=>p.shop==='butcher'),mainland));
  assert.equal(weeklyHours('PH sunrise-sunset'),undefined);
});

test('drying lines share a street limit, avoid through roads and require historic homes', () => {
  const dry = dryingPlaces({add:()=>true});
  const road = {name:'Rua',cls:ROAD.RESIDENTIAL,width:4};
  assert.ok(!dry({...road,cls:ROAD.PRIMARY},{x:0,y:0}));
  for (const x of [0,10,20]) assert.ok(dry({...road,id:x},{x,y:0}));
  assert.ok(!dry(road,{x:40,y:0}));
  const {tile} = makeDemoTile('alfama');
  for (const b of tile.buildings) b.tags={start_date:'1985'};
  const counts = build(tile).data.counts;
  assert.ok(!counts.estendal && !counts.windowLine && !counts.laundry);
});

test('modern fittings respect known years and the marquise reuses box instances', () => {
  const {tile} = makeDemoTile('alfama');
  for (const [i,b] of tile.buildings.entries()) {
    b.archetype=ARCH.MODERN_APARTMENT;
    b.tags={start_date:'1994'};
    b.id=1000+i;
    tile.decor.houseNumbers ??= {};
    tile.decor.houseNumbers[b.id]='8';
  }
  const data = build(tile).data;
  assert.ok(data.counts.marquise);
  assert.deepEqual(build({...tile,buildings:[...tile.buildings].reverse()}).data,data);
  for (const b of tile.buildings) b.tags.start_date='2016';
  const counts = build(tile).data.counts;
  assert.ok(!counts.marquise && !counts.airConditioner && !counts.satelliteDish);
});
