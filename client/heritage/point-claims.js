import { project } from '../../shared/geo.js';

// Each radius belongs to a surveyed point model. A building or plaza's
// registry radius alone does not claim the street furniture around it.
const claims = [
  // W264 survey, OSM node 1354205976.
  ['fountain', 'chafariz-praca-da-rainha', 0, -8.82824866, 41.69359869, 7],
  // W263 survey, OSM node 3995961452.
  ['pillory', 'pelourinho-de-beja', 0, -7.86471865, 38.01520197, 15],
].map(([kind, owner, zone, lon, lat, radius]) => {
  const [e, n] = project(zone, lon, lat);
  return { kind, owner, zone, e, n, radius };
});

export const fountainLandmarkIds = Object.freeze(claims.filter(c => c.kind === 'fountain').map(c => c.owner));
export const pilloryLandmarkIds = Object.freeze(claims.filter(c => c.kind === 'pillory').map(c => c.owner));
export const pointFallbackPrefix = 'heritage.point.';

export function pointLandmarkOwner(kind, zone, e, n) {
  return claims.find(claim => claim.kind === kind && claim.zone === zone &&
    (e - claim.e) ** 2 + (n - claim.n) ** 2 <= claim.radius ** 2)?.owner;
}

export function pointPropModel(owner, model) {
  return pointFallbackPrefix + owner + '/' + model;
}
