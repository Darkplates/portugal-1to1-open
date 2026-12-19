import { ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';

// Appearance districts follow the historic streets, with a buffer for their frontages.
export const ISLAND_TOWNS = Object.freeze({
  [ZONE.MADEIRA]: district(ZONE.MADEIRA, 'Funchal', 9, [
    [-16.9133, 32.6470], [-16.8985, 32.6463], [-16.8982, 32.6497], [-16.9034, 32.6517],
    [-16.9106, 32.6520], [-16.9135, 32.6502],
  ]),
  [ZONE.AZORES_E]: district(ZONE.AZORES_E, 'Ponta Delgada', 10, [
    [-25.6768, 37.7384], [-25.6587, 37.7378], [-25.6586, 37.7430],
    [-25.6660, 37.7466], [-25.6746, 37.7452],
  ]),
  [ZONE.AZORES_C]: district(ZONE.AZORES_C, 'Angra do Heroísmo', 11, [
    [-27.2257, 38.6521], [-27.2143, 38.6509], [-27.2118, 38.6545],
    [-27.2161, 38.6590], [-27.2244, 38.6589],
  ]),
});

function district(zone, name, paving, vertices) {
  const [e, n] = project(zone, ...vertices[0]).map(Math.round);
  const points = vertices.map(([lon, lat]) => {
    const [x, y] = project(zone, lon, lat);
    return [x - e, y - n];
  });
  const edges = points.map(([x, y], i) => {
    const [bx, by] = points[(i + 1) % points.length];
    const length = Math.hypot(bx - x, by - y);
    const nx = (y - by) / length, ny = (bx - x) / length;
    return [Number(nx.toFixed(7)), Number(ny.toFixed(7)), Number((nx * x + ny * y).toFixed(4))];
  });
  return { name, paving, origin: [e, n], edges,
    bounds: [e + Math.min(...points.map(p => p[0])), n + Math.min(...points.map(p => p[1])),
      e + Math.max(...points.map(p => p[0])), n + Math.max(...points.map(p => p[1]))] };
}

export function islandTownAt(zone, e, n) {
  const town = ISLAND_TOWNS[zone];
  if (!town || !Number.isFinite(e) || !Number.isFinite(n)) return undefined;
  const x = e - town.origin[0], y = n - town.origin[1];
  return town.edges.every(([nx, ny, limit]) => nx * x + ny * y >= limit) ? town : undefined;
}

export function islandTownInTile(tile) {
  const town = ISLAND_TOWNS[tile.zone];
  if (!town) return undefined;
  const { originX: x, originY: y, size = 512 } = tile;
  const [west, south, east, north] = town.bounds;
  return x < east && x + size > west && y < north && y + size > south ? town : undefined;
}
