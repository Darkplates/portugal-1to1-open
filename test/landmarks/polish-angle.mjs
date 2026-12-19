// Optional Windows ANGLE pass. The W344 EGL runner accepts projected
// triangles grouped by draw, with one count followed by xyzuv per vertex.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { registerHooks } from 'node:module';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { adapter, partsFor } from './elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import cameras from '../../tools/qa/cameras/polish-w341.json' with { type: 'json' };
import roundTwo from '../../tools/qa/cameras/polish-w341-r2.json' with { type: 'json' };

import roundThree from '../../tools/qa/cameras/polish-w341-r3.json' with { type: 'json' };

import roundFour from '../../tools/qa/cameras/polish-w341-r4.json' with { type: 'json' };

import roundFive from '../../tools/qa/cameras/polish-w341-r5.json' with { type: 'json' };
import roundSeven from '../../tools/qa/cameras/polish-w341-r7.json' with { type: 'json' };
import { penaClock } from '../../client/landmarks/heritage-details.js';
import { suspensionDetails } from '../../client/landmarks/bridge-details.js';

const fifth = process.argv.includes('--round5');
const fourth = process.argv.includes('--round4');
const third = process.argv.includes('--round3');
const second = process.argv.includes('--round2');
const seventh = process.argv.includes('--round7');
const [id,poses,file,commit,build,keys] = seventh
  ? ['palacio-da-pena',roundSeven,'pena.js','b56de75','pena',['granite','yellow','penaRed','azulejo']]
  : fifth
  ? ['ponte-25-de-abril',roundFive,'bridges.js','374a5be','april25',['red','concrete','cable']]
  : fourth
  ? ['palacio-da-pena',roundFour,'pena.js','d885414','pena',['granite','yellow','penaRed','azulejo']]
  : third ? ['mosteiro-da-batalha',roundThree,'batalha.js','65e098d','batalha']
  : second ? ['convento-de-cristo',roundTwo,'convent.js','cee7981','convent']
  : ['se-do-porto',cameras,'porto.js','f5ea4f7','portoCathedral',['granite','marble','dark','tile']];
const site = LANDMARKS.find(l => l.id === id);
const camera = poses.find(c => c.name === (seventh ? id+'-50m' : id));
const [e,n] = project(0,site.lon,site.lat);
const [ce,cn] = project(0,camera.lon,camera.lat);
const groundZ = site.heightRef==='sea' ? 0 : createWorld(tileReader('data/tiles-v10')).ground(0,e,n).h;
const angle = -site.rotationDeg*Math.PI/180;
const ctx = { THREE: adapter, settings: { quality: 'high' }, groundZ };
const source = execFileSync('git',['show',commit+':client/landmarks/'+file],{encoding:'utf8'});
const hook = registerHooks({ load(url,context,next) {
  return url.endsWith('/client/landmarks/'+file+'?before')
    ? { format: 'module', source, shortCircuit: true } : next(url,context);
}});
const original = await import('../../client/landmarks/'+file+'?before');
hook.deregister();
const palette = makeMaterials(adapter,keys ?? ['limestone','weatheredLimestone','tile','dark'],{value:0});
const builder = new ModelBuilder(adapter,palette,site.name,site.radius);
original[build](builder,0,ctx);
if (fifth) suspensionDetails(builder,0);
if (seventh) penaClock(builder,0);
const before = builder.finish();
const after = createLandmark(id,ctx);

function stream(model) {
  const values = [], focal = 1/Math.tan(67*Math.PI/360);
  const { sin, cos } = Math;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const start = values.length;
    values.push(0);
    for (const part of partsFor(mesh,false)) for (const triangle of part.triangles) {
      // The elevation adapter expands both triangles at every sphere pole.
      // Three.js only emits the one with three distinct positions.
      if (mesh.geometry instanceof adapter.SphereGeometry && triangle.some((p,i) =>
        p.every((v,k) => Math.abs(v-triangle[(i+1)%3][k]) < 1e-8))) continue;
      for (const [x,y,z] of triangle) {
        const east=e-ce+x*cos(angle)+z*sin(angle), north=n-cn+x*sin(angle)-z*cos(angle);
        const up=groundZ+y-camera.h, forward=north*cos(camera.yaw)-east*sin(camera.yaw);
        const depth=forward*cos(camera.pitch)+up*sin(camera.pitch);
        if (!(depth>1)) throw Error('Invalid projection');
        values.push((east*cos(camera.yaw)+north*sin(camera.yaw))*focal*9/16/depth,
          (up*cos(camera.pitch)-forward*sin(camera.pitch))*focal/depth,1-2/depth,x,y);
      }
    }
    values[start] = (values.length-start-1)/5;
  });
  return new Float32Array(values);
}
const dir = mkdtempSync(join(tmpdir(),'w341-'));
const files = [];
function save(name,bytes) {
  const file = join(dir,name);
  writeFileSync(file,bytes,{flag:'wx'});
  files.push(file);
}
try {
  save('before.bin',stream(before));
  // An A/A run isolates scheduling noise without changing the paired limit.
  save('after.bin',stream(process.argv.includes('--control') ? before : after));
  save('mill.vert.glsl', '#version 300 es\nin vec3 position; in vec2 uv; out vec2 wall; void main(){wall=uv; gl_Position=vec4(position,1.);}');
  save('mill.frag.glsl', '#version 300 es\nprecision highp float; in vec2 wall; out vec4 color; void main(){color=vec4(.8+.1*sin(wall.x),.7,.5+.1*cos(wall.y),1.);}');
  const quote = value => "'" + value.replaceAll("'","''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs','test/landmarks-centro/AngleMill.cs'].map(s=>quote(resolve(s)));
  const angleDir = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles,'Mozilla Firefox');
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @("+sources.join(',')+
    ")\n[SkyAngleSmoke]::RunMill("+quote(angleDir)+","+quote(dir)+")";
  execFileSync('powershell.exe',['-NoProfile','-Command',command],{stdio:'inherit'});
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(dir);
  disposeLandmark(before);
  disposeLandmark(after);
}

