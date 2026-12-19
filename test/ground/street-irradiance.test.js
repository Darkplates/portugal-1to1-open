import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas } from '../../client/ground/areas.js';
import { createGroundMaterials } from '../../client/ground/materials.js';
import { linearRGB } from '../../client/props/catalog.js';
import { buildProps } from '../../client/props/build.js';
import { createStreetLightGrid, patchStreetIrradiance, poolReach, STREET_IRRADIANCE_RANGE,
  streetLampDirect, streetLampProfile, streetPavingRadiance } from '../../client/props/street-light-profile.js';
import { planStreetLamps } from '../../client/props/street-lamps.js';
import { patchStreetPools } from '../../client/render/night-lighting.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';

const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const limestone = linearRGB(0xdad7ca);
const samples = (bytes, i = 0) => [0, 1, 2].map(j => (bytes?.[i * 3 + j] ?? 0) * STREET_IRRADIANCE_RANGE / 255);
const matrix = (model, x, y, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, z, poolReach(model) - y, 1];

test('4×4 plaza lights keep a dim warm gap with smooth overlapping tails', t => {
  for (const model of ['lamp-ornate', 'lamp-modern']) {
    const spacing = 26;
    const matrices = new Float32Array(16 * 16);
    for (let i = 0; i < 16; i++) matrices.set(matrix(model, i % 4 * spacing, Math.floor(i / 4) * spacing), i * 16);
    const grid = createStreetLightGrid([{ model, matrices }]);
    const positions = [spacing, 0, -spacing, 1.5 * spacing, 0, -1.5 * spacing];
    const directAndBounce = grid(positions);
    const bounce = grid(positions, true);
    const centre = luma(streetPavingRadiance(limestone, samples(directAndBounce), 1));
    const gap = luma(streetPavingRadiance(limestone, samples(directAndBounce, 1), 1));
    const ratio = centre / gap;
    t.diagnostic(`${model}: ${centre.toFixed(5)} / ${gap.toFixed(5)} = ${ratio.toFixed(2)}:1`);
    assert.ok(ratio >= 3 && ratio <= 12, `centre / gap ${ratio}`);
    assert.ok(samples(bounce, 1)[0] > samples(bounce)[0], 'multiple neighbours lift the gap');
    assert.deepEqual(streetPavingRadiance(limestone, samples(directAndBounce), 0), [0, 0, 0]);
    assert.equal(grid([spacing, 4.1, -spacing]), undefined, 'only fixtures at the receiver level contribute');
  }
});

test('direct light follows the fixture height and has a flat derivative at the edge', t => {
  const { height, power } = streetLampProfile('lamp-wall');
  const profile = distance => streetLampDirect(distance ** 2, height, power);
  assert.equal(profile(0), power);
  assert.ok(Math.abs(profile(height) / power - Math.SQRT1_2 ** 3) < 1e-12);
  assert.ok(profile(1) > profile(2) && profile(2) > profile(4), 'near alley pools remain distinct');
  const edge = 4.2 * height;
  const gradient = (profile(edge - 0.01) - profile(edge + 0.01)) / 0.02;
  t.diagnostic(`wall lantern direct edge gradient: ${gradient.toExponential(3)} relative irradiance/m`);
  assert.ok(gradient < 1e-4);
  assert.equal(profile(edge + 1), 0);
  const modern = streetLampProfile('lamp-modern');
  assert.ok(streetLampDirect(edge ** 2, modern.height, modern.power) > 0);
  const [r, g, b] = modern.tint;
  const x = 0.4124 * r + 0.3576 * g + 0.1805 * b;
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const z = 0.0193 * r + 0.1192 * g + 0.9505 * b;
  const sum = x + y + z;
  assert.ok(Math.abs(x / sum - 0.3805) < 0.001 && Math.abs(y / sum - 0.3768) < 0.001);
});

test('combined ground light adds before a soft shoulder and excludes unlit ground', () => {
  const model = 'lamp-wall';
  const light = matrix(model, -2, 1);
  const night = 1;
  const measure = matrices => {
    const grid = createStreetLightGrid([{ model, matrices: new Float32Array(matrices) }]);
    return luma(streetPavingRadiance(limestone, samples(grid([-2, 0, -1])), night));
  };
  const one = measure(light);
  const two = measure([...light, ...light]);
  assert.ok(two > one && two < 2 * one);
  const grid = createStreetLightGrid([{ model, matrices: new Float32Array(light) }]);
  assert.equal(grid([38, 0, -1]), undefined);
  assert.equal(grid([-2, NaN, -1]), undefined);
  assert.equal(createStreetLightGrid([{ model: 'tree', matrices: new Float32Array(light) }])([-2, 0, -1]), undefined);
});

test('paved shader evaluates both direct lamps after the daytime guard, without a loop or sampler', () => {
  const anchor = '#include <emissivemap_fragment>';
  const shader = { vertexShader: '#include <begin_vertex>', fragmentShader: anchor };
  patchStreetIrradiance(shader, anchor);
  assert.match(shader.vertexShader, /vStreetProfiles = aStreetProfiles/);
  assert.match(shader.vertexShader, /vStreetIrradiance = aStreetIrradiance/);
  assert.match(shader.fragmentShader, /if \(uStreetPoolNight > 0\.52\) \{[\s\S]*totalEmissiveRadiance \+= diffuseColor\.rgb/);
  assert.equal((shader.fragmentShader.match(/streetIrradiance \+= streetFixtureDirect\(/g) ?? []).length, 2);
  assert.doesNotMatch(shader.fragmentShader, /sampler|\bfor\s*\(/);
});

const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
test('ANGLE links the paved term and preserves daytime pixel values in the calçada fixture', {
  skip: !native && 'Native Windows ANGLE DLLs unavailable',
}, t => {
  const directory = mkdtempSync(join(tmpdir(), 'portugal-street-light-'));
  t.after(() => {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  });
  const ctx = { THREE: auditThree, uniforms: { uWetness: { value: 0 }, uNight: { value: 0 } } };
  const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n';
  const strip = source => source.replace(/#include <\w+>/g, '');
  for (const variant of ['legacy', 'profile']) {
    const material = createGroundMaterials(ctx)['gnd.calcada'];
    if (variant === 'legacy') material.name = 'gnd.calcada.legacy';
    patchStreetPools(material, ctx.uniforms.uNight);
    const shader = standardShader();
    material.onBeforeCompile(shader);
    const anchor = '#include <emissivemap_fragment>';
    assert.equal(shader.fragmentShader.includes('totalEmissiveRadiance += pavingLight * power'), variant === 'legacy');
    assert.equal(shader.fragmentShader.includes('totalEmissiveRadiance += diffuseColor.rgb * streetIrradiance'), variant === 'profile');
    const vertex = shader.vertexShader
      .replace('vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);',
        'vec3 transformed = vec3(position.x * 26.0, -1.65, -20.0 - position.y * 14.0);')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal;')
      .replace(/vGroundMetres = aGroundOrigin[^;]+;/,
        'vGroundMetres = vec2(-87400.0, -105700.0) + vec2(transformed.x, -transformed.z);')
      .replace('vStreetPools = aStreetPools * 0.1;', 'vStreetPools = probePools;')
      .replace('vStreetPosition = vec2(position.x, -position.z);', 'vStreetPosition = vec2(transformed.x, -transformed.z);')
      .replace('vPavingPool = aPavingPool;', 'vPavingPool = probeArea;')
      .replace('vStreetProfiles = aStreetProfiles;', 'vStreetProfiles = probeProfiles;')
      .replace('vStreetIrradiance = aStreetIrradiance;', 'vStreetIrradiance = probeIrradiance;');
    const fragment = shader.fragmentShader
      .replace(anchor, 'vec3 totalEmissiveRadiance = vec3(0.0);')
      .replace('vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse;',
        'vec3 outgoingLight = diffuseColor.rgb * reflectedLight.directDiffuse + totalEmissiveRadiance;');
    writeFileSync(join(directory, `${variant}.vert.glsl`), prefix +
      '#define attribute in\n#define varying out\nuniform vec4 probePools;\nuniform float probeArea;\n' +
      'uniform vec2 probeProfiles;\nuniform vec3 probeIrradiance;\n' + strip(vertex));
    writeFileSync(join(directory, `${variant}.frag.glsl`), prefix +
      '#define varying in\n#define texture2D texture\n' + strip(fragment));
  }
  const quote = value => "'" + value.replaceAll("'", "''") + "'";
  const paths = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
    'client/render/AngleOcclusion.cs', 'test/landscape/AngleTerrainDetail.cs', 'test/ground/AngleStreetIrradiance.cs'];
  const sources = paths.map(path => quote(fileURLToPath(new URL(`../../${path}`, import.meta.url))));
  const command = `$ErrorActionPreference = 'Stop'
    Add-Type -Path @(${sources.join(', ')})
    [SkyAngleSmoke]::RunStreetIrradiance(${quote(angle)}, ${quote(directory)})`;
  const output = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { encoding: 'utf8' });
  t.diagnostic(output.trim());
  const pixels = (version, night) => readFileSync(join(directory, `street-${version}-${night}.bin`));
  assert.equal(pixels(0, 0).length, 128 * 64 * 16);
  assert.deepEqual(pixels(1, 0), pixels(0, 0));
  assert.notDeepEqual(pixels(1, 1), pixels(0, 1));
});

const [e, n] = project(0, -9.1367, 38.70765);
const [tileX, tileY] = tileOf(0, e, n);
const source = new URL(`../../data/tiles-v10/0/0/${tileX}/${tileY}.bin.gz`, import.meta.url);
test('the v10 Comércio paving receives direct and bounced light from the streamed props', {
  skip: !existsSync(source) && 'National tiles-v10 bake is absent',
}, t => {
  const tile = decodeTile(gunzipSync(readFileSync(source)));
  const meshes = buildAreas(tile, { detail: 1, quality: 'high' }).filter(mesh => mesh.key === 'gnd.calcada');
  const { lamps } = planStreetLamps(tile);
  const props = buildProps(tile, { detail: 1, quality: 'high' });
  const grid = createStreetLightGrid(props.instances);
  const near = lamps.filter(lamp => Math.hypot(lamp.poolX + tile.originX - e, lamp.poolY + tile.originY - n) < 85);
  assert.ok(near.length >= 4);
  let lit = 0, bounced = 0;
  for (const { positions } of meshes) {
    const combined = grid(positions);
    const bounce = grid(positions, true);
    if (!combined) continue;
    for (let i = 0; i < positions.length; i += 3) {
      if (combined[i] > 0) lit++;
      if (bounce?.[i] > 0 && bounce[i] === combined[i]) bounced++;
    }
  }
  t.diagnostic(`v10 0/0/${tileX}/${tileY}: ${near.length} nearby lamps, ${lit} lit paving vertices, ${bounced} bounce-dominant`);
  assert.ok(lit > 100 && bounced > 0);
});
