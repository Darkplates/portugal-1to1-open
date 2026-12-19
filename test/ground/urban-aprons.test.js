import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, AREA, LC, ROAD } from '../../shared/enums.js';
import { MeshBatch } from '../../client/ground/buffers.js';
import { APRON_STYLE, residentialAprons } from '../../client/ground/urban-aprons.js';

const square = (west, south, east, north) => [west, south, east, south, east, north, west, north];
const flat = () => 10;

function fixture() {
  return {
    level: 0, zone: 0, originX: 0, originY: 0, size: 64,
    landcover: { n: 16, cls: new Uint8Array(16 ** 2).fill(LC.RESIDENTIAL) },
    buildings: [{ archetype: ARCH.MODERN_APARTMENT, ring: square(12, 12, 49, 49),
      holes: [square(22, 22, 39, 39)] }],
    areas: [],
    roads: [],
  };
}

function build(tile, quality) {
  const batch = new MeshBatch(tile);
  residentialAprons(batch, flat, tile.size, quality);
  return batch.finish()[0];
}

function vertices(mesh, ...styles) {
  const selected = [];
  for (let i = 0; i < mesh.positions.length; i += 3) {
    if (styles.includes(mesh.attrs.aGroundStyle.array[i / 3]))
      selected.push([mesh.positions[i], mesh.positions[i + 1], -mesh.positions[i + 2]]);
  }
  return selected;
}

test('raised street paving and courtyard paving use the same height and only the top quality tiers', () => {
  const tile = fixture();
  for (const quality of [undefined, 'low', 'medium']) assert.equal(build(tile, quality), undefined);
  const high = build(tile, 'high'), ultra = build(tile, 'ultra');
  assert.ok(ultra.indices.length > high.indices.length);
  const tops = vertices(high, APRON_STYLE.slab, APRON_STYLE.worn);
  const faces = vertices(high, APRON_STYLE.face);
  assert.ok(tops.some(([x]) => Math.abs(x - 9.55) < 0.00001), 'outer path follows the western facade');
  assert.ok(tops.some(([x, , y]) => Math.abs(x - 24.45) < 0.00001 && y >= 22 && y <= 39),
    'courtyard path faces inward');
  assert.ok(tops.every(([, height]) => Math.abs(height - 10.14) < 0.00001));
  assert.ok(faces.some(([, height]) => height === 10));
  assert.ok(faces.some(([, height]) => Math.abs(height - 10.14) < 0.00001));
  assert.ok(vertices(high, APRON_STYLE.worn).length);
});

test('aprons stay within tile boundaries and yield to mapped surfaces and non-residential footprints', () => {
  const tile = fixture();
  tile.buildings = [{ ring: square(-5, 12, 30, 30), archetype: ARCH.DETACHED_HOUSE },
    { ring: square(42, 40, 60, 59), archetype: ARCH.INDUSTRIAL_SHED }];
  tile.areas = [{ cls: AREA.PLAZA, rings: [square(14, 30, 33, 38)] }];
  tile.roads = [{ cls: ROAD.RESIDENTIAL, width: 5, flags: 0, pts: [0, 9.3, 35, 9.3] }];
  const high = build(tile, 'high');
  const tops = vertices(high, APRON_STYLE.slab, APRON_STYLE.worn);
  assert.ok(tops.length);
  assert.ok(tops.some(([x]) => x === 0), 'cross-tile strip reaches the clip boundary');
  assert.ok(tops.every(([x, , y]) => x >= 0 && x < 42 && y >= 12 && (y <= 30 || x < 14)));
});
