// Minimal PNG reader (8-bit RGB/RGBA, non-interlaced). Usage: node px.mjs file.png x,y[,w,h] ...
import { readFileSync } from 'node:fs'; import { inflateSync } from 'node:zlib';
const buf = readFileSync(process.argv[2]); let p = 8, W, H, ct, idat = [];
while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
  if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); ct = d[9]; } if (type === 'IDAT') idat.push(d); p += 12 + len; }
const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = W * bpp, img = Buffer.alloc(H * stride);
for (let y = 0; y < H; y++) { const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
  for (let x = 0; x < stride; x++) { const a = x >= bpp ? img[y * stride + x - bpp] : 0, b = y ? img[(y - 1) * stride + x] : 0, c = x >= bpp && y ? img[(y - 1) * stride + x - bpp] : 0;
    let v = src[x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    img[y * stride + x] = v & 255; } }
for (const arg of process.argv.slice(3)) { const [x, y, w = 1, h = 1] = arg.split(',').map(Number); let r = 0, g = 0, b = 0, n = 0;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) { const o = j * stride + i * bpp; r += img[o]; g += img[o + 1]; b += img[o + 2]; n++; }
  r /= n; g /= n; b /= n; const mx = Math.max(r, g, b), mn = Math.min(r, g, b); const luma = 0.2126*r+0.7152*g+0.0722*b;
  console.log(arg.padEnd(16), [r, g, b].map(v => v.toFixed(0)).join(','), 'sat', (mx ? (mx - mn) / mx : 0).toFixed(2), 'luma', luma.toFixed(0)); }
