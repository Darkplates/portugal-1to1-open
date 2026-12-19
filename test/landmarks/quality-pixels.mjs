import {execFileSync} from 'node:child_process';
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {join} from 'node:path';
import {createWorld,tileReader} from '../../tools/qa/pose/world.mjs';
import {encodePng} from '../../tools/qa/png.mjs';
import round13 from '../../tools/qa/cameras/polish-w341-r13.json' with {type:'json'};
import round17 from '../../tools/qa/cameras/polish-w341-r17.json' with {type:'json'};
import round16 from '../../tools/qa/cameras/polish-w341-r16.json' with {type:'json'};
import round15 from '../../tools/qa/cameras/polish-w341-r15.json' with {type:'json'};
import round14 from '../../tools/qa/cameras/polish-w341-r14.json' with {type:'json'};
import {renderIcon,views} from './icon-pixels.mjs';
import {w,h} from './landmark-raster.mjs';

// Supply a saved directory of pre-pass builders, or a revision containing it.
const r17=process.argv[2]==='r17';
const r16=process.argv[2]==='r16';
const r15=process.argv[2]==='r15';
const nextRound=r17||r16||r15||process.argv[2]==='r14';
const poses=r17?round17.slice(0,6):r16?round16:r15?round15:nextRound?round14:round13;
const modules=r17 ? /\/(country|country-icons|porto|national-details)\.js$/ : r16 ? /\/(country|country-icons|bridges|mouros|lisbon)\.js$/ : r15 ? /\/(country|country-icons|bridges|convent|fatima-sanctuary)\.js$/ : nextRound ? /\/(country|lisbon|bridges|cristo-rei|alcantara-aqueduct|basilica-bom-jesus)\.js$/ :
  /\/(country|lisbon|porto|jeronimos|cathedral-bays)\.js$/;
const tag=r17?'?r17':r16?'?r16':r15?'?r15':nextRound?'?r14':'?r13';
const revision=nextRound?process.argv[3]:'38f0d84';
if(!revision)throw Error('Provide the pre-round source directory or Git commit');
const hook=registerHooks({
  resolve(specifier,context,next) {
    const r=next(specifier,context);
    if(context.parentURL?.endsWith(tag) && modules.test(r.url))r.url+=tag;
    return r;
  },
  load(url,context,next) {
    if(!url.endsWith(tag)) return next(url,context);
    const file=new URL(url).pathname.split('/').at(-1);
    const unchanged=file==='models.js'||(!r17 && !r16 && !r15 && nextRound && ['country.js','bridges.js'].includes(file));
    const source=unchanged ? readFileSync(new URL(url),'utf8') :
      /^[0-9a-f]{7,40}$/.test(revision) ?
      execFileSync('git',['show',revision+':client/landmarks/'+file],{encoding:'utf8'}):
      readFileSync(join(revision,file),'utf8');
    return {format:'module',source,shortCircuit:true};
  },
});
const previous=await import('../../client/landmarks/models.js'+tag);
hook.deregister();
const world=createWorld(tileReader('data/tiles-v10'));
const dir=new URL(r17?'r17/':r16?'r16/':r15?'r15/':nextRound?'r14/':'r13/',import.meta.url);
mkdirSync(dir,{recursive:true});
const rgba=new Uint8Array(3*w*3*h*4);
for(const [i,v] of views(poses).entries()){
  const a=renderIcon(world,v,previous), b=renderIcon(world,v);
  let changed=0;
  for(let p=0;p<w*h;p++){
    const at=4*((i%3*h+Math.floor(p/w))*3*w+p%w);
    let delta=0;
    for(let c=0;c<3;c++){
      rgba[at+c]=a[3*p+c];
      rgba[at+4*w+c]=b[3*p+c];
      delta=Math.max(delta,Math.abs(a[3*p+c]-b[3*p+c]));
    }
    rgba[at+3]=rgba[at+4*w+3]=rgba[at+8*w+3]=255;
    rgba[at+8*w]=Math.min(255,delta*9);
    rgba[at+8*w+1]=Math.min(255,delta*6);
    if(delta>=3)changed++;
  }
  console.log(v.camera.name,changed);
  if(i%3===2)writeFileSync(new URL(v.site.id+'.png',dir),encodePng({width:w*3,height:h*3,rgba}));
}
