export const TAG_KEYS = new Set(`
  building building:part building:levels building:min_level height min_height
  roof:shape roof:height roof:levels roof:direction roof:orientation roof:colour
  roof:material building:colour building:material colour name start_date amenity
  shop tourism historic religion denomination man_made leisure landuse natural
  place highway railway waterway water surface width lanes lit oneway bridge
  tunnel layer sidewalk footway area area:highway barrier wall power species
  genus leaf_type leaf_cycle ele wikidata wikipedia heritage castle_type
  cuisine office craft emergency public_transport tram service access location
  covered disused abandoned ruins construction aeroway tower:type direction
  support operator ref population capital admin_level boundary trees crop
  produce sport tracktype smoothness levels parking
  addr:housenumber addr:street aerialway heritage:operator building:architecture
  route sidewalk:left sidewalk:right sidewalk:both
`.trim().split(/\s+/));

export const RELATION_TAG_KEYS = new Set(['type', 'network']);
export const BASIN_TAG_KEYS = new Set(['basin', 'material', 'lining', 'wall:material', 'basin:material', 'water:lining']);
export const ROUTE_MODES = new Set(['tram', 'bus', 'funicular', 'ferry', 'train', 'subway', 'light_rail']);

const NON_AREA_NATURAL = new Set([
  'arete', 'cave_entrance', 'cliff', 'coastline', 'col', 'geyser', 'peak', 'ridge',
  'rock', 'saddle', 'sinkhole', 'spring', 'stone', 'tree', 'tree_row', 'valley', 'volcano',
]);
const DIRECTIONAL_NATURAL_LINES = new Set(['cliff', 'coastline', 'ridge', 'arete']);

function present(value) {
  return Boolean(value && value !== 'no');
}

export function buildingKey(tags) {
  if (present(tags['building:part'])) return 'building:part';
  if (present(tags.building)) return 'building';
  return null;
}

export function areaKey(tags) {
  if (tags['area:highway'] && tags['area:highway'] !== 'no') return 'area:highway';
  for (const key of ['landuse', 'leisure', 'water', 'amenity', 'parking']) {
    if (present(tags[key])) return key;
  }
  if (present(tags.natural) && !NON_AREA_NATURAL.has(tags.natural)) return 'natural';
  if (tags.place === 'square') return 'place';
  if (tags.man_made === 'pier' || tags.man_made === 'quay') return 'man_made';
  if (tags.waterway === 'riverbank' || tags.waterway === 'dock') return 'waterway';
  if (present(tags.aeroway) && tags.aeroway !== 'runway' && tags.aeroway !== 'taxiway') return 'aeroway';
  if (tags.area === 'yes' && !DIRECTIONAL_NATURAL_LINES.has(tags.natural)) return 'area';
  return null;
}

export function polygonType(tags) {
  if (buildingKey(tags)) return 'b';
  if (!tags.building && tags.man_made === 'windmill' && tags.area !== 'no') return 'b';
  if (tags.area !== 'no' && areaKey(tags)) return 'a';
  return null;
}

export function classifyWay(tags, closed) {
  if (closed) {
    const type = polygonType(tags);
    if (type) return type;
  }
  if (present(tags.highway) || present(tags.railway) || present(tags.waterway) ||
      tags.barrier === 'wall' || tags.barrier === 'city_wall' || tags.wall === 'castle_wall' || tags.natural === 'tree_row' ||
      tags.man_made === 'pier' || tags.man_made === 'quay' || tags.leisure === 'slipway' ||
      present(tags.aeroway) || present(tags.aerialway) ||
      tags.route === 'ferry' || DIRECTIONAL_NATURAL_LINES.has(tags.natural)) return 'l';
  return null;
}

export function isLandmark(tags) {
  return present(tags.wikidata) && (present(tags.historic) || present(tags.tourism));
}
