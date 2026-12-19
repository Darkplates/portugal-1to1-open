import { AREA, LC, ROAD, RF, STYLE, TREE, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { insidePolygon, isLisbon } from '../decor/sites.js';
import { TREE_MODELS } from './catalog.js';
import { jacarandaIds } from './jacaranda-data.js';
import { isJacaranda } from './jacaranda-tags.js';

export const LISBON_TREE_MIX = Object.freeze(['plane', 'celtis', 'linden', 'holm-oak', 'stone-pine', 'palm']);
const weightedMix = ['plane', 'celtis', 'plane', 'linden', 'celtis', 'holm-oak', 'stone-pine', 'palm'];
const corridors = new Set([
  'avenida dom carlos i', 'avenida d carlos i', 'largo do carmo',
  'avenida pedro alvares cabral', 'praca do imperio',
]);
const normalized = name => name?.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/\./g, '').trim();

export const usesLisbonTreeMix = style => style === STYLE.LISBOA_AVENIDAS || style === STYLE.BELEM;
export const mixedLisbonTreeModel = seed => weightedMix[seed % weightedMix.length];

export function lisbonTreeSelector(tile, styleAt, originX, originY, size) {
  const parks = tile.areas?.filter(a => a.cls === AREA.PARK || a.cls === AREA.GARDEN) ?? [];
  const streets = tile.roads?.filter(r => r.cls <= ROAD.PEDESTRIAN &&
    !(r.flags & (RF.TUNNEL | RF.BRIDGE)) && corridors.has(normalized(r.name))) ?? [];
  const squares = tile.areas?.filter(a => a.cls === AREA.PLAZA && corridors.has(normalized(a.name))) ?? [];

  function allowedSite(x, y) {
    if (squares.some(a => insidePolygon(a.rings, x, y))) return true;
    return streets.some(({ pts, width }) => {
      const reach = Math.min(20, (width || 6) / 2 + 5);
      for (let i = 2; i < pts.length; i += 2) {
        const ax = pts[i-2], ay = pts[i-1], dx = pts[i]-ax, dy = pts[i+1]-ay;
        const t = Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy)/(dx*dx + dy*dy || 1)));
        if ((x-ax-t*dx)**2 + (y-ay-t*dy)**2 <= reach**2) return true;
      }
      return false;
    });
  }

  return point => {
    const { id, attr, x, y } = point;
    if (isJacaranda(point.tags) || (point.name && isJacaranda(point)) || jacarandaIds.has(id)) return 'jacaranda';
    const mapped = TREE_MODELS[attr] ?? 'broadleaf';
    if (tile.zone !== ZONE.MAINLAND || (mapped !== 'broadleaf' && mapped !== 'jacaranda')) return mapped;
    const style = styleAt(tile.zone, originX+x, originY+y);
    if (!isLisbon(style)) return mapped;
    // A legacy Lisbon bake conflates inferred and tagged jacarandas in attr.
    const unspecified = ![point.tags?.species, point.tags?.genus, point.tags?.taxon].some(Boolean);
    const { n, cls } = tile.landcover ?? {};
    const inPark = cls?.[Math.floor(y*n/size)*n + Math.floor(x*n/size)] === LC.PARK ||
      parks.some(a => insidePolygon(a.rings, x, y));
    if (unspecified && !inPark && allowedSite(x, y)) return 'jacaranda';
    // Outside the mixed avenues and Belém, legacy guesses share the
    // district's broadleaf batch. Confirmed specimens keep their own model.
    if (mapped === 'jacaranda' && !usesLisbonTreeMix(style)) return 'broadleaf';
    if (mapped === 'jacaranda' || (unspecified && usesLisbonTreeMix(style) && mapped === 'broadleaf')) {
      return mixedLisbonTreeModel(hash32(id));
    }
    return mapped;
  };
}
