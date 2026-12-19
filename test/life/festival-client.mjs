import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { RF } from '../../shared/enums.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { festivalFloor } from '../../client/life/festival-sites.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { bakeReader } from '../bake.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import { layerFor } from './civic-scene.mjs';
import { instanceCounts } from './rural-client.mjs';

const baseRevision='291e79b', workerIds=['decor','life','landscape'];
const readTile=bakeReader();
const manifest=new URL('../../tools/qa/cameras/polish-w358-r20.json',import.meta.url);
const grounded=new Set(['table','bench','basil','grill','pole','hammer','guest','cook','leek','lavradeira','carpet','tabuleiro','bearer']);
const pixelFloor={strand:55,grill:350,smoke:130,table:500,basil:100,cook:300,guest:180,hammer:160,leek:160,
  balloon:300,burst:140,lavradeira:550,carpet:750,tabuleiro:400,bearer:220};

export function readFestivalViews(){return JSON.parse(readFileSync(manifest,'utf8'));}

function layer(view,furniture){
  return Object.assign(layerFor(view,furniture),{
    range:250,threshold:1,night:view.time>=20||view.time<4.5,ruralLabels:true,
    inspectFrame({frame,labels},subjects){
      for(let i=0;i<labels.length;i++){
        const subject=subjects[labels[i]];
        if(subject?.name!=='festival-strand')continue;
        const colour=frame[i]&0xffffff;
        const rgb=[colour>>16,(colour>>8)&255,colour&255];
        const high=Math.max(...rgb),low=Math.min(...rgb);
        if(high>=215&&high-low>=35)(subject.lamps??=new Set()).add(colour);
      }
    },
  });
}

function audit(life,tiles,witnesses){
  const floors=new Map();
  for(const key of new Set(witnesses.map(w=>w.tile))){
    const tile=tiles.find(t=>t.key===key);
    const [zone,level,x,y]=key.split('/').map(Number);
    const raw={...readTile(zone,x,y),zone,level,x,y,size:512,originX:tile.originX,originY:tile.originY};
    const roads=raw?.roads?.map(r=>r.flags&RF.BRIDGE?{...r,flags:r.flags&~RF.BRIDGE}:r);
    const water=waterSites(raw);
    floors.set(key,{raw,roads:roadClearance(roads,4),water,walkable:festivalFloor(raw,terrainSampler(raw),water).foot});
  }
  for(const p of witnesses){
    const batch=life.models.batches.get(p.model);
    assert.ok(batch.mesh.visible&&p.index<batch.mesh.count,p.model+' is absent from the mesh');
    const m=batch.mesh.instanceMatrix.array.subarray(16*p.index,16*p.index+16);
    const [e,n,h]=life.ctx.origin.absolute(m[12],m[13],m[14]);
    assert.ok(Math.hypot(e-p.at.e,n-p.at.n,h-p.at.h)<.012,p.model+' matrix differs');
    assert.ok(p.distance<=250,p.model+' exceeds reach');
    assert.match(p.model,p.distance>82 ? /@far$/ : /^festival-/);
    const {raw,roads,water,walkable}=floors.get(p.tile);
    if(p.role==='burst')
      assert.ok(Number.isFinite(water?.level(e-raw.originX,n-raw.originY)),p.model+' is above land');
    if(!grounded.has(p.role))continue;
    const x=e-raw.originX,y=n-raw.originY;
    assert.ok(Number.isFinite(walkable(x,y,p.radius)),p.model+' lacks mapped support');
    assert.ok(!Number.isFinite(water?.level(x,y))&&!roads(x,y,p.radius+.17,true),p.model+' is off the dry pedestrian area');
  }
}

function count(items,role){return items.filter(p=>p.role===role).length;}

function checkGroup(group,view,depth){
  const {place,mode}=view.festival;
  const require=(role,n=1)=>assert.ok(count(group,role)>=n,
    view.name+' lacks '+n+' '+role+' after '+(depth?'depth':'submission')+' '+JSON.stringify(group));
  if(mode==='fireworks')require('burst',depth?1:2);
  else if(mode==='balloon')require('balloon');
  else if(place==='viana'){require('lavradeira',depth?2:3);require('carpet');}
  else if(place==='tomar'){require('tabuleiro',2);require('bearer');}
  else if(['ribeira','fontainhas','miragaia'].includes(place)){
    require('hammer',2);require('leek');assert.ok(group.length>=(depth?4:7),view.name);
  }else if(mode==='grill'){require('grill');require('cook');require('smoke');require('basil');}
  else if(mode==='garland'){require('strand');require('guest',2);}
  else{require('strand');require('table');require('grill');require('guest',2);}
}

export async function inspectFestivals(views,{baseline,raster=false,report,output=false,loose=false}={}){
  return withBundle(true,async base=>{
    const probe=await makeClientProbe(base,LINEAR_THREE,{workerIds,frameLayer:layer,
      beforeFrame(ctx,tiles,view){ctx.uniforms.uNight.value=Number(view.time>=20||view.time<4.5);}});
    const rows=[];
    for(const view of views){
      let row;
      const frame=await probe(view,raster&&!baseline,({life,tiles})=>{
        const counts=instanceCounts(life);
        const tile=counts.tiles[view.festival.tile]??{batches:0,triangles:0,instances:0};
        row={name:view.name,tileKey:view.festival.tile,tile,totals:counts.totals};
        if(baseline)return;
        const witnesses=life.festivals.witnesses.slice();
        audit(life,tiles,witnesses);
        const cost=group=>group.reduce((sum,p)=>sum+life.models.batches.get(p.model).triangles,0);
        const all=cost(witnesses);
        assert.ok(all<=7300&&all===life.festivals.triangles);
        const [zone,x,y]=view.festival.tile.split('/');
        const local=witnesses.filter(p=>p.tile===[zone,0,x,y].join('/'));
        const target=local.filter(p=>p.site.id===view.festival.id);
        assert.ok(cost(local)<=5100);
        const group=target.map(p=>({role:p.role,model:p.model,e:p.at.e,n:p.at.n,h:p.at.h}));
        if(loose)row.mounted=[...life.festivals.tiles.values()].flatMap(t=>
          t.festivals.filter(s=>s.place===view.festival.place).map(s=>[t.key,s.id,s.x,s.y]));
        if(!loose)checkGroup(group,view,false);
        Object.assign(row,{festivalTriangles:all,localFestival:cost(local),group,
          sites:[...new Set(witnesses.map(p=>p.site.place+':'+p.site.id))]});
      });
      if(raster&&!baseline){
        const seen=row.group.flatMap(p=>frame.subjects.filter(s=>s.name==='festival-'+p.role&&Math.hypot(s.e-p.e,s.n-p.n)<.014)
          .map(s=>({role:p.role,pixels:s.pixels,...(s.lamps?{lamps:[...s.lamps]}:{})})));
        row.seen=seen;
        if(!loose)checkGroup(seen.filter(p=>p.pixels>=(pixelFloor[p.role]??100)),view,true);
        if(!loose&&view.festival.mode==='garland')
          assert.ok(new Set(seen.flatMap(p=>p.lamps??[])).size>=4,view.name+' lacks visible coloured lights');
        if(output){
          const dir=new URL('r20/',import.meta.url);
          mkdirSync(dir,{recursive:true});
          writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba:frame.rgba}));
        }
      }
      report?.(row);rows.push(row);
      globalThis.gc?.();
    }
    return rows;
  },{baseRevision,transitSurfaces:true,landscape:true,lifeTree:baseline});
}

if(import.meta.main){
  const args=process.argv.slice(2), baseline=args.find(a=>a.startsWith('--baseline='))?.slice(11);
  const names=args.filter(s=>!s.startsWith('--'));
  const file=args.find(a=>a.startsWith('--views='))?.slice(8);
  const list=file?JSON.parse(readFileSync(file,'utf8')):readFestivalViews();
  await inspectFestivals(list.filter(v=>!names.length||names.includes(v.name)),{
    baseline,raster:args.includes('--png')||args.includes('--raster'),output:args.includes('--png'),
    loose:args.includes('--loose'),report:r=>console.log(JSON.stringify(r)),
  });
}
