import { readFileSync, writeFileSync } from 'node:fs';
import { buildBuildings } from '../../client/buildings/build.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { nativePanels } from './round27-weather.mjs';
import { round26Cameras, surfaceScene } from './round26-scene.mjs';

const directory=new URL('./r34/',import.meta.url);
const poses=JSON.parse(readFileSync(new URL('poses.json',directory)));
const linear=channel=>Math.round(255*(channel<=.04045 ? channel/12.92 : ((channel+.055)/1.055)**2.4));
const colorWords=colors=>new Set(colors.map(color=>['r','g','b'].map((_,i)=>linear((color>>(16-i*8)&255)/255)).join(',')));
const skylight=colorWords([0x345869]);
const tank=colorWords([0x434d52,0x3f515e,0xd3cabb]);
const aerial=colorWords([0x737574]);
export function roofFixtureSurvey() {
  const suburban=round26Cameras.find(p=>p.name==='amadora-suburb');
  return [...poses.filter(p=>p.name!=='lisboa-rua-augusta'),suburban].map(camera=>{
    const { owner,tiles,e,n }=surfaceScene(camera);
    const ground=terrainSampler(owner)(e-owner.originX,n-owner.originY);
    const chimney={}, skylights=new Set(), tanks=new Set(), aerials=new Set();
    const counts=new Map();
    for(const tile of tiles) {
      const meshes=buildBuildings(tile,{quality:'high',detail:2,streamedFacadeRelief:true,
        detailCenter:[e-tile.originX,n-tile.originY],neighbours:tiles.filter(p=>p!==tile),onRegionalChimney:(b,kind)=>{
          const ids=chimney[kind] ??= new Set();
          ids.add(b.id);
        },onGeometry:(b,key,begin,end)=>{
          if (!['bld.roof.tile','bld.roof.flat','bld.detail'].includes(key)) return;
          const rows=counts.get(key) ?? [];
          rows.push([b.id,begin,end]);
          counts.set(key,rows);
        }});
      for(const {key,indices,colors,uvs} of meshes){
        if(!colors) continue;
        for(const [id,begin,end] of counts.get(key) ?? []){
          for(let index=begin;index<end;index+=3){
            const v=indices[index], rgb=colors.subarray(v*3,v*3+3).join(',');
            if(skylight.has(rgb)) skylights.add(id);
            if(tank.has(rgb)) tanks.add(id);
            if(aerial.has(rgb) && uvs?.[v*2]>=8120) aerials.add(id);
          }
        }
      }
      counts.clear();
    }
    return {name:camera.name,agl:+((camera.h ?? ground+1.77)-ground).toFixed(2),
      chimneys:Object.fromEntries(Object.entries(chimney).map(([key,ids])=>[key,ids.size])),
      skylights:skylights.size,tanks:tanks.size,aerials:aerials.size};
  });
}

export function lojaReadback() {
  const {image,stride,width,height}=nativePanels(readFileSync(new URL('lisboa-rua-augusta-panels.png',directory)));
  const mean=[0,0], lift={lit:0,samples:0};
  // The left frontage recedes from the foreground to the right of this
  // crop. Sample its intermediate bays, before pavement covers the pane.
  for(let y=12;y<Math.min(120,height);y++)for(let x=390;x<Math.min(760,width/2);x++){
    const a=1+y*stride+x*3, b=a+width/2*3;
    const value=i=>.2126*image[i]+.7152*image[i+1]+.0722*image[i+2];
    const l=value(a), r=value(b);
    if(l<35 || l>110) continue;
    mean[0]+=l;mean[1]+=r;
    lift.samples++;
    if(r-l>=5) lift.lit++;
  }
  return {...lift,mean:mean.map(x=>+(x/lift.samples).toFixed(3))};
}
export function courseReadback() {
  const apertures=[
    ['alfama-roofs','slope',[484,226,91,36]],
    ['funchal-roofs','front slope',[208,366,140,51]],
    ['funchal-roofs','dark slope',[252,201,133,33]],
    ['ribeira-roofs','quay slope',[10,318,33,66]],
  ];
  return apertures.map(([name,face,rect])=>{
    const {image,stride,width}=nativePanels(readFileSync(new URL(name+'-panels.png',directory)));
    const [x,y,w,h]=rect;
    const luminance=(a,b,j)=>{
      const i=b*stride+1+3*(a+width/2*j);
      return .2126*image[i]+.7152*image[i+1]+.0722*image[i+2];
    };
    const results=[0,1].map(j=>{
      let sum=0,squares=0,local=0,count=0;
      for(let i=0;i<h-2;i++) for(let k=0;k<w;k++){
        const a=luminance(x+k,y+i,j),b=luminance(x+k,y+i+2,j);
        sum+=a;
        squares+=a*a;
        local+=(a-b)**2;
        count++;
      }
      return {mean:+(sum/count).toFixed(2),sigma:+Math.sqrt(Math.max(0,squares/count-(sum/count)**2)).toFixed(2),
        twoPixelVerticalRMS:+Math.sqrt(local/count).toFixed(2)};
    });
    return {name,face,rect,R33:results[0],R34:results[1]};
  });
}
if(process.argv.includes('--report')){
  writeFileSync(new URL('courses.json',directory),JSON.stringify(courseReadback(),null,2)+'\n');
  writeFileSync(new URL('fixtures.json',directory),JSON.stringify(roofFixtureSurvey(),null,2)+'\n');
  writeFileSync(new URL('shop.json',directory),JSON.stringify(lojaReadback(),null,2)+'\n');
}
