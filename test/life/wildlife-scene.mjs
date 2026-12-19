import {streetCapture} from './traffic-scene.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {encodePng} from '../../tools/qa/png.mjs';
import views from '../../tools/qa/cameras/polish-w358-r7.json' with {type:'json'};

const targets={
  'cascais-yacht':'marinaYacht','cascais-cruiser':'marinaCruiser','douro-cruise':'riverCruise',
  'sao-miguel':'Holstein',terceira:'Holstein',minho:'Barrosa',montado:'black pig',
  leziria:'Lusitano',alentejo:'sheep',estrela:'sheep',rossio:'pigeon',aliados:'pigeon',comercio:'pigeon',
};
export async function wildlifeScene(view) {
  const {subjects,rgba}=await streetCapture(view,false,()=>{});
  const hits=subjects.filter(s=>view.name.startsWith('gulls-')?s.name.startsWith('gull'):s.name===targets[view.name]);
  return {hits,rgba};
}
if(import.meta.main)for(const view of views) {
  const names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
  if(names.length && !names.includes(view.name))continue;
  const {hits,rgba}=await wildlifeScene(view);
  console.log(view.name,hits.length,JSON.stringify(hits[0]));
  if(process.argv.includes('--png')){
    const dir=new URL('r7/',import.meta.url);
    mkdirSync(dir,{recursive:true});
    writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba}));
  }
}
