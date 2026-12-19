import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { prepareWaterfront, buildTerrain, buildRoads, buildAreas } from '../../client/ground/build.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from '../landmarks-ilhas/three-fixture.mjs';

const cameras = n => JSON.parse(readFileSync(new URL('../../tools/qa/cameras/polish-'+n+'.json',import.meta.url)));
const views = cameras('w354-r4');
test('the Funchal controls load with finite absolute eye positions, terrain and visible targets', {
  skip: !existsSync('data/tiles-v10/1/0') && 'The Madeira bake is unavailable',
}, async t => {
  const read = tileReader('data/tiles-v10'), world = createWorld(read);
  validateCameras(views,{complete:true});
  const original = cameras('w355-r2').find(c=>c.name==='funchal-viewpoint');
  const statue = LANDMARKS.find(l=>l.id==='estatua-cristiano-ronaldo');
  for (const name of [original.name,statue.id]) {
    const c=views.find(view=>view.name===name);
    assert.ok(c && Number.isFinite(c.h) && c.eye===undefined);
    assert.equal(zoneForLonLat(c.lon,c.lat),1);
    const [e,n]=project(1,c.lon,c.lat);
    const [x,y]=tileOf(0,e,n);
    const tile=read(1,x,y);
    assert.ok(tile);
    const ground=world.ground(1,e,n);
    assert.equal(ground.water,false);
    assert.equal(checkPose(world,c).before.bad,false);
    if (name===original.name) {
      for (const field of ['lat','lon','yaw','pitch']) assert.equal(c[field],original[field]);
      assert.ok(Math.abs(c.h-ground.h-1.65)<0.001);
    } else {
      assert.equal(c.target.lat,statue.lat);
      assert.equal(c.target.lon,statue.lon);
      const root=createLandmark(name,{THREE,settings:{quality:'high'}});
      let vertices=0;
      root.traverse(o=>{
        if (!o.geometry) return;
        const p=o.geometry.attributes.position;
        assert.ok(p.array.every(Number.isFinite));
        vertices+=p.count;
      });
      assert.ok(vertices>0);
      disposeLandmark(root);
      t.diagnostic('Statue mesh vertices '+vertices);
    }
    const [u,v]=project(1,c.target.lon,c.target.lat);
    const distance=Math.hypot(u-e,v-n);
    const dot=((n-v)*-Math.cos(c.yaw)+(e-u)*Math.sin(c.yaw))/distance;
    assert.ok(dot>0.999 && Math.abs(Math.atan2(c.target.h-c.h,distance)-c.pitch)<0.005);
    await prepareWaterfront(tile);
    const opts={quality:'high',detail:1};
    const meshes=[...buildTerrain(tile,opts).meshes,...buildRoads(tile,opts),...buildAreas(tile,opts)];
    assert.ok(meshes.length>0 && meshes.every(m=>m.positions.every(Number.isFinite)));
    t.diagnostic([name,1,x,y,ground.h,c.h,distance,meshes.length].join(' '));
  }
});
