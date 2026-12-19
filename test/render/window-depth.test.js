import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { auditThree, describeProgram, materialAPIs } from '../../client/render/program-audit.mjs';
import { patchWindowDepth } from '../../client/render/window-depth.js';

const root = new URL('../../', import.meta.url);
const angle = join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
const native = process.platform === 'win32' && existsSync(join(angle, 'libEGL.dll'));
const uniformNames = (shader, pattern) => [...shader.matchAll(
  new RegExp('^\\s*uniform\\s+(?:(?:lowp|mediump|highp)\\s+)?(?:'+pattern+')\\s+(\\w+)', 'gm')
)].map(match=>match[1]).sort();
const materialSet = async maps => {
  const { buildings } = await materialAPIs();
  return buildings.createBuildingMaterials({ THREE: auditThree, settings: { buildingMaterialMaps: maps } });
};

for (const maps of [true,false]) {
  const label = maps ? 'material maps' : 'without material maps';
  test('window recess preserves shader resources and fades with distance ('+label+')', async () => {
    const materials = await materialSet(maps);
    const target = materials['bld.facade'];
    const before = describeProgram(target);
    for (const key of ['bld.facade.far','bld.glass','bld.detail','bld.roof.flat']) {
      const material = materials[key], description = describeProgram(material);
      assert.equal(patchWindowDepth(material), false);
      assert.equal(describeProgram(material).signature, description.signature);
    }
    assert.equal(patchWindowDepth(target), true);
    assert.equal(patchWindowDepth(target), false);
    const after = describeProgram(target);
    assert.notEqual(after.key, before.key);
    assert.equal(after.shader.vertexShader, before.shader.vertexShader);
    assert.deepEqual(Object.keys(after.shader.uniforms).sort(), Object.keys(before.shader.uniforms).sort());
    const sampler = '[iu]?sampler\\w+';
    assert.deepEqual(uniformNames(after.shader.fragmentShader, sampler), uniformNames(before.shader.fragmentShader, sampler));
    const active = s => maps ? s.replace(/#ifndef BLD_MATERIAL_MAPS\n[\s\S]*?#endif\n/,'')
      : s.replace(/^#ifdef BLD_MATERIAL_MAPS(?:\r?\n)(?:(?!^#endif).|\n)*^#endif/gm,'');
    assert.deepEqual(uniformNames(active(after.shader.fragmentShader),'float|vec[234]|mat[234]|int|bool')
      .filter(name=>name.startsWith('uBldSun')), ['uBldSunDir','uBldSunIntensity']);
    assert.match(after.shader.fragmentShader, /range2 >= 8100\.0/);
    assert.match(after.shader.fragmentShader, /1\.0 - smoothstep\(3600\.0, 8100\.0, range2\)/);
    assert.match(after.shader.fragmentShader, /opening - abs\(back \+ sunShift\)/);
    const mask = after.shader.fragmentShader.match(/float renderWindowMask = float\(([\s\S]*?)\);/);
    assert.ok(mask, 'The generic opening exports its render mask');
    assert.doesNotMatch(mask[1], /enclosure/, 'Wide balcony windows reach the same reveal shader');
    assert.match(after.shader.fragmentShader, /renderWindowStone = mix\(paint, surroundStone/);
    assert.match(after.shader.fragmentShader, /float glint = \(1\.0 - facing\) \* \(1\.0 - facing\)/);
    assert.match(after.shader.fragmentShader, /clamp\(street.y \* 1.4, 0.12, 0.25\)/);
    assert.match(after.shader.fragmentShader, /renderWindowDepth\(bldModern\(bldFacade\(\)\), vViewPosition/);
    const relief = after.shader.fragmentShader.split('BldSurface renderWindowDepth(')[1].split('BldSurface bldFacade(')[0];
    assert.equal([...relief.matchAll(/\bif\s*\(/g)].length, 1, 'Only the coverage and distance gate branches');
    assert.equal(describeProgram(target).signature, after.signature);
    const second = (await materialSet(maps))['bld.facade'];
    patchWindowDepth(second);
    assert.equal(describeProgram(second).signature, after.signature, 'The same facade family shares one shader');
  });
}

test('native GLES links the generated facade both with and without material maps', {
  skip: !native && 'Native ANGLE DLLs unavailable',
}, async t => {
  const directory = mkdtempSync(join(tmpdir(), 'window-depth-glsl-')), files = [];
  try {
    for (const maps of [true,false]) {
      const { 'bld.facade': material } = await materialSet(maps);
      patchWindowDepth(material);
      const { shader } = describeProgram(material);
      const prefix = '#version 300 es\nprecision highp float; precision highp int;\n';
      const vert = '#define varying out\n#define attribute in\n' +
        shader.vertexShader.replace('out vec3 vViewPosition;', 'out vec3 vViewPosition, vNormal;')
          .replace('vViewPosition = -transformed;', 'vViewPosition = -transformed; vNormal = normal;');
      const frag = '#define varying in\n#define texture2D texture\n' +
        'uniform mat4 viewMatrix;\nin vec3 vNormal;\n' +
        shader.fragmentShader.replace('uniform mat4 viewMatrix;', '')
          .replace('vec4 diffuseColor = vec4(1.0);', 'vec4 diffuseColor = vec4(1.0); vec3 totalEmissiveRadiance = vec3(0.0);')
          .replace(/#include <lights_fragment_begin>[\s\S]*?(?=\s*#include <lights_fragment_end>)/, '');
      for (const [stage,source] of [['vert',vert],['frag',frag]]) {
        const path = join(directory, 'window-'+Number(maps)+'.'+stage+'.glsl');
        writeFileSync(path, prefix + source.replace(/#include <\w+>/g,''));
        files.push(path);
      }
    }
    const quote = value => "'"+value.replaceAll("'","''")+"'";
    const sources = ['client/sky/tools/AngleSmoke.cs','client/sky/tools/AngleDaylight.cs','client/render/AngleOcclusion.cs']
      .map(path=>quote(fileURLToPath(new URL(path, root))));
    const command = `$ErrorActionPreference = 'Stop'
      Add-Type -Path @(${sources.join(',')})
      [SkyAngleSmoke]::Run(${quote(angle)}, ${quote(directory)}, $false, 0, 0, $false, 0, $false, $false, $false)`;
    const result = spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{ encoding:'utf8',timeout:240000 });
    assert.ifError(result.error);
    assert.equal(result.status, 0, result.stdout+'\n'+result.stderr);
    assert.match(result.stdout, /window-0 OK/);
    assert.match(result.stdout, /window-1 OK/);
    t.diagnostic(result.stdout.trim());
  } finally {
    for (const file of files) unlinkSync(file);
    rmdirSync(directory);
  }
});
