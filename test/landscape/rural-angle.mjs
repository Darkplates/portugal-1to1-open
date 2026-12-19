// Offscreen A/B using the same decoded tiles and High instance plans in both arms.
import { mountainEntry } from '../../client/landscape/rural-mountain.js';
import { roadsideEntry } from '../../client/landscape/rural-roadside.js';
import { backshoreEntry } from '../../client/landscape/rural-backshore.js';
import { gardenEntry } from './rural-gardens-r7.mjs';
import { MODEL, STRIDE, TILE_INSTANCE_LIMIT } from '../../client/landscape/build.js';
import { forestPropFilter } from '../../client/landscape/plugin.js';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { terrainSampler } from '../../client/ground/terrain.js';
import { terrainDetailPixels, TERRAIN_DETAIL_SIDE } from '../../client/landscape/terrain-detail.js';
import * as current from '../../client/landscape/materials.js';
import { replay } from './vineyard-fixture.mjs';
import { encodePng } from '../../tools/qa/png.mjs';

const { after, harness } = await replay(true);
const round2 = process.argv.includes('--round2');
const round3 = process.argv.includes('--round3');
const round10 = process.argv.includes('--round10');
const round9 = round10 || process.argv.includes('--round9');
const round8 = round9 || process.argv.includes('--round8');
const round7 = round8 || process.argv.includes('--round7');
const round6 = round7 || process.argv.includes('--round6');
const round5 = round6 || process.argv.includes('--round5');
const round4 = round5 || process.argv.includes('--round4');
const { staticScene, saveFrame } = round5 ? await import('./rural-scene.mjs') : {};
const r3 = round4 && JSON.parse(readFileSync(new URL(round10 ? './rural-r9.json' : round9 ? './rural-r8.json' : round8 ? './rural-r7.json' : round7 ? './rural-r6.json' : round6 ? './rural-r5.json' : round5 ? './rural-r4.json' : './rural-r3.json', import.meta.url)));
// R1 was approved in the working tree, without a commit. Its only runtime
// delta from 388fd29 was materials.js. Reapply the zero-context hunks in memory.
const hook = registerHooks({
  load(url, context, next) {
    const name = url.match(/\/(materials|build|models|plugin|rural-culture)\.js\?w357$/)?.[1];
    if (!name) return next(url, context);
    // R3 changes only materials. Keep the approved R2 worker and geometry
    // in both arms and reconstruct its shader from the verified delta.
    if (round3 && name !== 'materials') {
      return { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true };
    }
    const rev = round10 ? '9401654' : round9 ? '368d1e3' : round8 ? '7bd443b' : round7 ? 'a35b1ce' : round6 ? '583ec99' : round5 ? '11b452a' : round4 ? '0b3355f' : round3 ? '3878cc6' : round2 ? '388fd29' : 'd885414';
    let source = execFileSync('git', ['show', rev + ':client/landscape/' + name + '.js'], { encoding: 'utf8' });
    if (round4 || (round2 || round3) && name === 'materials') {
      const lines = source.replaceAll('\r', '').split('\n');
      const hunks = round4 ? r3[name] : JSON.parse(readFileSync(new URL(round3 ? './rural-r2.json' : './rural-r1.json', import.meta.url)));
      for (const [at, count, replacement] of hunks.reverse()) {
        lines.splice(at, count, ...(Array.isArray(replacement) ? replacement : [replacement]));
      }
      source = lines.join('\n');
      if (round4 && !round5) source = source.replaceAll("'./rural-culture.js'", "'./rural-culture.js?w357'");
    }
    source = source.replaceAll("'./rural-gardens.js'", "'../../test/landscape/rural-gardens-r7.mjs'");
    return { format: 'module', source, shortCircuit: true };
  }
});
const baseline = await import('../../client/landscape/materials.js?w357');
const old = await import('../../client/landscape/models.js?w357');
const before = { ...after, ...await import('../../client/landscape/build.js?w357'),
  ...await import('../../client/landscape/plugin.js?w357'),
  modelData: () => [...old.modelData(), after.modelData().at(-1)] };
hook.deregister();
// The four observer heights share each decoded neighbourhood. Only the
// scatter selection and view matrices depend on observer height.
for (const api of [before, after]) {
  const cache = new WeakMap(), build = api.build;
  api.build = tile => {
    if (!cache.has(tile)) {
      const result = build(tile);
      if (round7 && result.data?.hasGardens)
        result.data = gardenEntry(result.data, tile.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
      if (round8 && result.data?.shoreSites)
        result.data = backshoreEntry(result.data, tile.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
      if (round9 && (round10 || api === after) && result.data)
        result.data = roadsideEntry(result.data, tile.terrain, MODEL, TILE_INSTANCE_LIMIT, STRIDE);
      if (round10 && api === after && result.data) result.data = mountainEntry(result.data, MODEL, STRIDE, tile.terrain);
      cache.set(tile, result);
    }
    return cache.get(tile);
  };
}
const directory = mkdtempSync(join(tmpdir(), 'rural-'));
const poses = JSON.parse(readFileSync('tools/qa/cameras/polish-w357' + (round10 ? '-r10' : round9 ? '-r9' : round8 ? '-r8' : round7 ? '-r7' : round6 ? '-r6' : round5 ? '-r5' : round4 ? '-r4' : round3 ? '-r3' : round2 ? '-r2' : '') + '.json'));
// Rerun a single timed pose without overwriting the full comparison.
const only = process.argv.find(arg => arg.startsWith('--only='))?.slice(7);
const isolated = process.argv.includes('--landscape-only');
if (isolated) assert.ok(only && round5);
const cameras = only ? poses.filter(p => p.name === only) : poses;
assert.ok(cameras.length && !(only && process.argv.includes('--proof')));
const read = file => readFileSync(join(directory, file));
const quote = value => "'" + value.replaceAll("'", "''") + "'";
try {
  for (const [prefix, api] of [['before', baseline], ['after', current]]) {
    harness.writeShaders(directory, prefix, api);
    harness.writeShaders(directory, prefix + 'Terrain', api, { terrain: true });
    harness.writeShaders(directory, prefix + 'Scrub', api, { scrub: true });
  }
  // The canopy adapter normally shares terrain and scrub between versions.
  // Bind the detail atlas explicitly so the close shader never reads the
  // categorical mask as a height field on texture unit zero.
  writeFileSync(join(directory, 'detail.rgba'), terrainDetailPixels());
  const adapter = readFileSync('test/landscape/AngleCanopy.cs', 'utf8')
    .replace('glClearColor(0, 0, 0, 0);', `glClearColor(0, 0, 0, 0);
      uint detail = Texture2D(3, ${TERRAIN_DETAIL_SIDE}, ${TERRAIN_DETAIL_SIDE},
        File.ReadAllBytes(Path.Combine(directory, "detail.rgba")));
      glGenerateMipmap(0x0DE1);
      glTexParameteri(0x0DE1, 0x2801, 0x2703);`)
    .replace('programs["ground"]', 'programs["beforeTerrain"]')
    .replace('configure(terrain);', `terrain = programs[variants[version] + "Terrain"]; configure(terrain);
      glUniform1i(Uniform(terrain, "lsDetailMap"), 3);
      glActiveTexture(0x84C3);
      glBindTexture(0x0DE1, detail);`)
    .replace('batch.ScrubProgram ? "scrub"', 'batch.ScrubProgram ? variants[version] + "Scrub"');
  const native = join(directory, 'Rural.cs');
  // Mode zero returns before the opaque water reflection. Use the lit
  // output in both R3 arms and recover the grid sun from the view basis.
  const lit = adapter.replace('glUniform1i(Uniform(program, "testMode"), mode);',
    'glUniform1i(Uniform(program, "testMode"), 4);')
    .replace('if (probe != null) {', `if (probe == null) {
      glUniform3f(Uniform(program, "lsSunDirection"),
        view[0]*sun[0]+view[1]*sun[1]+view[2]*sun[2],
        view[4]*sun[0]+view[5]*sun[1]+view[6]*sun[2],
        view[8]*sun[0]+view[9]*sun[1]+view[10]*sun[2]);
      glUniform1f(Uniform(program, "lsPaddyCloud"), 0.15f);
      glUniform3f(Uniform(program, "testBeam"), 2.45f, 2.32f, 2.15f);
      glUniform3f(Uniform(program, "testSky"), 0.82f, 0.99f, 1.17f);
      glUniform3f(Uniform(program, "testBounce"), 0.52f, 0.47f, 0.38f);
    } else {`);
  if (round3 || round4) assert.ok(lit.includes('view[10]*sun[2]') && lit.includes('"testMode"), 4'));
  const separate = lit.replace('foreach (var tile in ground) tile.Draw(terrain, position, normal, 0);',
    'for (int i = 0; i < ground.Length / 2; i++) ground[i + version * (ground.Length / 2)].Draw(terrain, position, normal, 0);');
  if (round4) assert.notEqual(separate, lit);
  writeFileSync(native, round5 ? separate.replace('glClearColor(0, 0, 0, 0);', 'glClearColor(0.65f, 0.79f, 0.91f, 1);') : round4 ? separate : round3 ? lit : adapter);
  const names = [];
  for (const camera of cameras) {
    const pose = harness.realPose(round9 && camera.h > 800 && (!round10 || /folgosa|remostias/.test(camera.name)) ?
      { ...camera, extentM: camera.h > 1000 ? 1850 : 1350 } : camera);
    for (const height of [camera.eye, 10, 50, 200]) {
      // Centre the diagnostic series on the feature, along the QA heading.
      const offset = height === camera.eye ? 0 : camera.focusM ?? (camera.eye === 300 ? 45 : 9);
      const n = pose.n + offset * Math.cos(camera.yaw), e = pose.e - offset * Math.sin(camera.yaw);
      const tile = pose.tiles.find(t => t.x === Math.floor(e / 512) && t.y === Math.floor(n / 512));
      const base = terrainSampler(tile)(e - tile.originX, n - tile.originY);
      if (height === 10) {
        const { mask, side } = after.build(tile).data;
        const cell = Math.floor((n - tile.originY) * side / 512) * side +
          Math.floor((e - tile.originX) * side / 512);
        console.log(camera.name, 'centre cover', mask[4 * cell + 1]);
      }
      const name = camera.name + (height === camera.eye ? '' : '-lod-' + height);
      names.push(name);
      const view = { ...pose, name, n, e, h: height == null ? camera.h : base + height,
        pitch: height === camera.eye ? camera.pitch : -Math.PI / 2 };
      const rowProbe = height != null && camera.name.includes('row');
      const scenePair = round9 && !isolated && (height == null || rowProbe) ?
        [before, after].map(api => staticScene(view, true, tile => forestPropFilter(api.build(tile).data), rowProbe)) : null;
      harness.writePose(directory, { ...view, scenePair: scenePair ?? (!round8 && round7 && !isolated && height == null ?
        [before, after].map(api => staticScene(pose, true, tile => {
          const data = api.build(tile).data;
          return data?.hasGardens && forestPropFilter(data);
        })) : null),
        scene: !round9 && (round8 || !round7) && round5 && !isolated && height == null ?
          staticScene(pose, round6, round8 ? tile => forestPropFilter(after.build(tile).data) : undefined) : null,
        compareCover: round4 }, [before, after]);
    }
  }
  let timer = 'test/landscape/AngleTerrainDetail.cs';
  const batch = process.argv.includes('--batch64') ? 64 : process.argv.includes('--long') ? 16 : 4;
  if (batch !== 4) {
    const source = readFileSync(timer, 'utf8');
    timer = join(directory, 'Timer.cs');
    assert.ok(source.includes('rounds = 24, batch = 4;'));
    let timed = source.replace('rounds = 24, batch = 4;', 'rounds = 24, batch = ' + batch + ';');
    // Keep 64 frames per arm and 24 pairs. Alternate smaller blocks
    // inside each pair to sample both arms throughout a GPU load spike.
    if (process.argv.includes('--interleave')) {
      assert.equal(batch, 64);
      timed = timed.replace('for (int order = 0;', 'for (int block = 0; block < 16; block++) for (int order = 0;')
        .replace('round ^ order', 'round ^ block ^ order')
        .replace('i < batch; i++) draw(side)', 'i < batch / 16; i++) draw(side)')
        .replace('samples[side][round] = result', 'samples[side][round] += result');
      assert.ok(timed.includes('round ^ block ^ order') && timed.includes('batch / 16') &&
        timed.includes('samples[side][round] += result'));
    }
    writeFileSync(timer, timed);
  }
  const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', timer, native];
  const angle = resolve(process.env.ANGLE_DIR ?? join(process.env.ProgramFiles, 'Mozilla Firefox'));
  const command = "$ErrorActionPreference='Stop'\nAdd-Type -Path @(" +
    sources.map(path => quote(resolve(path))).join(',') + ')\n[SkyAngleSmoke]::RunCanopy(' +
    quote(angle) + ',' + quote(directory) + ')';
  const runs = process.argv.includes('--median') ? 3 : 1;
  const timings = new Map(cameras.map(({ name }) => [name, []]));
  for (let i = 0; i < runs; i++) {
    const report = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    console.log(report);
    for (const [, name, delta] of report.matchAll(/^([\w-]+): GPU .*paired delta p50\/p95 [-\d.]+\/([-\d.]+)/gm)) {
      timings.get(name).push(Number(delta));
    }
  }
  for (const [name, values] of timings) {
    assert.equal(values.length, runs);
    console.log(name, 'paired p95 median', values.sort((a, b) => a - b)[runs >> 1]);
  }
  const width = 640, height = cameras.length * 180;
  const rgba = Buffer.alloc(width * height * 4, 255);
  for (const name of names) {
    const [a, b] = [0, 1].map(v => read(name + '-' + v + '.rgba'));
    const row = cameras.findIndex(camera => camera.name === name);
    if (row >= 0 && process.argv.includes('--proof')) {
      if (round5) saveFrame(name, b, round10 ? 'r10' : round9 ? 'r9' : round8 ? 'r8' : round7 ? 'r7' : round6 ? 'rural-r6' : 'rural-r5');
      for (const [v, frame] of [a, b].entries()) {
        for (let y = 0; y < 180; y++) for (let x = 0; x < 320; x++) {
          const out = ((row * 180 + y) * width + v * 320 + x) * 4;
          const start = ((716 - 4 * y) * 1280 + x * 4) * 16;
          for (let c = 0; c < 3; c++) {
            let sum = 0;
            for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
              sum += frame.readFloatLE(start + (j * 1280 + i) * 16 + c * 4);
            }
            rgba[out + c] = Math.max(0, Math.min(255, Math.round(sum * 255 / 16)));
          }
        }
      }
    }
    let changed = 0;
    for (let i = 0; i < a.length; i += 16) {
      for (let c = 0; c < 12; c += 4) {
        const delta = Math.abs(a.readFloatLE(i + c) - b.readFloatLE(i + c));
        assert.ok(Number.isFinite(delta));
        if (delta >= 1 / 255) { changed++; break; }
      }
    }
    console.log(name, 'changed %', (1600 * changed / a.length).toFixed(3));
  }
  if ((round2 || round3 || round4) && process.argv.includes('--proof')) {
    writeFileSync(round10 ? 'test/landscape/r10/comparison.png' : round9 ? 'test/landscape/r9/comparison.png' : round8 ? 'test/landscape/r8/comparison.png' : round7 ? 'test/landscape/r7/comparison.png' : round6 ? 'test/landscape/rural-r6.png' : round5 ? 'test/landscape/rural-r5.png' : round4 ? 'test/landscape/rural-r4.png' : round3 ? 'test/landscape/rural-r3.png' : 'test/landscape/rural-r2.png', encodePng({ width, height, rgba }));
  }
} finally {
  for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
  rmdirSync(directory);
}
