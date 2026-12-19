import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openGeoTiff } from '../../pipeline/dem/geotiff.js';
import { writeFixture } from './tiff-fixture.js';

function setup(t, config) {
  const dir = mkdtempSync(join(tmpdir(), 'pt-dem-tiff-'));
  let image;
  t.after(() => {
    image?.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const file = join(dir, 'synthetic.tif');
  writeFixture(file, config);
  image = openGeoTiff(file);
  return image;
}

const specs = [
  { bits: 8, format: 1, predictor: 1, compression: 1 },
  { bits: 8, format: 2, predictor: 2, compression: 8 },
  { bits: 16, format: 1, predictor: 2, compression: 5, tiled: true, le: false },
  { bits: 16, format: 2, predictor: 1, compression: 32946, le: false },
  { bits: 32, format: 1, predictor: 2, compression: 1, tiled: true, big: true },
  { bits: 32, format: 2, predictor: 2, compression: 5, tiled: true, big: true, le: false },
  { bits: 32, format: 3, predictor: 1, compression: 5 },
  { bits: 32, format: 3, predictor: 3, compression: 8, tiled: true },
  { bits: 32, format: 3, predictor: 3, compression: 1, big: true, le: false },
];

for (const spec of specs) {
  const { bits, format, predictor, compression } = spec;
  test('TIFF samples: ' + JSON.stringify(spec), t => {
    const value = (x, y) => {
      if (format === 3) return Math.fround((x - y) * 17.3125 + 0.000125 * y);
      const wrap = 2 ** bits;
      const raw = ((x * 834169 + y * 19073457) % wrap);
      if (format === 2 && raw >= wrap / 2) return raw - wrap;
      return raw;
    };
    const width = 19;
    const height = 17;
    const image = setup(t, { ...spec, width, height, value });
    assert.equal(image.predictor, predictor);
    assert.equal(image.compression, compression);
    assert.equal(image.big, spec.big ?? false);
    for (let by = 0; by < image.blocksY; by++) {
      for (let bx = 0; bx < image.blocksX; bx++) {
        const block = image.readBlock(bx, by);
        for (let i = 0; i < block.length; i++) {
          const x = bx * image.blockWidth + i % image.blockWidth;
          const y = by * image.blockHeight + Math.floor(i / image.blockWidth);
          assert.equal(block[i], x < width && y < height ? value(x, y) : 0);
        }
      }
    }
  });
}

test('Floating-point predictor crosses planes and restarts each row', t => {
  // Manually packed rows for [1.0, -2.0] and [4.5, 0.25] as MSB-first planes.
  const packedBlocks = [Buffer.from([
    0x3f, 0x81, 0xc0, 0x80, 0, 0, 0, 0,
    0x40, 0xfe, 0x52, 0xf0, 0x80, 0, 0, 0,
  ])];
  const image = setup(t, { width: 2, height: 2, predictor: 3, value: () => 0, packedBlocks });
  assert.deepEqual([...image.readBlock(0, 0)], [1, -2, 4.5, 0.25]);
});

test('LZW decodes a dictionary self-reference and a second clear', t => {
  // 9-bit MSB-first codes: clear, 65, 258, clear, 66, end.
  const packedBlocks = [Buffer.from('80106050021404', 'hex')];
  const image = setup(t, {
    width: 4, height: 1, bits: 8, format: 1, compression: 5, value: () => 0, packedBlocks,
  });
  assert.deepEqual([...image.readBlock(0, 0)], [65, 65, 65, 66]);
});

for (const rasterType of [1, 2]) {
  test('GeoTIFF georeferencing round trip for raster type ' + rasterType, t => {
    const image = setup(t, {
      rasterType, tie: [2, 3, 0, -8, 40, 0], scale: [0.25, 0.5, 0], value: () => 0,
    });
    const { geo, keys } = image;
    const shift = rasterType === 1 ? 0.5 : 0;
    assert.equal(keys.get(2048), 4326);
    assert.equal(keys.get(1025), rasterType);
    assert.deepEqual(geo.pixelToModel(2, 3), [-8 + shift * 0.25, 40 - shift * 0.5]);
    assert.deepEqual(geo.modelToPixel(...geo.pixelToModel(3.125, 4.75)), [3.125, 4.75]);
  });
}


test('Binary16 IEEE samples decode to Float32 values', t => {
  const packedBlocks = [Buffer.from('003c0080007c010001fe', 'hex')];
  const image = setup(t, {
    width: 5, height: 1, predictor: 1, bits: 16, format: 3, value: () => 0, packedBlocks,
  });
  assert.deepEqual([...image.readBlock(0, 0)], [1, -0, Infinity, 2 ** -24, NaN]);
});
