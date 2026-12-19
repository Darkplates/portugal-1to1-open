// CPU depth-buffer comparison at the nine QA poses. Each row shows the
// original, current and amplified pixel difference (no scenery or lighting).
import { raster, w, h } from './landmark-raster.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { registerHooks } from 'node:module';
import { writeFileSync } from 'node:fs';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import poses from '../../tools/qa/cameras/polish-w341-r5.json' with { type: 'json' };
import { adapter } from './elevations.mjs';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { BRIDGE_PLACEMENTS } from '../../client/landmarks/bridge-decks.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { civilDetails } from '../../client/landmarks/civil-details.js';
import { distantInfante } from '../../client/landmarks/bridges.js';
import * as current from '../../client/landmarks/models.js';

const ref = '374a5be';
const hook = registerHooks({
  resolve(specifier,context,next) {
    const result = next(specifier,context);
    if (context.parentURL?.endsWith('?civilBefore') && /\/(bridges|alcantara-aqueduct)\.js$/.test(result.url))
      result.url += '?civilBefore';
    return result;
  },
  load(url,context,next) {
    if (!url.endsWith('?civilBefore')) return next(url,context);
    const file = new URL(url).pathname.split('/').at(-1);
    const source = execFileSync('git',['show',ref+':client/landmarks/'+file],{encoding:'utf8'});
    return {format:'module',source,shortCircuit:true};
  },
});
const original = await import('../../client/landmarks/models.js?civilBefore');
hook.deregister();

const world = createWorld(tileReader('data/tiles-v10'));
const sheet = new Uint8Array(w*3*h*poses.length*4);
const {min,max} = Math;
for (const [row,camera] of validateCameras(poses,{complete:true}).entries()) {
  const id=camera.name.replace(/-(pier|street)$/,'');
  const site=LANDMARKS.find(l=>l.id===id);
  const [lat,lon,angle]=BRIDGE_PLACEMENTS[id] ?? [site.lat,site.lon,site.rotationDeg];
  const [e,n]=project(0,lon,lat), [ce,cn]=project(0,camera.lon,camera.lat);
  const base=site?.heightRef==='ground'?world.ground(0,e,n).h:0;
  const distance=Math.hypot(e-ce,n-cn,camera.h-base);
  const [before,after]=[original,current].map(api=>{
    let root;
    if (site) root=api.createLandmark(id,{THREE:adapter,landmarkDistance:distance,settings:{quality:'high'}});
    else {
      assert.equal(id,'ponte-do-infante');
      const g=new ModelBuilder(adapter,makeMaterials(adapter,['concrete'],{value:0}),id);
      distantInfante(g);
      if (api===current) civilDetails.get(id)(g,2);
      root=g.finish();
    }
    try { return raster(root,camera,-angle*Math.PI/180,e-ce,n-cn,base); }
    finally { api.disposeLandmark(root); }
  });
  let changed=0;
  for (let i=0;i<w*h;i++) {
    const at=((row*h+Math.floor(i/w))*3*w+i%w)*4;
    let delta=0;
    for (let c=0;c<3;c++) {
      const a=before[i*3+c], b=after[i*3+c];
      sheet[at+c]=a; sheet[at+4*w+c]=b;
      delta=max(delta,Math.abs(a-b));
    }
    sheet[at+3]=sheet[at+4*w+3]=sheet[at+8*w+3]=255;
    sheet[at+8*w]=min(255,delta*9);
    sheet[at+8*w+1]=min(255,delta*6);
    if (delta>=3) changed++;
  }
  console.log(camera.name, Math.round(distance)+' m', changed+' changed pixels');
  assert.ok(changed>0,camera.name);
}
if (process.argv[2]) writeFileSync(process.argv[2],encodePng({width:w*3,height:h*poses.length,rgba:sheet}));
