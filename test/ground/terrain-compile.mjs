import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { groundSurface } from '../../client/ground/ground-surface.js';
import { patchOutcropTerrain } from '../../client/ground/outcrop.js';
import { SETTLED_GUTTER, SETTLED_MASK_SIDE } from '../../client/ground/settled-surface.js';
import { compactTerrainShader } from '../../client/ground/terrain-shader.js';
import { patchWetSurface } from '../../client/ground/wet-surface.js';
import { patchVolcanicTerrain } from '../../client/landscape/cliff-lithology.js';
import { patchLandscapeTerrain } from '../../client/landscape/materials.js';
import { patchCoastalShader } from '../../client/ocean/swash.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { decodeTile } from '../../shared/tilecodec.js';
import { gunzipSync } from 'node:zlib';
import { writeTerrainFixtures } from './terrain-compile-fixtures.mjs';

const root = new URL('../../', import.meta.url);
const quote = value => "'" + value.replaceAll("'", "''") + "'";
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define USE_MAP\n';
const strip = source => source.replace(/#include <\w+>/g, '');

export function shaderStats(source) {
  const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '');
  return {
    chars: source.length,
    lines: source.split('\n').length,
    tokens: (code.match(/\w+|[^\s]/g) ?? []).length,
    loops: (code.match(/\b(?:for|while)\s*\(/g) ?? []).length,
  };
}

function disable(fragment, tag) {
  if (tag === 'strict') return fragment.replace('colour = vec4(outgoingLight * normal.y, roughnessFactor);',
    'colour = vec4(outgoingLight * normal.y, roughnessFactor);\nif (any(isnan(colour))) colour = vec4(0.0);');
  if (tag === 'no-opt') return '#pragma optimize(off)\n' + fragment;
  if (tag === 'phase') {
    const body = fragment.indexOf('  float spacing = lsSpacing(kind);', fragment.indexOf('void lsShadeTerrain('));
    const end = fragment.indexOf('\n}', body);
    if (body < 0 || end < 0) throw new Error('Missing Landscape phase');
    return fragment.slice(0, body) + 'for (int pass = uGroundLoopStart; pass < 1; ++pass) {\n' +
      fragment.slice(body, end) + '\n}' + fragment.slice(end);
  }
  if (tag === 'no-landscape') {
    fragment = fragment.replace('if (lsMaskEnabled > 0.5 || (lsMaskEnabled < -0.5 && lsDistance2 < 900.0))',
      'if (lsMaskEnabled > 0.5)');
  }
  if (tag === 'no-detail') {
    fragment = fragment.replaceAll('if (abs(lsDetailEnabled) > 0.5)', 'if (lsDetailEnabled > 0.5)');
  }
  const anchor = {
    'no-frontage': 'if (uSettledFrontageSide > 0.0)',
    'no-granite': 'if (lsGraniteSide > 0.0) lsGraniteWeight',
    'no-landscape': 'if (lsMaskEnabled > 0.5)',
    'no-cover': 'if (lsMaskEnabled > 0.5 && (lsFilteredCover > 0.5 || lsCoverEdgeRow > 0.0))',
    'no-detail': 'if (lsDetailEnabled > 0.5)',
    'no-outcrop': 'groundShadeOutcrops(diffuseColor.rgb, lsBump, lsDetailCover.x, lsGraniteWeight);',
    'no-coast': 'if (oSwashEnabled > 0.5)',
  }[tag];
  if (!anchor || !fragment.includes(anchor)) throw new Error(`Missing ablation anchor: ${tag}`);
  const replacement = {
    'no-granite': 'if (false) lsGraniteWeight',
    'no-outcrop': '',
  }[tag] ?? 'if (false)';
  fragment = fragment.replaceAll(anchor, replacement);
  if (tag === 'no-coast') fragment = fragment.replaceAll('if (oSeabedEnabled > 0.5)', 'if (false)');
  return fragment;
}

async function baseline(revision = '683c3bc') {
  const suffix = '?w310-baseline';
  const files = new Set(['client/ground/materials.js', 'client/ground/paving.js', 'client/ground/outcrop.js',
    'client/ground/settled-surface.js', 'client/ground/terrain-shader.js', 'client/landscape/materials.js',
    'client/landscape/cover-filter.js', 'client/landscape/terrain-detail.js']);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith(suffix) && specifier.startsWith('.')) {
        const url = new URL(specifier, context.parentURL).href;
        if (files.has(url.slice(root.href.length))) return { url: url + suffix, shortCircuit: true };
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith(suffix)) return next(url, context);
      const path = url.slice(root.href.length, -suffix.length);
      const source = execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return (await import(new URL(`client/ground/materials.js${suffix}`, root))).createTerrainMaterial;
  } finally { hooks.deregister(); }
}

function stageCensus() {
  for (const [layout, height] of [['plain', 256], ['settled', 336]]) {
    const material = createTerrainMaterial({ THREE: auditThree }, { width: 256, height });
    const shader = standardShader();
    const { landscape, volcanic } = material.terrainEffects;
    for (const [stage, patch] of [
      ['stock', () => {}],
      ['ground', () => Object.getPrototypeOf(material).onBeforeCompile.call(material, shader)],
      ['coast', () => patchCoastalShader(shader, material.coastalEffects)],
      ['landscape and snow', () => patchLandscapeTerrain(shader, landscape, layout === 'settled')],
      ['outcrop', () => patchOutcropTerrain(shader)],
      ['volcanic', () => patchVolcanicTerrain(shader, volcanic)],
      ['wetness', () => patchWetSurface(shader, undefined, 0.17)],
      ['compacted', () => compactTerrainShader(shader)],
    ]) {
      patch();
      console.log(layout, stage, JSON.stringify(shaderStats(shader.fragmentShader)));
    }
  }
}

async function main() {
  if (process.argv.includes('--stages')) {
    stageCensus();
    return;
  }
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  const keys = ['0/1/-12/-140', '0/1/-11/-140'];
  const paths = keys.map(key => new URL(`data/tiles-v10/${key}.bin.gz`, root));
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll')) || !paths.every(existsSync)) {
    console.log('SKIP: the native ANGLE DLLs and both v10 Rocha tiles are required');
    return;
  }
  const width = 256;
  const atlas = paths.map((path, i) => {
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const { surface } = groundSurface(tile, true);
    const height = width + (surface ? SETTLED_GUTTER + SETTLED_MASK_SIDE + (surface.paving?.side ?? 0) : 0);
    return { key: keys[i], width, height };
  });
  console.log(JSON.stringify(atlas));
  const pixels = process.argv.includes('--pixels');
  const compare = process.argv.find(arg => arg.startsWith('--compare='))?.slice('--compare='.length);
  const reverse = process.argv.includes('--reverse');
  const args = process.argv.slice(2).filter(arg => arg !== '--pixels' && arg !== '--reverse' && !arg.startsWith('--compare='));
  if (!args.every(name => /^(plain|settled)(?:\+(?:no-[a-z]+|strict|phase))*$/.test(name))) {
    throw new Error('Specify plain or settled, optionally followed by a profiling modifier');
  }
  const directory = mkdtempSync(join(tmpdir(), 'terrain-compile-'));
  try {
    const before = pixels || compare ? await baseline(compare) : undefined;
    const layouts = pixels ? await writeTerrainFixtures(directory, createTerrainMaterial) : null;
    const requested = args.length ? args : ['plain', 'settled'];
    const variants = pixels || compare
      ? [...(layouts ?? requested)].flatMap(layout => (reverse ? ['after', 'before'] : ['before', 'after'])
        .map(side => `${layout}-${side}`))
      : requested;
    for (const name of variants) {
      const [layout, ...ablations] = name.replace(/-(before|after)$/, '').split('+');
      const shader = standardShader();
      const create = name.endsWith('-before') ? before : createTerrainMaterial;
      const material = create({ THREE: auditThree }, layout === 'plain' ? { width, height: width } : atlas[0]);
      material.onBeforeCompile(shader);
      const vertex = pixels ? shader.vertexShader.replace('uniform mat4 modelMatrix;',
        'uniform mat4 modelMatrix;\nuniform float testSize;')
        .replace('vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);',
          'vec3 transformed = position;')
        .replace('gl_Position = vec4(position, 1.0);', 'gl_Position = vec4(vec2(position.x, -position.z) * 2.0 / testSize - 1.0, 0.0, 1.0);')
        : shader.vertexShader.replace('in vec3 position, normal;',
          'in vec3 position; const vec3 normal = vec3(0.94, 0.26, 0.20);');
      let fragment = shader.fragmentShader;
      for (const tag of ablations) fragment = disable(fragment, tag);
      console.log(name, 'GLSL', JSON.stringify(shaderStats(fragment)));
      writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' + strip(vertex));
      writeFileSync(join(directory, `${name}.frag.glsl`), prefix + '#define varying in\n#define texture2D texture\n' + strip(fragment));
    }
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
      'test/landscape/AngleTerrainDetail.cs', 'test/ground/AngleTerrainCompile.cs'].map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      `[SkyAngleSmoke]::RunTerrainCompile(${quote(angle)}, ${quote(directory)}, @(${variants.map(quote).join(', ')}))`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'inherit' });
    for (const name of variants) {
      const path = join(directory, `${name}.hlsl`);
      if (existsSync(path)) {
        const hlsl = readFileSync(path, 'utf8');
        console.log(name, 'HLSL', JSON.stringify(shaderStats(hlsl)),
          [...new Set(hlsl.split('\n').filter(line => /\b(?:for|while)\s*\(/.test(line)).map(line => line.trim()))].join(' | '));
      }
    }
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) await main();
