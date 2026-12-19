import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, ROAD, SURF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildAreas } from '../../client/ground/areas.js';
import { rasterRings } from '../../client/ground/urban-cover.js';
import { encodeGrassSpans, fillRings, GRASS_KIND, grassKindRaster } from '../../client/ground/grass-field.js';
import {
  buildGrassChunk, createFieldIndex, grassCodeAt, grassPatchArrays, grassShare, grassSpanIndex, grassTier, GRASS_TIERS,
} from '../../client/ground/grass-blades.js';
import { grassDetailEnabled } from '../../client/ground/grass-tone.js';
import { grassFieldReply } from '../../client/ground/grass-worker.js';

const rect = (x0, y0, x1, y1) => Float32Array.of(x0, y0, x1, y0, x1, y1, x0, y1);

function parkTile() {
  const tile = emptyTile(0, 0, -174, -203);
  tile.terrain = { n: 129, heights: new Float32Array(129 * 129).fill(80) };
  tile.landcover = { n: 128, cls: new Uint8Array(128 * 128).fill(LC.PARK) };
  tile.areas = [
    { id: 1, cls: AREA.PARK, rings: [rect(100, 100, 300, 300)], z: 80, name: '' },
    { id: 2, cls: AREA.GRASS, rings: [rect(350, 100, 360, 300)], z: 80, name: '' },
  ];
  tile.roads = [{ id: 3, cls: ROAD.FOOTWAY, pts: Float32Array.of(200, 90, 200, 310), z: new Float32Array(2).fill(80),
    width: 3, lanes: 0, surface: SURF.GRAVEL, flags: 0, layer: 0, name: '' }];
  tile.buildings = [{ id: 4, ring: rect(120, 120, 140, 140), holes: [], flags: 0 }];
  return tile;
}

test('the grass raster follows the painted lawn and clears paths and buildings', () => {
  const field = grassKindRaster(parkTile());
  assert.equal(field.side, 1024);
  const at = (x, y) => field.raster[Math.floor(y / 0.5) * field.side + Math.floor(x / 0.5)];
  assert.equal(at(150, 250), GRASS_KIND.LAWN);
  assert.equal(at(355, 200), GRASS_KIND.ROUGH);
  assert.equal(at(200.2, 200), GRASS_KIND.NONE, 'footway');
  assert.equal(at(130, 130), GRASS_KIND.NONE, 'building');
  assert.equal(at(50, 50), GRASS_KIND.NONE, 'outside the park');
});

test('spans round-trip through the main-thread index', () => {
  const field = grassKindRaster(parkTile());
  const cell = (x, y) => Math.floor(y / 0.5) * field.side + Math.floor(x / 0.5);
  const index = grassSpanIndex(encodeGrassSpans(field.raster, field.side));
  assert.equal(grassCodeAt(index, 150, 250), GRASS_KIND.LAWN);
  assert.equal(grassCodeAt(index, 200.2, 250), 0);
  assert.equal(grassCodeAt(index, 355, 200), GRASS_KIND.ROUGH);
  for (let i = 0; i < 2000; i++) {
    const x = (i * 37.3) % 512, y = (i * 91.7) % 512;
    assert.equal(grassCodeAt(index, x, y), field.raster[cell(x, y)]);
  }
});

test('the scanline fill matches the shared ring rasteriser', () => {
  const side = 256, step = 2;
  const rings = [
    Float64Array.of(10, 10, 300, 40, 480, 300, 200, 470, 30, 260),
    Float64Array.of(120, 120, 220, 120, 220, 220, 120, 220),
  ];
  const ours = new Uint8Array(side * side), shared = new Uint8Array(side * side);
  fillRings(rings, ours, side, step, 3);
  rasterRings(rings, shared, side, step, 3);
  assert.deepEqual(ours, shared);
  assert.ok(ours.some(v => v === 3) && ours.some(v => v === 0));
});

test('blades are High and Ultra only, honour the switch and leave tile builds alone', () => {
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    assert.equal(buildAreas(parkTile(), { level: 0, quality }).some(mesh => /grass(Field|Blades)/.test(mesh.key)), false);
  }
  assert.equal(grassTier('low'), undefined);
  assert.equal(grassTier('medium'), undefined);
  assert.equal(grassTier('high'), GRASS_TIERS.high);
  globalThis.PORTUGAL_GRASS_BLADES = 0;
  try {
    assert.equal(grassTier('ultra'), undefined);
    assert.equal(grassDetailEnabled('ultra'), false);
  } finally {
    delete globalThis.PORTUGAL_GRASS_BLADES;
  }
  assert.equal(grassDetailEnabled('high'), true);
  assert.equal(grassDetailEnabled('medium'), false);
});

test('the field index asks a worker for the tiles around the eye and swaps fields in', async () => {
  const posted = [];
  const listeners = [];
  const worker = { postMessage: message => posted.push(message), addEventListener: (_, f) => listeners.push(f) };
  let clock = 0;
  const fields = createFieldIndex({ spawn: () => worker, reach: 50, now: () => clock });
  fields.update(512 * 3 + 256, 512 * 5 + 256, 0);
  assert.deepEqual(posted.map(({ x, y }) => [x, y]), [[3, 5]]);
  assert.equal(fields.sampleKind(512 * 3 + 150, 512 * 5 + 250), 0);
  const before = fields.revision();
  const reply = await grassFieldReply({ id: posted[0].id, zone: 0, x: 3, y: 5 }, async () => parkTile());
  listeners[0]({ data: reply });
  assert.ok(fields.revision() > before);
  assert.equal(fields.sampleKind(512 * 3 + 150, 512 * 5 + 250), GRASS_KIND.LAWN);
  assert.ok(fields.source(512 * 3 + 1, 512 * 5 + 1));
  // Moving far away drops the field; a missing tile replies without spans.
  fields.update(512 * 9 + 256, 512 * 5 + 256, 0);
  assert.equal(fields.source(512 * 3 + 1, 512 * 5 + 1), null);
  assert.deepEqual(await grassFieldReply({ id: 7, zone: 0, x: 0, y: 0 }, async () => null), { id: 7, spans: null });
  // A failed fetch is retried after a pause.
  const failed = await grassFieldReply({ id: posted.at(-1).id, zone: 0, x: 9, y: 5 }, async () => { throw new Error('offline'); });
  assert.equal(failed.error, 'offline');
  listeners[0]({ data: failed });
  const asked = posted.length;
  fields.update(512 * 9 + 256, 512 * 5 + 256, 0);
  assert.equal(posted.length, asked);
  clock += 5000;
  fields.update(512 * 9 + 256, 512 * 5 + 256, 0);
  assert.equal(posted.length, asked + 1);
});

test('patches are evenly spread prefixes and distance thinning is monotonic', () => {
  const patch = grassPatchArrays(48);
  assert.equal(patch.index.length, 48 * patch.indicesPerBlade);
  // The first quarter of the blades covers all four quadrants of the patch.
  const quadrants = new Set();
  for (let i = 0; i < 12; i++) {
    const v = i * 7 * 4;
    quadrants.add(`${patch.blade[v] >= 0.5}:${patch.blade[v + 1] >= 0.5}`);
  }
  assert.equal(quadrants.size, 4);
  let previous = 1;
  for (let d = 1; d < 80; d += 3) {
    const share = grassShare(d, GRASS_TIERS.high);
    assert.ok(share <= previous && share >= GRASS_TIERS.high.floor);
    previous = share;
  }
});

test('a chunk packs four sub-cell codes per square metre and the ground slope', () => {
  const data = buildGrassChunk(0, 0, (e, n) => (e < 8 && n > 4 ? 7 : 0), (e, n) => 10 + 0.1 * e - 0.05 * n, 16);
  // Columns 0..7 by rows 4..15 hold grass.
  assert.equal(data.patches.length / 4, 8 * 12);
  const [x, y, z, packed] = data.patches;
  assert.equal(x, 0);
  assert.equal(z, -5);
  assert.ok(Math.abs(y - (10 - 0.25)) < 1e-5);
  assert.equal(packed, 7 | 7 << 4 | 7 << 8 | 7 << 12);
  assert.ok(Math.abs(data.slopes[0] - 0.1) < 1e-5);
  assert.ok(Math.abs(data.slopes[1] - 0.05) < 1e-5);
  assert.equal(buildGrassChunk(0, 0, () => 0, () => 0), undefined);
  // Grass over ground that has not streamed in yet is reported, so the chunk is built again later.
  const waiting = buildGrassChunk(0, 0, () => 1, () => undefined, 4);
  assert.equal(waiting.patches.length, 0);
  assert.equal(waiting.missing, 16);
});

test('blades are shaded almost like the ground under them, so a low sun cannot leave them cold on lit turf', async () => {
  const { GRASS_SKYWARD, GRASS_VERTEX } = await import('../../client/ground/grass-blades.js');
  assert.ok(GRASS_SKYWARD >= 0.85 && GRASS_SKYWARD < 1, `skyward share ${GRASS_SKYWARD}`);
  assert.ok(GRASS_VERTEX.includes(`gbNormal = normalize(mix(face, vec3(0.0, 1.0, 0.0), ${GRASS_SKYWARD.toFixed(2)}));`));
});
