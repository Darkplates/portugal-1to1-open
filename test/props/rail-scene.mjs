// Submit the same Infrastructure corridor instances as the client so the
// railway proof includes its existing barriers, seats, roofs and wires.
import {prepare,build} from '../../client/infrastructure/build.js';
import {model} from '../../client/infrastructure/models.js';
import {createCorridors} from '../../client/infrastructure/corridor.js';
import {HEADLESS_THREE as THREE} from '../landmarks/headless-three.js';

export async function railScene(read,zone,e,n,tx,ty){
  const scene=new THREE.Group(),geometries=new Map();
  function geometry(name) {
    if(!geometries.has(name)){
      const g=model(name,0,true);
      geometries.set(name,{attributes:{
        position:{array:Float32Array.from(g.positions)},
        color:{array:Float32Array.from(g.colors,k=>Math.pow(k,1/2.2))}
      },index:{array:g.indices,count:g.indices.length}});
    }
    return geometries.get(name);
  }
  const plugin=createCorridors(THREE,scene,{},geometry);
  for(let x=tx-1;x<=tx+1;x++)for(let y=ty-1;y<=ty+1;y++){
    const tile=read(zone,x,y);
    if(!tile)continue;
    await prepare(tile);
    plugin.add(x+'/'+y,{zone,plugins:{infrastructure:build(tile).data}});
  }
  plugin.update({zone,e,n},{e,n});
  const batches=[];
  for(const item of scene.children)if(item.visible!==false) {
    const name=item.name.split('.')[1];
    const m=item.instanceMatrix.array.slice(0,item.count*16);
    for(let i=0;i<m.length;i+=16){
      m[i+12]-=tx*512;
      m[i+14]+=ty*512;
    }
    batches.push({model:'infra-'+name,mesh:{geometry:geometry(name)},matrices:m});
  }
  plugin.dispose();
  return batches;
}
