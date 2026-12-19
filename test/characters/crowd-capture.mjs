import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { regionalAppearance } from '../../client/characters/population.js';
import { crowdLook } from '../../client/life/appearance.js';
import { LifeModels as CurrentModels } from '../../client/life/models.js';
import { umbrellaColor } from '../../client/life/crowd-weather.js';
import { mulberry32 } from '../../shared/hash.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';
import { crowdTestThree, fixtureLighting, patchedProgram, patchedShadowProgram } from '../life/crowd-shader.test.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
if (process.platform !== 'win32' || !existsSync(join(angle, 'libGLESv2.dll')) || !existsSync(join(angle, 'libEGL.dll'))) {
  throw new Error('The offline fixture requires installed Windows ANGLE DLLs.');
}
const dir = mkdtempSync(join(tmpdir(), 'portugal-w213-contact-'));
const before = process.argv.find(arg => arg.startsWith('--before='))?.slice(9);
const profile = process.argv.includes('--profile');
const budgetProfile = process.argv.includes('--lod-budget');
async function beforeModels(directory) {
  const life = new URL('../../client/life/', import.meta.url);
  const encode = (source, imports = {}) => 'data:text/javascript,' + encodeURIComponent(
    source.replace(/(from ['"])(\.[^'"]+)/g, (_, prefix, spec) => prefix + (imports[spec] ?? new URL(spec, life).href))
  ).replaceAll("'", '%27');
  const saved = name => readFileSync(join(directory, name), 'utf8');
  const geometry = encode(saved('crowd-geometry.js'));
  const shader = encode(saved('crowd-shader.js'), { './crowd-geometry.js': geometry });
  return (await import(encode(readFileSync(new URL('models.js', life), 'utf8'),
    { './crowd-geometry.js': geometry, './crowd-shader.js': shader }))).LifeModels;
}
const LifeModels = before ? await beforeModels(before) : CurrentModels;
const scratch = [];
function emit(name, contents) {
  const path = join(dir, name);
  writeFileSync(path, contents);
  scratch.push(path);
}

const unit = v => { const length = Math.hypot(...v); return v.map(x => x / length); };
const difference = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const cross = ([x, y, z], [a, b, c]) => [y * c - z * b, z * a - x * c, x * b - y * a];
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function multiply(a, b) {
  return b.map((_, i) => {
    const col = i - i % 4, row = i % 4;
    return a[row] * b[col] + a[row + 4] * b[col + 1] + a[row + 8] * b[col + 2] + a[row + 12] * b[col + 3];
  });
}
function view(eye, target) {
  const z = unit(difference(eye, target)), x = unit(cross([0, 1, 0], z)), y = cross(z, x);
  return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0,
    -dot(x, eye), -dot(y, eye), -dot(z, eye), 1];
}
function camera(eye, target, aspect, crop = 1) {
  const f = crop / Math.tan(36 * Math.PI / 360), near = .1, far = 130;
  return multiply([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1,
    0, 0, 2 * near * far / (near - far), 0], view(eye, target));
}
const sun = unit([-.52, .78, -.50]);
const lightMatrix = multiply([.185, 0, 0, 0, 0, .185, 0, 0, 0, 0, -.10, 0, 0, 0, -1.05, 1],
  view(sun.map(x => x * 10), [0, 0, 0]));
const linear = value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;

function vertexNormals(xyz, indices) {
  const normals = new Float32Array(xyz.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const normal = cross(difference(xyz.subarray(b, b + 3), xyz.subarray(a, a + 3)),
      difference(xyz.subarray(c, c + 3), xyz.subarray(a, a + 3)));
    for (const vertex of [a, b, c]) for (let j = 0; j < 3; j++) normals[vertex + j] += normal[j];
  }
  for (let i = 0; i < normals.length; i += 3) normals.set(unit(normals.subarray(i, i + 3)), i);
  return normals;
}

const makeModels = (Models, budgetWalkers = false, projection) => new Models({
  THREE: crowdTestThree, scene: new crowdTestThree.Group(), settings: { quality: 'high' },
  player: { e: 0, n: 0, h: 1.7 }, camera: projection,
  uniforms: { uTime: { value: 1.4 } }, origin: { e: 0, n: 0, local: (e, n, h) => [e, h, -n] },
}, { budgetWalkers });
const models = makeModels(LifeModels);
const lods = ['walkerNear', 'walkerMid', 'walkerFar'];
const { mesh } = models.batch(lods[0]);
for (const [prefix, program] of [['crowd', patchedProgram(mesh, true)], ['depth', patchedShadowProgram(mesh.customDepthMaterial)]]) {
  emit(`${prefix}.vert`, program.vert);
  emit(`${prefix}.frag`, program.frag);
}
emit('floor.vert', `#version 300 es
precision highp float;
uniform mat4 projectionMatrix;
out vec3 world;
const vec2 corners[4] = vec2[4](vec2(-40., -110.), vec2(40., -110.), vec2(-40., 110.), vec2(40., 110.));
void main() { world = vec3(corners[gl_VertexID].x, -0.003, corners[gl_VertexID].y);
  gl_Position = projectionMatrix * vec4(world, 1.0); }
`);
emit('floor.frag', `#version 300 es
precision highp float;
in vec3 world;
out vec4 result;
${fixtureLighting}
void main() {
  float shadow = fixtureVisibility(world);
  float seam = min(abs(fract(world.x * .8) - .5), abs(fract(world.z * .8) - .5));
  float surface = 0.94 + 0.06 * smoothstep(0.0, 0.024, seam);
  result = vec4(fixtureDisplay(vec3(.24, .26, .27) * surface * (.42 + .58 * shadow)), 1.0);
}
`);

function matrix(x, z, y, yaw, width, stature) {
  const c = width * Math.cos(yaw), s = width * Math.sin(yaw);
  return [c, 0, -s, 0, 0, stature, 0, 0, s, 0, c, 0, x, y, z, 1];
}
function sceneBatch(lod, people, target = models, weather) {
  target.begin(weather);
  for (const { x, z, yaw, look, seed, gait } of people) {
    target.put(lod, { e: x, h: 0, n: -z }, yaw, 0, seed, gait, gait === undefined ? 0 : 1.4, look, 0, undefined, weather);
  }
  target.end();
  return packBatch(target.batch(lod), i => people[i]);
}

function packBatch(batch, personAt) {
  const { geometry, instanceColor } = batch.mesh;
  const a = geometry.attributes;
  const { position, color } = a;
  const { start, count } = geometry.drawRange;
  const indices = geometry.index.array.slice(start, start + count);
  const vertex = new Float32Array(position.count * 13), instance = new Float32Array(batch.used * 38);
  const normals = vertexNormals(position.array, geometry.index.array);
  for (let i = 0; i < position.count; i++) {
    const from = i * 3, to = i * 13;
    vertex.set(position.array.subarray(from, from + 3), to);
    vertex.set(normals.subarray(from, from + 3), to + 3);
    vertex.set(color.array.subarray(from, from + 3).map(linear), to + 6);
    vertex.set(a.lifePartData.array.subarray(i * 4, i * 4 + 4), to + 9);
  }
  for (let i = 0; i < batch.used; i++) {
    const { x, z, yaw, look } = personAt(i);
    const to = i * 38;
    instance.set(matrix(x, z, batch.mesh.positions[i][1], yaw, look.width, look.stature), to);
    instance.set(instanceColor.array.subarray(i * 3, i * 3 + 3).map(linear), to + 16);
    instance.set(a.lifeSkin.array.subarray(i * 3, i * 3 + 3).map(linear), to + 19);
    instance.set(a.lifeWalk.array.subarray(i * 3, i * 3 + 3), to + 22);
    for (const [key, offset] of [['lifeLook', 25], ['lifeFeet', 29], ['lifeRain', 33]]) {
      instance.set(a[key].array.subarray(i * 4, i * 4 + 4), to + offset);
    }
  }
  return { vertex, instance, indices, count: batch.used, caster: batch.mesh.castShadow, shadowOnly: batch.shadowOnly };
}

const sheetSizes = new Map();
function writeSheet(name, width, height, views) {
  sheetSizes.set(name, [width, height]);
  const chunks = [];
  const ints = (...n) => chunks.push(Buffer.from(Int32Array.from(n).buffer));
  const floats = n => chunks.push(Buffer.from(Float32Array.from(n).buffer));
  ints(width, height, views.length);
  floats(identity); floats(lightMatrix); floats(sun);
  for (const { rect, clip, batches, shadow, silhouette = false } of views) {
    ints(...rect, Number(Boolean(shadow)) | Number(silhouette) << 1, batches.length);
    floats(clip);
    for (const b of batches) {
      ints(b.vertex.length, b.indices.length, b.count, Number(b.caster) | Number(Boolean(b.shadowOnly)) << 1);
      chunks.push(Buffer.from(b.vertex.buffer), Buffer.from(b.indices.buffer), Buffer.from(b.instance.buffer));
    }
  }
  emit(name + '.bin', Buffer.concat(chunks));
}

const looks = Array.from({ length: 16 }, (_, i) => {
  const seed = i * 106 + 139;
  const context = { metro: i % 2 === 0 ? 'lisboa' : 'porto', landmark: true,
    clock: { month: i < 8 ? 7 : 12, day: 11, hour: 15, weekday: 4 } };
  const appearance = { ...regionalAppearance(seed, context), hair: i % 8, hairColor: (i * 3) % 8 };
  const look = crowdLook(appearance);
  return { x: 0, z: 0, yaw: [0, .24, -.25, .48, -.35, 1.12, -1.05, .72][i % 8], look, seed };
});
emit('looks.json', JSON.stringify(looks.map(({ seed, look }) => ({ seed, ...look })), null, 2));
const cellWidth = 272, cellHeight = 284;
const sheets = [
  ...[1.5, 4].flatMap(distance => [['front', 0], ['back', Math.PI], ['three-quarter-back', Math.PI * .75]]
    .map(([name, yaw]) => [`near-${name}-${distance}m`, lods[0], distance, yaw])),
  ['mid-25m', lods[1], 25], ['far-80m', lods[2], 80],
];
for (const [name, lod, distance, yaw] of sheets) {
  const y = distance <= 1.5 ? 1.53 : .92;
  writeSheet(name, cellWidth * 4, cellHeight * 4, looks.map((person, i) => ({
    rect: [i % 4 * cellWidth, (3 - Math.floor(i / 4)) * cellHeight, cellWidth, cellHeight],
    clip: camera([0, y + .02, -distance], [0, y, 0], cellWidth / cellHeight, distance >= 25 ? 3.8 : 1),
    batches: [sceneBatch(lod, [yaw === undefined ? person : { ...person, yaw }])], shadow: false,
  })));
}

const hairViews = [
  [lods[0], 1.5, Math.PI], [lods[0], 1.5, Math.PI * .75],
  [lods[1], 4, Math.PI], [lods[1], 4, Math.PI * .75],
].flatMap(([lod, distance, yaw], row) => [4, 5, 6, 7].map((hair, col) => {
  const seed = 752, look = crowdLook({ seed, frame: 5, height: 174, skin: 2, hair, hairColor: 4 });
  return {
    rect: [col * cellWidth, (3 - row) * cellHeight, cellWidth, cellHeight],
    clip: camera([0, 1.57, -distance], [0, 1.56, 0], cellWidth / cellHeight, distance / 1.2),
    batches: [sceneBatch(lod, [{ x: 0, z: 0, yaw, look, seed }])], shadow: false,
  };
}));
writeSheet('hair-back-and-three-quarter', cellWidth * 4, cellHeight * 4, hairViews);

const rng = mulberry32(21330);
const armCase = { seed: 213, outfit: 0, frame: 15, build: 31, height: 145, hair: 0, skin: 7 };
const walkPeople = [armCase, ...Array.from({ length: 5 }, () => {
  const seed = Math.floor(rng() * 4096);
  return { ...regionalAppearance(seed, { metro: 'lisboa', landmark: true,
    clock: { month: 5, day: 15, hour: 17, weekday: 5 } }), seed };
})];
const walkWidth = 105, walkHeight = 172, walkPhases = 16;
const walkViews = walkPeople.flatMap((appearance, i) => {
  const look = crowdLook(appearance);
  const person = { x: 0, z: 0, yaw: i === 0 ? Math.PI / 2 : (i % 2 ? .65 : -.85), look, seed: appearance.seed };
  const clip = camera([0, .92, -2.25], [0, .92, 0], walkWidth / walkHeight, .72);
  return Array.from({ length: walkPhases }, (_, step) => ({
    rect: [step * walkWidth, (walkPeople.length - i - 1) * walkHeight, walkWidth, walkHeight], clip,
    batches: [sceneBatch(lods[0], [{ ...person, gait: step / walkPhases * 2 * Math.PI }])], shadow: false,
  }));
});
writeSheet('walk-16-phases', walkWidth * walkPhases, walkHeight * walkPeople.length, walkViews);
emit('walk-looks.json', JSON.stringify(walkPeople, null, 2));
const group = Array.from({ length: 9 }, (_, i) => ({ ...looks[i], yaw: (i % 3 - 1) * .19,
  x: (i % 3 - 1) * 1.42, z: (Math.floor(i / 3) - 1) * 1.55 }));
const groupView = { rect: [0, 0, 1100, 770], clip: camera([.6, 3.65, -7.3], [0, .82, 0], 1100 / 770),
  batches: [sceneBatch(lods[0], group.filter((_, i) => i % 3 !== 2)),
    sceneBatch(lods[1], group.filter((_, i) => i % 3 === 2))] };
for (const shadow of [true, false]) {
  const name = shadow ? 'standing-shadows' : 'standing-control';
  writeSheet(name, 1100, 770, [{ ...groupView, shadow }]);
}
if (profile) {
  const batches = lods.map((lod, level) => {
    const [count, distance, spacing] = [[25, 4, .58], [45, 28, 1.15], [80, 72, 1.55]][level];
    return sceneBatch(lod, Array.from({ length: count }, (_, i) => ({
      ...looks[i % looks.length], x: (i % 10 - 4.5) * spacing, z: distance + Math.floor(i / 10) * 1.2,
      gait: (i * 1.37) % (2 * Math.PI),
    })));
  });
  writeSheet('gpu-profile', 1088, 608, [{ rect: [0, 0, 1088, 608], shadow: true, batches,
    clip: camera([0, 1.7, 0], [0, 1.62, 18], 1088 / 608) }]);
}
const switchDistances = [8, 11, 24];
const switchLooks = [
  { ...looks[1], yaw: .65, gait: 1 },
  { ...looks[4], yaw: 0, gait: .3 },
  { ...looks[5], yaw: 2.45, gait: 3.8 },
  { ...looks[7], yaw: Math.PI, gait: 5.2 },
  { ...looks.find(person => umbrellaColor(person.seed)), yaw: .65, gait: 1,
    weather: { opening: 1, hunch: .07, windE: .15, windS: .05 } },
];
if (budgetProfile) {
  const width = 400, height = 720;
  const switchModels = makeModels(CurrentModels, true);
  for (const distance of switchDistances) {
    const clip = camera([0, 1.7, -distance], [0, 1.7, 0], width / height);
    for (const lod of lods.slice(0, 2)) {
      writeSheet(`lod-match-${lod}-${distance}`, width * switchLooks.length, height,
        switchLooks.map((person, i) => ({
          rect: [i * width, 0, width, height], clip, silhouette: true,
          batches: [sceneBatch(lod, [person], switchModels, person.weather)],
        })));
    }
  }
  switchModels.dispose();
  const widthGPU = 2560, heightGPU = 1440;
  const projection = { projectionMatrix: { slopeY: Math.tan(36 * Math.PI / 360) } };
  const group = Array.from({ length: 150 }, (_, i) => ({
    ...looks[i % looks.length], x: (i % 15 - 7) * .78, z: 8 + Math.floor(i / 15) * 2.4,
    gait: i * 1.37 % (2 * Math.PI), seed: i + 7000,
  }));
  const at = new Map(group.map(person => [`${person.x}/${person.z}`, person]));
  function writeProfile(name, Model, budgetWalkers) {
    const models = makeModels(Model, budgetWalkers, projection);
    try {
      models.begin();
      for (const { x, z, yaw, seed, gait, look } of group) {
        models.putWalker({ e: x, n: -z, h: 0 }, yaw, seed, gait, 1.4, look);
      }
      models.end();
      const batches = [...models.batches.values()].filter(b => b.used)
        .map(b => packBatch(b, i => {
          const [x, , z] = b.mesh.positions[i];
          return at.get(`${x}/${z}`);
        }));
      const triangles = selected => batches.filter(selected).reduce((sum, b) => sum + b.indices.length * b.count / 3, 0);
      console.log(JSON.stringify({ name, main: triangles(b => !b.shadowOnly), eachShadow: triangles(b => b.caster) }));
      writeSheet(`gpu-profile-${name}`, widthGPU, heightGPU, [{
        rect: [0, 0, widthGPU, heightGPU], shadow: true, batches,
        clip: camera([0, 1.7, 0], [0, 1.62, 18], widthGPU / heightGPU),
      }]);
    } finally { models.dispose(); }
  }
  const revision = process.argv.find(arg => arg.startsWith('--baseline='))?.slice(11) ?? '597e2b6';
  await withArchivedRevision(revision, 'pt-crowd-angle-', async base => {
    const { LifeModels: Baseline } = await import(new URL('client/life/models.js', base));
    writeProfile('baseline', Baseline, false);
    writeProfile('candidate', CurrentModels, true);
    writeProfile('candidate-repeat', CurrentModels, true);
    writeProfile('baseline-repeat', Baseline, false);
  });
}
models.dispose();

const names = [...sheetSizes.keys()];
const quote = s => "'" + s.replaceAll("'", "''") + "'";
const runner = fileURLToPath(new URL('CrowdCapture.cs', import.meta.url));
const result = spawnSync('powershell.exe', ['-NoProfile', '-Command',
  `$ErrorActionPreference = 'Stop'; Add-Type -Path ${quote(runner)}; ` +
  `[CrowdCapture]::Run(${quote(angle)}, ${quote(dir)}, @(${names.map(quote).join(', ')}))`], { encoding: 'utf8' });
if (result.error) throw result.error;
if (result.status !== 0) throw new Error(result.stdout + result.stderr);
console.log(result.stdout.trim());
const nativePixels = name => readFileSync(join(dir, name + '.rgba'));
const shadowed = nativePixels('standing-shadows'), control = nativePixels('standing-control');
let shadowPixels = 0;
for (let i = 0; i < control.length; i += 4) if (control[i] - shadowed[i] > 16) shadowPixels++;
if (shadowPixels < 1000) throw new Error(`Shadow pass did not reach the reference floor: ${shadowPixels} darkened pixels`);
let match = true;
if (budgetProfile) for (const distance of switchDistances) {
  const near = nativePixels(`lod-match-walkerNear-${distance}`), mid = nativePixels(`lod-match-walkerMid-${distance}`);
  const luma = (rgba, i) => .2126 * rgba[i] + .7152 * rgba[i + 1] + .0722 * rgba[i + 2];
  const width = sheetSizes.get(`lod-match-walkerNear-${distance}`)[0];
  const metrics = switchLooks.map(() => ({ union: 0, overlap: 0, difference: 0 }));
  for (let i = 0; i < near.length; i += 4) {
    const column = Math.floor((i / 4 % width) / (width / switchLooks.length));
    const m = metrics[column];
    if (near[i + 3] || mid[i + 3]) m.union++;
    if (near[i + 3] && mid[i + 3]) {
      m.overlap++;
      m.difference += Math.abs(luma(near, i) - luma(mid, i));
    }
  }
  for (const [i, { overlap, union, difference }] of metrics.entries()) {
    const iou = overlap / union, mad = difference / overlap;
    console.log(`Near/mid at ${distance} m, look ${i + 1}: IoU ${iou.toFixed(4)}, interior luminance MAD ${mad.toFixed(3)}`);
    match &&= iou >= .92 && mad < 6;
  }
}
for (const [name, [width, height]] of sheetSizes) {
  if (name.startsWith('gpu-profile')) continue;
  const rgba = nativePixels(name), pixels = Buffer.alloc(rgba.length);
  for (let y = 0; y < height; y++) {
    rgba.copy(pixels, y * width * 4, (height - 1 - y) * width * 4, (height - y) * width * 4);
  }
  writeFileSync(join(dir, name + '.png'), encodePng({ width, height, rgba: pixels }));
  unlinkSync(join(dir, name + '.rgba'));
}
for (const path of scratch) if (!path.endsWith('looks.json')) unlinkSync(path);
console.log(`${shadowPixels} pixels darkened by the directional shadow pass\n${dir}`);
if (!match) process.exitCode = 1;
