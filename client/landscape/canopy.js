import { COVER } from './biomes.js';
import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';

export const CROWN = Object.freeze({
  BROADLEAF: 0, LAUREL: 1, PINE: 2, CRYPTOMERIA: 3, EUCALYPTUS: 4, ARBORETUM_CONIFER: 5,
});

// Linear-light endpoints, from the cooler to the warmer end of each crown palette.
const PALETTE = [
  [[0.071, 0.129, 0.048], [0.112, 0.175, 0.042]], // mixed broadleaf
  [[0.040, 0.100, 0.051], [0.068, 0.141, 0.057]], // evergreen laurisilva
  [[0.038, 0.081, 0.042], [0.065, 0.114, 0.045]], // maritime pine
  [[0.031, 0.080, 0.056], [0.049, 0.113, 0.068]], // cryptomeria
  [[0.075, 0.128, 0.108], [0.113, 0.154, 0.100]], // eucalyptus
  [[0.027, 0.074, 0.046], [0.047, 0.104, 0.050]], // cedars and other park conifers
];

export function aerialCrown(cover, mix, arboretum) {
  if (cover === COVER.LAUREL) return CROWN.LAUREL;
  if (cover === COVER.PINE) return CROWN.PINE;
  if (cover === COVER.CRYPTOMERIA) return CROWN.CRYPTOMERIA;
  if (cover === COVER.EUCALYPTUS) return CROWN.EUCALYPTUS;
  if (cover === COVER.HUMID_FOREST) {
    if (arboretum && mix < 0.10) return CROWN.ARBORETUM_CONIFER;
    if (arboretum && mix < 0.18) return CROWN.EUCALYPTUS;
    if (mix > 0.90) return CROWN.PINE;
  }
  return CROWN.BROADLEAF;
}

export function crownColor(species, variation, target) {
  const [cool, warm] = PALETTE[species];
  const value = 0.87 + 0.26 * ((variation * 7.31 + 0.37) % 1);
  for (let i = 0; i < 3; i++) target[i] = (cool[i] + (warm[i] - cool[i]) * variation) * value;
  return target;
}

const unit = seed => seed / 4294967296;
const smooth = t => t * t * (3 - 2 * t);

// Centre the transition on the Fanal upland around the camera and the mapped
// til groves. The baked landcover still sets the stand boundaries.
export function fanalParkWeight(zone, e, n) {
  if (zone !== ZONE.MADEIRA) return 0;
  const radius2 = ((e + 32270) / 860) ** 2 + ((n + 4110) / 1040) ** 2;
  return 1 - smooth(Math.max(0, Math.min(1, (radius2 - 0.37) / 0.63)));
}

export const ARRABIDA_CENTRE = Object.freeze(project(ZONE.MAINLAND, -9.015, 38.480));

export function arrabidaCrownWeight(zone, e, n) {
  if (zone !== ZONE.MAINLAND) return 0;
  const east = e - ARRABIDA_CENTRE[0], north = n - ARRABIDA_CENTRE[1];
  const across = north - 0.14 * east;
  const radius2 = (east / 11000) ** 2 + (across / 2900) ** 2;
  return 1 - smooth(Math.min(1, Math.max(0, (radius2 - 0.38) / 0.62)));
}

// Mean intensities match one aerial crown per 16 m square and one near tree
// per 10 m square. Independent full-cell offsets eliminate the lattice peaks.
// A continuous zone-space intensity field leaves clumps and glades in both LODs.
export function visitForestCandidates(zone, originX, originY, size, aerial, visit) {
  const step = aerial ? 12 : 8, mean = aerial ? (12 / 16) ** 2 : (8 / 10) ** 2;
  const patchSize = 71;
  const patchX = Math.floor(originX / patchSize), patchY = Math.floor(originY / patchSize);
  const patchWidth = Math.ceil((originX + size) / patchSize) - patchX + 1;
  const patchHeight = Math.ceil((originY + size) / patchSize) - patchY + 1;
  const patches = new Float64Array(patchWidth * patchHeight);
  for (let j = 0; j < patchHeight; j++) for (let i = 0; i < patchWidth; i++) {
    patches[j * patchWidth + i] = unit(hash32(zone, patchX + i, patchY + j, 792));
  }
  for (let j = Math.floor(originY / step); j * step < originY + size; j++) {
    for (let i = Math.floor(originX / step); i * step < originX + size; i++) {
      const seed = hash32(zone, i, j, step, 913);
      const e = (i + unit(hash32(seed, 1))) * step, n = (j + unit(hash32(seed, 2))) * step;
      const x = e - originX, y = n - originY;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const u = e / patchSize, v = n / patchSize;
      const col = Math.floor(u), row = Math.floor(v);
      const tx = smooth(u - col), ty = smooth(v - row);
      const southIndex = (row - patchY) * patchWidth + col - patchX;
      const northIndex = southIndex + patchWidth;
      const south = patches[southIndex] + tx * (patches[southIndex + 1] - patches[southIndex]);
      const north = patches[northIndex] + tx * (patches[northIndex + 1] - patches[northIndex]);
      const intensity = south + ty * (north - south);
      if (unit(hash32(seed, 3)) < mean + 0.64 * (intensity - 0.5)) visit(x, y, seed);
    }
  }
}

// Envelope width, stand height and log-width spread. The envelope keeps the
// existing stand footprint. The visible crowns within it have their own scale.
const AERIAL_DIMENSIONS = [
  [24.0, 13.2, 0.30], [24.4, 12.5, 0.31], [22.9, 14.2, 0.25],
  [23.8, 14.6, 0.23], [22.3, 18.5, 0.30], [19.4, 23.0, 0.23],
];

// Diameter and diameter/depth ratio of the shaded lobes at median stand size.
// The same radii define the pigment, relief and rim of each visible lobe.
const LOBE_DIMENSIONS = [[10.9, 1.28], [11.55, 1.26], [8.2, 1.66],
  [6.8, 1.12], [7.6, 1.26], [9.4, 1.18]];
export const AERIAL_LOBES = Object.freeze(LOBE_DIMENSIONS.map(([diameter, aspect], i) =>
  Object.freeze([diameter / (2 * AERIAL_DIMENSIONS[i][0] * Math.sqrt(0.89)), aspect])));

export function forestDimensions(species, seed, aerial, park = 0) {
  const [width, height, spread] = AERIAL_DIMENSIONS[species];
  // The sum of three uniforms gives a bounded approximation to a normal
  // variate. The right tail yields emergent trees without unbounded scales.
  const age = Math.max(-1.85, Math.min(2.45,
    2 * (unit(hash32(seed, 4)) + unit(hash32(seed, 5)) + unit(hash32(seed, 6))) - 3));
  const shape = unit(hash32(seed, 7));
  if (park > 0) {
    const tilWidth = 12.8 * Math.exp(0.19 * age);
    const tilHeight = 14.8 * Math.exp(0.15 * age + (shape - 0.5) * 0.17);
    const blend = Math.min(1, park * 6);
    const freeWidth = width * Math.exp(spread * age);
    const freeHeight = height * Math.exp(0.16 * age + (shape - 0.5) * 0.17);
    return [freeWidth + (tilWidth - freeWidth) * blend, freeHeight + (tilHeight - freeHeight) * blend,
      0.80 + 0.20 * shape];
  }
  const widthMedian = width * (aerial ? 1 : 0.58);
  const heightMedian = height * (aerial ? 1 : 1.10);
  return [widthMedian * Math.exp(spread * age),
    heightMedian * Math.exp(0.16 * age + (shape - 0.5) * 0.17),
    0.76 + shape * 0.26];
}
