import { PLACE, PT } from '../../shared/enums.js';
import { makeSites } from '../decor/sites.js';
import { planShoppingStreets } from './shopping-streets.js';
import { buildVenueSites } from './venue-sites.js';

// The worker already has the tile decoded. Retain only points whose tags can
// drive cast placement, and leave the baked format and its other users alone.
export function build(tile) {
  if (tile.level !== 0) return {};
  const points = [];
  for (const { id, kind, x, y, dir, attr, name } of tile.points) {
    const cafe = kind === PT.POI_FOOD && (attr === 2 || /^caf[eé](?:\s|$)/iu.test(name));
    const news = (kind === PT.KIOSK || kind === PT.POI_SHOP) &&
      /jornai?s|tabacaria|papelaria|news/i.test(name);
    const stop = kind === PT.TRAM_STOP || kind === PT.BUS_STOP || kind === PT.SUBWAY_ENTRANCE;
    const village = kind === PT.PLACE_LABEL && (attr === PLACE.VILLAGE || attr === PLACE.HAMLET);
    if (!cafe && !news && !stop && !village && kind !== PT.BENCH) continue;
    if (![id, x, y].every(Number.isFinite)) continue;
    points.push({ id, kind: cafe ? 'cafe' : news ? 'newspaper' : stop ? 'stop' : village ? 'village' : 'bench',
      e: tile.originX + x, n: tile.originY + y, dir });
  }
  const sites = tile.points.some(point => point.kind === PT.POI_FOOD) ? makeSites(tile) : undefined;
  const venues = sites ? buildVenueSites(tile, sites) : [];
  const shopping = planShoppingStreets(tile, sites);
  return points.length || shopping.length || venues.length ? { data: { points, shopping, ...(venues.length ? { venues } : {}) } } : {};
}
