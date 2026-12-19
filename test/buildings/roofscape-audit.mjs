import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { ROOF_SURFACE } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { ARCH, STYLE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';
import { sizes } from './fixture.js';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);
const baseline = process.argv[2] ?? '74e1542';
const root = new URL('../../', import.meta.url);
const path = new URL('client/buildings/build.js?roofscape-baseline', root).href;
const hook = registerHooks({ load(url, context, next) {
  if (url !== path) return next(url, context);
  const source = execFileSync('git', ['show', `${baseline}:client/buildings/build.js`], { cwd: root, encoding: 'utf8' });
  return { format: 'module', source, shortCircuit: true };
} });
let before;
try { before = (await import(path)).buildBuildings; }
finally { hook.deregister(); }

function readTile(zone, x, y) {
  const url = new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root);
  return existsSync(url) ? decodeTile(gunzipSync(readFileSync(url))) : null;
}

function trace(build, tile, opts) {
  const records = new Map(), arcades = new Map();
  const meshes = build(tile, { ...opts,
    onGeometry(building, key, start, end) {
      if (!records.has(building.ring)) records.set(building.ring, { building, ranges: new Map() });
      records.get(building.ring).ranges.set(key, [start, end]);
    },
    onArcades(building, plan) { arcades.set(building.id, plan); } });
  return { meshes, records, arcades };
}

function localPrefix(mesh, range, size) {
  const indices = mesh.indices.subarray(range[0], range[0] + size);
  let first = Infinity, last = -Infinity;
  for (const index of indices) {
    first = Math.min(first, index);
    last = Math.max(last, index);
  }
  const elements = (array, stride) => array?.subarray(first * stride, (last + 1) * stride);
  const attrs = Object.fromEntries(Object.entries(mesh.attrs ?? {}).filter(([key]) => key !== 'aRoofFinish')
    .map(([key, { array, itemSize }]) => [key, elements(array, itemSize)]));
  return { indices: indices.map(index => index - first), attrs, positions: elements(mesh.positions, 3),
    normals: elements(mesh.normals, 3), colors: elements(mesh.colors, 3), uvs: elements(mesh.uvs, 2) };
}

function checkTile(tile, opts) {
  const a = trace(before, tile, opts), b = trace(buildBuildings, tile, opts);
  assert.deepEqual(b.arcades, a.arcades);
  assert.deepEqual(b.meshes.map(m => m.key), a.meshes.map(m => m.key));
  const aMeshes = new Map(a.meshes.map(m => [m.key, m]));
  const bMeshes = new Map(b.meshes.map(m => [m.key, m]));
  let additions = 0, pitchedPombaline = 0, addedTriangles = 0;
  for (const [ring, { building, ranges }] of a.records) {
    const newRanges = b.records.get(ring).ranges;
    assert.deepEqual([...newRanges.keys()], [...ranges.keys()]);
    for (const [key, oldRange] of ranges) {
      const newRange = newRanges.get(key);
      const size = oldRange[1] - oldRange[0];
      assert.deepEqual(localPrefix(aMeshes.get(key), oldRange, size), localPrefix(bMeshes.get(key), newRange, size));
      const added = newRange[1] - newRange[0] - size;
      const pombaline = building.archetype === ARCH.POMBALINE_BLOCK && building.style === STYLE.LISBOA_BAIXA_CHIADO;
      if (key === 'bld.roof.tile' && pombaline) pitchedPombaline++;
      if (!added) continue;
      assert.ok(added > 0 && key === 'bld.roof.tile' && pombaline);
      const { indices, attrs } = bMeshes.get(key);
      for (let i = newRange[0] + size; i < newRange[1]; i++) {
        assert.equal(attrs.aRoofDetail.array[indices[i]], ROOF_SURFACE.stack);
        assert.equal(attrs.aRoofFinish.array[indices[i]], 0);
      }
      additions++;
      addedTriangles += added / 3;
    }
  }
  return { pitchedPombaline, additions, addedTriangles, before: sizes(a.meshes), after: sizes(b.meshes) };
}

const sites = [['Baixa', -171, -207], ['Alfama', -170, -207], ['Camões', -172, -207], ['Comércio', -171, -208]];
const windows = sites.flatMap(([site, x, y]) => {
  const tile = readTile(0, x, y);
  if (!tile) return [];
  const neighbours = [-1, 0, 1].flatMap(dx => [-1, 0, 1].flatMap(dy => {
    if (!(dx || dy)) return [];
    return readTile(0, x + dx, y + dy) ?? [];
  }));
  return [{ site, tile, opts: { detail: 1, quality: 'high', infillPlan: [], neighbours } }];
});
assert.ok(windows.length > 0, 'No v10 roofscape tiles');
for (const { site, tile, opts } of windows) {
  const audit = checkTile(tile, opts);
  const variants = [before, buildBuildings].map(build => ({ freshTile: () => tile, run: t => build(t, opts) }));
  for (let i = 0; i < 22; i++) for (const variant of variants) variant.run(tile);
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 20 });
  const times = samples.map(({ cpu, wall }) => ({ wallP50: percentile(wall, .5), wallP95: percentile(wall, .95),
    cpuMean: total(cpu) / cpu.length, cpuP95: percentile(cpu, .95) }));
  console.log(JSON.stringify({ site, tile: [tile.x, tile.y], ...audit, times,
    wallRatio: times[1].wallP50 / times[0].wallP50, cpuRatio: times[1].cpuMean / times[0].cpuMean }));
}
