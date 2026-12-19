import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { endianness } from 'node:os';
import { inflateSync } from 'node:zlib';

const HOST_LE = endianness() === 'LE';
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4, 0, 0, 8, 8, 8];
const SAMPLE_ARRAYS = [
  null, [Uint8Array, Uint16Array, Uint32Array], [Int8Array, Int16Array, Int32Array],
  [null, Uint16Array, Float32Array],
];

function safeInteger(value) {
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new RangeError('TIFF value exceeds safe integer range');
  return number;
}

function readAt(file, offset, length) {
  if (offset < 0 || length < 0 || length > file.size - offset) {
    throw new RangeError('TIFF offset or byte count is outside the file');
  }
  const bytes = Buffer.allocUnsafe(length);
  let done = 0;
  while (done < length) {
    const count = readSync(file.fd, bytes, done, length - done, offset + done);
    if (!count) throw new Error('Unexpected TIFF end of file');
    done += count;
  }
  return bytes;
}

function viewOf(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function readValue(view, type, i, le) {
  switch (type) {
    case 1:
    case 7: return view.getUint8(i);
    case 3: return view.getUint16(i, le);
    case 4:
    case 13: return view.getUint32(i, le);
    case 5: return view.getUint32(i, le) / view.getUint32(i + 4, le);
    case 6: return view.getInt8(i);
    case 8: return view.getInt16(i, le);
    case 9: return view.getInt32(i, le);
    case 10: return view.getInt32(i, le) / view.getInt32(i + 4, le);
    case 11: return view.getFloat32(i, le);
    case 12: return view.getFloat64(i, le);
    case 16:
    case 18: return safeInteger(view.getBigUint64(i, le));
    case 17: return safeInteger(view.getBigInt64(i, le));
  }
}

function readTags(file) {
  const header = readAt(file, 0, 8);
  const order = header.toString('ascii', 0, 2);
  if (order !== 'II' && order !== 'MM') throw new Error('Invalid TIFF byte order');
  const le = order === 'II';
  const headerView = viewOf(header);
  const version = headerView.getUint16(2, le);
  const big = version === 43;
  if (!big && version !== 42) throw new Error('Invalid TIFF version');
  if (big && (headerView.getUint16(4, le) !== 8 || headerView.getUint16(6, le))) {
    throw new Error('Invalid BigTIFF offset size or reserved bits');
  }
  const word = big ? 8 : 4;
  const countSize = big ? 8 : 2;
  const entrySize = 4 + 2 * word;
  const wordAt = (view, offset) => big
    ? safeInteger(view.getBigUint64(offset, le))
    : view.getUint32(offset, le);
  const ifd = big ? wordAt(viewOf(readAt(file, 8, 8)), 0) : wordAt(headerView, 4);
  if (ifd < (big ? 16 : 8)) throw new Error('Missing TIFF image directory');
  const countView = viewOf(readAt(file, ifd, countSize));
  const count = big ? wordAt(countView, 0) : countView.getUint16(0, le);
  const directory = readAt(file, ifd + countSize, safeInteger(count * entrySize + word));
  const view = viewOf(directory);
  const tags = new Map();
  for (let i = 0; i < count; i++) {
    const entry = i * entrySize;
    const tag = view.getUint16(entry, le);
    const type = view.getUint16(entry + 2, le);
    const size = TYPE_SIZE[type];
    if (!size) continue;
    const values = wordAt(view, entry + 4);
    const length = safeInteger(values * size);
    const slot = entry + 4 + word;
    const data = length <= word
      ? directory.subarray(slot, slot + length)
      : readAt(file, wordAt(view, slot), length);
    if (type === 2) {
      tags.set(tag, data.toString('ascii').replace(/\0+$/, ''));
    } else {
      const field = viewOf(data);
      tags.set(tag, Array.from({ length: values }, (_, j) => readValue(field, type, j * size, le)));
    }
  }
  return { tags, littleEndian: le, big };
}

function readGeoKeys(tags) {
  const directory = tags.get(34735);
  const keys = new Map();
  if (!directory) return keys;
  if (directory.length < 4 || directory[0] !== 1 || directory.length < 4 + 4 * directory[3]) {
    throw new Error('Invalid GeoKey directory');
  }
  for (let i = 0; i < directory[3]; i++) {
    const j = 4 + i * 4;
    const [key, location, count, offset] = directory.slice(j, j + 4);
    if (location === 0 && count === 1) {
      keys.set(key, offset);
    } else {
      const values = tags.get(location)?.slice(offset, offset + count);
      if (typeof values === 'string') keys.set(key, values.replace(/\|$/, ''));
      else if (values) keys.set(key, count === 1 ? values[0] : values);
    }
  }
  return keys;
}

function geoReference(tags, keys, width, height) {
  const scale = tags.get(33550);
  const tie = tags.get(33922);
  if (!scale && !tie) return null;
  if (!scale || !tie || scale.length < 2 || tie.length < 6 ||
      ![...scale.slice(0, 2), ...tie.slice(0, 6)].every(Number.isFinite) ||
      scale[0] <= 0 || scale[1] <= 0) {
    throw new Error('Invalid GeoTIFF pixel scale or tiepoint');
  }
  const rasterType = keys.get(1025) ?? 1;
  if (rasterType !== 1 && rasterType !== 2) throw new Error('Unsupported GeoTIFF raster type');
  const [dx, dy] = scale;
  const shift = rasterType === 1 ? 0.5 : 0;
  const x = tie[3] + (shift - tie[0]) * dx;
  const y = tie[4] - (shift - tie[1]) * dy;
  return {
    rasterType, x, y, dx, dy,
    west: x - dx / 2, east: x + (width - 0.5) * dx,
    north: y + dy / 2, south: y - (height - 0.5) * dy,
    pixelToModel: (col, row) => [x + col * dx, y - row * dy],
    modelToPixel: (modelX, modelY) => [(modelX - x) / dx, (y - modelY) / dy],
  };
}

function decodeLzw(input, length) {
  const output = Buffer.allocUnsafe(length);
  const prefix = new Uint16Array(4096);
  const suffix = new Uint8Array(4096);
  const stack = new Uint8Array(4096);
  let next = 258;
  let width = 9;
  let previous = -1;
  let write = 0;
  let read = 0;
  let bits = 0;
  let pending = 0;
  while (true) {
    while (bits < width && read < input.length) {
      pending = (pending << 8) | input[read++];
      bits += 8;
    }
    if (bits < width) throw new Error('TIFF LZW stream has no end code');
    bits -= width;
    const code = (pending >>> bits) & ((1 << width) - 1);
    if (code === 256) {
      next = 258;
      width = 9;
      previous = -1;
      continue;
    }
    if (code === 257) break;
    if (code > next || (code >= 258 && (previous < 0 || code >= 4096))) {
      throw new Error('Invalid TIFF LZW code');
    }
    let tail = code === next ? previous : code;
    let count = 0;
    while (tail >= 258) {
      stack[count++] = suffix[tail];
      tail = prefix[tail];
    }
    if (write + count + 1 + Number(code === next) > length) {
      throw new Error('TIFF LZW stream exceeds decoded block size');
    }
    output[write++] = tail;
    while (count) output[write++] = stack[--count];
    if (code === next) output[write++] = tail;
    if (previous >= 0 && next < 4096) {
      prefix[next] = previous;
      suffix[next++] = tail;
      // TIFF increases the code width one entry before the dictionary fills.
      if (width < 12 && next === (1 << width) - 1) width++;
    }
    previous = code;
  }
  if (write !== length) throw new Error('Incorrect TIFF LZW decoded block size');
  return output;
}

function undoFloatPredictor(bytes, width, height, samples, size, littleEndian) {
  const plane = width * samples;
  const rowLength = plane * size;
  const result = Buffer.allocUnsafe(bytes.length);
  for (let row = 0; row < height; row++) {
    const start = row * rowLength;
    const end = start + rowLength;
    // Differencing runs across plane boundaries and resets at each scanline.
    for (let i = start + samples; i < end; i++) bytes[i] += bytes[i - samples];
    const p0 = littleEndian ? end - plane : start;
    const step = littleEndian ? -plane : plane;
    if (size === 4) {
      for (let i = 0, at = start; i < plane; i++, at += 4) {
        result[at] = bytes[p0 + i];
        result[at + 1] = bytes[p0 + step + i];
        result[at + 2] = bytes[p0 + step * 2 + i];
        result[at + 3] = bytes[p0 + step * 3 + i];
      }
    } else {
      for (let i = 0, at = start; i < plane; i++, at += 2) {
        result[at] = bytes[p0 + i];
        result[at + 1] = bytes[p0 + step + i];
      }
    }
  }
  return result;
}

function decodeHalf(bits) {
  const sign = bits & 0x8000 ? -1 : 1;
  const exponent = (bits >>> 10) & 31;
  const fraction = bits & 1023;
  if (exponent === 31) return fraction ? NaN : sign * Infinity;
  if (exponent === 0) return sign * fraction * 2 ** -24;
  return sign * (1 + fraction / 1024) * 2 ** (exponent - 15);
}

function decodeSamples(bytes, image, width, height, samples) {
  const { bytesPerSample, predictor, littleEndian, sampleArray } = image;
  if (predictor === 3) bytes = undoFloatPredictor(bytes, width, height, samples, bytesPerSample, littleEndian);
  if (littleEndian !== HOST_LE) {
    if (bytesPerSample === 2) bytes.swap16();
    if (bytesPerSample === 4) bytes.swap32();
  }
  if (bytes.byteOffset % bytesPerSample !== 0) bytes = Buffer.from(bytes);
  if (predictor === 2) {
    const unsigned = [null, Uint8Array, Uint16Array, null, Uint32Array][bytesPerSample];
    const integers = new unsigned(bytes.buffer, bytes.byteOffset, bytes.length / bytesPerSample);
    const stride = width * samples;
    for (let row = 0; row < height; row++) {
      const end = (row + 1) * stride;
      for (let i = row * stride + samples; i < end; i++) integers[i] += integers[i - samples];
    }
  }
  const values = new sampleArray(bytes.buffer, bytes.byteOffset, bytes.length / bytesPerSample);
  return image.format === 3 && bytesPerSample === 2 ? Float32Array.from(values, decodeHalf) : values;
}

function imageLayout(tags) {
  const get = (tag, fallback) => tags.get(tag)?.[0] ?? fallback;
  const width = get(256);
  const height = get(257);
  const samples = get(277, 1);
  const bits = get(258, 1);
  const format = get(339, 1);
  const compression = get(259, 1);
  const predictor = get(317, 1);
  const planar = get(284, 1);
  const tiled = tags.has(324) || tags.has(325);
  const blockWidth = tiled ? get(322) : width;
  const blockHeight = tiled ? get(323) : Math.min(height, get(278, height));
  const offsets = tags.get(tiled ? 324 : 273);
  const counts = tags.get(tiled ? 325 : 279);
  const sampleArray = SAMPLE_ARRAYS[format]?.[[8, 16, 32].indexOf(bits)];
  const blocksX = Math.ceil(width / blockWidth);
  const blocksY = Math.ceil(height / blockHeight);
  const blocks = blocksX * blocksY * (planar === 2 ? samples : 1);
  if (![width, height, samples, blockWidth, blockHeight, blocks].every(
    value => Number.isSafeInteger(value) && value > 0,
  ) || ![1, 2].includes(planar) || get(266, 1) !== 1 || get(274, 1) !== 1 ||
      !offsets || !counts || offsets.length !== blocks || counts.length !== blocks) {
    throw new Error('Invalid or unsupported TIFF image layout');
  }
  if (!sampleArray || tags.get(258)?.some(value => value !== bits) ||
      tags.get(339)?.some(value => value !== format)) {
    throw new Error('Unsupported TIFF sample type or mixed channel layout');
  }
  if (![1, 5, 8, 32946].includes(compression)) throw new Error('Unsupported TIFF compression');
  if (![1, 2, 3].includes(predictor) || (predictor === 2 && format === 3) ||
      (predictor === 3 && format !== 3)) {
    throw new Error('Unsupported TIFF predictor for this sample format');
  }
  return {
    width, height, samples, bits, format, bytesPerSample: bits / 8, sampleArray,
    compression, predictor, planar, tiled, blockWidth, blockHeight, blocksX, blocksY, offsets, counts,
  };
}

/** Open the base image of a TIFF/COG, reading only its directory until readBlock is called. */
export function openGeoTiff(path) {
  const fd = openSync(path, 'r');
  try {
    const file = { fd, size: fstatSync(fd).size };
    const metadata = readTags(file);
    const layout = imageLayout(metadata.tags);
    const keys = readGeoKeys(metadata.tags);
    const geo = geoReference(metadata.tags, keys, layout.width, layout.height);
    const image = { ...metadata, ...layout, geo, keys };
    let closed = false;
    return {
      ...image,
      readBlock(blockX, blockY, channel = 0) {
        if (closed) throw new Error('TIFF is closed');
        if (![blockX, blockY, channel].every(Number.isInteger) ||
            blockX < 0 || blockX >= layout.blocksX || blockY < 0 || blockY >= layout.blocksY ||
            channel < 0 || channel >= (layout.planar === 2 ? layout.samples : 1)) {
          throw new RangeError('TIFF block is outside the image');
        }
        const index = (channel * layout.blocksY + blockY) * layout.blocksX + blockX;
        const rows = layout.tiled ? layout.blockHeight
          : Math.min(layout.blockHeight, layout.height - blockY * layout.blockHeight);
        const samples = layout.planar === 2 ? 1 : layout.samples;
        const length = safeInteger(rows * layout.blockWidth * samples * layout.bytesPerSample);
        const offset = layout.offsets[index];
        const count = layout.counts[index];
        if (offset === 0 && count === 0) {
          const ArrayType = layout.format === 3 ? Float32Array : layout.sampleArray;
          return new ArrayType(length / layout.bytesPerSample);
        }
        if (!offset || !count) throw new Error('Invalid TIFF block offset or size');
        let bytes = readAt(file, offset, count);
        if (layout.compression === 5) bytes = decodeLzw(bytes, length);
        if (layout.compression === 8 || layout.compression === 32946) {
          bytes = inflateSync(bytes, { maxOutputLength: length });
        }
        if (bytes.length !== length) throw new Error('Incorrect TIFF decoded block size');
        return decodeSamples(bytes, image, layout.blockWidth, rows, samples);
      },
      close() {
        if (!closed) {
          closed = true;
          closeSync(fd);
        }
      },
    };
  } catch (error) {
    closeSync(fd);
    throw new Error(path + ': ' + error.message, { cause: error });
  }
}
