import { writeFileSync } from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { baseline, render } from './transport-pixels.mjs';
import { subjects, cameraProjector, captureFrame, inspectSubject } from './transport-capture.mjs';
import views from '../../tools/qa/cameras/polish-w358-r3.json' with { type: 'json' };

// Isolate the same nearest qualifying submitted instance in each replay.
// Preserve camera orientation, vehicle transform and per-instance tint.
const width = 900, height = views.length*180;
const sheet = Buffer.alloc(width*height*4);
function compare(view, life, sample, clear) {
  captureFrame(life,sample);
  const target = subjects[view.name==='belem-cycle-lane' ? 'sodre-train' : view.name];
  const hit = inspectSubject(life,clear,target).find(b=>b.clear && !b.blockers && (b.bow ?? b).edge < .95);
  if (!hit) throw Error(view.name+' has no clear target');
  const current = life.models.batch(target[0]).mesh;
  const previous = baseline.batch(target[0]).mesh;
  const pose = current.positions[hit.index];
  const project = cameraProjector(life.ctx.camera,pose);
  const frames = [previous,current].map(mesh=>render(mesh,0,0,project,hit.color));
  const [a,b] = frames;
  let changed=0, union=0, silhouette=0, strong=0;
  let left=1280,right=0,top=720,bottom=0;
  for (let j=0;j<a.length;j++) {
    if (!a[j] && !b[j]) continue;
    const x=j%1280,y=Math.floor(j/1280);
    left=Math.min(left,x); right=Math.max(right,x);
    top=Math.min(top,y); bottom=Math.max(bottom,y);
    union++;
    if (a[j]===b[j]) continue;
    changed++;
    if (!a[j] || !b[j]) {
      silhouette++;
      strong++;
    } else if ([0,8,16].some(bit=>Math.abs(((a[j]>>bit)&255)-((b[j]>>bit)&255))>=32)) strong++;
  }
  if (!union) throw Error('Empty mask');
  const scale=Math.max((right-left+1)/430,(bottom-top+1)/166);
  for (const [col,frame] of frames.entries()) {
    for(let y=0;y<180;y++) for(let x=0;x<450;x++) {
      const px=Math.round((left+right)/2+(x-225)*scale);
      const py=Math.round((top+bottom)/2+(y-90)*scale);
      const rgb=(px<0 || px>=1280 || py<0 || py>=720 ? 0 : frame[py*1280+px]) || 0xa2adb7;
      const offset=4*((views.indexOf(view)*180+y)*width+col*450+x);
      sheet.writeUInt32BE(((rgb<<8)|255)>>>0,offset);
    }
  }
  const pct=n=>(100*n/union).toFixed(2);
  return [view.name,target[0],changed,union,pct(changed),pct(strong),pct(silhouette)];
}

console.log('view model changed union changed% strong% silhouette%');
for (const view of views) {
  const input=await crowdWeatherInput(view,'data/tiles-v10',{preset:'high',radius:760,includeDecor:true});
  const replay=await replayCrowdWeather(view,input,{preset:'high',inspect:(...args)=>compare(view,...args)});
  console.log(...replay.snapshot);
  replay.dispose();
}
baseline.dispose();
if (process.argv[2]) writeFileSync(process.argv[2],encodePng({width,height,rgba:sheet}),{flag:'wx'});
