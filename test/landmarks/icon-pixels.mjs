// Compare the pre-R3 registrations to the current national icons.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { project } from '../../shared/geo.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { encodePng } from '../../tools/qa/png.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import poses from '../../tools/qa/cameras/polish-w341-r6.json' with { type: 'json' };
import { LANDMARKS } from '../../client/landmarks/registry.js';
import * as current from '../../client/landmarks/models.js';
import { adapter } from './elevations.mjs';
import { raster, w, h } from './landmark-raster.mjs';

export function views(input=poses) {
  return validateCameras(input,{complete:true}).map(camera => {
    const [,id,metres] = camera.name.match(/^(.+)-(10|20|50|80|200|300|500)m$/);
    const site = LANDMARKS.find(l => l.id === id);
    const [ce,cn] = project(0,camera.lon,camera.lat);
    const [te,tn] = project(0,camera.target.lon,camera.target.lat);
    const range = Math.hypot(te-ce,tn-cn,camera.target.h-camera.h);
    assert.ok(Math.abs(range-Number(metres)) < .01,camera.name);
    assert.ok(Number.isFinite(camera.h) && site);
    return {camera,site,ce,cn};
  });
}

export function renderIcon(world,{site,camera,ce,cn},api=current) {
  const [e,n] = project(0,site.lon,site.lat);
  const base = site.heightRef==='ground' ? world.ground(0,e,n).h : 0;
  const landmarkDistance = Math.hypot(e-ce,n-cn,camera.h-base);
  const root = api.createLandmark(site.id,{THREE:adapter,landmarkDistance,settings:{quality:'high'}});
  try { return raster(root,camera,-site.rotationDeg*Math.PI/180,e-ce,n-cn,base); }
  finally { api.disposeLandmark(root); }
}

if (import.meta.main) {
  const hook = registerHooks({
    load(url,context,next) {
      if (!url.endsWith('models.js?iconsBefore')) return next(url,context);
      const source = execFileSync('git',['show','387df9f:client/landmarks/models.js'],{encoding:'utf8'});
      return {format:'module',source,shortCircuit:true};
    },
  });
  const original = await import('../../client/landmarks/models.js?iconsBefore');
  hook.deregister();
  const world = createWorld(tileReader('data/tiles-v10'));
  const cameras = views();
  const rgba = new Uint8Array(w*h*cameras.length*4);
  const difference = new Uint8Array(rgba.length);
  for (const [i,view] of cameras.entries()) {
    const before = renderIcon(world,view,original), after = renderIcon(world,view);
    let changed = 0;
    for (let p=0;p<w*h;p++) {
      const at = ((Math.floor(i/3)*h+Math.floor(p/w))*3*w+i%3*w+p%w)*4;
      let delta = 0;
      for (let c=0;c<3;c++) {
        rgba[at+c] = after[p*3+c];
        delta = Math.max(delta,Math.abs(before[p*3+c]-after[p*3+c]));
      }
      rgba[at+3] = difference[at+3] = 255;
      difference[at] = Math.min(255,delta*9);
      difference[at+1] = Math.min(255,delta*6);
      if (delta>=3) changed++;
    }
    console.log(view.camera.name,changed);
  }
  for (const [file,pixels] of [[process.argv[2],rgba],[process.argv[3],difference]]) {
    if (file) writeFileSync(file,encodePng({width:w*3,height:h*cameras.length/3,rgba:pixels}));
  }
}
