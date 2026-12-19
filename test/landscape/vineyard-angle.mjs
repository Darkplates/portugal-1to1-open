import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, unlinkSync, rmdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import assert from 'node:assert/strict';
import { standardShader } from '../../client/render/program-audit.mjs';
import { FloatingOrigin } from '../../client/engine/origin.js';
import { THREE, Group } from './scatter-scene.mjs';
import { replay } from './vineyard-fixture.mjs';
import * as materials from '../../client/landscape/materials.js';
import { terrainSampler } from '../../client/ground/terrain.js';

const { before, after, harness, reference } = await replay(true);
const pose = harness.realPose(JSON.parse(readFileSync('tools/qa/cameras/tour-w61.json'))
  .find(item => item.name === 'ru-pinhao-douro'));
const tile = pose.tiles.find(t => pose.e >= t.originX && pose.e < t.originX + t.size &&
  pose.n >= t.originY && pose.n < t.originY + t.size);
pose.h = terrainSampler(tile)(pose.e - tile.originX, pose.n - tile.originY) + pose.eye;
pose.date = '2026-06-21';
for (const settled of [false, true]) {
  const sources = [reference, materials].map(api => {
    const shader = standardShader();
    api.patchLandscapeTerrain(shader, api.landscapeTerrainUniforms(), settled);
    return [shader.vertexShader, shader.fragmentShader];
  });
  assert.deepEqual(sources[0], sources[1], 'Terrain program changed');
}
for (const api of [before, after]) {
  const plugin = api.createLandscapePlugin();
  const scene = new Group();
  const ctx = { THREE, scene, settings: { quality: 'high' }, services: {}, player: { zone: pose.zone },
    origin: new FloatingOrigin(pose.e, pose.n), camera: { position: { x: 0, y: pose.h, z: 0 } } };
  plugin.init(ctx);
  try {
    for (const [index, t] of pose.tiles.entries()) {
      const landscape = api.build(t, { quality: 'high' }).data;
      await plugin.onTileAdded(String(index), new Group(), { ...t, plugins: { landscape } });
    }
    plugin.update(0, ctx);
    console.log(api === before ? 'Live before' : 'Live after', plugin.selftest());
    if (api === after) assert.ok(scene.children[0].children.some(mesh =>
      mesh.geometry.getAttribute('aLandscapeInstance')?.array[0] === Object.keys(api.MODEL).length && mesh.count > 0));
  } finally { plugin.dispose(); }
}
const directory = mkdtempSync(join(tmpdir(), 'vineyard-'));
try {
  const { writePose, writeShaders } = harness;
  writeShaders(directory, 'before', reference);
  writeShaders(directory, 'after', materials);
  writeShaders(directory, 'scrub', materials);
  writeShaders(directory, 'ground', materials);
  writePose(directory, pose, [before, after]);
  if (process.argv.includes('--control')) {
    writePose(directory, { ...pose, name: 'control' }, [before, before]);
  }
  // Hold illumination and geometry fixed to isolate foliage colour.
  // Canopy records start with two matrices, sun direction and uSeason.
  const snapshot = readFileSync(join(directory, pose.name + '.canopy'));
  for (const month of [9, 10, 11, 12]) {
    const season = (Date.UTC(2026, month - 1, 15) - Date.UTC(2026, 0)) / 31536000000;
    snapshot.writeFloatLE(season, 35 * 4);
    writeFileSync(join(directory, 'vineyard-lod-' + month + '.canopy'), snapshot);
  }
  if (process.argv.includes('--eye')) {
    writePose(directory, { ...pose, name: 'vineyard-lod-eye', h: pose.h - pose.eye + 1.7, pitch: 0.18 }, [before, after]);
  }
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox'));
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  // A supplementary longer batch makes GPU scheduling noise visible.
  // Keep the shared four-frame sampler untouched for the default run.
  let timer = 'test/landscape/AngleTerrainDetail.cs';
  if (process.argv.includes('--long-batch')) {
    const source = readFileSync(timer, 'utf8');
    assert.ok(source.includes('const int rounds = 24, batch = 4;'));
    timer = join(directory, 'VineyardTimer.cs');
    writeFileSync(timer, source.replace('const int rounds = 24, batch = 4;', 'const int rounds = 24, batch = 16;'));
    console.log('Supplemental 16-frame batches');
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', timer, 'test/landscape/AngleCanopy.cs']
    .map(path => quote(resolve(path)));
  const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
    `[SkyAngleSmoke]::RunCanopy(${quote(angle)}, ${quote(directory)})`;
  const samples = [];
  const runs = process.argv.includes('--median') ? 3 : 1;
  for (let run = 1; run <= runs; run++) {
    const report = execFileSync('C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    console.log('Run', run, report.trim());
    const timing = report.match(/ru-pinhao-douro:.*paired delta p50\/p95 [-\d.]+\/([-\d.]+)/);
    assert.ok(timing, 'Missing paired GPU timer');
    samples.push(Number(timing[1]));
  }
  const median = samples.sort((a, b) => a - b)[Math.floor(runs / 2)];
  console.log('Median paired p95 (ms)', median);
  function pigments(name) {
    const pixels = readFileSync(join(directory, name + '-1.rgba'));
    let green = 0, red = 0;
    for (let y = 90; y < 475; y++) for (let x = 280; x < 1050; x++) {
      const i = (y * 1280 + x) * 16;
      const r = pixels.readFloatLE(i), g = pixels.readFloatLE(i + 4), b = pixels.readFloatLE(i + 8);
      if (g > r * 1.25 && g > b * 1.45) green++;
      if (r > g * 1.23 && r > b * 1.5) red++;
    }
    console.log(name, { green, red });
    return { green, red };
  }
  const june = pigments(pose.name);
  const [sep, oct, nov, dec] = [9, 10, 11, 12].map(month => pigments('vineyard-lod-' + month));
  assert.ok(june.green > 10000 && sep.green > june.green * 0.8);
  assert.ok(oct.red > june.red && nov.red > june.red);
  assert.ok(dec.green < june.green * 0.1);
  if (process.argv.includes('--preview')) {
    const { encodePng } = await import('../../tools/qa/png.mjs');
    for (const version of [0, 1, ...(process.argv.includes('--eye') ? ['eye'] : [])]) {
      const file = readFileSync(join(directory, version === 'eye' ? 'vineyard-lod-eye-1.rgba' : pose.name + '-' + version + '.rgba'));
      const rgba = Buffer.alloc(640 * 360 * 4);
      for (let y = 0; y < 360; y++) for (let x = 0; x < 640; x++) {
        const offset = ((719 - y * 2) * 1280 + 2 * x) * 16;
        const i = (y * 640 + x) * 4;
        for (let c = 0; c < 3; c++) rgba[i + c] = Math.min(255, file.readFloatLE(offset + c * 4) * 255);
        rgba[i + 3] = 255;
      }
      writeFileSync('test/landscape/vineyard-' + version + '.png', encodePng({ width: 640, height: 360, rgba }));
    }
  }
  assert.ok(median <= 0.6, 'High paired GPU p95 exceeds +0.6 ms');
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
