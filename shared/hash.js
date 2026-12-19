// Stable integer hashing and seeded PRNG. Isomorphic ES module.

function fmix32(h) {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

// hash32(...ints): accepts any JS integers (including negatives and values beyond 32 bits,
// e.g. OSM ids up to 2^53). Each value is split into low and high 32-bit parts.
export function hash32(...vals) {
  let h = 0x9747b28c;
  for (const v of vals) {
    const n = Math.trunc(Number(v));
    const lo = n | 0;
    const hi = Math.floor(n / 4294967296) | 0;
    for (const k0 of [lo, hi]) {
      let k = Math.imul(k0, 0xcc9e2d51);
      k = (k << 15) | (k >>> 17);
      k = Math.imul(k, 0x1b873593);
      h ^= k;
      h = (h << 13) | (h >>> 19);
      h = (Math.imul(h, 5) + 0xe6546b64) | 0;
    }
  }
  return fmix32(h ^ (vals.length * 8));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
