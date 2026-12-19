// Projection and tile math. Isomorphic ES module.
// Transverse Mercator on GRS80 using the Krueger n-series to 6th order (Karney 2011),
// accurate to well under 1 mm within a few hundred km of the central meridian.
import { ZONE, TILE_SIZE } from './enums.js';

const A_AXIS = 6378137.0;
const F = 1 / 298.257222101; // GRS80
const N = F / (2 - F);
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const N2 = N * N, N3 = N2 * N, N4 = N3 * N, N5 = N4 * N, N6 = N5 * N;
const RECT_A = (A_AXIS / (1 + N)) * (1 + N2 / 4 + N4 / 64 + N6 / 256);

const ALPHA = [0,
  N / 2 - 2 * N2 / 3 + 5 * N3 / 16 + 41 * N4 / 180 - 127 * N5 / 288 + 7891 * N6 / 37800,
  13 * N2 / 48 - 3 * N3 / 5 + 557 * N4 / 1440 + 281 * N5 / 630 - 1983433 * N6 / 1935360,
  61 * N3 / 240 - 103 * N4 / 140 + 15061 * N5 / 26880 + 167603 * N6 / 181440,
  49561 * N4 / 161280 - 179 * N5 / 168 + 6601661 * N6 / 7257600,
  34729 * N5 / 80640 - 3418889 * N6 / 1995840,
  212378941 * N6 / 319334400,
];
const BETA = [0,
  N / 2 - 2 * N2 / 3 + 37 * N3 / 96 - N4 / 360 - 81 * N5 / 512 + 96199 * N6 / 604800,
  N2 / 48 + N3 / 15 - 437 * N4 / 1440 + 46 * N5 / 105 - 1118711 * N6 / 3870720,
  17 * N3 / 480 - 37 * N4 / 840 - 209 * N5 / 4480 + 5569 * N6 / 90720,
  4397 * N4 / 161280 - 11 * N5 / 504 - 830251 * N6 / 7257600,
  4583 * N5 / 161280 - 108847 * N6 / 3991680,
  20648693 * N6 / 638668800,
];

const D2R = Math.PI / 180;

function conformalTau(phi) {
  const s = Math.sin(phi);
  return Math.sinh(Math.atanh(s) - E * Math.atanh(E * s));
}

function xiOfLat(phi) {
  // rectifying-like xi on the central meridian (eta = 0)
  const xip = Math.atan2(conformalTau(phi), 1);
  let xi = xip;
  for (let j = 1; j <= 6; j++) xi += ALPHA[j] * Math.sin(2 * j * xip);
  return xi;
}

function makeZone(id, name, lat0, lon0, k0 = 1, fe = 0, fn = 0) {
  return Object.freeze({ id, name, lat0, lon0, k0, fe, fn, xi0: xiOfLat(lat0 * D2R) });
}

export const ZONES = Object.freeze({
  [ZONE.MAINLAND]: makeZone(ZONE.MAINLAND, 'MAINLAND', 39.66825833333333, -8.133108333333333),
  [ZONE.MADEIRA]: makeZone(ZONE.MADEIRA, 'MADEIRA', 32.85, -16.80),
  [ZONE.AZORES_W]: makeZone(ZONE.AZORES_W, 'AZORES_W', 39.55, -31.15),
  [ZONE.AZORES_C]: makeZone(ZONE.AZORES_C, 'AZORES_C', 38.65, -28.00),
  [ZONE.AZORES_E]: makeZone(ZONE.AZORES_E, 'AZORES_E', 37.55, -25.40),
});

export function zoneForLonLat(lon /* , lat */) {
  if (lon > -12) return ZONE.MAINLAND;
  if (lon > -20) return ZONE.MADEIRA;
  if (lon > -26.5) return ZONE.AZORES_E;
  if (lon > -30) return ZONE.AZORES_C;
  return ZONE.AZORES_W;
}

export function project(zone, lon, lat) {
  const z = ZONES[zone];
  const phi = lat * D2R;
  const lam = (lon - z.lon0) * D2R;
  const t = conformalTau(phi);
  const xip = Math.atan2(t, Math.cos(lam));
  const etap = Math.atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
  let xi = xip, eta = etap;
  for (let j = 1; j <= 6; j++) {
    xi += ALPHA[j] * Math.sin(2 * j * xip) * Math.cosh(2 * j * etap);
    eta += ALPHA[j] * Math.cos(2 * j * xip) * Math.sinh(2 * j * etap);
  }
  return [z.fe + z.k0 * RECT_A * eta, z.fn + z.k0 * RECT_A * (xi - z.xi0)];
}

export function unproject(zone, x, y) {
  const z = ZONES[zone];
  const xi = (y - z.fn) / (z.k0 * RECT_A) + z.xi0;
  const eta = (x - z.fe) / (z.k0 * RECT_A);
  let xip = xi, etap = eta;
  for (let j = 1; j <= 6; j++) {
    xip -= BETA[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
    etap -= BETA[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
  }
  const sinhEta = Math.sinh(etap);
  const cosXi = Math.cos(xip);
  const taup = Math.sin(xip) / Math.sqrt(sinhEta * sinhEta + cosXi * cosXi);
  const lam = Math.atan2(sinhEta, cosXi);
  // Newton iteration for tau = tan(phi) from tau' (Karney 2011, eq. 19-21)
  let tau = taup;
  for (let i = 0; i < 8; i++) {
    const sig = Math.sinh(E * Math.atanh(E * tau / Math.sqrt(1 + tau * tau)));
    const taupi = tau * Math.sqrt(1 + sig * sig) - sig * Math.sqrt(1 + tau * tau);
    const dtau = ((taup - taupi) / Math.sqrt(1 + taupi * taupi)) *
      ((1 + (1 - E2) * tau * tau) / ((1 - E2) * Math.sqrt(1 + tau * tau)));
    tau += dtau;
    if (Math.abs(dtau) < 1e-14) break;
  }
  return [z.lon0 + lam / D2R, Math.atan(tau) / D2R];
}

export function tileOf(level, x, y) {
  const s = TILE_SIZE[level];
  return [Math.floor(x / s), Math.floor(y / s)];
}

export function tileBounds(level, tx, ty) {
  const s = TILE_SIZE[level];
  return { minX: tx * s, minY: ty * s, maxX: (tx + 1) * s, maxY: (ty + 1) * s, size: s };
}

export function l2CellOf(x, y) { return tileOf(2, x, y); }

// Approximate metres per degree at a latitude (for UI only).
export function metresPerDegree(lat) {
  const p = lat * D2R;
  return { lat: 111132.954 - 559.822 * Math.cos(2 * p), lon: 111412.84 * Math.cos(p) };
}
