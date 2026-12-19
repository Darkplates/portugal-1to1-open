import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { HEADLESS_THREE } from '../headless-three.js';
import { FLOODLIGHT_FOOTING_ATTRIBUTE } from '../../../client/landmarks/materials.js';

const root = new URL('../../../', import.meta.url);
const landmarks = new URL('client/landmarks/', root);
const ref = 'ae94f48';
const changed = new Set(['models.js', 'geometry.js', 'materials.js', 'stone-texture.js']);
const regionNames = ['national', 'lisboa', 'norte', 'centro', 'sul', 'ilhas'];
const baseline = '?w245-eager';
registerHooks({
  resolve(specifier, context, next) {
    const result = next(specifier, context);
    if (context.parentURL?.endsWith(baseline) && result.url.startsWith(landmarks.href)) result.url += baseline;
    return result;
  },
  load(url, context, next) {
    const file = url.slice(landmarks.href.length, -baseline.length);
    if (!url.startsWith(landmarks.href) || !url.endsWith(baseline) || !changed.has(file)) return next(url, context);
    const source = execFileSync('git', ['show', `${ref}:client/landmarks/${file}`], {
      cwd: fileURLToPath(root), encoding: 'utf8',
    });
    return { format: 'module', source, shortCircuit: true };
  },
});

const local = process.env.PT1TO1_TEST_THREE;
class IntegerAttribute {
  constructor(values) { return Uint32Array.from(values); }
}
const THREE = local ? await import(pathToFileURL(local).href) : {
  ...HEADLESS_THREE,
  ShaderMaterial: HEADLESS_THREE.MeshStandardMaterial,
  Uint32BufferAttribute: IntegerAttribute,
  DoubleSide: 2,
};
const settings = { quality: 'high' };
const uniforms = { uNight: { value: 0 }, uWetness: { value: 0 } };
const mountIds = ['torre-de-belem', 'basilica-de-fatima', 'mosteiro-dos-jeronimos', 'palacio-da-pena'];
const { disposeLandmark, prepareLandmarkLevels } = await import(new URL('models.js', landmarks));

async function source(region, eager = false) {
  const suffix = eager ? baseline : '';
  return region === 'national' ? {
    ...await import(new URL('registry.js', landmarks)),
    ...await import(new URL('models.js' + suffix, landmarks)),
  } : import(new URL(`${region}/index.js${suffix}`, landmarks));
}

function timedMount(implementation, id) {
  const context = {
    THREE, settings, uniforms, groundZ: 10, e: 0, n: 0, world: {}, origin: { e: 0, n: 0 },
    camera: { position: { x: 560, y: 10, z: 0 }, zoom: 1 },
  };
  const start = performance.now();
  const model = implementation.createLandmark(id, context);
  const elapsed = performance.now() - start;
  implementation.disposeLandmark(model);
  return elapsed;
}

async function benchmark() {
  const implementations = [await source('national', true), await source('national')];
  for (const id of mountIds) {
    for (let i = 0; i < 9; i++) for (const variant of implementations) timedMount(variant, id);
    const samples = [[], []];
    for (let i = 0; i < 9; i++) {
      for (const j of i % 2 ? [1, 0] : [0, 1]) samples[j].push(timedMount(implementations[j], id));
    }
    const [before, after] = samples.map(values => values.sort((a, b) => a - b)[4]);
    console.log(`${id}: ${before.toFixed(3)} → ${after.toFixed(3)} ms p50 (${(100 * (1 - after / before)).toFixed(1)}% lower)`);
  }
}

function vertex(geometry, matrix, index) {
  const row = [];
  const attributes = geometry.attributes;
  for (const name of Object.keys(attributes).filter(name => name !== FLOODLIGHT_FOOTING_ATTRIBUTE).sort()) {
    const { array, itemSize } = attributes[name];
    const i = index * itemSize;
    if (name === 'position' || name === 'normal') {
      const offset = name === 'position' ? 1 : 0;
      for (let axis = 0; axis < 3; axis++) {
        row.push(Math.fround(array[i] * matrix[axis] + array[i + 1] * matrix[axis + 4] +
          array[i + 2] * matrix[axis + 8] + matrix[axis + 12] * offset));
      }
    } else for (let j = 0; j < itemSize; j++) row.push(array[i + j]);
  }
  row.push(attributes[FLOODLIGHT_FOOTING_ATTRIBUTE]?.array[index] ?? 0);
  return row.join(',');
}

function hashRows(rows) {
  const digest = createHash('sha256');
  for (const row of rows.sort()) digest.update(row).update('\n');
  return digest.digest('hex');
}

function digest(level) {
  const plain = [], instanced = [];
  level.traverse(mesh => {
    if (!mesh.isMesh) return;
    const { geometry } = mesh;
    const material = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map(m => m.name).join('/');
    const matrix = mesh.matrixWorld.elements;
    if (mesh.isInstancedMesh) {
      const { array } = mesh.instanceMatrix;
      const hash = createHash('sha256').update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
      for (const [name, { array: values }] of Object.entries(geometry.attributes).sort()) {
        hash.update(name).update(Buffer.from(values.buffer, values.byteOffset, values.byteLength));
      }
      if (geometry.index?.array) hash.update(geometry.index.array);
      instanced.push(`${material}|${matrix.join(',')}|${hash.digest('hex')}`);
      return;
    }
    const vertices = Array.from({ length: geometry.attributes.position.count }, (_, i) => vertex(geometry, matrix, i));
    const { index } = geometry;
    if (index && !index.array) {
      // The lightweight adapter represents extrusions and lathes by a vertex proxy and a count.
      plain.push(`${material}|proxy:${index.count}|${vertices.join(';')}`);
    } else {
      const count = index?.count ?? vertices.length;
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = index ? index.array.subarray(i, i + 3) : [i, i + 1, i + 2];
        plain.push(`${material}|${vertices[a]};${vertices[b]};${vertices[c]}`);
      }
    }
  });
  return [hashRows(plain), hashRows(instanced)];
}

function drawCounts(level) {
  let draws = 0, plain = 0;
  const materials = new Set();
  level.traverse(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    if (!mesh.isInstancedMesh) {
      plain++;
      materials.add(mesh.material);
    }
  });
  return [draws, plain, plain - materials.size];
}

async function audit() {
  let checked = 0, tiers = 0;
  const totals = [[0, 0, 0], [0, 0, 0]];
  const residuals = [];
  for (const region of regionNames) {
    const sources = [await source(region, true), await source(region)];
    const ids = sources[1].LANDMARKS.map(record => record.id);
    const check = new Set(region === 'national' ? ids : ids.slice(0, 5));
    for (const id of ids) {
      const models = sources.map(implementation => implementation.createLandmark(id, { THREE, settings, uniforms }));
      prepareLandmarkLevels(models[1]);
      for (const [i, model] of models.entries()) {
        model.updateMatrixWorld(true);
        const counts = drawCounts(model.levels?.[0].object ?? model);
        for (let j = 0; j < counts.length; j++) totals[i][j] += counts[j];
        if (i === 1 && counts[2]) residuals.push([region, id, counts[2]]);
      }
      if (check.has(id)) {
        const signature = model => {
          const levels = model.levels?.map(({ object }) => object) ?? [model];
          const independent = model.levels && model.children.filter(child => !levels.includes(child));
          return [...levels, ...(independent || [])].map(digest);
        };
        const eager = signature(models[0]), lazy = signature(models[1]);
        assert.deepEqual(lazy, eager, `${region}/${id}: geometry and matrix digests`);
        checked++;
        tiers += eager.length;
      }
      sources[0].disposeLandmark(models[0]);
      disposeLandmark(models[1]);
    }
    console.log(`${region}: ${ids.length} models`);
  }
  console.log(`${checked} model digests / ${tiers} level or independent surface digests matched`);
  console.log('Draws, plain and same-material extras (eager → candidate):', totals);
  console.log('Largest remaining same-material counts:', residuals.sort((a, b) => b[2] - a[2]).slice(0, 12));
}

console.log(`Node ${process.version} / ${local ? `three.js r${THREE.REVISION}` : 'headless adapter'} / baseline ${ref}`);
if (process.argv.includes('--audit')) await audit();
else await benchmark();
