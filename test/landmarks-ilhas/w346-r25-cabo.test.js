import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { buildTerrain, prepareMadeiraGround } from '../../client/ground/terrain.js';
import { meshRay } from '../../client/ground/audit-pavement.mjs';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { partsFor } from '../landmarks/elevations.mjs';
import { auditThree as THREE } from './w346-r24-audit.mjs';

const mix = (a,b,t) => a.map((v,i)=>v+(b[i]-v)*t);

function surface(triangles,x,z) {
  let height = -Infinity;
  for (const [a,b,c] of triangles) {
    const u = b.map((v,i)=>v-a[i]), v = c.map((w,i)=>w-a[i]);
    const det = u[0]*v[2]-u[2]*v[0];
    if (Math.abs(det)<1e-8) continue;
    const s = ((x-a[0])*v[2]-(z-a[2])*v[0])/det;
    const t = (u[0]*(z-a[2])-u[2]*(x-a[0]))/det;
    if (s>=-1e-6 && t>=-1e-6 && s+t<=1+1e-6) height=Math.max(height,a[1]+u[1]*s+v[1]*t);
  }
  return height;
}

test('Cabo Girão has an unobstructed continuous connection from the tile to the glass deck',
  {skip:!existsSync('data/tiles-v10') && 'No local v10 terrain'},async t=>{
    const entry = LANDMARKS.find(row=>row.id==='cabo-girao');
    const [e,n] = project(entry.zone,entry.lon,entry.lat);
    const size = 512, i = Math.floor(e/size), j = Math.floor(n/size);
    const tile = tileReader('data/tiles-v10')(entry.zone,i,j);
    await prepareMadeiraGround(tile);
    const { meshes } = buildTerrain(tile,{level:0,quality:'high',detail:1});
    const ground = meshRay(meshes.filter(mesh=>mesh.key==='gnd.terrain'),size);
    const yaw = -entry.rotationDeg*Math.PI/180, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const grade = (x,z)=>ground(e-i*size+cos*x+sin*z,n-j*size+sin*x-cos*z);
    const model = createLandmark(entry.id,{THREE,settings:{quality:'high'}},0);
    try {
      const parts = partsFor(model,false);
      const faces = slot=>parts.filter(p=>p.material.endsWith('.'+slot)).flatMap(p=>p.triangles);
      const deck = faces('glass'), landing = faces('concrete'), rail = faces('iron');
      let step=0;
      for (let column=1;column<20;column++) {
        const u=column/20;
        const gate = mix([-1.54,0,-7.63],[.36,0,-7.62],u);
        const foot = mix([-.35,0,-10.5],[1.55,0,-10.5],u);
        const goal = surface(deck,gate[0],gate[2]);
        const start = grade(foot[0],foot[2]);
        assert.ok(Number.isFinite(goal) && Number.isFinite(start));
        step=Math.max(step,Math.abs(surface(landing,gate[0],gate[2])-goal),
          Math.abs(surface(landing,foot[0],foot[2])-start));
        for(let row=0;row<=16;row++) {
          const [x,,z]=mix(foot,gate,row/16);
          const h=surface(landing,x,z);
          assert.ok(Number.isFinite(h) && h>=grade(x,z)-.02,'Continuous paved surface');
          const obstruction=surface(rail,x,z)-h;
          assert.ok(obstruction<.025,`Guardrail obstruction ${obstruction} m at ${column}/${row}`);
        }
      }
      assert.ok(step<.005,'Entry step '+step);
      t.diagnostic('Maximum height difference across both seams '+(1000*step).toFixed(2)+' mm');
    } finally { disposeLandmark(model); }
  });
