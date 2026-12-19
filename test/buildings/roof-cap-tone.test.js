import assert from 'node:assert/strict';
import test from 'node:test';
import { buildBuildings } from '../../client/buildings/build.js';
import { ceramicCapTone, ceramicTileGLSL, ceramicTrimCode, PITCHED_CERAMIC, PITCHED_CERAMIC_END,
  PITCHED_CERAMIC_TRIM, PITCHED_CERAMIC_TRIM_END } from '../../client/buildings/pitched-roof-detail.js';
import { building } from './fixture.js';

const row = building({ id: 44, ring: Float32Array.from([20,20,36,20,36,29,20,29]) });
const tileAt = level => ({ zone: 0, level, size: level ? 2048 : 512, originX: 0, originY: 0, buildings: [row] });
const trimCode = value => value >= PITCHED_CERAMIC_TRIM && value < PITCHED_CERAMIC_TRIM_END;

function withSwitch(value, run) {
  const previous = globalThis.PORTUGAL_ROOF_CAP_TONE;
  globalThis.PORTUGAL_ROOF_CAP_TONE = value;
  try { return run(); } finally {
    if (previous === undefined) delete globalThis.PORTUGAL_ROOF_CAP_TONE;
    else globalThis.PORTUGAL_ROOF_CAP_TONE = previous;
  }
}

test('cap codes shift the host ceramic code into their own range without the north-slope bit', () => {
  assert.equal(PITCHED_CERAMIC_TRIM, PITCHED_CERAMIC_END + 1024);
  for (const offset of [0, 1, 2, 5, 512 + 8 * 9 + 6, 1023]) {
    const code = ceramicTrimCode(PITCHED_CERAMIC + offset);
    assert.ok(trimCode(code));
    assert.equal(code - PITCHED_CERAMIC_TRIM, offset & ~2);
  }
  assert.equal(ceramicTrimCode(0), 0);
  assert.equal(ceramicTrimCode(300), 0);
  assert.equal(ceramicTrimCode(PITCHED_CERAMIC_END), 0);
});

test('only High and Ultra tone the caps, and the switch turns it off', () => {
  assert.equal(ceramicCapTone('high'), true);
  assert.equal(ceramicCapTone('ultra'), true);
  assert.equal(ceramicCapTone('medium'), false);
  assert.equal(ceramicCapTone('low'), false);
  withSwitch(0, () => assert.equal(ceramicCapTone('high'), false));
});

test('ridge, hip and eave caps carry the clay code while their geometry is unchanged', () => {
  for (const [level, detail] of [[0, 2], [1, 0]]) {
    const key = level ? 'bld.roof.tile.far' : 'bld.roof.tile';
    const ranges = [];
    const opts = { detail, residentRoofscape: true, quality: 'high',
      onPitchedRoofDetail(_, plan, range) { ranges.push(range); } };
    const toned = buildBuildings(tileAt(level), opts);
    const plain = withSwitch(0, () => buildBuildings(tileAt(level), { ...opts, onPitchedRoofDetail() {} }));
    const mesh = toned.find(m => m.key === key), before = plain.find(m => m.key === key);
    assert.ok(ranges.length);
    const finish = mesh.attrs.aRoofFinish.array;
    for (const { first, end } of ranges) {
      for (let i = first; i < end; i++) assert.ok(trimCode(finish[mesh.indices[i]]));
    }
    assert.ok(!before.attrs.aRoofFinish.array.some(trimCode));
    // Only the finish word differs: positions, normals, colours and indices are identical.
    for (const field of ['positions', 'normals', 'indices', 'colors']) assert.deepEqual(mesh[field], before[field]);
    assert.ok(finish.some(value => value >= PITCHED_CERAMIC && value < PITCHED_CERAMIC_END));
  }
  const medium = buildBuildings(tileAt(0), { detail: 2, residentRoofscape: true, quality: 'medium' });
  assert.ok(!medium.find(m => m.key === 'bld.roof.tile').attrs?.aRoofFinish?.array.some(trimCode));
});

test('the rich tile shader draws a derivative-filtered tile field and grades caps without a pattern', () => {
  assert.match(ceramicTileGLSL, /BldCanal bldCanalTiles\(vec2 metres, vec2 footprint, int code\)/);
  assert.match(ceramicTileGLSL, /o\.fine = 1\.0 - smoothstep\(\.14, \.36, max\(px\.x, px\.y\)\)/);
  assert.match(ceramicTileGLSL, /bool bldCeramicTrim\(float code\)/);
  assert.match(ceramicTileGLSL, /float coarse = trim \? 0\.0 : 1\.0-fine;/);
  // Newer clay outside the historic cores takes a weathered grade too.
  assert.match(ceramicTileGLSL, /base = mix\(vec3\(luminance\),base,\.62\) \* \.74;/);
});
