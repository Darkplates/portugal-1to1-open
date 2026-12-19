// Optional Windows ANGLE pass. The W344 EGL runner accepts projected
// triangles grouped by draw, with one count followed by xyzuv per vertex.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { registerHooks } from 'node:module';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { SURVEY } from '../../client/landmarks/lisboa/survey-data.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { regionalMaterials } from '../../client/landmarks/lisboa/materials.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import cameras from '../../tools/qa/cameras/polish-w342-r2.json' with { type: 'json' };
import roundThree from '../../tools/qa/cameras/polish-w342-r3.json' with { type: 'json' };
import roundFour from '../../tools/qa/cameras/polish-w342-r4.json' with { type: 'json' };
import { WAVE7_SURVEY } from '../../client/landmarks/lisboa/wave7-survey-data.js';
import { WAVE4_SURVEY } from '../../client/landmarks/lisboa/wave4-survey-data.js';
import roundFive from '../../tools/qa/cameras/polish-w342-r5.json' with { type: 'json' };
import roundSix from '../../tools/qa/cameras/polish-w342-r6.json' with { type: 'json' };
import roundSeven from '../../tools/qa/cameras/polish-w342-r7.json' with { type: 'json' };
import roundEight from '../../tools/qa/cameras/polish-w342-r8.json' with { type: 'json' };
import roundNine from '../../tools/qa/cameras/polish-w342-r9.json' with { type: 'json' };

import roundTen from '../../tools/qa/cameras/polish-w342-r10.json' with { type: 'json' };

import roundEleven from '../../tools/qa/cameras/polish-w342-r11.json' with { type: 'json' };

import roundTwelve from '../../tools/qa/cameras/polish-w342-r12-older.json' with { type: 'json' };

const rounds = {
  12: [roundTwelve,'campo-pequeno','23e0b84','modern','campo','brick tile dark navy'],
  11: [roundEleven,'hotel-palacio-estoril','c4ae0b1','wave7-models'],
  10: [roundTen,'sao-vicente-de-fora','3454675','churches','vicente','white tile lioz dark'],
  9: [roundNine,'palacio-de-sao-bento','7c13c34','palaces','saobento','lioz tile marble dark'],
  2: [cameras,'centro-cultural-de-belem','5554ef9','modern','ccb','sandstone lioz concrete glass'],
  3: [roundThree,'torres-das-amoreiras','cee7981','modern','amoreiras','concrete glass pink blue'],
  4: [roundFour,'estufa-fria-de-lisboa','613ad58','wave7-models'],
  5: [roundFive,'lx-factory','e99bde5','wave4-waterfront','lx','brick tile white dark'],
  6: [roundSix,'palacio-de-queluz','680a412','palaces','queluz','pink lioz tile dark'],
  7: [roundSeven,'oceanario-de-lisboa','d885414','wave4-waterfront','oceanario','white concrete silver blueSteel'],
  8: [roundEight,'convento-do-carmo','9df454e','churches','carmo','sandstone lioz granite dark'],
};
const round = Number(process.argv.find(arg=>arg.startsWith('--round-'))?.slice(8) ?? 2);
const [poses,id,revision,file,method,materials] = round===11 && process.argv.includes('--tejo')
  ? [roundEleven,'central-tejo','c4ae0b1','wave4-waterfront','tejo','brick silver lioz dark']
  : rounds[round];
const survey = WAVE7_SURVEY.find(l => l.id === id);
const site = LANDMARKS.find(l => l.id === id);
const camera = poses.find(c => c.name === id);
const [e,n] = project(0,site.lon,site.lat);
const [ce,cn] = project(0,camera.lon,camera.lat);
const groundZ = survey?.groundM ?? createWorld(tileReader('data/tiles-v10')).ground(0,e,n).h;
const angle = -site.rotationDeg*Math.PI/180;
const ctx = { THREE: adapter, settings: { quality: 'high' }, groundZ };
const path = 'client/landmarks/lisboa/'+file+'.js';
const source = execFileSync('git',['show',revision+':'+path],{encoding:'utf8'});
const hook = registerHooks({ load(url,context,next) {
  return url.endsWith('/'+path+'?before')
    ? { format: 'module', source, shortCircuit: true } : next(url,context);
}});
const baseline = await import('../../'+path+'?before');
hook.deregister();
const keys = (materials ?? baseline.WAVE7_MODELS[id][1]).split(' ');
const palette = regionalMaterials(adapter,keys,{value:0});
const builder = new ModelBuilder(adapter,palette,site.name,site.radius);
builder.surfaces = new Map();
builder.detail = 2;
builder.geographicElevation = round>=4;
const build = method ? baseline[method] : baseline.WAVE7_MODELS[id][0];
build(builder, survey?.parts ?? (WAVE4_SURVEY[id] ?? SURVEY[id])[3], site.heightM);
const { flushSurfaces } = await import('../../client/landmarks/lisboa/geometry.js');
flushSurfaces(builder);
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
const dir = mkdtempSync(resolve('test/landmarks-lisboa/w342-angle-'));
const files = [];
function save(name,bytes) {
  const file = join(dir,name);
  writeFileSync(file,bytes,{flag:'wx'});
  files.push(file);
}
try {
  save('before.bin',stream(before));
  save('after.bin',stream(after.levels[0].object));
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
