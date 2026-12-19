import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// Literal LZW codes still exercise the decoder's dictionary growth and TIFF early-change widths.
function literalLzw(bytes) {
  const packed = [];
  let bits = 0;
  let pending = 0;
  let width = 9;
  let next = 258;
  let havePrevious = false;
  function code(value) {
    pending = (pending << width) | value;
    bits += width;
    while (bits >= 8) {
      bits -= 8;
      packed.push((pending >>> bits) & 255);
    }
  }
  code(256);
  for (const byte of bytes) {
    code(byte);
    if (havePrevious && next < 4096) {
      next++;
      if (width < 12 && next === (1 << width) - 1) width++;
    }
    havePrevious = true;
  }
  code(257);
  if (bits) packed.push((pending << (8 - bits)) & 255);
  return Buffer.from(packed);
}

function sampleBytes(values, width, height, { bits, format, predictor, le }) {
  const bytesPerSample = bits / 8;
  const bytes = Buffer.alloc(values.length * bytesPerSample);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const integer = format === 2 ? 'Int' : 'Uint';
  const setter = format === 3 ? 'setFloat32' : 'set' + integer + bits;
  for (let i = 0; i < values.length; i++) {
    view[setter](i * bytesPerSample, values[i], le);
  }
  const stride = width * bytesPerSample;
  if (predictor === 2) {
    const get = 'getUint' + bits;
    const set = 'setUint' + bits;
    for (let y = 0; y < height; y++) {
      const first = y * stride;
      for (let i = first + stride - bytesPerSample; i > first; i -= bytesPerSample) {
        view[set](i, view[get](i, le) - view[get](i - bytesPerSample, le), le);
      }
    }
  }
  if (predictor !== 3) return bytes;
  const shuffled = Buffer.alloc(bytes.length);
  for (let y = 0; y < height; y++) {
    const base = y * stride;
    for (let i = 0; i < stride; i++) {
      const plane = Math.floor(i / width);
      const input = base + (i % width) * 4 + (le ? 3 - plane : plane);
      const previousPlane = Math.floor((i - 1) / width);
      const previous = base + ((i - 1) % width) * 4 + (le ? 3 - previousPlane : previousPlane);
      shuffled[base + i] = bytes[input] - (i === 0 ? 0 : bytes[previous]);
    }
  }
  return shuffled;
}

export function writeFixture(path, {
  width = 5, height = 3, tiled = false, big = false, le = true,
  bits = 32, format = 3, predictor = 1, compression = 1, rasterType = 2,
  scale = [1 / 3600, 1 / 3600, 0], tie = [0, 0, 0, -9, 39, 0], value,
  packedBlocks,
} = {}) {
  const blockWidth = tiled ? 16 : width;
  const blockHeight = tiled ? 16 : 2;
  const blocks = [];
  for (let y = 0; y < height; y += blockHeight) {
    for (let x = 0; x < width; x += blockWidth) {
      const packed = packedBlocks?.[blocks.length];
      if (packed) {
        blocks.push(packed);
        continue;
      }
      const rows = tiled ? blockHeight : Math.min(height - y, blockHeight);
      const values = [];
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < blockWidth; i++) {
          values.push(x + i < width && y + j < height ? value(x + i, y + j) : 0);
        }
      }
      const bytes = sampleBytes(values, blockWidth, rows, { bits, format, predictor, le });
      let encoded = bytes;
      if (compression === 8 || compression === 32946) encoded = deflateSync(bytes);
      if (compression === 5) encoded = literalLzw(bytes);
      blocks.push(encoded);
    }
  }

  const long = big ? 16 : 4;
  const tags = [
    [256, 4, [width]], [257, 4, [height]], [258, 3, [bits]], [259, 3, [compression]],
    [262, 3, [1]], [277, 3, [1]], [317, 3, [predictor]], [339, 3, [format]],
    [33550, 12, scale], [33922, 12, tie],
    [34735, 3, [1, 1, 0, 3, 1024, 0, 1, 2, 1025, 0, 1, rasterType, 2048, 0, 1, 4326]],
  ];
  const offsets = blocks.map(() => 0);
  const counts = blocks.map(block => block.length);
  if (tiled) {
    tags.push([322, 4, [blockWidth]], [323, 4, [blockHeight]], [324, long, offsets], [325, long, counts]);
  } else {
    tags.push([273, long, offsets], [278, 4, [blockHeight]], [279, long, counts]);
  }
  tags.sort((a, b) => a[0] - b[0]);
  const word = big ? 8 : 4;
  const countSize = big ? 8 : 2;
  const entrySize = big ? 20 : 12;
  const header = big ? 16 : 8;
  const sizes = { 3: 2, 4: 4, 12: 8, 16: 8 };
  let position = header + countSize + entrySize * tags.length + word;
  const entries = tags.map(([tag, type, values], i) => {
    const entry = header + countSize + i * entrySize;
    const size = sizes[type] * values.length;
    const external = size > word;
    const data = external ? position : entry + 4 + word;
    if (external) position += size;
    return { tag, type, values, entry, external, data };
  });
  for (let i = 0; i < blocks.length; i++) {
    offsets[i] = position;
    position += counts[i];
  }

  const file = Buffer.alloc(position);
  const io = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const putWord = (i, n) => big ? io.setBigUint64(i, BigInt(n), le) : io.setUint32(i, n, le);
  file.write(le ? 'II' : 'MM', 0);
  io.setUint16(2, big ? 43 : 42, le);
  if (big) {
    io.setUint16(4, 8, le);
    putWord(8, header);
    putWord(header, tags.length);
  } else {
    putWord(4, header);
    io.setUint16(header, tags.length, le);
  }
  for (const { tag, type, values, entry, external, data } of entries) {
    io.setUint16(entry, tag, le);
    io.setUint16(entry + 2, type, le);
    putWord(entry + 4, values.length);
    if (external) putWord(entry + 4 + word, data);
    for (let i = 0; i < values.length; i++) {
      const at = data + sizes[type] * i;
      const val = values[i];
      if (type === 3) io.setUint16(at, val, le);
      if (type === 4) io.setUint32(at, val, le);
      if (type === 12) io.setFloat64(at, val, le);
      if (type === 16) io.setBigUint64(at, BigInt(val), le);
    }
  }
  blocks.forEach((block, i) => block.copy(file, offsets[i]));
  writeFileSync(path, file);
}
