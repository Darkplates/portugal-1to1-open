import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cameraTile, meshRay } from '../../client/ground/audit-pavement.mjs';
import * as ground from '../../client/ground/build.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const revision = 'e1d00f5';
const poses = [
  { name: 'cascais-rei-humberto-eye', lat: 38.69196456, lon: -9.42110729, yaw: -0.624, pitch: -0.2 },
  { name: 'cascais-rei-humberto-30m', lat: 38.69196456, lon: -9.42110729, yaw: -0.624, pitch: -0.93, aboveGround: 30 },
  { name: 'figueira-25-de-abril-eye', lat: 40.15119352, lon: -8.86664604, yaw: 0.096, pitch: -0.24 },
  { name: 'alfama-beco-da-cardosa-foot', lat: 38.71130888, lon: -9.12902642, yaw: 0.679, pitch: 0.08 },
  { name: 'ponta-delgada-portas-da-cidade-eye', lat: 37.73926, lon: -25.66824, yaw: 0.6, pitch: -0.2 },
];

function meshesFor(tile, api) {
  const opts = { detail: 1, quality: 'high', time: 15 };
  const terrain = api.buildTerrain(tile, opts).meshes;
  const roads = api.buildRoads(tile, opts);
  const areas = api.buildAreas(tile, opts);
  return { terrain, roads, areas };
}

function count(meshes) {
  const merged = mergeTileMeshes(meshes);
  return { triangles: merged.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0), draws: merged.length };
}

async function auditGeometry(baseline) {
  const cameras = [];
  for (const { aboveGround = 2.2, ...pose } of poses) {
    const ref = cameraTile(pose, 10), tile = ref.load();
    await prepareCoast(tile);
    const { terrain, roads, areas } = meshesFor(tile, ground);
    const positions = terrain[0].positions, n = tile.terrain.n;
    const rendered = { n, heights: Float32Array.from({ length: n * n }, (_, i) => positions[i * 3 + 1]) };
    const x = ref.e - tile.originX, y = ref.n - tile.originY;
    const sampled = sampleTerrain(rendered, tile.size, x, y);
    const surface = meshRay([...terrain.slice(0, 1), ...roads, ...areas], tile.size)(x, y);
    assert.ok(Number.isFinite(surface));
    const h = Math.ceil(100 * (Math.max(sampled, surface) + aboveGround)) / 100;
    cameras.push({ ...pose, h, time: 15, wait: 45, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' });
    console.log(pose.name, { key: ref.key, sampled, surface, h });
    if (pose.name.startsWith('alfama')) {
      const before = meshesFor(tile, baseline);
      console.log('Alfama ground', count([...before.terrain, ...before.roads, ...before.areas]), '→',
        count([...terrain, ...roads, ...areas]));
      console.log('Alfama roads', count(before.roads), '→', count(roads));
      console.log('Alfama individual way', count(baseline.buildRoads({ ...tile, roads: tile.roads.filter(road => road.id === 179091828) })),
        '→', count(ground.buildRoads({ ...tile, roads: tile.roads.filter(road => road.id === 179091828) })));
    }
  }
  console.log(JSON.stringify({ W247: cameras }, null, 2));
}

const glslNumber = n => Number.isInteger(n) ? `${n}.0` : String(n);
function nativePavingAudit(baselineRoot) {
  const angle = process.env.ANGLE_DIR ?? join(process.env.ProgramFiles ?? 'C:/Program Files', 'Mozilla Firefox');
  if (process.platform !== 'win32' || !existsSync(join(angle, 'libEGL.dll'))) {
    console.log('SKIP native readback: set ANGLE_DIR to an installed Windows ANGLE DLL pair');
    return;
  }
  return readPaving();

  async function readPaving() {
    const directory = mkdtempSync(join(tmpdir(), 'portugal-paving-'));
    const size = 256;
    try {
      const pose = poses.at(-1), ref = cameraTile(pose, 10), tile = ref.load();
      const x = ref.e - tile.originX, y = ref.n - tile.originY;
      const zoneOffset = [ref.e + 23649, ref.n - 21049];
      const area = tile.areas.find(area => area.id === 126832410);
      assert.ok(area);
      const inSquare = meshRay(ground.buildAreas({ ...tile, areas: [area] }), tile.size);
      const vertex = `#version 300 es
        in vec3 position;
        in vec2 uv;
        out vec2 q;
        void main() { gl_Position = vec4(position, 1.0); q = uv; }`;
      for (const [label, url] of [['before', baselineRoot], ['after', root]]) {
        const paving = await import(new URL('client/ground/paving.js', url));
        const source = readFileSync(new URL('client/ground/materials.js', url), 'utf8');
        const noise = source.match(/const NOISE = `([^\x60]+)`;/)[1];
        const probes = [
          ['pdl-square', paving.PAVING_MOTIF.DIAGONAL_BANDS, 'vec2(0.0)', 'vec2(20.0)'],
          ['pdl-sidewalk', 10, 'vec2(q.y, 1.0 - q.y) * 1.6', 'vec2(10.0, 1.6)'],
        ];
        if (paving.PAVING_MOTIF.SEAFRONT_WAVES) probes.push(['seafront', paving.PAVING_MOTIF.SEAFRONT_WAVES,
          'vec2(0.0)', 'vec2(20.0)']);
        for (const [name, pattern, edges, scale] of probes) {
          const file = join(directory, `${name}-${label}`);
          writeFileSync(file + '.vert.glsl', vertex);
          writeFileSync(file + '.frag.glsl', `#version 300 es
            precision highp float;
            #define GEOGRAPHIC_PAVING
            #define varying in
            in vec2 q;
            out vec4 result;
            ${noise}${paving.FILTER_GLSL}${paving.STONE_GLSL}${paving.CALCADA_GLSL}
            void main() {
              vec3 pigment = calcadaColour(vec3(0.70, 0.68, 0.59), vPavingMetres, ${glslNumber(pattern)});
              result = vec4(pigment, 1.0);
            }`.replace('varying vec2 vPavingMetres, vPavingStones, vPavingEdges;', `
              #define vPavingMetres ((q - 0.5) * ${scale} + vec2(${zoneOffset.map(glslNumber).join(', ')}))
              #define vPavingStones ((q - 0.5) * ${scale} + vec2(${[x, y].map(glslNumber).join(', ')}))
              #define vPavingEdges (${edges})`)
              .replace('flat varying vec2 vPavingStoneOffset;', 'const vec2 vPavingStoneOffset = vec2(0.0);'));
        }
      }
      const literal = s => "'" + s.replaceAll("'", "''") + "'";
      const sources = ['client/sky/tools/AngleSmoke.cs', 'client/sky/tools/AngleDaylight.cs',
        'client/render/AngleOcclusion.cs', 'test/ground/AnglePaving.cs']
        .map(path => literal(fileURLToPath(new URL(path, root))));
      console.log(execFileSync('powershell.exe', ['-NoProfile', '-Command', `$ErrorActionPreference = 'Stop'
        Add-Type -Path @(${sources.join(', ')})
        [SkyAngleSmoke]::RunPaving(${literal(angle)}, ${literal(directory)})`], { encoding: 'utf8' }).trim());
      const results = new Map();
      for (const file of readdirSync(directory).filter(name => name.endsWith('.bin'))) {
        const bytes = readFileSync(join(directory, file));
        assert.equal(bytes.length, size * size * 16);
        let count = 0, dark = 0, pale = 0, total = 0;
        for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
          if (file.startsWith('pdl-square') && !Number.isFinite(inSquare(x - 10 + (i + 0.5) * 20 / size,
            y - 10 + (j + 0.5) * 20 / size))) continue;
          const offset = (j * size + i) * 16;
          const luma = 0.2126 * bytes.readFloatLE(offset) + 0.7152 * bytes.readFloatLE(offset + 4) +
            0.0722 * bytes.readFloatLE(offset + 8);
          count++;
          total += luma;
          if (luma < 0.28) dark++;
          if (luma > 0.48) pale++;
        }
        assert.ok(count > 0 && Number.isFinite(total));
        const result = { samples: count, meanLuma: total / count, darkShare: dark / count, paleShare: pale / count };
        results.set(file.slice(0, -4), result);
        console.log(file, result);
      }
      for (const name of ['pdl-sidewalk', 'pdl-square']) {
        assert.ok(results.get(name + '-after').darkShare > 0.5 && results.get(name + '-before').darkShare < 0.5);
        assert.ok(results.get(name + '-after').paleShare > 0.05, 'limestone inlay remains visible');
      }
      const waves = results.get('seafront-after');
      assert.ok(waves.darkShare > 0.3 && waves.paleShare > 0.3);
    } finally {
      for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
      rmdirSync(directory);
    }
  }
}

await withArchivedRevision(revision, 'portugal-w247-', async baselineRoot => {
  const baseline = await import(new URL('client/ground/build.js', baselineRoot));
  await auditGeometry(baseline);
  await nativePavingAudit(baselineRoot);
});
