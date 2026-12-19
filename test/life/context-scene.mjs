import {streetCapture} from './traffic-scene.mjs';
import {mkdirSync,writeFileSync} from 'node:fs';
import {encodePng} from '../../tools/qa/png.mjs';
import views from '../../tools/qa/cameras/polish-w358-r8.json' with {type:'json'};

import {waterSites} from '../../client/decor/water-sites.js';
import {Mesh} from '../../client/props/mesh.js';
import {THREE} from './three.mjs';

// The CPU replay has no ocean shader. Cover the zero-datum seabed only
// where the prepared water mask agrees. Include solid Decor furniture and
// shopfront boxes in the same depth pass as the ground and the actors.
export function localLayers(view) {
  const tiles=[];
  const shape=new Mesh();
  shape.box(0,-.5,0,1,1,1,0xffffff);
  const cube=shape.toGeometry(THREE);
  function layers({origin,player},draw,matrixPose,input) {
    for(const t of tiles) {
      const o=origin.local(t.originX,t.originY,0);
      if(view.name.startsWith('surf-')){
        const w=waterSites(t);
        if(!w)continue;
        const points=[];
        for(let x=0;x<512;x+=4)for(let y=0;y<512;y+=4) {
          if(Math.abs(w.level(x+2,y+2))>.01)continue;
          points.push(x,.006,-y,x+4,.006,-y,x+4,.006,-y-4,x,.006,-y,x+4,.006,-y-4,x,.006,-y-4);
        }
        // The ocean mesh spans a tile even when its origin is outside reach.
        const p=origin.local(player.e,player.n,0);
        p.transform=[0,0,1];
        for(let i=0;i<points.length;i+=3){points[i]+=o[0]-p[0];points[i+2]+=o[2]-p[2]}
        draw({pose:p,flat:0x337892,geometry:{attributes:{position:{array:new Float32Array(points)}}}});
      }
    }
    for(const tile of input.tiles) {
      const o=origin.local(tile.originX,tile.originY,0);
      for(const b of tile.plugins.decor?.batches??[]){
        if(b.model!=='box')continue;
        for(let i=0,j=0;i<b.matrices.length;i+=16,j+=3){
          if(Math.hypot(tile.originX+b.matrices[i+12]-player.e,tile.originY-b.matrices[i+14]-player.n)>44)continue;
          const c=b.colors;
          draw({pose:matrixPose(b.matrices,i,o),flat:c[j]*65536+c[j+1]*256+c[j+2],geometry:cube});
        }
      }
    }
  }
  layers.inspectTile=t=>tiles.push(t);
  return layers;
}

export async function activityScene(view) {
  const kind=view.name.split('-')[0];
  if(kind==='surf'){
    const {coastScene}=await import('./coast-scene.mjs');
    const {hits,rgba}=await coastScene(view);
    return {hits:hits.filter(p=>p.name.startsWith('local-surf')),props:[],rgba};
  }
  const {subjects,rgba}=await streetCapture(view,false,localLayers(view));
  const prefix=kind==='beach'?'parasol':'local-'+({cards:'elder',net:'mender',queue:'customer'}[kind]??kind);
  const hits=subjects.filter(s=>s.name.startsWith(prefix));
  const props=subjects.filter(s=>s.name.startsWith(kind==='cards'?'local-table':'local-rack'));
  return {hits,props,rgba};
}
if(import.meta.main)for(const view of views) {
  const names=process.argv.slice(2).filter(s=>!s.startsWith('--'));
  if(names.length && !names.includes(view.name))continue;
  const {hits,props,rgba}=await activityScene(view);
  console.log(view.name,hits.length,hits[0]?.pixels,props[0]?.pixels??'');
  if(process.argv.includes('--png')){
    const dir=new URL('r8/',import.meta.url);
    mkdirSync(dir,{recursive:true});
    writeFileSync(new URL(view.name+'.png',dir),encodePng({width:1280,height:720,rgba}));
  }
}
