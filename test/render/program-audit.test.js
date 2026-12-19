import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { auditThree, describeProgram, materialAPIs, programAudit } from '../../client/render/program-audit.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const root = new URL('../../', import.meta.url);
const original = 'f8e6103';
const baseline = spawnSync('git', ['cat-file', '-e', `${original}^{commit}`], { cwd: root, stdio: 'ignore' }).status === 0;
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const powershellLiteral = value => "'" + value.replaceAll("'", "''") + "'";

test('all terrain effects share the same source and cache key with independent uniform bindings', async () => {
  const { ground, landscape, volcanic, ocean } = await materialAPIs();
  const ctx = { THREE: auditThree };
  const catalog = ground.createGroundMaterials(ctx);
  const land = landscape.createLandscapeMaterial(ctx, { value: 2 });
  const tile = { side: 1, size: 512, zone: 1, level: 0, originX: -8192, originY: 512,
    biome: 0, mask: Uint8Array.of(0, 1, 0, 0) };
  const variants = new Set();
  for (const map of [undefined, { width: 4, height: 4 }]) {
    const disabled = describeProgram(ground.createTerrainMaterial(ctx, map));
    variants.add(disabled.signature);
    for (const mask of [false, true]) for (const swash of [false, true]) {
      for (const seabed of [false, true]) for (const cover of [null, {}, { texture: {}, side: 64 }]) {
        const material = ground.createTerrainMaterial(ctx, map);
        material.coastalEffects.oSwashEnabled.value = Number(swash);
        material.coastalEffects.oSeabedEnabled.value = Number(seabed);
        const release = land.apply(material, mask ? tile : null);
        if (cover) volcanic.applyVolcanicTerrainFinish(material, tile, cover.texture ? cover : undefined);
        const { shader, signature } = describeProgram(material);
        assert.equal(signature, disabled.signature);
        assert.equal(shader.uniforms.lsMaskEnabled.value, Number(mask));
        assert.equal(shader.uniforms.lsVolcanicEnabled.value, Number(Boolean(cover)));
        assert.equal(shader.uniforms.lsCliffCoverSize.value[1], cover?.side ?? 0);
        assert.equal(shader.uniforms.oSwashEnabled.value, Number(swash));
        assert.equal(shader.uniforms.oSeabedEnabled.value, Number(seabed));
        release();
        assert.equal(shader.uniforms.lsMaskEnabled.value, 0);
      }
    }
  }
  assert.equal(variants.size, 2);
  for (const key of ['gnd.platform', 'gnd.sand']) {
    const material = catalog[key], wet = ocean.createSwashMaterial(material, {});
    assert.equal(describeProgram(material).signature, describeProgram(wet).signature);
    assert.equal(describeProgram(wet).shader.uniforms.oSwashEnabled.value, 1);
    assert.equal(describeProgram(material).shader.uniforms.oSwashEnabled.value, 0);
  }
});

test('startup and complete fixture payloads collapse the baseline program groups', { skip: !baseline }, async () => {
  const before = programAudit(await materialAPIs(original)), after = programAudit(await materialAPIs());
  for (const audit of [before, after]) for (const level of [0, 1, 2]) {
    for (const coast of [{}, { beach: true }, { marine: true }, { beach: true, marine: true }]) {
      const tile = { zone: 1, level, originX: 0, originY: 0, size: 512 * 4 ** level, biome: 0,
        side: 1, mask: Uint8Array.of(0, 1, 0, 0), groups: [] };
      const payload = { ...tile, bitmap: {}, plugins: { ocean: coast },
        meshes: [{ key: 'gnd.terrain' }, { key: 'gnd.platform' }, { key: 'gnd.sand' }] };
      audit.tile(payload, 'base');
      audit.tile(payload, 'full', tile, { texture: {}, side: 1 });
    }
  }
  assert.ok(before.summary()['gnd.terrain'].count >= 10);
  assert.equal(after.summary()['gnd.terrain'].count, 1);
  assert.equal(before.summary()['gnd.platform'].count, 2);
  assert.equal(after.summary()['gnd.platform'].count, 1);
});

test('the six browser replay cameras have complete weather, pose and 35-second budgets', () => {
  const shots = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave22-W147.json', root), 'utf8'));
  validateCameras(shots, { complete: true });
  assert.equal(shots.length, 6);
  assert.ok(shots.every(shot => shot.wait === 35));
});

test('ANGLE links the unified shader and the neutral terrain readback matches Wave 21', {
  skip: (!native || !baseline) && 'Native ANGLE or Wave 21 revision unavailable',
}, async t => {
  const before = await materialAPIs(original), after = await materialAPIs();
  mkdirSync(new URL('logs/', root), { recursive: true });
  const directory = mkdtempSync(fileURLToPath(new URL('logs/w147-angle-', root)));
  try {
    const ctx = { THREE: auditThree };
    const normal = 'in vec3 position; const vec3 normal = vec3(0.94, 0.26, 0.20);';
    function pair(name, material, bitmap) {
      const { shader } = describeProgram(material);
      const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
      const define = bitmap ? '#define USE_MAP\n' : '';
      for (const [stage, source, macros] of [
        ['vert', shader.vertexShader.replace('in vec3 position, normal;', normal)
          .replace('vLsCliff = position;', 'vLsCliff = transformed;'),
        '#define attribute in\n#define varying out\n'],
        ['frag', shader.fragmentShader, '#define varying in\n#define texture2D texture\n'],
      ]) writeFileSync(join(directory, `${name}.${stage}.glsl`),
        prefix + define + macros + source.replace(/#include <\w+>/g, ''));
    }
    for (const [mode, bitmap] of [['bare', null], ['painted', { width: 2, height: 2 }]]) {
      for (const [variant, api] of [['before', before], ['after', after]]) {
        pair(`${mode}-${variant}`, api.ground.createTerrainMaterial(ctx, bitmap), bitmap);
      }
    }
    const bitmap = { width: 2, height: 2 };
    const legacy = before.ocean.createSwashMaterial(before.ground.createTerrainMaterial(ctx, bitmap), {},
      { swash: true, seabed: true });
    const tile = { side: 1, size: 512, zone: 1, level: 0, originX: 0, originY: 0,
      biome: 0, mask: Uint8Array.of(0, 1, 0, 0) };
    const material = before.landscape.createLandscapeMaterial(ctx, { value: 2 });
    const release = material.apply(legacy, tile);
    before.volcanic.applyVolcanicTerrainFinish(legacy, tile, { texture: {}, side: 1 });
    pair('painted-before-largest', legacy, bitmap);
    release();
    const files = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
      'client/render/AngleOcclusion.cs', 'test/render/AngleTerrain.cs']
      .map(path => powershellLiteral(fileURLToPath(new URL(path, root))));
    const command = `$ErrorActionPreference = 'Stop'; Add-Type -Path @(${files.join(', ')});
      [SkyAngleSmoke]::RunTerrain(${powershellLiteral(angle)}, ${powershellLiteral(directory)})`;
    const output = execFileSync('powershell.exe', ['-NoProfile', '-Command', command], { encoding: 'utf8' });
    t.diagnostic(output.trim());
    for (const mode of ['bare', 'painted']) {
      const legacy = readFileSync(join(directory, `${mode}-before.bin`));
      const candidate = readFileSync(join(directory, `${mode}-after.bin`));
      const active = readFileSync(join(directory, `${mode}-active.bin`));
      assert.equal(legacy.length, 256 * 128 * 16);
      assert.ok(legacy.readFloatLE() > 0);
      assert.notDeepEqual(active, candidate, `${mode} enabled volcanic path must change the probe`);
      let maxDelta = 0;
      for (let i = 0; i < legacy.length; i += 4) {
        maxDelta = Math.max(maxDelta, Math.abs(legacy.readFloatLE(i) - candidate.readFloatLE(i)));
      }
      assert.ok(maxDelta <= 1e-6, `${mode} max absolute delta ${maxDelta}`);
      t.diagnostic(`${mode}: 32,768 pixels, max absolute RGBA delta ${maxDelta}`);
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
});
