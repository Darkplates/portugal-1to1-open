import {streetCapture} from './traffic-scene.mjs';
import {localLayers} from './context-scene.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {encodePng} from '../../tools/qa/png.mjs';
import views from '../../tools/qa/cameras/polish-w358-r9.json' with {type:'json'};

export async function nightScene(view){
  const layers=localLayers(view);
  layers.night=view.time>=21 || view.time<6;
  const {subjects,rgba}=await streetCapture(view,false,layers);
  const kind=view.name.split('-')[0];
  const target={feast:'local-grill',night:'local-guest',taxi:'taxi',rain:'local-raincoat',
    coat:'local-coat',delivery:'local-delivery'}[kind];
  const hits=subjects.filter(s=>s.name.startsWith(target));
  const bulbs=subjects.find(s=>s.name==='local-lights')?.pixels??0;
  const guests=subjects.filter(s=>s.name.startsWith('local-guest')).length;
  return {hits,bulbs,guests,rgba};
}
if(import.meta.main)for(const view of views){
  const names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
  if(names.length && !names.includes(view.name))continue;
  const {hits,bulbs,guests,rgba}=await nightScene(view);
  console.log(view.name,hits.map(s=>s.pixels).join('/'),bulbs,guests);
  if(process.argv.includes('--png')){
    const dir=new URL('r9/',import.meta.url);
    mkdirSync(dir,{recursive:true});
    writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba}));
  }
}

