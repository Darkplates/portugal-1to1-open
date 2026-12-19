// Check the actual Life draw list at the capture time, with local v10 guides.
import assert from 'node:assert/strict';
import { existsSync,readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { LifeRuntime } from '../../client/life/plugin.js';
import routes from '../../client/life/routes.generated.js';
import { createService,decodePath } from '../../client/life/transit.js';
import { createInfrastructure } from '../../client/infrastructure/plugin.js';
import { THREE,Group } from '../life/three.mjs';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const cameras=JSON.parse(readFileSync('tools/qa/cameras/polish-w356-r2.json'));
const c=cameras.find(shot=>shot.name==='w356-cais-do-sodre');
const [e,n]=project(0,c.lon,c.lat), [x,y]=project(0,c.target.lon,c.target.lat);
const date=new Date(Date.parse(c.date+'T00:00:00Z')+Math.round(c.time*3600000));
const ctx={THREE,scene:new Group(),origin:new FloatingOrigin(e,n),player:{zone:0,e,n},
  settings:{date,quality:'high'},events:new EventTarget(),uniforms:{},services:{}};
const fleet=routes.filter(r=>['ferry','catamaran'].includes(r.model));
const life=new LifeRuntime(ctx,fleet.map(r=>createService(r,r.paths.map(decodePath))));
ctx.services.life=life;
const plugin=createInfrastructure();
plugin.init({...ctx,THREE:HEADLESS_THREE});
try {
  for(let i=Math.floor(e/512)-2;i<=Math.floor(e/512)+2;i++){
    for(let j=Math.floor(n/512)-2;j<=Math.floor(n/512)+2;j++){
      const path='data/tiles-v10/0/0/'+i+'/'+j+'.bin.gz';
      if(existsSync(path))life.ferryGuides.add(path,decodeTile(gunzipSync(readFileSync(path))));
    }
  }
  life.update(0);
  plugin.update(0,ctx);
  const pose=life.transit.find(p=>p.route==='Cacilhas' && Math.hypot(p.at.e-x,p.at.n-y)<5);
  assert.ok(pose,'Expected a Cacilhas ferry within 5 m of the target');
  const source=life.models.batches.get('ferry').mesh;
  const fittings=ctx.scene.children.find(m=>m.name==='infrastructure.ferry-fittings');
  assert.ok(source.visible && fittings.visible && source.count>0);
  assert.equal(fittings.count,source.count);
  const range=Math.hypot(pose.at.e-e,pose.at.n-n);
  const yaw=Math.atan2(e-pose.at.e,pose.at.n-n);
  assert.ok(Math.abs(yaw-c.yaw)<.09);
  console.log({date,guideTiles:life.ferryGuides.tiles.size,range,
    targetError:Math.hypot(pose.at.e-x,pose.at.n-y),instances:source.count,
    batches:ctx.scene.children.filter(m=>m.name?.startsWith('infrastructure.') && m.visible!==false).length});
} finally {
  plugin.dispose();
  life.dispose();
}
