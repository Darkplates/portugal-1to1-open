import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createTerrainMaterial } from '../../client/ground/materials.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, prepare } from '../../client/ocean/build.js';
import { auditThree, standardShader } from '../../client/render/program-audit.mjs';
import { decodeTile } from '../../shared/tilecodec.js';
import { shaderStats } from '../ground/terrain-compile.mjs';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const revision = '52161fa';
const prefix = '#version 300 es\nprecision highp float;\nprecision highp int;\n#define USE_MAP\n';
const strip = source => source.replace(/#include <\w+>/g, '');
const quote = value => "'" + value.replaceAll("'", "''") + "'";

function writeSwashFixture(directory) {
  class ArrayTexture extends auditThree.DataTexture {
    constructor(pixels, width, height, depth) {
      super(pixels, width, height);
      this.depth = depth;
    }
    addLayerUpdate() {}
  }
  const THREE = { ...auditThree, RedFormat: 'red', DataArrayTexture: ArrayTexture };
  const atlas = createCoastAtlas(THREE);
  const n = 128, size = 512;
  const cells = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const distance = Math.abs(x + 0.5 - n / 2) * size / n;
    cells.set([x < n / 2 ? 255 : 0, Math.round(255 * Math.sqrt(distance / size)), 24, 255], (y * n + x) * 4);
  }
  atlas.set('0/0/0/0', { zone: 0, level: 0, x: 0, y: 0, plugins: { ocean: { kind: 3, n, cells, marine: true } } });
  atlas.update(0, 0, 0);

  // The existing native reader counts nonzero alpha. Here alpha is the swash
  // wetness, so a completely dry result fails even if the variants agree.
  const chunks = [];
  const put = array => chunks.push(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  const int = n => put(Int32Array.of(n));
  const string = s => { const bytes = Buffer.from(s); int(bytes.length); chunks.push(bytes); };
  string('plain');
  int(4);
  int(6);
  put(Float32Array.of(0, 0, 0, 0, 1, 0, 0, 0, size, 0, 0, 0, 1, 0, 1, 0,
    0, 0, -size, 0, 1, 0, 0, 1, size, 0, -size, 0, 1, 0, 1, 1));
  put(Uint32Array.of(0, 1, 2, 1, 3, 2));
  const uniforms = { testSize: [size], oSwashEnabled: [1], oTide: [0.9], oTime: [3.7], oSwell: [2],
    oCoastCorners: atlas.uniforms.oCoastCorners.value.flatMap(corner => corner.values) };
  int(Object.keys(uniforms).length);
  for (const [name, values] of Object.entries(uniforms)) {
    string(name);
    int(values.length);
    put(Float32Array.from(values));
  }
  const textures = ['oCoastMap', 'oCoastPages', 'oCoastShore'];
  int(textures.length);
  for (const name of textures) {
    const { width, height, image, depth = 1, format } = atlas.uniforms[name].value;
    const red = format === THREE.RedFormat;
    const layers = depth === 1 ? 1 : 8;
    string(name);
    [width, height, layers, Number(red), Number(depth > 1), 0, Number(depth > 1)].forEach(int);
    put(image.subarray(0, width * height * layers * (red ? 1 : 4)));
  }
  writeFileSync(join(directory, 'exposed-swash.tile'), Buffer.concat(chunks));
  atlas.dispose();
}

async function loadVariant(module, baseline, pinLandscape = false) {
  const suffix = baseline ? '?w313-baseline' : '?w313-candidate';
  const archived = '?w313-archive';
  const oceanFiles = new Set(['swash.js', 'shaders.js', 'atlas.js', 'surf-exposure.js']);
  const landscapeFiles = new Set(['materials.js', 'cover-filter.js', 'cliff-lithology.js']);
  const inFolder = (url, folder) => url.startsWith(new URL(`client/${folder}/`, root).href);
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      const file = result.url.split('/').at(-1);
      const parent = context.parentURL ?? '';
      if (parent.endsWith(suffix) || parent.endsWith(archived)) {
        if ((baseline && inFolder(result.url, 'ocean') && oceanFiles.has(file)) ||
            (pinLandscape && inFolder(result.url, 'landscape') && landscapeFiles.has(file))) {
          return { ...result, url: result.url + archived };
        }
      }
      return result;
    },
    load(url, context, next) {
      if (!url.endsWith(archived)) return next(url, context);
      const path = url.slice(root.href.length, -archived.length);
      const source = execFileSync('git', ['show', `${revision}:${path}`], { cwd: root, encoding: 'utf8' });
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    return await import(new URL(`${module}${baseline && module === 'client/ocean/atlas.js' ? archived : suffix}`, root));
  } finally { hooks.deregister(); }
}

async function measurePreparation() {
  const before = (await loadVariant('client/ocean/atlas.js', true)).createCoastAtlas;
  class ArrayTexture extends auditThree.DataTexture { addLayerUpdate() {} }
  const THREE = { ...auditThree, DataArrayTexture: ArrayTexture };
  const opts = { detail: 1, quality: 'high' };
  const keys = ['0/0/-184/-211', '0/1/-11/-140', '0/0/51/-580'];
  for (const key of keys) {
    const bytes = gunzipSync(readFileSync(new URL(`data/tiles-v10/${key}.bin.gz`, root)));
    await prepare(decodeTile(bytes));
    const atlases = [before(THREE), createCoastAtlas(THREE)];
    const variants = atlases.map(atlas => ({
      freshTile: () => decodeTile(bytes),
      run(tile) {
        const ocean = build(tile, opts).data;
        atlas.set(key, { ...tile, plugins: { ocean } });
        atlas.update(tile.zone, tile.originX, tile.originY);
      },
    }));
    try {
      const newSamples = () => variants.map(() => ({ wall: [], cpu: [] }));
      await measurePairedRound(variants, newSamples(), { batchSize: 8, pairCount: 6 });
      for (const field of ['oCoastMap', 'oCoastPages', 'oCoastShore']) {
        assert.deepEqual(atlases[0].uniforms[field].value.image, atlases[1].uniforms[field].value.image, field);
      }
      const samples = newSamples();
      await measurePairedRound(variants, samples, { batchSize: 12, pairCount: 24 });
      const stats = samples.map(({ wall, cpu }) => ({ wallP50: percentile(wall, 0.5), wallP95: percentile(wall, 0.95),
        cpuMean: total(cpu) / cpu.length }));
      console.log(key, JSON.stringify(stats), 'CPU ratio', (stats[1].cpuMean / stats[0].cpuMean).toFixed(3));
    } finally { atlases.forEach(atlas => atlas.dispose()); }
  }
}

function ablate(source, landscape, coast) {
  if (!landscape) {
    const anchor = 'if (lsMaskEnabled > 0.5)';
    assert.ok(source.includes(anchor), 'Landscape mask gate');
    source = source.replaceAll(anchor, 'if (false)');
  }
  if (!coast) {
    // Drop the exact coast call region in both versions, so the compiler
    // also removes uncalled functions even when gates share local flags.
    const first = source.indexOf('float swashWet = 0.0;');
    const last = source.indexOf('#include <roughnessmap_fragment>', first);
    assert.ok(first >= 0 && last > first, 'Ocean patch boundaries');
    source = source.slice(0, first) + 'const float swashWet = 0.0;\n' + source.slice(last);
  }
  return source;
}

function commonSwashFinish(source, reference) {
  // The W313 pixel comparison isolates the atlas and stencil rewrite.
  // Use one finish on both sides when a later wave deliberately changes it.
  const finish = /vec4 region = seaRegion\(p\);[\s\S]+?foam \* 0\.87\);/;
  const heightLimit = /vSwashPosition\.y < oTide \+ [\d.]+/;
  for (const expression of [finish, heightLimit]) {
    const replacement = reference.match(expression)?.[0];
    assert.ok(replacement && expression.test(source), `Swash finish anchor ${expression}`);
    source = source.replace(expression, replacement);
  }
  return source;
}

function writeProgram(directory, name, create, { pixels, settled, landscape = true, coast = true, swash = false,
  swashReference }) {
  const shader = standardShader();
  create({ THREE: auditThree }, { width: 256, height: settled ? 336 : 256 }).onBeforeCompile(shader);
  if (swashReference) shader.fragmentShader = commonSwashFinish(shader.fragmentShader, swashReference);
  const vertex = pixels ? shader.vertexShader.replace('uniform mat4 modelMatrix;',
    'uniform mat4 modelMatrix;\nuniform float testSize;')
    .replace('vec3 transformed = vec3(position.x * 240.0 + 300.0, 4.0 + position.y * 10.0, -position.y * 210.0 - 312.0);',
      'vec3 transformed = position;')
    .replace('gl_Position = vec4(position, 1.0);', 'gl_Position = vec4(vec2(position.x, -position.z) * 2.0 / testSize - 1.0, 0.0, 1.0);')
    : shader.vertexShader.replace('in vec3 position, normal;',
      'in vec3 position; const vec3 normal = vec3(0.94, 0.26, 0.20);');
  const output = 'colour = vec4(outgoingLight * normal.y, roughnessFactor);';
  if (swash) {
    assert.ok(shader.fragmentShader.includes(output));
    shader.fragmentShader = shader.fragmentShader.replace(output, 'colour = vec4(vec3(0.0), swashWet);');
  }
  const fragment = ablate(shader.fragmentShader, landscape, coast);
  console.log(name, 'GLSL', JSON.stringify(shaderStats(fragment)));
  writeFileSync(join(directory, `${name}.vert.glsl`), prefix + '#define attribute in\n#define varying out\n' + strip(vertex));
  writeFileSync(join(directory, `${name}.frag.glsl`), prefix + '#define varying in\n#define texture2D texture\n' + strip(fragment));
  return shader.fragmentShader;
}

async function main() {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP: the native Windows ANGLE DLLs are required');
    return;
  }
  const swash = process.argv.includes('--swash-mask');
  const pixels = swash || process.argv.includes('--pixels');
  const pinLandscape = !process.argv.includes('--live-landscape');
  const before = (await loadVariant('client/ground/materials.js', true, pinLandscape)).createTerrainMaterial;
  const after = pinLandscape ? (await loadVariant('client/ground/materials.js', false, true)).createTerrainMaterial : createTerrainMaterial;
  const directory = mkdtempSync(join(tmpdir(), 'terrain-coast-'));
  try {
    const variants = [];
    const program = (name, create, opts) => {
      const source = writeProgram(directory, name, create, { pixels, ...opts });
      variants.push(name);
      return source;
    };
    if (swash) {
      writeSwashFixture(directory);
      const swashReference = program('plain-after', after, { swash });
      program('plain-before', before, { swash, swashReference });
    } else if (pixels) {
      const { writeTerrainFixtures } = await loadVariant('test/ground/terrain-compile-fixtures.mjs', false, pinLandscape);
      const layouts = await writeTerrainFixtures(directory, after);
      for (const layout of layouts) {
        const settled = layout === 'settled';
        const swashReference = program(`${layout}-after`, after, { settled });
        program(`${layout}-before`, before, { settled, swashReference });
      }
    } else {
      for (const landscape of [false, true]) for (const coast of [true, false]) {
        const tag = `${landscape ? 'plain' : 'no-landscape'}${coast ? '' : '+no-coast'}`;
        program(`${tag}-before`, before, { landscape, coast });
        program(`${tag}-after`, after, { landscape, coast });
      }
    }
    const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs', 'client/render/AngleOcclusion.cs',
      'test/landscape/AngleTerrainDetail.cs', 'test/ground/AngleTerrainCompile.cs']
      .map(path => quote(fileURLToPath(new URL(path, root))));
    const command = "$ErrorActionPreference = 'Stop'\nAdd-Type -Path @(" + sources.join(', ') + ')\n' +
      `[SkyAngleSmoke]::RunTerrainCompile(${quote(angle)}, ${quote(directory)}, @(${variants.map(quote).join(', ')}))`;
    execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'inherit' });
  } finally {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  if (process.argv.includes('--prep')) await measurePreparation();
  else await main();
}
