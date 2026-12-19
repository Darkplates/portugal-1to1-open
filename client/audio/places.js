import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';

function anchor(name, lon, lat, h, range, id) {
  const [e, n] = project(ZONE.MAINLAND, lon, lat);
  return { name, e, n, h, range, seed: hash32(id) };
}

const baixa = [
  anchor('Chiado', -9.1424, 38.7109, 39, 180, 110),
  anchor('Rossio', -9.13937, 38.71380, 11, 220, 111),
  anchor('Rua Augusta', -9.13775, 38.71068, 7, 170, 112),
  anchor('Praça do Comércio', -9.13649, 38.70761, 6, 200, 113),
];

const lisbon = [
  anchor('Alfama — São Miguel', -9.12931, 38.71156, 23, 180, 201),
  anchor('Alfama — Portas do Sol', -9.13035, 38.71234, 52, 165, 202),
  anchor('Mouraria', -9.13536, 38.71428, 29, 180, 203),
  anchor('Bairro Alto', -9.14605, 38.71255, 62, 185, 204),
  anchor('Bica', -9.14517, 38.70989, 39, 155, 205),
];

const porto = [
  anchor('Fontainhas', -8.60363, 41.14190, 43, 210, 301),
  anchor('Ribeira', -8.61302, 41.14048, 9, 210, 302),
  anchor('Miragaia', -8.62278, 41.14312, 9, 220, 303),
];

function nearest(anchors, player) {
  if (player.zone !== ZONE.MAINLAND) return undefined;
  let best, bestRatio = 1;
  for (const source of anchors) {
    const distance = Math.hypot(source.e - player.e, source.n - player.n);
    const ratio = distance / source.range;
    if (ratio >= bestRatio) continue;
    best = { ...source, distance };
    bestRatio = ratio;
  }
  return best;
}

export function baixaCrowd(player) {
  return nearest(baixa, player);
}

export function festivalAt(player, time) {
  if (time?.month !== 6) return undefined;
  const { day, hour } = time;
  // Both evenings and the small hours after each evening.
  for (const [eve, sites] of [[12, lisbon], [23, porto]]) {
    if (((day === eve || day === eve + 1) && hour >= 18) ||
        ((day === eve + 1 || day === eve + 2) && hour < 4)) {
      return nearest(sites, player);
    }
  }
}

const riceDistricts = [
  [-8.98, 38.93, 18_000, 15_000], // Tagus floodplain
  [-8.57, 38.37, 14_000, 9_000], // Lower Sado
  [-8.68, 40.17, 13_000, 9_000], // Lower Mondego
].map(([lon, lat, eRadius, nRadius]) => [...project(ZONE.MAINLAND, lon, lat), eRadius, nRadius]);

export function inRiceDistrict(zone, e, n) {
  return zone === ZONE.MAINLAND && riceDistricts.some(([x, y, w, h]) =>
    ((e - x) / w) ** 2 + ((n - y) / h) ** 2 < 1);
}
