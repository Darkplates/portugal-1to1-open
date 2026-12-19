import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';

export const SITES = [
  { name: 'Monsaraz', lat: 38.44285, lon: -7.38090, neighbors: [[-1, 0], [0, 1], [-1, 1]], view: [100, 100, 144] },
  { name: 'Óbidos', lat: 39.36299, lon: -9.15699, view: [104, 115, 188] },
  { name: 'Guimarães', lat: 41.44775655, lon: -8.29030184, neighbors: [[0, 1]], view: [-72, 81, 115] },
  { name: 'Oeste · Serra de São Vicente', lat: 39.014118, lon: -9.131298, view: [15, 21, 32] },
  { name: 'Minho · Igreja Nova, Prado', lat: 41.60387325, lon: -8.46405553, view: [64, 30, -37] },
];

export function selection(site, level) {
  const zone = zoneForLonLat(site.lon, site.lat);
  const [e, n] = project(zone, site.lon, site.lat);
  const [x, y] = tileOf(level, e, n);
  const coordinates = [[x, y]];
  if (level === 0) for (const [dx, dy] of site.neighbors ?? []) coordinates.push([x + dx, y + dy]);
  return { zone, e, n, x, y, coordinates };
}
