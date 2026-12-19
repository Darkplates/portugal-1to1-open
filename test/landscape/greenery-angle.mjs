import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { terrainSampler } from '../../client/ground/terrain.js';
import { MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { gardenSurface } from '../../client/landscape/rural-gardens.js';
import { backshoreEntry } from '../../client/landscape/rural-backshore.js';
import { roadsideEntry } from '../../client/landscape/rural-roadside.js';
import { mountainEntry } from '../../client/landscape/rural-mountain.js';
import { greeneryTile, planGreenery } from '../../client/landscape/greenery.js';
import { GREENERY_MESHES, GREENERY_TRIANGLES, GREENERY_VERTEX, greeneryInstance } from '../../client/landscape/greenery-mesh.js';
import { terrainDetailPixels, TERRAIN_DETAIL_SIDE } from '../../client/landscape/terrain-detail.js';
import * as material from '../../client/landscape/materials.js';
import { replay } from './vineyard-fixture.mjs';
import { staticScene, saveFrame } from './rural-scene.mjs';
import { greeneryGroundEntry } from './greenery-ground-fixture.mjs';

const baseline = process.argv.includes('--baseline');
const round3 = process.argv.includes('--round3');
const round4 = process.argv.includes('--round4');
const { after, harness } = await replay(true);
const readCameras = path => JSON.parse(readFileSync(path));
const cameras = round4 ? readCameras(new URL('./greenery-r4-cameras.json', import.meta.url)) :
  round3 ? readCameras(new URL('./greenery-r3-cameras.json', import.meta.url)) :
  [...readCameras('tools/qa/cameras/greenery-r1.json'), ...readCameras(new URL('./greenery-r2-cameras.json', import.meta.url))];
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
const directory = mkdtempSync(join(tmpdir(), 'greenery-'));
const folder = round4 ? 'greenery-r4' : round3 ? 'greenery-r3' : 'greenery-r2';
const output = 'test/landscape/' + folder;
const cache = new WeakMap(), build = after.build;
after.build = tile => {
  if (!cache.has(tile)) {
    const result = build(tile), data = result.data;
    let entry = data;
    if (entry?.shoreSites) entry = backshoreEntry(entry, tile.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
    if (entry) {
      entry = roadsideEntry(entry, tile.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
      entry = mountainEntry(entry, MODEL, STRIDE, tile.terrain);
    }
    cache.set(tile, { ...result, data: entry });
  }
  return cache.get(tile);
};

function addGreeneryShaders() {
  writeFileSync(join(directory, 'greenery.vert.glsl'), `#version 300 es
precision highp float;
in vec3 position, normal, color;
in mat4 instanceMatrix;
in float testScrub, aLandscapePart;
in vec4 aLandscapeInstance, aLandscapeCrownColor;
uniform mat4 viewMatrix, projectionMatrix;
out vec3 pigment, surfaceNormal;
out float depth;
${GREENERY_VERTEX}
void main() {
  vec3 p = grShape(position, instanceMatrix, aLandscapeInstance, aLandscapePart);
  vec4 view = viewMatrix * instanceMatrix * vec4(p + vec3(0, testScrub, 0), 1.0);
  mat3 basis = mat3(instanceMatrix);
  vec3 squareScale = vec3(dot(basis[0], basis[0]), dot(basis[1], basis[1]), dot(basis[2], basis[2]));
  surfaceNormal = mat3(viewMatrix) * basis * (normal / squareScale);
  pigment = color * grColour(aLandscapeCrownColor.rgb, aLandscapeInstance, aLandscapePart);
  depth = view.z;
  gl_Position = projectionMatrix * view;
}`);
  writeFileSync(join(directory, 'greenery.frag.glsl'), `#version 300 es
precision highp float;
in vec3 pigment, surfaceNormal;
in float depth;
uniform vec3 testSun;
out vec4 colour;
void main() {
  float light = abs(dot(normalize(surfaceNormal), testSun));
  colour = vec4(pigment * (0.78 + 0.44 * light), depth);
}`);
}

function vegetation(pose, options = { rural: round3 || round4, clearance: round4, urban: round4 }) {
  const entries = pose.tiles.filter(tile => !round4 || pose.e + 88 > tile.originX && pose.e - 88 < tile.originX + tile.size &&
    pose.n + 88 > tile.originY && pose.n - 88 < tile.originY + tile.size).map(tile => {
    const data = after.build(tile).data;
    return round4 ? greeneryGroundEntry(tile, data) : greeneryTile(data, tile, MODEL.WALL, STRIDE);
  }).filter(Boolean);
  const season = (Date.parse(pose.date) - Date.UTC(2026, 0, 1)) / (365 * 86400000);
  const plan = planGreenery(entries, pose, 'high', season, options);
  const count = plan.reduce((n, batch) => n + batch.length, 0);
  const surface = gardenSurface(entries, pose, pose.h);
  const triangles = plan.reduce((n, batch, i) => n + batch.length * GREENERY_TRIANGLES[i], surface.length / 30);
  const draws = plan.filter(batch => batch.length).length + Number(surface.length > 0);
  const nearGrass = [...plan[0], ...plan[4]].filter(plant => plant.distance2 <= 12 ** 2).length;
  const mappedBlooms = plan[1].filter(plant => plant.bed && plant.flowers > .11).length;
  console.log(pose.name, 'greenery', count, 'plants', triangles, 'triangles', draws, 'draws', nearGrass, 'near grass roots');
  const batches = [];
  if (surface.length) batches.push({ mesh: surface, instances: Float32Array.of(
    1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 120, 0, .58, 0, 0, 0, 0, 0, 0) });
  for (const [i, batch] of plan.entries()) {
    if (!batch.length) continue;
    const instances = new Float32Array(batch.length * 25);
    for (const [j, site] of batch.entries()) {
      const { matrix, growth, pigment } = greeneryInstance(site, pose, pose.h);
      instances.set([...matrix, ...growth, ...pigment, 0], j * 25);
    }
    batches.push({ mesh: GREENERY_MESHES[i], instances, program: 2 });
  }
  const species = {};
  for (const group of plan) for (const { kind } of group) species[kind] = (species[kind] ?? 0) + 1;
  return { batches, count, triangles, draws, nearGrass, mappedBlooms, soilTriangles: surface.length / 30, species };
}

try {
  mkdirSync(output, { recursive: true });
  for (const prefix of ['before', 'after']) {
    harness.writeShaders(directory, prefix, material);
    harness.writeShaders(directory, prefix + 'Scrub', material, { scrub: true });
  }
  harness.writeShaders(directory, 'ground', material, { terrain: true });
  if (!baseline) addGreeneryShaders();
  writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
  let native = readFileSync('test/landscape/AngleCanopy.cs', 'utf8')
    .replace('uint geometry, transforms;', `uint geometry, transforms, vao;
      [DllImport("libGLESv2")] static extern void glGenVertexArrays(int count, out uint value);
      [DllImport("libGLESv2")] static extern void glBindVertexArray(uint value);
      [DllImport("libGLESv2")] static extern void glDeleteVertexArrays(int count, ref uint value);`)
    .replace('vertexStride = morph ? 64 : 40;', 'vertexStride = morph ? 64 : 40; glGenVertexArrays(1, out vao);')
    .replace('glBindBuffer(0x8892, geometry);', 'glBindVertexArray(vao); glBindBuffer(0x8892, geometry);')
    .replace('glVertexAttribDivisor((uint)scrub, 0);', 'if (scrub >= 0) glVertexAttribDivisor((uint)scrub, 0); glBindVertexArray(0);')
    .replace('glDeleteBuffers(1, ref geometry);', 'glDeleteVertexArrays(1, ref vao); glDeleteBuffers(1, ref geometry);')
    .replace('glClearColor(0, 0, 0, 0);', `glClearColor(0.65f, 0.79f, 0.91f, 1);
      uint detail = Texture2D(3, ${TERRAIN_DETAIL_SIDE}, ${TERRAIN_DETAIL_SIDE},
        File.ReadAllBytes(Path.Combine(directory, "detail.rgba")));
      glGenerateMipmap(0x0DE1);
      glTexParameteri(0x0DE1, 0x2801, 0x2703);`)
    .replace('configure(terrain);', `configure(terrain);
      glUniform1i(Uniform(terrain, "lsDetailMap"), 3);
      glActiveTexture(0x84C3);
      glBindTexture(0x0DE1, detail);`)
    .replace('public readonly bool ScrubProgram;', 'public readonly bool ScrubProgram; public readonly int Program;')
    .replace('ScrubProgram = stream.ReadInt32() != 0;', 'Program = stream.ReadInt32(); ScrubProgram = Program == 1;')
    .replace('batch.ScrubProgram ? "scrub"',
      'batch.Program == 2 ? "greenery" : batch.ScrubProgram ? variants[version] + "Scrub"')
    .replace('glUniform1f(Uniform(program, "lsSeason"), season);', `glUniform1f(Uniform(program, "lsSeason"), season);
      glUniform1f(Uniform(program, "grTime"), 2.0f);
      glUniform1f(Uniform(program, "grWindSpeed"), 5.0f);
      glUniform2f(Uniform(program, "grWind"), .8f, .6f);`);
  writeFileSync(join(directory, 'Greenery.cs'), native);
  const poses = [];
  const stats = new Map();
  for (const camera of cameras.filter(c => !only || c.name === only)) {
    const pose = harness.realPose({ ...camera, date: camera.date ?? '2026-06-21', extentM: 620 });
    const tile = pose.tiles.find(t => Math.floor(pose.e / 512) === t.x && Math.floor(pose.n / 512) === t.y);
    assert.ok(tile, camera.name);
    const ground = terrainSampler(tile)(pose.e - tile.originX, pose.n - tile.originY);
    pose.h ??= ground + 1.85;
    pose.pitch ??= -0.10;
    pose.nearTreesDistance = 95;
    console.log(pose.name, 'absolute h', pose.h.toFixed(2), 'AGL', (pose.h - ground).toFixed(2));
    pose.scene = staticScene(pose, true, t => after.forestPropFilter(after.build(t).data));
    if (!baseline) {
      const { batches, ...metrics } = vegetation(pose);
      const { batches: previous, ...before } = round3 || round4 ?
        vegetation(pose, { rural: round4, clearance: false, urban: false }) : { batches: [] };
      pose.scenePair = [[...pose.scene, ...previous], [...pose.scene, ...batches]];
      stats.set(pose.name, { ...metrics, ...((round3 || round4) && { before }) });
    }
    harness.writePose(directory, pose, [after, after]);
    poses.push(pose.name);
  }
  assert.ok(poses.length);
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs', join(directory, 'Greenery.cs')];
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox'));
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" +
    sources.map(path => quote(resolve(path))).join(',') + ')\n[SkyAngleSmoke]::RunCanopy(' +
    quote(angle) + ',' + quote(directory) + ')';
  const report = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
  console.log(report);
  const strip = [];
  for (const name of poses) {
    const a = readFileSync(join(directory, name + '-0.rgba'));
    const b = readFileSync(join(directory, name + '-1.rgba'));
    let changed = 0;
    for (let i = 0; i < a.length; i += 16) {
      for (let c = 0; c < 12; c += 4) {
        if (Math.abs(a.readFloatLE(i + c) - b.readFloatLE(i + c)) >= 1 / 255) { changed++; break; }
      }
    }
    strip.push({ name, changed: changed * 1600 / a.length, ...stats.get(name) });
    if (!only) {
      saveFrame(name + (baseline ? '-baseline' : ''), b, folder);
      if ((round3 || round4) && !baseline) saveFrame(name + '-before', a, folder);
    }
  }
  console.table(strip);
  if (!only) writeFileSync(join(output, (baseline ? 'baseline' : 'comparison') + '.json'),
    JSON.stringify({ resolution: [2560, 1440], report: report.trim().split(/\r?\n/), cameras: strip }, null, 2) + '\n');
} finally {
  rmSync(directory, { recursive: true });
}

