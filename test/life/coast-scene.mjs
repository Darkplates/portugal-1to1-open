import {streetCapture} from './traffic-scene.mjs';
import {localLayers} from './context-scene.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {encodePng} from '../../tools/qa/png.mjs';
import views from '../../tools/qa/cameras/polish-w358-r11.json' with {type:'json'};
import {createCoastAtlas} from '../../client/ocean/atlas.js';
import * as ocean from '../../client/ocean/build.js';
import {swellSnapshot,verticalWave} from '../../client/ocean/waves.js';
import {surfExposure} from '../../client/ocean/surf-exposure.js';

class Texture { addLayerUpdate(){} dispose(){} }
export function waveField(){
  const atlas=createCoastAtlas({DataTexture:Texture,DataArrayTexture:Texture,Vector2:class{set(){}}});
  return {
    atlas,
    async add(t,scene){
      await ocean.prepare(t);
      const data=ocean.build(t,{quality:'high'}).data;
      atlas.set([t.zone,t.level,t.x,t.y].join('/'),{...t,plugins:{ocean:data}});
      if(data && scene)scene.meshes=ocean.filterLegacyWater(scene.meshes,data,t.size);
      if(data && scene)for(const m of scene.meshes){
        if(m.key==='gnd.terrain')m.positions=ocean.lowerSeaFloor(m.positions,data,t.size);
      }
    },
    sampleSurface(e,n){
      const f=atlas.sample(e,n);
      if(!f.wet)return null;
      return verticalWave(e,n,8.76667,{...f,swell:1.55,exposure:surfExposure(e,n,f,atlas.sample)});
    },
    getSwell(zone,e,n){
      const f=atlas.sample(e,n);
      return f.wet?swellSnapshot(1.55,0,f.shore,f.slope,f.beach,surfExposure(e,n,f,atlas.sample)):undefined;
    }
  };
}

// A shared depth buffer including the actual v10 coast field. Sample a
// fine patch at the action, with a coarser mesh towards the horizon.
export function waveMesh(field,ctx,draw,view){
  const {origin,player}=ctx;
  const far=view.name.startsWith('far-');
  const range=far?(player.h-.4)/.35:0;
  const e=player.e-range*Math.sin(view.yaw),n=player.n+range*Math.cos(view.yaw);
  const pose=origin.local(e,n,0);
  pose.transform=[0,0,1];
  for(const [inner,outer,step] of [[0,40,1],[40,200,5],[200,480,10]]){
    const vertices=[],width=2*outer/step+1;
    const heights=[];
    for(let i=-outer;i<=outer;i+=step)for(let j=-outer;j<=outer;j+=step){
      heights.push(Math.max(Math.abs(i),Math.abs(j))<inner?null:field.sampleSurface(e+i,n+j));
    }
    for(let i=-outer;i<outer;i+=step)for(let j=-outer;j<outer;j+=step){
      const k=(i+outer)/step*width+(j+outer)/step;
      const a=heights[k],b=heights[k+width],c=heights[k+width+1],d=heights[k+1];
      if(a==null||b==null||c==null||d==null)continue;
      vertices.push(i,a,-j,i+step,b,-j,i+step,c,-j-step,i,a,-j,i+step,c,-j-step,i,d,-j-step);
    }
    draw({pose,flat:0x326c82,geometry:{attributes:{position:{array:new Float32Array(vertices)}}}});
  }
}

export async function coastScene(view,inspect){
  const field=waveField(),decor=localLayers({name:'coast'});
  function layers(ctx,draw,...args){
    decor(ctx,draw,...args);
    waveMesh(field,ctx,draw,view);
  }
  layers.range=500;
  layers.tilesRange=700;
  layers.threshold=1;
  layers.inspectFrame=({labels,frame},items)=>{
    if(!view.name.startsWith('far-'))return;
    for(let i=0;i<labels.length;i++){
      const actor=items[labels[i]];
      if(actor?.name!=='local-surfFar')continue;
      const rgb=frame[i]&0xffffff;
      const key=rgb===0xffffff?'wake':rgb<0x808080?'suit':'deck';
      actor[key]=(actor[key]??0)+1;
    }
  };
  layers.inspectTile=(tile,scene)=>field.add(tile,scene);
  layers.beforeSample=life=>{
    field.atlas.update(0,life.ctx.player.e,life.ctx.player.n);
    life.ctx.services.ocean=field;
    inspect?.(life);
  };
  try{
    const {subjects,rgba}=await streetCapture(view,false,layers);
    const hits=subjects.filter(s=>/^(swimmer|local-(surf|paddle|rack|mender|stroll|bat|ball|child|parent))/.test(s.name));
    return {hits,rgba};
  }finally{field.atlas.dispose()}
}

if(import.meta.main)for(const view of views){
  const names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
  if(names.length && !names.includes(view.name))continue;
  const {hits,rgba}=await coastScene(view);
  console.log(view.name,hits.slice(0,9).map(t=>[t.name,t.d,t.pixels,...(t.suit?[t.suit,t.deck,t.wake]:[])].join('/')).join(' '));
  if(process.argv.includes('--png')){
    const dir=new URL('r11/',import.meta.url);
    mkdirSync(dir,{recursive:true});
    writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba}));
  }
}

