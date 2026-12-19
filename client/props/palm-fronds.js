// Feather palm for High and Ultra. The fronds spread around the crown at the
// golden angle, from upright young fronds to drooping old ones. Each frond is
// a feather: leaflets that meet along the arching rachis and sweep toward the
// tip, so the blade is closed at its spine and toothed along its edge. Young
// fronds fold up into a V; old ones hang flat. Every leaflet has both faces
// because the street sees the crown from below and the air from above, and the
// lower face is pale, as a leaf is with the sky behind it. The trunk carries
// alternating leaf-scar rings under a swollen crown shaft.

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export function palmFrondsEnabled() {
  const flag = globalThis.PORTUGAL_PALM_FRONDS;
  return !(flag === 0 || flag === false || flag === '0');
}

export const PALM_FRONDS = Object.freeze({
  high: { fronds: 22, leaflets: 8, sides: 10, rings: 12 },
  ultra: { fronds: 30, leaflets: 9, sides: 12, rings: 16 },
  top: 5.5, // crown height in model metres
});

const YOUNG = [0x8db04a, 0x82a744];
const MATURE = [0x6f9a3c, 0x678f38];
const UNDER = [0xb4d266, 0xa5c45c];
const DRY = [0x9c8650, 0x8a7444];
const SCARS = [0x7b6649, 0x6d5a42];

function trunk(mesh, { sides, rings }) {
  // Height and radius pairs, then evenly spaced scar rings in between.
  const profile = [[0, 0], [0, 0.43]];
  for (let i = 1; i <= rings; i++) {
    const t = i / rings, y = 0.15 + 4.75 * t;
    const swell = Math.exp(-(((y - 5.05) / 0.38) ** 2));
    profile.push([y, (0.36 - 0.11 * Math.sqrt(t)) * (1 + (i % 2 ? 0.07 : 0)) + 0.2 * swell]);
  }
  profile.push([5.45, 0.41], [5.66, 0]);
  mesh.solid(0, 0, profile, sides, SCARS);
}

export function addPalm(mesh, detail) {
  const settings = detail === 2 ? PALM_FRONDS.ultra : PALM_FRONDS.high;
  trunk(mesh, settings);
  const { fronds, leaflets } = settings;
  for (let i = 0; i < fronds; i++) {
    const age = i / (fronds - 1);
    const azimuth = i * GOLDEN + 0.4;
    const dx = Math.cos(azimuth), dz = Math.sin(azimuth);
    const elevation = 1.05 - 1.55 * age + 0.1 * Math.sin(i * 1.7);
    const length = 2.4 + 0.8 * Math.sqrt(age) + 0.18 * Math.sin(i * 2.3);
    const droop = (0.22 + 0.55 * age) * length;
    const reach = Math.cos(elevation) * length, rise = Math.sin(elevation) * length;
    const rachis = u => [dx * (0.2 + reach * u), PALM_FRONDS.top + rise * u - droop * u * u,
      dz * (0.2 + reach * u)];
    const dry = i >= fronds - 2;
    const step = 0.9 / leaflets;
    for (let k = 0; k < leaflets; k++) {
      const u = 0.1 + k * step;
      // Neighbouring leaflets take alternate tones, which keeps the blade reading as leaflets.
      const pick = list => list[(i + k) % 2];
      const upper = dry ? pick(DRY) : pick(age < 0.35 ? YOUNG : MATURE);
      const lower = dry ? pick(DRY) : pick(UNDER);
      // Leaflets are longest mid-frond and short at the base and the tip.
      const span = 0.6 * Math.sin(Math.PI * Math.min(1, 0.1 + u)) * (1 - 0.25 * u) + 0.1;
      // Each leaflet starts on the rachis under the next one and sweeps toward the tip, so the
      // blade is closed along its spine and toothed only at its edge.
      const a = rachis(u), b = rachis(Math.min(1.03, u + 1.45 * step)), ahead = rachis(Math.min(1.08, u + 1.9 * step));
      // The fold opens along the frond and with age: a V at the base, flat and hanging at the tip.
      // Alternate leaflets fold a little more, which keeps overlapping ones out of one plane.
      const fold = (0.34 - 0.5 * u) * (1 - 0.6 * age) - 0.08 * age - (dry ? 0.3 : 0) + (k % 2 ? 0.07 : -0.03);
      for (const side of [-1, 1]) {
        const tip = [ahead[0] - dz * side * span, ahead[1] + fold * span, ahead[2] + dx * side * span];
        const [p, q] = side > 0 ? [a, b] : [b, a];
        mesh.tri(p, tip, q, upper);
        mesh.tri(q, tip, p, lower);
      }
    }
  }
}
