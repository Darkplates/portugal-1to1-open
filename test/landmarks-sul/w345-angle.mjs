// Optional Windows ANGLE pass. The W344 EGL runner accepts projected
// triangles grouped by draw, with one count followed by xyzuv per vertex.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { original, beforeRound2, beforeRound3, beforeRound4, beforeRound5, beforeRound6, beforeRound7, beforeRound8, beforeRound9, beforeRound10, beforeRound11 } from './w345-audit.mjs';
import { project } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import cameras from '../../tools/qa/cameras/polish-w345.json' with { type: 'json' };
import round11 from '../../tools/qa/cameras/polish-w345-r11.json' with { type: 'json' };
import round10 from '../../tools/qa/cameras/polish-w345-r10.json' with { type: 'json' };
import round9 from '../../tools/qa/cameras/polish-w345-r9.json' with { type: 'json' };
import round8 from '../../tools/qa/cameras/polish-w345-r8.json' with { type: 'json' };
import round7 from '../../tools/qa/cameras/polish-w345-r7.json' with { type: 'json' };
import round6 from '../../tools/qa/cameras/polish-w345-r6.json' with { type: 'json' };
import round5 from '../../tools/qa/cameras/polish-w345-r5.json' with { type: 'json' };
import round4 from '../../tools/qa/cameras/polish-w345-r4.json' with { type: 'json' };
import round3 from '../../tools/qa/cameras/polish-w345-r3.json' with { type: 'json' };
import round2 from '../../tools/qa/cameras/polish-w345-r2.json' with { type: 'json' };

// Highest triangle count by default. Pass --draws for the most mesh batches.
const eleventh = process.argv.includes('--round11');
const tenth = process.argv.includes('--round10');
const ninth = process.argv.includes('--round9');
const eighth = process.argv.includes('--round8');
const seventh = process.argv.includes('--round7');
const sixth = process.argv.includes('--round6');
const fifth = process.argv.includes('--round5');
const fourth = process.argv.includes('--round4');
const third = process.argv.includes('--round3');
const second = eleventh || tenth || ninth || eighth || seventh || sixth || fifth || fourth || third || process.argv.includes('--round2');
const id = eleventh ? (process.argv.includes('--draws') ? 'muralhas-e-aqueduto-de-serpa' : 'mercado-de-loule')
  : tenth ? (process.argv.includes('--draws') ? 'igreja-do-carmo-faro' : 'largo-da-igreja-de-querenca')
  : ninth ? 'mercados-de-olhao'
  : eighth ? (process.argv.includes('--draws') ? 'igreja-da-misericordia-de-tavira' : 'colegio-do-espirito-santo')
  : seventh ? (process.argv.includes('--draws') ? 'fortaleza-de-sagres'
  : process.argv.includes('--square') ? 'praca-marques-de-pombal-vrsa' : 'castelo-de-evoramonte')
  : sixth ? 'monsaraz'
  : fifth ? (process.argv.includes('--draws') ? 'muralhas-de-lagos' : 'castelo-de-marvao')
  : fourth ? 'castelo-de-noudar'
  : third ? (process.argv.includes('--draws') ? 'forte-da-graca' : 'castelo-de-viana-do-alentejo')
  : second ? (process.argv.includes('--draws') ? 'castelo-de-santiago-do-cacem' : 'castelo-de-alcacer-do-sal')
  : process.argv.includes('--draws') ? 'igreja-de-santa-maria-beja'
  : process.argv.includes('--pax') ? 'teatro-pax-julia' : 'castelo-de-paderne';
const site = LANDMARKS.find(l => l.id === id);
const camera = (eleventh ? round11 : tenth ? round10 : ninth ? round9 : eighth ? round8 : seventh ? round7 : sixth ? round6 : fifth ? round5 : fourth ? round4 : third ? round3 : second ? round2 : cameras).find(c => c.name === id);
const [e, n] = project(0, site.lon, site.lat);
const [ce, cn] = project(0, camera.lon, camera.lat);
const groundZ = createWorld(tileReader('data/tiles-v10')).ground(0, e, n).h;
const angle = -site.rotationDeg*Math.PI/180;
const ctx = { THREE: adapter, settings: { quality: 'high' }, groundZ };
const before = eleventh ? beforeRound11(id) : tenth ? beforeRound10(id) : ninth ? beforeRound9(id) : eighth ? beforeRound8(id) : seventh ? beforeRound7(id) : sixth ? beforeRound6(id) : fifth ? beforeRound5(id) : fourth ? beforeRound4(id) : third ? beforeRound3(id) : second ? beforeRound2(id) : id === 'castelo-de-paderne' ? createLandmark(id, ctx, 2) : original(id);
const after = createLandmark(id, ctx);

function stream(model) {
  const values = [], focal = 1/Math.tan(67*Math.PI/360);
  const { sin, cos } = Math;
  let boxStart;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    const start = values.length;
    values.push(0);
    for (const part of partsFor(mesh, false)) for (const triangle of part.triangles) {
      // The elevation adapter expands both triangles at every sphere pole.
      // Three.js only emits the one with three distinct positions.
      // Round 3 includes conical towers. Their zero-radius rings have
      // the same collapsed triangle on each segment as the sphere poles.
      if ((mesh.geometry instanceof adapter.SphereGeometry ||
          (third || seventh || eighth || ninth || tenth || eleventh) && mesh.geometry instanceof adapter.CylinderGeometry) && triangle.some((p, i) =>
        p.every((v, k) => Math.abs(v-triangle[(i+1)%3][k]) < 1e-8))) continue;
      for (const [x, y, z] of triangle) {
        const east=e-ce+x*cos(angle)+z*sin(angle), north=n-cn+x*sin(angle)-z*cos(angle);
        const up=groundZ+y-camera.h, forward=north*cos(camera.yaw)-east*sin(camera.yaw);
        const depth=forward*cos(camera.pitch)+up*sin(camera.pitch);
        // The large enclosures can extend behind the eye. Supply clip-space
        // coordinates and let ANGLE clip those triangles before division.
        const horizontal = (east*cos(camera.yaw)+north*sin(camera.yaw))*focal*9/16;
        const vertical = (up*cos(camera.pitch)-forward*sin(camera.pitch))*focal;
        if (second) values.push(horizontal,vertical,depth,x,y);
        else {
          if (!(depth>1)) throw Error('Invalid projection');
          values.push(horizontal/depth,vertical/depth,1-2/depth,x,y);
        }
      }
    }
    values[start] = (values.length-start-1)/5;
    // The test reconstruction restores removed decorations separately.
    // Rejoin their trim boxes to the original instanced draw.
    if ((third || seventh || tenth || eleventh) && model===before && mesh.geometry instanceof adapter.BoxGeometry &&
        mesh.material.name.endsWith(eleventh ? '.ochre' : seventh || tenth ? '.lioz' : '.sandstone')) {
      if (boxStart===undefined) boxStart = start;
      else {
        const batch = values.splice(start);
        values.splice(boxStart+1+values[boxStart]*5, 0, ...batch.slice(1));
        values[boxStart] += batch[0];
      }
    }
  });
  return new Float32Array(values);
}
const dir = mkdtempSync(join(tmpdir(), 'w345-'));
const files = [];
function save(name, bytes) {
  const file = join(dir, name);
  writeFileSync(file, bytes, {flag: 'wx'});
  files.push(file);
}
try {
  save('before.bin', stream(before));
  save('after.bin', stream(after));
  const clip = second ? 'vec4(position.xy,position.z-2.,position.z)' : 'vec4(position,1.)';
  save('mill.vert.glsl', '#version 300 es\nin vec3 position; in vec2 uv; out vec2 wall; void main(){wall=uv; gl_Position='+clip+';}');
  save('mill.frag.glsl', '#version 300 es\nprecision highp float; in vec2 wall; out vec4 color; void main(){color=vec4(.8+.1*sin(wall.x),.7,.5+.1*cos(wall.y),1.);}');
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landmarks-centro/AngleMill.cs'].map(s => quote(resolve(s)));
  const angleDir = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox');
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @("+sources.join(',')+
    ")\n[SkyAngleSmoke]::RunMill("+quote(angleDir)+", "+quote(dir)+")";
  execFileSync('powershell.exe',['-NoProfile','-Command',command],{stdio:'inherit'});
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(dir);
  disposeLandmark(before);
  disposeLandmark(after);
}

