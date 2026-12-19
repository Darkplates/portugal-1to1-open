import {writeFileSync} from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import {crowdWeatherInput,replayCrowdWeather} from '../../client/life/measure-crowd-weather.mjs';
import views from '../../tools/qa/cameras/polish-w358-r4.json' with {type:'json'};
import { visibleSubject } from './transport-scene.mjs';
import { baseline, priorModel, render } from './transport-pixels.mjs';

if (!process.argv.includes('--r4')) throw Error('Pass --r4 after the optional image prefix to select the round 3 baseline.');
const width=1280,height=360*views.length,rgba=Buffer.alloc(width*height*4);
for(const [row,view] of views.entries()) {
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:760,includeDecor:true});
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect(life,sample,clear){
    const {name,hit,scene,frame,project,visible,total}=visibleSubject(view,input,life,sample,clear);
    const old=baseline.batch(priorModel(name)).mesh;
    const before=render(old,0,0,project,hit.color,{frame:new Uint32Array(frame.length),depth:scene.depth});
    let changed=0,union=0;
    for(let i=0;i<frame.length;i++) {
      if (frame[i] || before[i]) union++;
      if ((frame[i]||scene.frame[i])!==(before[i]||scene.frame[i])) changed++;
    }
    console.log(view.name,hit.metres,visible,total,(100*visible/total).toFixed(2),changed,union,(100*changed/union).toFixed(2));
    for (const [col,layer] of [before,frame].entries()) {
      for(let y=0;y<360;y++) for(let x=0;x<640;x++){
        const j=y*2560+x*2;
        const rgb=layer[j]||scene.frame[j];
        rgba.writeUInt32BE(((rgb<<8)|255)>>>0,4*((row*360+y)*width+col*640+x));
      }
    }
  }});
  replay.dispose();
}
baseline.dispose();
if(process.argv[2] && !process.argv[2].startsWith('--')) {
  for (let i=0;i<views.length;i+=4) {
    const rows=Math.min(4,views.length-i)*360;
    const pixels=rgba.subarray(i*360*width*4,(i*360+rows)*width*4);
    writeFileSync(process.argv[2]+'-'+(i/4+1)+'.png',encodePng({width,height:rows,rgba:pixels}),{flag:'wx'});
  }
}

