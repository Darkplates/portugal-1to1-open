import assert from 'node:assert/strict';
import test from 'node:test';
import { feastNight, festivalOpen, tabuleirosDay } from '../../client/life/festival-calendar.js';
import { FestivalLife, festivalMembers, fitFestivalSites, moveProcession } from '../../client/life/festival-runtime.js';
import { fitShorePlay } from '../../client/life/shore-play.js';

const day=date=>Date.parse(date+'T00:00:00Z')/86400000;
const open=(fest,kind,date,hour)=>festivalOpen(fest,kind,day(date),hour);

test('street festivities and Douro fireworks use civil dates and local night hours',()=>{
  assert.equal(open('lisbon','gathering','2026-06-11',22),false);
  assert.equal(open('lisbon','gathering','2026-06-12',17.99),false);
  assert.equal(open('lisbon','gathering','2026-06-12',18),true);
  assert.equal(open('lisbon','gathering','2026-06-13',1.25),true);
  assert.equal(open('lisbon','gathering','2026-06-13',14),false);
  assert.equal(open('lisbon','gathering','2026-06-13',22),true);
  assert.equal(open('lisbon','gathering','2026-06-14',22),false);
  assert.equal(feastNight('porto',623,16),false);
  assert.equal(feastNight('porto',623,19),true);
  assert.equal(feastNight('porto',624,22),true);
  assert.equal(open('porto','fireworks','2026-06-23',23.999),false);
  assert.equal(open('porto','fireworks','2026-06-24',0),true);
  assert.equal(open('porto','fireworks','2026-06-24',.12),true);
  assert.equal(open('porto','fireworks','2026-06-24',8/60),false);
  assert.equal(open('porto','fireworks','2026-06-25',.04),false);
  assert.equal(open('viana','gathering','2026-08-20',16),true);
  assert.equal(open('viana','gathering','2026-08-18',16),false);
  assert.equal(open('viana','gathering','2026-08-22',16),false);
});

test('Tomar reproduces the four-year cycle and keeps pairs stationary before the forward procession',()=>{
  assert.equal(tabuleirosDay(2023),9);
  assert.equal(tabuleirosDay(2027),11);
  assert.equal(tabuleirosDay(2031),13);
  assert.equal(open('tomar','procession','2026-07-12',16),false);
  assert.equal(open('tomar','procession','2027-07-11',15.49),false);
  assert.equal(open('tomar','procession','2027-07-11',15.5),true);
  assert.equal(open('tomar','procession','2027-07-11',16),true);
  const date=day('2027-07-11'),site={id:123,line:Array.from({length:36},(_,i)=>({x:i*.42,y:50,h:4,yaw:-Math.PI*.5}))};
  assert.deepEqual(moveProcession(site,date,11,15.75),moveProcession(site,date,100,15.75));
  const before=moveProcession(site,date,1,16),after=moveProcession(site,date,2,16);
  assert.equal(after.length,6);
  for(const p of after){
    const same=before.find(q=>q.seed===p.seed&&q.role===p.role);
    if(same)assert.ok(Math.abs((p.x-same.x)-.42*.66)<1e-8);
    const mate=after.find(q=>q.seed===p.seed&&q.role!==p.role);
    assert.ok(mate&&Math.abs(Math.hypot(p.x-mate.x,p.y-mate.y)-.84)<1e-8);
  }
});

test('a Lisbon fallback avoids furniture from the mounted terrace without creating a second arraial',()=>{
  const place='alfama',festival='lisbon',kind='gathering';
  const sites=[1,10,20].map(x=>({place,festival,kind,x,y:5,members:[{role:'table',x,y:5,h:2,radius:1.3}]}));
  const decor={near:[{kind:'terrace',parasol:true,anchor:{x:1.8,y:5,h:2.1}}]};
  assert.deepEqual(fitFestivalSites(sites,decor),[sites[1]]);
  assert.deepEqual(fitFestivalSites(sites,undefined),[sites[0]]);
});

test('festival effects are deterministic and the shared pools enforce actual budget and reach',()=>{
  const clock={day:day('2026-06-23'),hour:22,time:10};
  const site={festival:'porto',kind:'gathering',id:321,members:[
    {role:'hammer',x:10,y:15,h:0},{role:'leek',x:12,y:15,h:0},
    {role:'balloon',x:10,y:12,h:12},{role:'smoke',x:11,y:12,h:1.2},
  ]};
  assert.deepEqual(festivalMembers(site,clock),festivalMembers(site,clock));
  const rise=time=>festivalMembers(site,{...clock,time}).find(p=>p.role==='balloon').h;
  assert.ok(rise(10.01)>rise(10));
  const f=new FestivalLife(),player={zone:0,e:100,n:15,h:1};
  const batches=new Map(),models={batch(name){
    if(!batches.has(name))batches.set(name,{triangles:100,max:10,used:0});
    return batches.get(name);
  },put(name){this.batch(name).used++;}};
  f.add('fixture',{zone:0,originX:0,originY:0,size:512,festivals:[site]});
  f.submit(models,player,'high',()=>true,clock,599,true);
  assert.equal(f.triangles,0);
  f.submit(models,player,'high',()=>true,clock,600,true);
  assert.equal(f.triangles,600);
  assert.equal(f.witnesses.length,6);
  assert.ok(f.witnesses.every(p=>p.model.endsWith('@far')));
  f.submit(models,{...player,e:760},'high',()=>true,clock,7000,true);
  assert.equal(f.witnesses.length,0);
  f.submit(models,player,'high',()=>true,{...clock,hour:12},7000,true);
  assert.equal(f.witnesses.length,0);
  f.remove('fixture');
  assert.equal(f.tiles.size,0);
});

test('beach play copies support from the mounted terrain triangles without changing its layout or seed',()=>{
  const play=[{kind:'rally',id:19,x:5,y:5,dx:1,dy:0,half:2,heights:[1,1,1,1,1]}];
  const data={originX:512,originY:-512,play};
  const mesh={key:'gnd.terrain',positions:[0,1.5,0,10,2.5,0,0,1.5,-10,10,2.5,-10],indices:[0,1,2,2,1,3]};
  const fitted=fitShorePlay(data,{...data,meshes:[mesh]});
  assert.ok(fitted.play[0].heights.every((h,i)=>Math.abs(h-(1.8+i*.1))<1e-8));
  assert.deepEqual(data.play[0].heights,[1,1,1,1,1]);
  assert.equal(fitted.play[0].id,19);
});
