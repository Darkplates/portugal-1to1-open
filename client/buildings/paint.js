import { STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

// Authored sRGB approximations of limewash, earth pigments and painted render.
// The tile format stores RGB only, so the exact CSS swatches are the fallback
// when the original tag is unavailable.
const pigments = {
  yellow: [0xffff00, 0xe2c473],
  blue: [0x0000ff, 0x647e9c],
  red: [0xff0000, 0xa45b54],
  orange: [0xffa500, 0xcc9569],
  coral: [0xff7f50, 0xcf917e],
  fuchsia: [0xff00ff, 0xb77b94],
  magenta: [0xff00ff, 0xb77b94],
  pink: [0xffc0cb, 0xe1b4b3],
  aqua: [0x00ffff, 0x89b6af],
  cyan: [0x00ffff, 0x89b6af],
  lime: [0x00ff00, 0x9ca86e],
  green: [0x008000, 0x77865a],
  brown: [0xa52a2a, 0x916a57],
};

const bakedPigments = new Map(Object.values(pigments));
const white = /^(?:white|#(?:fff|ffff|ffffff|ffffffff)|ffffff)$/;

// The v10 feature extract has a small set of RGB collisions where the
// original spelling changes the output. Match the ID and baked colour so
// the exception is harmless for older or differently coloured records.
const legacyPaintSources = new Map([
  [-11793202, [0xc96b81, '#c96b81;white;#e5e6d1']],
  [262830633, [0xffa500, '#ffa500']],
  [383313645, [0xffc0cb, '#ffc0cb']],
  [383313646, [0xffa500, '#ffa500']],
  [383313647, [0xffa500, '#ffa500']],
  [383854264, [0xffc0cb, '#ffc0cb']],
  [383900273, [0xffc0cb, '#ffc0cb']],
  [383900276, [0xffc0cb, '#ffc0cb']],
  [442493434, [0xffa500, '#ffa500']],
  [442493437, [0xffa500, '#ffa500']],
  [442493438, [0xffa500, '#ffa500']],
  [564858795, [0xff0000, '#ff0000']],
  [564861798, [0xff0000, '#ff0000']],
  [1530821071, [0x0000ff, 'blue;white']],
  [1530821084, [0x0000ff, 'blue;white']],
]);

export function facadePaintSource(rgb, id, source) {
  const legacy = source === undefined ? legacyPaintSources.get(id) : undefined;
  return legacy && legacy[0] === rgb ? legacy[1] : source;
}

export function hasWhitePaintComponent(source) {
  if (typeof source !== 'string') return false;
  const second = source.split(';', 2)[1]?.trim().toLowerCase();
  return white.test(second ?? '');
}

export function facadePaint(rgb, { variant, source, id } = {}) {
  if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) return rgb;
  source = facadePaintSource(rgb, id, source);
  if (typeof source === 'string') {
    if (hasWhitePaintComponent(source)) return 0xffffff;
    const first = source.split(';', 1)[0].trim().toLowerCase();
    if (Object.hasOwn(pigments, first)) return pigments[first][1];
  } else {
    const pigment = bakedPigments.get(rgb);
    if (pigment !== undefined) return pigment;
  }

  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
  const high = Math.max(r, g, b), low = Math.min(r, g, b);
  const spread = high - low;
  // Whites, greys and pale off-whites retain their brightness.
  if (spread <= high * .125) return rgb;
  const saturation = spread / high;
  const limit = variant === 'costa-nova-palheiro' ? .70 : .50;
  const value = high / 255;
  if (saturation <= limit && value <= .93) return rgb;

  // Start the shoulder at the gamut boundary and give the strongest colours
  // a little extra headroom. The affine RGB map retains the channel ratios
  // within the chroma span, and therefore retains the HSV hue.
  const sExcess = Math.max(0, (saturation - limit) / (1 - limit));
  const vExcess = Math.max(0, (value - .93) / .07);
  const max = Math.min(high, Math.floor(255 * (.93 - .03 * vExcess ** 2)));
  const chroma = Math.min(Math.floor(max * limit),
    Math.round(max * Math.min(saturation, limit - .08 * sExcess ** 2)));
  const channel = value => Math.round(max - (high - value) * chroma / spread);
  return (channel(r) << 16) | (channel(g) << 8) | channel(b);
}

export function roofHSV(rgb) {
  const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
  const high = Math.max(r, g, b), low = Math.min(r, g, b), spread = high - low;
  const hue = !spread ? 0 : high === r ? (g - b) / spread : high === g ? 2 + (b - r) / spread : 4 + (r - g) / spread;
  return { h: (hue * 60 + 360) % 360, s: high ? spread / high : 0, v: high / 255 };
}

function roofRGB(h, s, v) {
  const channel = offset => {
    const k = (offset + h / 60) % 6;
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1))));
  };
  return (channel(5) << 16) | (channel(3) << 8) | channel(1);
}

export function roofPaint(rgb, { pitched, style, seed = 0 } = {}) {
  if (!Number.isInteger(rgb) || rgb < 0 || rgb > 0xffffff) return rgb;
  const { h, s, v } = roofHSV(rgb);
  const warm = s > .22 && (h < 43 || h >= 342);
  const neutral = s <= .22;
  // Keep the baked RGB for concrete, bitumen, zinc and credible slate.
  if (neutral && (v >= .12 || !pitched)) return rgb;
  if (v >= .12 && v <= .91 && (!pitched ? s <= .32 : h >= 165 && h <= 258 && s <= .28)) return rgb;
  if (pitched && warm && h >= 10 && h <= 28 && s <= .75 && v >= .24 && v <= .86) return rgb;

  const variation = hash32(seed, 0x726f6f66);
  const a = (variation & 255) / 255, b = ((variation >>> 8) & 255) / 255, c = (variation >>> 16) / 65535;
  if (!pitched) {
    if (v < .4) return roofRGB(220, .10 + .09 * a, .21 + .15 * b);
    return roofRGB(31 + 8 * a, .10 + .12 * b, .62 + .18 * c);
  }
  if (warm) {
    // Keep material variation around good clay inputs while pulling signal
    // colours such as CSS red and #f56f42 towards fired tile.
    const northernTile = style === STYLE.PORTO_HISTORIC || style === STYLE.MINHO_GRANITE;
    const close = h >= 7 && h <= 32 && s < .86 && v <= .85;
    const hue = close ? Math.max(11, Math.min(27, h)) : (northernTile ? 13 : 17) + 8 * a;
    const saturation = close ? Math.min(s, .72 + .02 * b) : .59 + .13 * b;
    const value = close ? Math.max(.31, Math.min(v, .80)) : (northernTile ? .50 : .56) + .17 * c;
    return roofRGB(hue, saturation, value);
  }
  // A cool, dark roof reads as slate. Light low-chroma roofs retain a zinc finish.
  if (v >= .83 && s < .5) return roofRGB(216 + 12 * a, .07 + .10 * b, .68 + .16 * c);
  return roofRGB(209 + 15 * a, .12 + .14 * b, .28 + .23 * c);
}
