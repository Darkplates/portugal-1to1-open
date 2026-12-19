import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { shaderStats } from '../ground/terrain-compile.mjs';

const root = new URL('../../', import.meta.url);
const baseline = '72140de';
const fixture = 'test/ground/terrain-compile-fixtures.mjs';
const ground = 'client/ground/materials.js';
const landscape = new Set(['client/landscape/materials.js', 'client/landscape/cover-filter.js',
  'client/landscape/cliff-lithology.js']);
const layoutUniforms = ['lsMask', 'lsCerealEdgeRow', 'lsDrainage', 'lsCoverEdgeRow'];

async function loadArm(reference) {
  const suffix = reference ? '?cover-reference' : '?cover-candidate';
  const scoped = path => path === ground || path === fixture || landscape.has(path) || path.startsWith('client/ocean/');
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(suffix) && result.url.startsWith(root.href) &&
          scoped(result.url.slice(root.href.length))) return { ...result, url: result.url + suffix };
      return result;
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      const path = url.slice(root.href.length, -suffix.length);
      const source = path.startsWith('client/ocean/') || reference && landscape.has(path)
        ? execFileSync('git', ['show', `${baseline}:${path}`], { cwd: root, encoding: 'utf8' })
        : readFileSync(new URL(path, root), 'utf8');
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return { ...await import(new URL(ground + suffix, root)), ...await import(new URL(fixture + suffix, root)) };
  } finally { hooks.deregister(); }
}

// Reuse W310's two-program draw. Both programs share geometry and identical
// inputs, with the old atlas and its offsets bound under reference names.
function readFixture(file) {
  const bytes = readFileSync(file);
  let at = 0;
  const take = size => { const part = bytes.subarray(at, at + size); at += size; return part; };
  const int = () => take(4).readInt32LE();
  const string = () => take(int()).toString('utf8');
  string();
  const vertices = int(), indices = int();
  take(vertices * 32 + indices * 4);
  const geometry = bytes.subarray(0, at);
  const entries = read => Array.from({ length: int() }, () => {
    const name = string(), start = at;
    read();
    return { name, bytes: bytes.subarray(start, at) };
  });
  const uniforms = entries(() => take(4 * int()));
  const textures = entries(() => {
    const size = int() * int() * int(), red = int();
    take(12 + size * (red ? 1 : 4));
  });
  assert.equal(at, bytes.length);
  return { geometry, uniforms, textures };
}

function addReferenceInputs(candidatePath, referencePath) {
  const before = readFixture(referencePath), after = readFixture(candidatePath);
  assert.deepEqual(before.geometry, after.geometry);
  const common = entries => entries.filter(({ name }) => !layoutUniforms.includes(name) &&
    name !== 'lsNativeKind' && name !== 'lsCoverRowShift');
  assert.deepEqual(common(before.uniforms), common(after.uniforms));
  assert.deepEqual(common(before.textures), common(after.textures));
  const extra = entries => entries.filter(({ name }) => layoutUniforms.includes(name) || name === 'lsNativeKind')
    .map(entry => ({ ...entry, name: entry.name === 'lsNativeKind' ? entry.name : `${entry.name}Reference` }));
  const int = value => { const bytes = Buffer.alloc(4); bytes.writeInt32LE(value); return bytes; };
  const pack = entries => [int(entries.length), ...entries.flatMap(({ name, bytes }) => {
    const label = Buffer.from(name);
    return [int(label.length), label, bytes];
  })];
  writeFileSync(candidatePath, Buffer.concat([after.geometry, ...pack([...after.uniforms, ...extra(before.uniforms)]),
    ...pack([...after.textures, ...extra(before.textures)])]));
}

const quote = value => "'" + value.replaceAll("'", "''") + "'";
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define USE_MAP\n';
const strip = source => source.replace(/#include <\w+>/g, '');

async function main() {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP: the native Windows ANGLE DLLs are required');
    return;
  }
  const pixels = process.argv.includes('--pixels');
  const arms = { before: await loadArm(true), after: await loadArm(false) };
  const directory = mkdtempSync(join(tmpdir(), 'cover-compile-'));
  const referenceDir = pixels ? mkdtempSync(join(tmpdir(), 'cover-reference-')) : null;
  try {
    const layouts = pixels ? await arms.after.writeTerrainFixtures(directory, arms.after.createTerrainMaterial) : ['plain'];
    if (pixels) {
      await arms.before.writeTerrainFixtures(referenceDir, arms.before.createTerrainMaterial);
      for (const file of readdirSync(referenceDir)) addReferenceInputs(join(directory, file), join(referenceDir, file));
    }
    const order = process.argv.includes('--reverse') ? ['after', 'before'] : ['before', 'after'];
    const variants = [...layouts].flatMap(layout => order.map(arm => `${layout}-${arm}`));
    if (!pixels) variants.push('plain-before-no-landscape');
    if (!pixels && process.argv.includes('--ablations')) {
      variants.push('plain-after-no-coast', 'plain-after-no-landscape');
    }
    for (const variant of variants) {
      const [layout, arm] = variant.split('-');
      const shader = standardShader();
      const material = arms[arm].createTerrainMaterial({ THREE: auditThree },
        { width: 256, height: layout === 'plain' ? 256 : 336 });
      material.onBeforeCompile(shader);
      const vertex = pixels ? shader.vertexShader.replace('uniform mat4 modelMatrix;',
        'uniform mat4 modelMatrix;\nuniform float testSize;')
        .replace('vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);',
          'vec3 transformed = position;')
        .replace('gl_Position = vec4(position, 1.0);', 'gl_Position = vec4(vec2(position.x, -position.z) * 2.0 / testSize - 1.0, 0.0, 1.0);')
        : shader.vertexShader.replace('in vec3 position, normal;',
          'in vec3 position; const vec3 normal = vec3(0.94, 0.26, 0.20);');
      let fragment = shader.fragmentShader;
      if (variant.endsWith('-no-landscape')) fragment = fragment.replaceAll('if (lsMaskEnabled > 0.5)', 'if (false)');
      if (variant.endsWith('-no-coast')) {
        fragment = fragment.replaceAll('if (oSwashEnabled > 0.5)', 'if (false)')
          .replaceAll('if (oSeabedEnabled > 0.5)', 'if (false)');
      }
      console.log(variant, 'GLSL', JSON.stringify(shaderStats(fragment)));
      if (pixels && arm === 'before') for (const field of layoutUniforms) {
        fragment = fragment.replaceAll(new RegExp(`\\b${field}\\b`, 'g'), `${field}Reference`);
      }
      writeFileSync(join(directory, `${variant}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' + strip(vertex));
      writeFileSync(join(directory, `${variant}.frag.glsl`), prefix + '#define varying in\n#define texture2D texture\n' + strip(fragment));
    }
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
      'test/landscape/AngleTerrainDetail.cs', 'test/ground/AngleTerrainCompile.cs'].map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      `[SkyAngleSmoke]::RunTerrainCompile(${quote(angle)}, ${quote(directory)}, @(${variants.map(quote).join(', ')}))`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'inherit' });
    for (const variant of variants) {
      const path = join(directory, `${variant}.hlsl`);
      if (existsSync(path)) console.log(variant, 'HLSL', JSON.stringify(shaderStats(readFileSync(path, 'utf8'))));
    }
  } finally {
    for (const path of [directory, referenceDir].filter(Boolean)) {
      for (const file of readdirSync(path)) unlinkSync(join(path, file));
      rmdirSync(path);
    }
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) await main();
