// Browser-free High geometry control. Run from the repository root.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { registerHooks } from 'node:module';
import { project } from '../../shared/geo.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { getLandmarkParts, LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/centro/index.js';
import { createWave7 } from '../../client/landmarks/lisboa/wave7-geometry.js';
import { WAVE8_SURVEY } from '../../client/landmarks/centro/wave8-survey-data.js';
import cameras from '../../tools/qa/cameras/polish-w344.json' with { type: 'json' };
import roundTwo from '../../tools/qa/cameras/polish-w344-r2.json' with { type: 'json' };
import roundThree from '../../tools/qa/cameras/polish-w344-r3.json' with { type: 'json' };

import roundFour from '../../tools/qa/cameras/polish-w344-r4.json' with { type: 'json' };

import roundFive from '../../tools/qa/cameras/polish-w344-r5.json' with { type: 'json' };

import roundSix from '../../tools/qa/cameras/polish-w344-r6.json' with { type: 'json' };

import roundSeven from '../../tools/qa/cameras/polish-w344-r7.json' with { type: 'json' };
import { CentroBuilder } from '../../client/landmarks/centro/geometry.js';
import { centroMaterials } from '../../client/landmarks/centro/materials.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

import roundEight from '../../tools/qa/cameras/polish-w344-r8.json' with { type: 'json' };
import roundNine from '../../tools/qa/cameras/polish-w344-r9.json' with { type: 'json' };
import roundTen from '../../tools/qa/cameras/polish-w344-r10.json' with { type: 'json' };
import roundEleven from '../../tools/qa/cameras/polish-w344-r11.json' with { type: 'json' };
const eleventh=process.argv.includes('--round-11');
const stadium=eleventh && process.argv.includes('--stadium');
const tenth = process.argv.includes('--round-10');
const ninth = process.argv.includes('--round-9');
const fort = ninth && process.argv.includes('--sabugal');
const eighth = process.argv.includes('--round-8');
const seventh = process.argv.includes('--round-7');
const sixth = process.argv.includes('--round-6');
const fifth = process.argv.includes('--round-5');
const fourth = process.argv.includes('--round-4');
const third = process.argv.includes('--round-3');
const second = process.argv.includes('--round-2');
const vista = seventh && !process.argv.includes('--lorvao');
const id = eleventh ? (stadium ? 'estadio-cidade-de-coimbra' : 'mosteiro-de-alcobaca') : tenth ? (process.argv.includes('--schools') ? 'paco-das-escolas' : 'mosteiro-santa-clara-a-nova') : ninth ? (fort ? 'castelo-do-sabugal' : 'se-velha-de-coimbra') : eighth ? (process.argv.includes('--caldas') ? 'hospital-termal-caldas' : 'se-nova-de-coimbra') : vista ? 'fabrica-da-vista-alegre' : seventh ? 'mosteiro-de-lorvao' : sixth ? 'convento-de-sao-francisco-coimbra' : fifth ? 'museu-de-leiria' : fourth ? 'casa-dos-patudos' : third ? 'museu-do-caramulo' : second ? 'se-de-leiria' : 'moinho-do-papel';
const path = eleventh ? (stadium ? 'client/landmarks/centro/wave4-sites.js' : 'client/landmarks/centro/wave4-architecture.js') : tenth ? 'client/landmarks/centro/architecture-models.js' : ninth ? (fort ? 'client/landmarks/centro/wave4-forts.js' : 'client/landmarks/centro/architecture-models.js') : vista ? 'client/landmarks/centro/wave4-sites.js' : seventh || eighth ? 'client/landmarks/centro/wave4-architecture.js' : 'client/landmarks/centro/wave8-models.js';
const revision = eleventh ? 'c4ae0b1' : tenth ? '3454675' : ninth ? '7c13c34' : eighth ? '9df454e' : seventh ? 'd885414' : sixth ? '680a412' : fifth ? 'e99bde5' : fourth ? '613ad58' : third ? 'cee7981' : second ? '5554ef9' : '22cf4f5';
const source = execFileSync('git', ['show', revision + ':' + path], { encoding: 'utf8' });
const hook = registerHooks({ load(url, ctx, next) {
  return url.endsWith(path+'?before') ? { format: 'module', source, shortCircuit: true } : next(url,ctx);
}});
const original = await import('../../'+path+'?before');
hook.deregister();
const site = LANDMARKS.find(r => r.id === id);
const camera = (eleventh ? roundEleven : tenth ? roundTen : ninth ? roundNine : eighth ? roundEight : seventh ? roundSeven : sixth ? roundSix : fifth ? roundFive : fourth ? roundFour : third ? roundThree : second ? roundTwo : cameras).find(c => c.name === id);
const [e,n] = project(0,site.lon,site.lat), [ce,cn] = project(0,camera.lon,camera.lat);
const angle = -site.rotationDeg*Math.PI/180;
const ctx = { THREE:second || third || fourth || fifth || sixth || seventh || eighth || ninth || tenth || eleventh ? (await import('../landmarks/elevations.mjs')).adapter : THREE,
  settings:{quality:'high'}, groundZ:site.groundM ?? createWorld(tileReader('data/tiles-v10')).ground(0,e,n).h };
function beforeModel(){
  if(!seventh && !eighth && !ninth && !tenth && !eleventh) return createWave7(WAVE8_SURVEY.find(r=>r.id===id),original.WAVE8_MODELS[id],ctx);
  const builder=new CentroBuilder(ctx.THREE,centroMaterials(id,ctx,2,site.palette),site.name,2);
  const models = eleventh ? (stadium ? original.WAVE4_SITES : original.WAVE4_ARCHITECTURE) : tenth ? original.ARCHITECTURE_MODELS : ninth ? (fort ? original.WAVE4_FORTS : original.ARCHITECTURE_MODELS) : vista ? original.WAVE4_SITES : original.WAVE4_ARCHITECTURE;
  for(const part of getLandmarkParts(id)) if(part.role!=='reference') models[part.role](builder,part);
  return builder.finish();
}
const before = beforeModel();
const after = createLandmark(id,ctx);
const faces = [0,1,3,0,3,2,4,6,7,4,7,5,0,4,5,0,5,1,2,3,7,2,7,6,0,2,6,0,6,4,1,5,7,1,7,3];
const { sin, cos } = Math;
const focal = 1/Math.tan(67*Math.PI/360);

// Expand static triangles and box instances, keeping the draw boundaries.
function stream(model) {
  const values = [];
  model.traverse(m => {
    if (!m.isMesh) return;
    m.updateMatrix();
    const p = m.geometry.attributes.position;
    const expanded = m.geometry.elevationTriangles?.flat();
    const indices = !expanded && m.geometry.index ? (m.geometry.index.array ?? faces)
      : Array.from({length:expanded?.length ?? p.count},(_,i)=>i);
    if (!expanded && m.isInstancedMesh && p.count !== 8) throw Error('Expected only box instances');
    values.push((m.count ?? 1)*indices.length);
    for (let j=0;j<(m.count ?? 1);j++) {
      const mat = m.isInstancedMesh ? m.instanceMatrix.array.subarray(j*16) : m.matrix.elements;
      for (const i of indices) {
        const [u,v,w] = expanded?.[i] ?? [p.getX(i),p.getY(i),p.getZ(i)];
        const [x,y,z] = [0,1,2].map(k=>mat[k]*u+mat[k+4]*v+mat[k+8]*w+mat[k+12]);
        const east=e-ce+x*cos(angle)+z*sin(angle), north=n-cn+x*sin(angle)-z*cos(angle);
        const up=ctx.groundZ+y-camera.h, forward=north*cos(camera.yaw)-east*sin(camera.yaw);
        const depth=forward*cos(camera.pitch)+up*sin(camera.pitch);
        if (!(depth>1)) throw Error('Invalid projection');
        values.push((east*cos(camera.yaw)+north*sin(camera.yaw))*focal*9/16/depth,
          (up*cos(camera.pitch)-forward*sin(camera.pitch))*focal/depth,1-2/depth,x,y);
      }
    }
  });
  return new Float32Array(values);
}

const dir = mkdtempSync(join(tmpdir(),'w344-'));
const files = [];
function save(name,bytes) {
  const file = join(dir,name);
  writeFileSync(file,bytes,{flag:'wx'});
  files.push(file);
}
try {
  save('before.bin',stream(before));
  const control = process.argv.includes('--control');
  if (control) console.log('A/A control: identical baseline geometry in both streams');
  save('after.bin',stream(control ? before : after));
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
