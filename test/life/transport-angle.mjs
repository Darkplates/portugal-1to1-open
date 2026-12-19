// Replay only the changed batches through the existing offline ANGLE timer.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { baseline, priorModel } from './transport-pixels.mjs';
import { THREE } from './three.mjs';
import { createLifeMaterial } from '../../client/life/models.js';
import original from '../../tools/qa/cameras/polish-w358.json' with { type: 'json' };

import roundTwo from '../../tools/qa/cameras/polish-w358-r2.json' with { type: 'json' };

import roundThree from '../../tools/qa/cameras/polish-w358-r3.json' with { type: 'json' };
import roundFour from '../../tools/qa/cameras/polish-w358-r4.json' with { type: 'json' };
const round4 = process.argv.includes('--r4');
const round3 = round4 || process.argv.includes('--r3');
const round2 = round3 || process.argv.includes('--r2');
const views = round4 ? roundFour : round3 ? roundThree : round2 ? roundTwo : original;

function inspect(life, sample) {
  const {models, ctx} = life, eye = ctx.camera.position;
  const update = models.temp.updateMatrix;
  models.temp.updateMatrix = function () {
    update.call(this);
    this.matrix.pose = [this.rotation.y, this.rotation.x, this.scale.x, this.scale.y, this.rotation.z];
  };
  try { sample(0); } finally { models.temp.updateMatrix = update; }
  const before = [], after = [];
  let instances = 0;
  for (const [name,{mesh,used}] of models.batches) {
    const fishing = round2 && /^(xavega|bote)/.test(name);
    const transit = /^(bus|motorbike|tram|portoTram|funicular|moliceiro|catamaran|ferry|.*Cab$|.*Coach$)/.test(name);
    const extra = /^(marina|expressBus|regionalBus|tukTuk|compactTuk|rabelo|riverCruise)/.test(name);
    if (!used || !(fishing || transit || extra)) continue;
    instances += used;
    for (const [stream, geo] of [[before,baseline.batch(priorModel(name)).mesh.geometry],[after,mesh.geometry]]) {
      const p = geo.attributes.position.array;
      stream.push(used*p.length/3);
      for (let i=0;i<used;i++) {
        const pose=mesh.positions[i], [angle,grade,scale,height,roll]=pose.pose, [x,y,z]=pose;
        const c=Math.cos(angle), s=Math.sin(angle), a=Math.cos(grade), b=Math.sin(grade);
        for (let j=0;j<p.length;j+=3) {
          const dx=p[j]*scale*Math.cos(roll)-height*p[j+1]*Math.sin(roll);
          const y1=p[j]*scale*Math.sin(roll)+height*p[j+1]*Math.cos(roll);
          const dy=a*y1-b*p[j+2]*height, dz=b*y1+a*p[j+2]*height;
          stream.push(x-eye.x+c*dx+s*dz, y-eye.y+dy, eye.z-z+s*dx-c*dz, dx,dz);
        }
      }
    }
  }
  if (!after.every(Number.isFinite) || !before.every(Number.isFinite)) throw Error('Invalid frame');
  return { before:new Float32Array(before), after:new Float32Array(after), instances };
}

let best;
const cameraName = process.argv.slice(2).find(arg => !arg.startsWith('--'));
const selected = cameraName ? views.filter(v => v.name === cameraName) : views;
if (!selected.length) throw Error('Unknown transport camera');
for (const view of selected) {
  const input = await crowdWeatherInput(view,'data/tiles-v10',{ radius:760, preset:'high', includeDecor:true });
  const replay = await replayCrowdWeather(view,input,{preset:'high',inspect,settleSeconds:round2 ? undefined : 30});
  const snapshot = replay.snapshot;
  replay.dispose();
  console.log(view.name,snapshot.instances,'instances',Math.floor(snapshot.after.length/15),'triangles');
  if (!best || snapshot.after.length>best.after.length) best={view,...snapshot};
}
const {view,before,after}=best;
if (!after.length) throw Error('No transport in High replay');
console.log('Busiest by submissions in selection:',view.name);
const dir=mkdtempSync(join(tmpdir(),'w358-')), files=[];
function save(name, bytes) {
  const file = join(dir, name);
  writeFileSync(file, bytes, { flag: 'wx' });
  files.push(file);
}
try {

  // Link the actual transport tint and route blind code with the timer.
  const shader = {
    uniforms: {},
    vertexShader: '#include <common>\nin vec3 position, color, instanceColor; out vec3 vColor;\nvoid main(){vColor=color;\n#include <color_vertex>\ngl_Position=vec4(position,1.);}',
    fragmentShader: '#include <common>\nin vec3 vColor; out vec4 result;\nvoid main(){vec4 diffuseColor=vec4(vColor,1.); vec3 totalEmissiveRadiance=vec3(0.);\n#include <emissivemap_fragment>\nresult=diffuseColor+vec4(totalEmissiveRadiance,0.);}',
  };
  createLifeMaterial(THREE).onBeforeCompile(shader);
  const prefix = '#version 300 es\nprecision highp float;\n';
  save('blind.vert.glsl', prefix+'#define USE_INSTANCING_COLOR\n#define varying out\n#define attribute in\n'+
    shader.vertexShader.replaceAll(/#include <\w+>/g,''));
  save('blind.frag.glsl', prefix+'#define varying in\n'+shader.fragmentShader.replaceAll(/#include <\w+>/g,''));
  const control = process.argv.includes('--control');
  if (control) console.log('A/A control: candidate geometry in both streams');
  save('before.bin', control ? after : before);
  save('after.bin', after);
  save('mill.vert.glsl', `#version 300 es
in vec3 position;
in vec2 uv;
out vec2 localXZ;
void main() {
  localXZ = uv;
  float yaw = ${view.yaw}, pitch = ${view.pitch};
  float forward = position.z*cos(yaw)-position.x*sin(yaw);
  float depth = forward*cos(pitch)+position.y*sin(pitch);
  float scale = 1./tan(radians(33.5));
  gl_Position = vec4((position.x*cos(yaw)+position.z*sin(yaw))*scale*9./16.,
    (position.y*cos(pitch)-forward*sin(pitch))*scale,depth-.2,depth);
}`);
  save('mill.frag.glsl', `#version 300 es
precision highp float;
in vec2 localXZ;
out vec4 color;
void main(){color=vec4(.8+.1*sin(localXZ.x),.7,.5+.1*cos(localXZ.y),1.);}`);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landmarks-centro/AngleMill.cs'].map(s => quote(resolve(s)));
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox');
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" + sources.join(',') +
    ")\n[SkyAngleSmoke]::RunMill(" + quote(angle) + "," + quote(dir) + ")";
  const repeats = process.argv.includes('--repeat') ? 3 : 1;
  for (let i=0;i<repeats;i++) {
    try {
      execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
    } catch (error) {
      console.error('ANGLE run', i+1, 'failed with status', error.status);
      process.exitCode = 1;
    }
  }
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(dir);
}
