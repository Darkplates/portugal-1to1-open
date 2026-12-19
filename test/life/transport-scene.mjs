import { cameraProjector, captureFrame, inspectSubject, targets } from './transport-capture.mjs';
import { render } from './transport-raster.mjs';

const palette = {
  'gnd.water':0x367992, 'gnd.grass':0x829661, 'gnd.terrain':0x919369,
  'gnd.asphalt':0x57595b, 'fallback.buildings':0xd9c4a4, 'gnd.kerb':0xdad7cf,
};

// Render the replay tile payload and the other submitted Life meshes first.
// Reuse this depth buffer for both versions of the subject. Static materials
// and animated people use flat proxy colours, with no textures or shader LOD.
export function sceneDepth(input,life,subject,index) {
  const {camera,origin,player}=life.ctx;
  const layer={frame:new Uint32Array(1280*720).fill(0x1afcbe1), depth:new Float32Array(1280*720)};
  for (const tile of input.tiles) {
    if (Math.max(Math.abs(tile.originX+tile.size/2-player.e),
        Math.abs(tile.originY+tile.size/2-player.n))>tile.size/2+96) continue;
    const pose=origin.local(tile.originX,tile.originY,0);
    pose.transform=[0,0,1];
    const project=cameraProjector(camera,pose);
    for(const mesh of tile.meshes){
      if (!mesh.positions?.length) continue;
      const geometry={attributes:{position:{array:mesh.positions}},index:{array:mesh.indices}};
      render({geometry},0,0,project,undefined,layer,palette[mesh.key]??0x98958b);
    }
  }
  for(const [name,batch] of life.models.batches) {
    if(name==='walkerShadow') continue;
    const mesh=batch.mesh;
    for(let i=0;i<batch.used;i++) {
      if(name===subject && i===index) continue;
      const pose=mesh.positions[i];
      if (!pose?.transform || Math.hypot(pose[0]-camera.position.x,pose[2]-camera.position.z)>95) continue;
      const tint=mesh.instanceColor?.array.subarray(i*3,i*3+3);
      render(mesh,0,0,cameraProjector(camera,pose),tint,layer,
        mesh.geometry.attributes.lifeTint && !name.startsWith('walker') ? undefined : 0x525b65);
    }
  }
  return layer;
}

export function visibleSubject(view,input,life,sample,clear) {
  captureFrame(life,sample);
  const target=targets[view.name], name=target[0];
  const hits=inspectSubject(life,clear,target);
  const hit=hits.find(q=>q.clear && !q.blockers && q.edge<.95 && q.metres>=10 && q.metres<=50);
  if (!hit) throw Error(view.name+' has no clear subject '+JSON.stringify(hits.slice(0,3)));
  const mesh=life.models.batch(name).mesh;
  const project=cameraProjector(life.ctx.camera,mesh.positions[hit.index]);
  const scene=sceneDepth(input,life,name,hit.index);
  const depth=new Float32Array(scene.depth), frame=new Uint32Array(depth.length);
  const isolated=render(mesh,0,0,project,hit.color);
  render(mesh,0,0,project,hit.color,{frame,depth});
  let visible=0, total=0;
  for(let i=0;i<frame.length;i++) {
    if (frame[i]) visible++;
    if (isolated[i]) total++;
  }
  return {hit,name,scene,frame,project,visible,total};
}

