import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import * as norte from '../../client/landmarks/norte/index.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeCoastalReader, renderCoastalView } from '../ground/coastal-visibility.mjs';
import { overlayAt } from './bridge-r22-scene.mjs';
import { adapter, meshStats } from './elevations.mjs';

export const bridges = [
  'ponte-da-leziria', 'ponte-salgueiro-maia', 'ponte-edgar-cardoso', 'ponte-do-freixo',
];

export function daytimeScene(id, context) {
  const [lat, lon, angle] = BRIDGE_PLACEMENTS[id];
  const [e,n] = project(0,lon,lat);
  const rotation = -angle * Math.PI / 180;
  const origin = {e,n};
  const scene = new adapter.Group(), camera = new adapter.Object3D();
  const THREE = {
    ...adapter, InstancedBufferGeometry:adapter.BufferGeometry,
    InstancedBufferAttribute:adapter.Float32BufferAttribute,
  };
  const ctx = { THREE, scene, camera, world:{zone:0}, origin,
    uniforms:{uNight:{value:0}}, settings:{quality:'high'}, groundZ:0 };
  const runtime = createBridgeNight(ctx);
  try {
    const levelStats = [];
    for (const distance of [85,400,1200]) {
      camera.position.set(distance*Math.sin(rotation),28,distance*Math.cos(rotation));
      runtime.update();
      const structure=scene.children.find(root=>root.visible && root.userData.landmark===id);
      assert.ok(structure);
      levelStats.push(context(structure));
    }
    if (id!=='ponte-do-freixo') return { fallback:levelStats };
    const model = norte.createLandmark(id,ctx);
    const key='0/0/'+tileOf(0,e,n).join('/');
    scene.add(model);
    runtime.add(key,{children:[model]});
    try {
      camera.position.set(0,28,65);
      runtime.update();
      const supplemental=scene.children.find(root=>root.visible && root.userData.landmark==='freixo-foundations');
      assert.ok(supplemental);
      assert.ok(!scene.children.some(root=>root!==model && root.visible && root.userData.landmark===id));
      return { fallback:levelStats, mounted:[context(model),context(supplemental)] };
    } finally {
      runtime.remove(key);
      norte.disposeLandmark(model);
    }
  } finally { runtime.dispose(); }
}

if (import.meta.main) {
  if (process.argv.includes('--budgets')) {
    for (const id of bridges) console.log(id,daytimeScene(id,meshStats));
  } else {
    const poses=validateCameras(JSON.parse(readFileSync('tools/qa/cameras/polish-w341-r28.json')),{complete:true});
    const out='test/landmarks/r28/';
    const subset=process.argv.find(arg=>arg.startsWith('--only='))?.slice(7);
    mkdirSync(out,{recursive:true});
    for (const id of bridges) {
      if (subset && id!==subset) continue;
      const reader=makeCoastalReader();
      const views=poses.filter(pose=>pose.time===15 && pose.name.startsWith(id+'-day-'));
      assert.equal(views.length,2);
      for (const pose of views) {
        const overlay=overlayAt(pose,id,{useOwner:id==='ponte-do-freixo'});
        const hideMesh=mesh=>[...overlay.masks].some(mask=>mesh.attrs?.[mask]);
        const opts={width:768,height:432,overlays:[overlay],hideMesh};
        const image=await renderCoastalView(pose,reader,opts);
        const hidden=await renderCoastalView(pose,reader,{...opts,hideMesh:mesh=>
          hideMesh(mesh)||mesh.proofOwner===id||(id==='ponte-do-freixo'&&mesh.proofOwner==='freixo-foundations')});
        let visible=0;
        for (let i=0;i<image.rgba.length;i+=4) if ([0,1,2].some(k=>
          Math.abs(image.rgba[i+k]-hidden.rgba[i+k])>=5)) visible++;
        assert.ok(visible>=120,pose.name+' contributes '+visible+' visible pixels');
        writeFileSync(out+pose.name+'.png',encodePng(image));
        console.log(pose.name,visible,'visible bridge pixels');
      }
    }
  }
}
