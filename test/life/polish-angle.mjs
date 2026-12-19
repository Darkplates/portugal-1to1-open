// Offline High geometry replay for the changed near batches only. Expand
// instances at their submitted poses for the W344 xyzuv timer.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { crowdWeatherInput, replayCrowdWeather } from '../../client/life/measure-crowd-weather.mjs';
import { createLifeVehicleMaterial } from '../../client/life/parked-vehicles.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';
import { isFleetVehicle } from '../../client/props/vehicle-fleet.js';
import { THREE } from './three.mjs';
import views from '../../tools/qa/cameras/polish-w350.json' with { type: 'json' };

const view = views.find(v => v.name === (process.argv[2] ?? 'comercio-arsenal'));
const hook = registerHooks({
  load(url, ctx, next) {
    if (!url.endsWith('crowd-geometry.js?before')) return next(url, ctx);
    const source = execFileSync('git', ['show', 'fc5bb30:client/life/crowd-geometry.js'], { encoding: 'utf8' });
    return { format: 'module', source, shortCircuit: true };
  },
});
const old = await import('../../client/life/crowd-geometry.js?before');
hook.deregister();

function inspect(life, sample) {
  const { models, ctx } = life;
  const eye = ctx.camera.position;
  // The test adapter stores translations only. Record yaw and scale too.
  const update = models.temp.updateMatrix;
  models.temp.updateMatrix = function () {
    update.call(this);
    this.matrix.pose = [this.rotation.y, this.scale.x, this.scale.y, this.scale.z];
  };
  try { sample(0); } finally { models.temp.updateMatrix = update; }
  const before = [], after = [];
  for (const [name, { mesh, used, parked }] of models.batches) {
    if (!used || !(name === 'walkerNear' || isFleetVehicle(name))) continue;
    const walk = name === 'walkerNear';
    const prior = walk ? old.crowdGeometry(THREE, name) : createVehicleGeometry(THREE, name);
    console.log(name, used, 'parked', parked);
    for (const [stream, geo] of [[before, prior], [after, mesh.geometry]]) {
      const { position } = geo.attributes;
      const p = position.array, index = geo.index?.array;
      const start = geo.rainIndexCount ?? 0, end = index?.length ?? position.count;
      stream.push(used * (end - start));
      for (let i = 0; i < used; i++) {
        const pose = i < parked ? undefined : mesh.positions[i];
        const m = mesh.instanceMatrix.array.subarray(i * 16);
        const [angle, sx, sy, sz] = pose?.pose ?? [Math.atan2(m[8], m[10]),
          Math.hypot(m[0], m[1], m[2]), Math.hypot(m[4], m[5], m[6]), Math.hypot(m[8], m[9], m[10])];
        const [x, y, z] = pose ?? m.subarray(12, 15);
        const c = Math.cos(angle), s = Math.sin(angle);
        for (let j = start; j < end; j++) {
          const k = (index?.[j] ?? j) * 3;
          const dx = p[k] * sx, dz = p[k + 2] * sz;
          stream.push(x - eye.x + c * dx + s * dz, y - eye.y + p[k + 1] * sy,
            eye.z - z + s * dx - c * dz, dx, dz);
        }
      }
    }
  }
  if (!before.length || !after.every(Number.isFinite) || !before.every(Number.isFinite)) throw Error('Invalid frame');
  return [new Float32Array(before), new Float32Array(after)];
}

const input = await crowdWeatherInput(view, 'data/tiles-v10', { radius: 760, preset: 'high', includeDecor: true });
const replay = await replayCrowdWeather(view, input, { preset: 'high', inspect, settleSeconds: 30 });
const [before, after] = replay.snapshot;
replay.dispose();
const dir = mkdtempSync(join(tmpdir(), 'w350-')), files = [];
// Link the instanced panel, fade, paint and light branches as a separate
// smoke program. The timer below measures only the paired geometry cost.
function fleetProgram() {
  const shader = {
    uniforms: {},
    vertexShader: `
      in vec3 position, color, instanceColor;
      in mat4 instanceMatrix;
      out vec3 vColor;
      void main() {
        #include <color_vertex>
        gl_Position = instanceMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      in vec3 vColor;
      out vec4 result;
      struct ReflectedLight { vec3 directSpecular; vec3 indirectSpecular; };
      void main() {
        vec4 diffuseColor = vec4(vColor, 1.);
        float roughnessFactor = .48;
        vec3 totalEmissiveRadiance = vec3(0.);
        ReflectedLight reflectedLight = ReflectedLight(vec3(1.), vec3(.1));
        #include <color_fragment>
        #include <roughnessmap_fragment>
        #include <emissivemap_fragment>
        #include <aomap_fragment>
        result = vec4(diffuseColor.rgb + totalEmissiveRadiance + roughnessFactor * reflectedLight.directSpecular, 1.);
      }`,
  };
  createLifeVehicleMaterial(THREE).onBeforeCompile(shader);
  const prefix = '#version 300 es\nprecision highp float;\n';
  save('fleet.vert.glsl', prefix + '#define varying out\n#define attribute in\n#define USE_INSTANCING_COLOR\n' +
    shader.vertexShader.replace('#include <color_vertex>', 'vColor = color * instanceColor;'));
  save('fleet.frag.glsl', prefix + '#define varying in\n' + shader.fragmentShader.replaceAll(/#include <\w+>/g, ''));
}
function save(name, bytes) {
  const file = join(dir, name);
  writeFileSync(file, bytes, { flag: 'wx' });
  files.push(file);
}
try {
  fleetProgram();
  save('before.bin', before);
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
  execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { stdio: 'inherit' });
} finally {
  for (const file of files) unlinkSync(file);
  rmdirSync(dir);
}
