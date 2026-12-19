// Round 7 visual proof. Restore both the registration palette and the
// original builders for the left column. Keep all QA code identical.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { writeFileSync } from 'node:fs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import poses from '../../tools/qa/cameras/polish-w341-r7.json' with { type: 'json' };
import { views, renderIcon } from './icon-pixels.mjs';
import { w, h } from './landmark-raster.mjs';
import { adapter, bounds3, partsFor } from './elevations.mjs';
import * as current from '../../client/landmarks/models.js';

const hook = registerHooks({
  resolve(specifier,context,next) {
    const result = next(specifier,context);
    if (context.parentURL?.endsWith('?r7Before') && /\/(country|lisbon|pena|belem-tower)\.js$/.test(result.url))
      result.url += '?r7Before';
    return result;
  },
  load(url,context,next) {
    if (!url.endsWith('?r7Before')) return next(url,context);
    const file = new URL(url).pathname.split('/').at(-1);
    const source = execFileSync('git',['show','b56de75:client/landmarks/'+file],{encoding:'utf8'});
    return {format:'module',source,shortCircuit:true};
  },
});
const original = await import('../../client/landmarks/models.js?r7Before');
hook.deregister();

// Scan the union of projected triangles on a 5 cm grid, independent of
// material and elevation. This also catches changes inside the outer box.
function plan(parts,{minX,minY,maxX,maxY}) {
  const scale=20, width=Math.ceil((maxX-minX)*scale);
  const mask=new Uint8Array(width*Math.ceil((maxY-minY)*scale));
  for (const part of parts) for (const triangle of part.triangles) {
    const points=triangle.map(([x,,z])=>[(x-minX)*scale-.5,(z-minY)*scale-.5]);
    const ys=points.map(p=>p[1]);
    for (let y=Math.ceil(Math.min(...ys));y<Math.max(...ys);y++) {
      const xs=[];
      let a=points[2];
      for (const b of points) {
        if ((a[1]>y)!==(b[1]>y)) xs.push(a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]));
        a=b;
      }
      if (xs.length) mask.fill(1,y*width+Math.ceil(Math.min(...xs)),y*width+Math.ceil(Math.max(...xs)));
    }
  }
  return mask;
}

for (const id of ['torre-de-belem','palacio-da-pena']) {
  const [before,after] = [original,current].map(api => {
    const root = api.createLandmark(id,{THREE:adapter});
    try {
      api.prepareLandmarkLevels(root);
      return root.levels.map(({object}) => {
        const parts=partsFor(object,false), box=bounds3(parts);
        return { box, mask:plan(parts,box) };
      });
    } finally { api.disposeLandmark(root); }
  });
  for (const [i,{box,mask}] of before.entries()) {
    assert.deepEqual(after[i].box,box,id+' envelope moved');
    const changed=mask.reduce((n,value,k)=>n+Number(value!==after[i].mask[k]),0);
    assert.equal(changed,0,id+' plan cells changed at tier '+i);
  }
  console.log(id,before[0].box);
}

const world = createWorld(tileReader('data/tiles-v10'));
const rgba = new Uint8Array(w*h*poses.length*12);
for (const [row,view] of views(poses).entries()) {
  const before = renderIcon(world,view,original), after = renderIcon(world,view);
  let count=0, silhouette=0;
  for (let p=0;p<w*h;p++) {
    const at = ((row*h+Math.floor(p/w))*3*w+p%w)*4;
    let delta=0;
    for (let c=0;c<3;c++) {
      const a=before[3*p+c], b=after[3*p+c];
      rgba[at+c]=a;
      rgba[at+4*w+c]=b;
      delta=Math.max(delta,Math.abs(a-b));
    }
    rgba[at+3]=rgba[at+4*w+3]=rgba[at+8*w+3]=255;
    rgba[at+8*w]=Math.min(255,delta*9);
    rgba[at+8*w+1]=Math.min(255,delta*6);
    if (delta>=3) count++;
    const sky = image => image[3*p]===192 && image[3*p+1]===217 && image[3*p+2]===235;
    if (sky(before)!==sky(after)) silhouette++;
  }
  console.log(view.camera.name,count,silhouette);
  assert.ok(count>0);
}
if (process.argv[2]) writeFileSync(process.argv[2],encodePng({width:w*3,height:h*poses.length,rgba}));
