import { readFileSync } from 'node:fs'; import { inflateSync } from 'node:zlib';
const buf = readFileSync(process.argv[2]); let p = 8, W, H, ct, idat = [];
while (p < buf.length) { const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
  if (type === 'IHDR') { W = d.readUInt32BE(0); H = d.readUInt32BE(4); ct = d[9]; } if (type === 'IDAT') idat.push(d); p += 12 + len; }
const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = W * bpp, img = Buffer.alloc(H * stride);
for (let y = 0; y < H; y++) { const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
  for (let x = 0; x < stride; x++) { const a = x >= bpp ? img[y * stride + x - bpp] : 0, b = y ? img[(y - 1) * stride + x] : 0, c = x >= bpp && y ? img[(y - 1) * stride + x - bpp] : 0;
    let v = src[x]; if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
    img[y * stride + x] = v & 255; } }
const mode = process.argv[3] ?? 'orange';
let n = 0, s = [0, 0, 0], tot = 0; const y0 = +(process.argv[4] ?? 0), y1 = +(process.argv[5] ?? H), x0=+(process.argv[6]??0), x1=+(process.argv[7]??W);
for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { if (y > 615 && x < 200) continue; if (y>480 && x>1040) continue; if (y>680) continue; tot++;
  const o = y * stride + x * bpp, r = img[o], g = img[o + 1], b = img[o + 2];
  const ok = mode === 'orange' ? (r - g > 30 && g > b && (r - b) / r > 0.38) : (g > r + 40 && b > r + 30 && g > 110);
  if (ok) { n++; s[0] += r; s[1] += g; s[2] += b; } }
console.log(process.argv[2].split('/').pop(), mode, 'fraction', (n / tot).toFixed(3), 'mean', s.map(v => (v / Math.max(1, n)).toFixed(0)).join(','));
