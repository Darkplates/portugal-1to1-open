import { mulberry32 } from '../../../shared/hash.js';

// Coordinates in metres. Broad weathering and tidal darkening are vertex
// colours; the texture supplies the finer beds, joints and grain.
export function coastalAppearance(x, y, z, uv, colors) {
  const exposure = 0.91 + 0.066 * Math.sin(x * 0.18 + z * 0.14) +
    0.041 * Math.cos(x * 0.49 - z * 0.37 + y * 0.05);
  const tide = Math.max(0, Math.min(1, (y + 0.65) / 3.2));
  const tone = exposure * (0.53 + 0.47 * tide);
  uv.push((x + z * 0.79) / 17, (y + x * 0.028 - z * 0.016) / 11);
  colors.push(tone, tone * (0.92 + 0.06 * tide), tone * (0.84 + 0.14 * tide));
}

// Each landmark owns its canvas. Bake relief into that map once, keeping the
// existing mip chain, texture fetch and material count at every distance.
export function weatherLimestone(material) {
  material.color.setHex(0xf0b566);
  const map = material.map;
  const canvas = map?.image;
  if (!canvas?.getContext) return;
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height);
  const random = mulberry32(1075199868);
  function tint(x, y, gain) {
    const k = 4 * (((y + height) % height) * width + (x + width) % width);
    for (let c = 0; c < 3; c++) pixels.data[k + c] *= gain;
  }
  for (let x = 0; x < width; x++) {
    const phase = 2 * Math.PI * x / width;
    for (let y = 0; y < height; y++) {
      const bed = 2 * Math.PI * y / height + 0.08 * Math.sin(phase * 2);
      tint(x, y, 1 + 0.105 * Math.sin(3 * bed) - 0.16 * Math.max(0, Math.cos(7 * bed)) ** 6);
    }
  }
  // Undercut pockets follow preferentially eroded beds. Wrap both edges.
  for (let i = 0; i < 145; i++) {
    const x = Math.floor(random() * width);
    const y = Math.floor((Math.floor(random() * 7) + random() ** 2) * height / 7);
    const r = 0.75 + 2.8 * random() ** 3;
    for (let j = -3; j <= 3; j++) for (let k = -4; k <= 4; k++) {
      const d = Math.hypot(k, 1.45 * j) / r;
      if (d < 1.15) tint(x + k, y + j, d < 0.78 ? 0.55 + 0.34 * d : j > 0 ? 1.17 : 0.91);
    }
  }
  ctx.putImageData(pixels, 0, 0);
  map.needsUpdate = true;
}
