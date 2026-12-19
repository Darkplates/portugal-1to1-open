import { crc32, deflateSync, inflateSync } from 'node:zlib';

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_PIXELS = 4_000_000;

function imageSize(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) ||
      width < 1 || height < 1 || width * height > MAX_PIXELS) throw new Error('Unsupported PNG dimensions');
  return width * height;
}

function paeth(left, above, diagonal) {
  const estimate = left + above - diagonal;
  const a = Math.abs(estimate - left), b = Math.abs(estimate - above), c = Math.abs(estimate - diagonal);
  if (a <= b && a <= c) return left;
  return b <= c ? above : diagonal;
}

// Chromium screenshots and the generated diffs contain non-interlaced RGB or RGBA.
export function decodePng(bytes) {
  if (!bytes.subarray(0, 8).equals(SIGNATURE)) throw new Error('Invalid PNG signature');
  const parts = [];
  let width, height, pixels, channels, ended = false;
  for (let offset = 8; offset + 12 <= bytes.length;) {
    const length = bytes.readUInt32BE(offset);
    const end = offset + length + 8;
    if (end + 4 > bytes.length) throw new Error('Truncated PNG chunk');
    const type = bytes.toString('ascii', offset + 4, offset + 8);
    const data = bytes.subarray(offset + 8, end);
    if (crc32(bytes.subarray(offset + 4, end)) !== bytes.readUInt32BE(end)) throw new Error(`Invalid PNG ${type} CRC`);
    if (type === 'IHDR' && offset === 8 && length === 13) {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      pixels = imageSize(width, height);
      channels = data[9] === 2 ? 3 : data[9] === 6 ? 4 : 0;
      if (data[8] !== 8 || !channels || data[10] || data[11] || data[12]) {
        throw new Error('Expected non-interlaced 8-bit RGB or RGBA PNG');
      }
    } else if (!pixels) throw new Error('Missing PNG header');
    else if (type === 'IDAT') parts.push(data);
    else if (type === 'IEND' && length === 0) { ended = true; break; }
    offset = end + 4;
  }
  if (!parts.length || !ended) throw new Error('Incomplete PNG');
  const stride = width * channels;
  const length = height * (stride + 1);
  const raw = inflateSync(Buffer.concat(parts), { maxOutputLength: length });
  if (raw.length !== length) throw new Error('Invalid PNG pixel data length');
  const rgba = Buffer.allocUnsafe(pixels * 4);
  for (let y = 0, out = 0; y < height; y++) {
    const start = y * (stride + 1) + 1;
    const filter = raw[start - 1];
    if (filter > 4) throw new Error(`Unknown PNG row filter: ${filter}`);
    for (let x = 0; filter && x < stride; x++) {
      const i = start + x;
      const left = x >= channels ? raw[i - channels] : 0;
      const above = y ? raw[i - stride - 1] : 0;
      const diagonal = y && x >= channels ? raw[i - stride - 1 - channels] : 0;
      switch (filter) {
        case 1: raw[i] += left; break;
        case 2: raw[i] += above; break;
        case 3: raw[i] += (left + above) >>> 1; break;
        case 4: raw[i] += paeth(left, above, diagonal); break;
      }
    }
    for (let x = start; x < start + stride; x += channels) {
      rgba[out++] = raw[x];
      rgba[out++] = raw[x + 1];
      rgba[out++] = raw[x + 2];
      rgba[out++] = channels === 4 ? raw[x + 3] : 255;
    }
  }
  return { width, height, rgba };
}

// Percentiles ignore a few stray pixels from a cursor, overlay or compositor.
export function screenshotContrast({ width, height, rgba }) {
  const pixels = width * height;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < rgba.length; i += 4) {
    const luminance = (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) * rgba[i + 3] / 255;
    histogram[Math.round(luminance)]++;
  }
  const percentile = fraction => {
    const rank = Math.floor((pixels - 1) * fraction);
    let seen = 0;
    return histogram.findIndex(count => (seen += count) > rank);
  };
  return percentile(0.99) - percentile(0.01);
}

function chunk(type, data) {
  const result = Buffer.allocUnsafe(data.length + 12);
  result.writeUInt32BE(data.length);
  result.write(type, 4, 4, 'ascii');
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}

export function encodePng({ width, height, rgba }) {
  if (rgba.length !== imageSize(width, height) * 4) throw new Error('Invalid RGBA pixel data length');
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4;
  const rows = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) rows.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
