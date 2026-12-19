import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildAreas, buildTerrain, prepareWaterfront } from '../../client/ground/build.js';
import { MeshBatch } from '../../client/ground/buffers.js';
import { decodeTile } from '../../shared/tilecodec.js';

const baixa = new URL('../../data/tiles-v8/0/0/-171/-207.bin.gz', import.meta.url);

test('area vertex reservation preserves indices when a mesh grows past 65,536 vertices', () => {
  const batch = new MeshBatch({ originX: 0, originY: 0 });
  const writer = batch.get('gnd.calcada');
  writer.reserveAreaCells(65_536);
  for (let i = 0; i < 65_536; i++) writer.areaVertex(i, 0, 0, 0, 127, 0);
  writer.triangle(0, 1, 65_535);
  writer.areaVertex(65_536, 0, 0, 0, 127, 0);
  writer.triangle(65_534, 65_535, 65_536);
  const [mesh] = batch.finish();
  assert.ok(mesh.indices instanceof Uint32Array);
  assert.deepEqual([...mesh.indices], [0, 1, 65_535, 65_534, 65_535, 65_536]);
});

test('Baixa reuses diagonal vertices and rejects distant shoreline supports before clipping', {
  skip: !existsSync(baixa) && 'The v8 Baixa tile is unavailable',
}, async t => {
  const tile = decodeTile(gunzipSync(readFileSync(baixa)));
  assert.equal(await prepareWaterfront(tile), true);
  const areaWork = {};
  const opts = { level: 0, detail: 1, quality: 'high', time: 15, areaWork };
  buildTerrain(tile, opts);
  const meshes = buildAreas(tile, opts);
  const triangles = list => list.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
  assert.equal(triangles(meshes.filter(mesh => mesh.key !== 'gnd.bank')), 25_999);
  assert.equal(triangles(meshes.filter(mesh => mesh.key === 'gnd.bank')), 134);
  assert.ok(areaWork.cutFaceClips <= 1_200, `Shoreline clips: ${areaWork.cutFaceClips}`);
  assert.ok(areaWork.cutFaceRejections >= 3_400, `Shoreline rejects: ${areaWork.cutFaceRejections}`);
  assert.ok(areaWork.diagonalReuses >= 9_500, `Reused diagonal vertices: ${areaWork.diagonalReuses}`);
  assert.ok(areaWork.gridSampleHits >= 800, `Reused grid samples: ${areaWork.gridSampleHits}`);
  assert.ok(areaWork.fusedColumnClips >= 1_200, `Fused column clips: ${areaWork.fusedColumnClips}`);
  t.diagnostic(JSON.stringify(areaWork));
});
