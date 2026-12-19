const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Effective transmission below the stratocumulus and altostratus layers. */
export function weatherLight(air, elevation, height) {
  const low = smooth(0.41, 0.83, air.stratocumulus) * (1 - smooth(550, 930, height));
  const middle = smooth(0.35, 0.80, air.altostratus) * (1 - smooth(3000, 4280, height));
  const cover = Math.max(air.cloudCover, 0.88 * air.stratocumulus, 0.82 * air.altostratus);
  const deck = smooth(0.32, 0.75, cover) * (1 - (1 - low) * (1 - 0.82 * middle));
  const rain = smooth(0.08, 0.62, air.rain);
  const daylight = smooth(-6, 2, elevation);
  const gap = 1 - deck;
  // Broken cumulus keeps a direct beam in the gaps. Its local shadows are
  // still drawn by the cloud atlas; only a deep, continuous deck kills it.
  return {
    deck,
    beam: gap * smooth(0.029, 0.12, gap),
    diffuse: 1 - daylight * deck * (0.45 + 0.32 * rain),
  };
}

function frontAt(map, size, e, s, air) {
  // The cumulus layer of cloudDensity uses this same wrapped, advected map.
  const x = ((e - air.windOffset[0]) / 42000 + 0.178) * size - 0.5;
  const y = ((s - air.windOffset[1]) / 42000 + 0.241) * size - 0.5;
  const i = Math.floor(x), j = Math.floor(y);
  const wrap = k => ((k % size) + size) % size;
  const mix = 0.38 + 0.43 * air.rain;
  const texel = (a, b) => {
    const offset = (wrap(b) * size + wrap(a)) * 4;
    return lerp(map[offset], map[offset + 2], mix) / 255;
  };
  return lerp(lerp(texel(i, j), texel(i + 1, j), x - i),
    lerp(texel(i, j + 1), texel(i + 1, j + 1), x - i), y - j);
}

// Additional unresolved optical depth beneath a wet deck. Keep it out of the
// temporal cloud buffer so reprojection never accumulates this attenuation.
export function wetDeckLight(deck, rain, elevation, city, moon, target) {
  const dusk = 1 - smooth(-1, 3.5, elevation);
  const depth = 9 * deck * deck * smooth(0.08, 0.62, rain);
  const opacity = dusk * -Math.expm1(-depth);
  const twilight = smooth(-13, 2, elevation);
  const spill = city * (1 - smooth(-7, 1, elevation));
  // Linear radiance from diffuse twilight, local lamps and the lunar disc.
  return target.set(
    0.002 + 0.060 * twilight + 0.021 * spill + 0.004 * moon,
    0.004 + 0.074 * twilight + 0.009 * spill + 0.006 * moon,
    0.007 + 0.096 * twilight + 0.003 * spill + 0.009 * moon,
    opacity,
  );
}

/** Probe the sunward cumulus and precipitation behind the observer's shadow. */
export function showerAt(map, size, air, position, sun) {
  const { e, s, height } = position;
  const range = clamp((1500 - height) / Math.max(0.08, sun.y), 0, 12000);
  const sunward = frontAt(map, size, e + sun.x * range, s + sun.z * range, air);
  const antisolar = frontAt(map, size, e - sun.x * 4500, s - sun.z * 4500, air);
  return {
    sunGap: 1 - smooth(0.46, 0.78, air.cumulus + (sunward - 0.5) * 0.74),
    rain: air.rain * smooth(0.30, 0.66, antisolar),
  };
}

export function rainbowStrength(air, elevation, directIntensity, deck, shower) {
  return smooth(0, 5, elevation) * (1 - smooth(32, 42, elevation)) *
    smooth(0.22, 1.25, directIntensity * shower.sunGap) * (1 - smooth(0.22, 0.65, deck)) *
    smooth(0.035, 0.26, shower.rain) * smooth(0.05, 0.28, air.recentRain);
}
