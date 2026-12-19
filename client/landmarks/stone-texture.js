// Repeatable stone grain, with progressively band-limited mip levels.
const SIZE = 128;
const TAU = Math.PI * 2;
const BANDS = [[2, 4], [5, 8], [9, 15], [16, 26], [27, 44]];
const MODES_PER_BAND = 10;
const FINISHES = {
  lioz: { seed: 7193, gray: 225.5, channels: [1, 1, 0.96], grain: [0.010, 0.017, 0.024, 0.034, 0.036] },
  granite: { seed: 8191, gray: 202.5, channels: [1, 1, 0.99], grain: [0.014, 0.024, 0.047, 0.069, 0.087] },
  plaster: { seed: 0x15df20, gray: 231.5, channels: [1, 0.987, 0.97], grain: [0.008, 0.012, 0.018, 0.024, 0.029] },
};
const painted = new Map();
const textureCaches = new WeakMap();

/** Hold a texture until every material using this renderer-independent map releases it. */
export function acquireLandmarkTexture(THREE, kind, size, anisotropy, create) {
  let cache = textureCaches.get(THREE);
  if (!cache) textureCaches.set(THREE, cache = new Map());
  const key = `${kind}/${size}/${anisotropy}`;
  let entry = cache.get(key);
  if (!entry) {
    const texture = create();
    if (!texture) return null;
    const dispose = texture.dispose.bind(texture);
    entry = { texture, dispose, references: 0 };
    // The tile adapter also disposes the raw maps it discovers on materials.
    // Shared maps are released by their material owners.
    texture.dispose = () => {};
    cache.set(key, entry);
  }
  entry.references++;
  let held = true;
  return {
    texture: entry.texture,
    release() {
      if (!held) return;
      held = false;
      if (--entry.references === 0) {
        cache.delete(key);
        entry.dispose();
      }
    },
  };
}

export function srgbToLinear(value) {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function linearToSrgb(value) {
  const c = Math.max(0, Math.min(1, value));
  return 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
}

function grainModes(seed, grain) {
  const rand = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const modes = [];
  for (let band = 0; band < BANDS.length; band++) {
    const [low, high] = BANDS[band], frequencies = [];
    for (let x = 0; x <= high; x++) for (let y = -high; y <= high; y++) {
      const radius = Math.hypot(x, y);
      if (radius >= low && radius <= high && (x !== 0 || y > 0)) frequencies.push([x, y, radius]);
    }
    // Sample without replacement. Give every band a spread of directions.
    for (let direction = 0; direction < MODES_PER_BAND; direction++) {
      const index = Math.floor(rand() * frequencies.length);
      const [x, y, radius] = frequencies[index];
      const last = frequencies.pop();
      if (index < frequencies.length) frequencies[index] = last;
      modes.push({ x, y, radius, phase: rand() * TAU, gain: grain[band] * Math.sqrt(2 / MODES_PER_BAND) });
    }
  }
  return modes;
}

function paintLevel(size, modes, gray, channels) {
  const field = new Float64Array(size * size);
  const wave = new Float64Array(size);
  for (const { x, y, radius, phase, gain } of modes) {
    // Taper to zero before Nyquist. Evaluate the original field at the
    // actual mip texel centres, so no high band can fold into a lower one.
    const rolloff = Math.max(0, Math.min(1, (0.4 - radius / size) / 0.16));
    if (!rolloff) continue;
    const amplitude = gain * rolloff ** 2 * (3 - 2 * rolloff);
    for (let i = 0; i < size; i++) wave[i] = amplitude * Math.cos(phase + TAU * (i + (x + y) / 2) / size);
    for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) {
      field[row * size + col] += wave[(row * y + col * x) & (size - 1)];
    }
  }
  const rgba = new Uint8ClampedArray(field.length * 4);
  const base = srgbToLinear(gray);
  for (let i = 0; i < field.length; i++) {
    const tone = linearToSrgb(base + field[i]);
    const o = 4 * i;
    for (let c = 0; c < 3; c++) rgba[o + c] = tone * channels[c];
    rgba[o + 3] = 255;
  }
  return { data: new Uint8Array(rgba.buffer), width: size, height: size };
}

export function stoneMipmaps(kind, size = SIZE) {
  const key = `${kind}/${size}`;
  if (!painted.has(key)) {
    const { seed, gray, channels, grain } = FINISHES[kind];
    const modes = grainModes(seed, grain);
    const levels = [];
    for (let n = size; n >= 1; n /= 2) levels.push(paintLevel(n, modes, gray, channels));
    painted.set(key, levels);
  }
  return painted.get(key);
}

export function makeTextureCanvas(size) {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    return canvas;
  }
  return typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null;
}

/** Create a caller-owned texture. Pixel data is shared across materials. */
export function mipmappedLandmarkTexture(THREE, name, mipmaps, anisotropy = 8) {
  const { data, width, height } = mipmaps[0];
  let map;
  if (THREE.DataTexture) {
    map = new THREE.DataTexture(data, width, height);
    map.generateMipmaps = false;
    map.mipmaps = mipmaps;
  } else {
    const canvas = THREE.CanvasTexture && makeTextureCanvas(width);
    const ctx = canvas?.getContext('2d');
    if (!ctx) return null;
    const image = ctx.createImageData(width, height);
    image.data.set(data);
    ctx.putImageData(image, 0, 0);
    map = new THREE.CanvasTexture(canvas);
    map.flipY = false;
  }
  map.name = name;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = anisotropy;
  map.needsUpdate = true;
  return map;
}
