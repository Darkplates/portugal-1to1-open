import { shopPointAttr } from '../../client/decor/poi.js';
import { AREA, LC, PLACE, PT, RF, ROAD, STYLE, SURF, TREE } from '../../shared/enums.js';

const table = entries => Object.assign(Object.create(null), entries);

export const nameOf = value => typeof value === 'string' ? value.trim() : '';
export const normalizeName = value => nameOf(value).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const active = value => Boolean(value && !['no', 'false', '0'].includes(value));

export function metres(value) {
  const text = String(value ?? '').trim().replace(',', '.');
  const metric = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(?:m|meters?|metres?)?$/i.exec(text);
  if (metric) return Number(metric[1]);
  const imperial = /^([+-]?\d+(?:\.\d+)?)\s*(?:ft|')\s*(?:(\d+(?:\.\d+)?)\s*(?:in|")?)?$/i.exec(text);
  return imperial ? Number(imperial[1]) * 0.3048 + Number(imperial[2] ?? 0) * 0.0254 : NaN;
}

const HIGHWAYS = table({
  motorway: ROAD.MOTORWAY, trunk: ROAD.TRUNK, primary: ROAD.PRIMARY, secondary: ROAD.SECONDARY,
  tertiary: ROAD.TERTIARY, unclassified: ROAD.UNCLASSIFIED, road: ROAD.UNCLASSIFIED,
  residential: ROAD.RESIDENTIAL, living_street: ROAD.LIVING_STREET, service: ROAD.SERVICE,
  busway: ROAD.SERVICE, bus_guideway: ROAD.SERVICE, pedestrian: ROAD.PEDESTRIAN,
  footway: ROAD.FOOTWAY, corridor: ROAD.FOOTWAY, cycleway: ROAD.CYCLEWAY, path: ROAD.PATH,
  bridleway: ROAD.PATH, steps: ROAD.STEPS, track: ROAD.TRACK, motorway_link: ROAD.LINK,
  trunk_link: ROAD.LINK, primary_link: ROAD.LINK, secondary_link: ROAD.LINK, tertiary_link: ROAD.LINK,
});
const RAILWAYS = table({
  rail: ROAD.RAIL, tram: ROAD.TRAM, light_rail: ROAD.LIGHT_RAIL, narrow_gauge: ROAD.NARROW_GAUGE,
  funicular: ROAD.FUNICULAR, subway: ROAD.SUBWAY, monorail: ROAD.LIGHT_RAIL,
});
const WATERWAYS = table({
  river: ROAD.RIVER, stream: ROAD.STREAM, canal: ROAD.CANAL, drain: ROAD.DRAIN,
  ditch: ROAD.DRAIN, tidal_channel: ROAD.STREAM,
});
const AEROWAYS = table({ runway: ROAD.RUNWAY, taxiway: ROAD.TAXIWAY });
export const ROAD_WIDTH = Object.freeze({
  [ROAD.MOTORWAY]: 12, [ROAD.TRUNK]: 9, [ROAD.PRIMARY]: 8, [ROAD.SECONDARY]: 7,
  [ROAD.TERTIARY]: 6, [ROAD.UNCLASSIFIED]: 5.5, [ROAD.RESIDENTIAL]: 5, [ROAD.LIVING_STREET]: 4,
  [ROAD.SERVICE]: 3.5, [ROAD.PEDESTRIAN]: 5, [ROAD.FOOTWAY]: 1.8, [ROAD.CYCLEWAY]: 2.2,
  [ROAD.PATH]: 1.5, [ROAD.STEPS]: 1.8, [ROAD.TRACK]: 3, [ROAD.LINK]: 4.5,
  [ROAD.RAIL]: 1.668, [ROAD.TRAM]: 0.9, [ROAD.LIGHT_RAIL]: 1.435, [ROAD.NARROW_GAUGE]: 1,
  [ROAD.FUNICULAR]: 1, [ROAD.SUBWAY]: 1.435, [ROAD.RUNWAY]: 45, [ROAD.TAXIWAY]: 15,
  [ROAD.RIVER]: 12, [ROAD.STREAM]: 2, [ROAD.CANAL]: 8, [ROAD.DRAIN]: 1,
  [ROAD.WALL]: 0.4, [ROAD.CITY_WALL]: 2,
});
const SURFACES = table({
  asphalt: SURF.ASPHALT, concrete: SURF.CONCRETE, 'concrete:plates': SURF.CONCRETE,
  'concrete:lanes': SURF.CONCRETE, sett: SURF.SETT, cobblestone: SURF.SETT,
  unhewn_cobblestone: SURF.SETT, stone: SURF.SETT, cobblestone_flattened: SURF.SETT,
  rock: SURF.SETT, paving_stones: SURF.CALCADA, calcada: SURF.CALCADA,
  'calçada': SURF.CALCADA, 'paving_stones:lanes': SURF.CALCADA, pebblestone: SURF.GRAVEL,
  gravel: SURF.GRAVEL, fine_gravel: SURF.GRAVEL, compacted: SURF.GRAVEL, ballast: SURF.GRAVEL,
  dirt: SURF.DIRT, earth: SURF.DIRT, ground: SURF.DIRT, mud: SURF.DIRT, unpaved: SURF.DIRT,
  clay: SURF.DIRT, grass: SURF.GRASS, grass_paver: SURF.GRASS, artificial_turf: SURF.GRASS,
  wood: SURF.WOOD, woodchips: SURF.WOOD, metal: SURF.METAL, sand: SURF.SAND,
});
const OLD_TOWNS = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.PORTO_HISTORIC, STYLE.COIMBRA, STYLE.EVORA_HISTORIC,
  STYLE.SINTRA_ROMANTIC, STYLE.AVEIRO_NOUVEAU, STYLE.BELEM]);
export const URBAN_LC = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.INDUSTRIAL,
  LC.CEMETERY, LC.SPORTS, LC.AIRPORT, LC.RAILWAY, LC.ROAD_SURFACE]);
export const FOREST_LC = new Set([LC.FOREST_CONIFER, LC.FOREST_BROADLEAF, LC.FOREST_MIXED,
  LC.CORK_OAK, LC.EUCALYPTUS]);
export const isWater = lc => lc === LC.SEA || lc === LC.WATER;
const isRail = cls => cls >= ROAD.RAIL && cls <= ROAD.SUBWAY;

export function bakedSourceTags(tags) {
  let selected;
  if (tags.historic === 'pillory') (selected ??= {}).historic = 'pillory';
  if (tags.wall === 'castle_wall') (selected ??= {}).wall = 'castle_wall';
  if (tags.man_made === 'windmill') (selected ??= {}).man_made = 'windmill';
  return selected ? { tags: selected } : undefined;
}

const FIELD_CLASSES = new Set([AREA.FARMLAND, AREA.VINEYARD, AREA.ORCHARD, AREA.FOREST, AREA.GRASS, AREA.SALT_PAN]);
export function parcelBearing(cls, ring) {
  if (!FIELD_CLASSES.has(cls)) return undefined;
  let longest = 0, angle = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i++) {
    const dx = ring[i][0] - ring[j][0], dy = ring[i][1] - ring[j][1];
    const lengthSq = dx * dx + dy * dy, candidate = (Math.atan2(dy, dx) + Math.PI) % Math.PI;
    if (lengthSq > longest || (lengthSq === longest && candidate < angle)) {
      longest = lengthSq;
      angle = candidate;
    }
  }
  return longest > 0 ? Math.round(angle * 255 / Math.PI) % 255 : undefined;
}

export function parcelHints(areas) {
  const byId = {};
  for (const { id, cls, tags } of areas) {
    if (!FIELD_CLASSES.has(cls)) continue;
    for (const key of ['crop', 'trees', 'produce', 'species']) {
      if (typeof tags[key] === 'string' && tags[key].trim()) (byId[id] ??= {})[key] = tags[key].trim();
    }
  }
  return byId;
}

export function roadSurface(tags, cls, { style, urban } = {}) {
  const explicit = SURFACES[tags.surface];
  if (explicit) return explicit;
  if (isRail(cls)) return SURF.GRAVEL;
  if (cls === ROAD.WALL || cls === ROAD.CITY_WALL) return SURF.SETT;
  if (cls === ROAD.RESIDENTIAL || cls === ROAD.LIVING_STREET) {
    if (OLD_TOWNS.has(style)) return SURF.SETT;
  }
  if (cls === ROAD.FOOTWAY || cls === ROAD.PEDESTRIAN || cls === ROAD.STEPS) {
    if (urban || OLD_TOWNS.has(style)) return SURF.CALCADA;
    return cls === ROAD.STEPS ? SURF.CONCRETE : SURF.DIRT;
  }
  if (cls === ROAD.PATH || cls === ROAD.TRACK || cls >= ROAD.RIVER) return SURF.DIRT;
  return SURF.ASPHALT;
}

export function mapLine(tags, context) {
  if (tags.route === 'ferry') return null;
  // A road with embedded tram tracks stays a road and carries RF.TRAM_TRACKS.
  const highway = HIGHWAYS[tags.highway];
  const wall = tags.barrier === 'city_wall' || tags.wall === 'city_wall' || tags.wall === 'castle_wall' ? ROAD.CITY_WALL :
    tags.barrier === 'wall' ? ROAD.WALL : undefined;
  const cls = highway ?? RAILWAYS[tags.railway] ?? AEROWAYS[tags.aeroway] ?? WATERWAYS[tags.waterway] ?? wall ??
    (tags.man_made === 'pier' ? ROAD.FOOTWAY : undefined);
  if (!cls) return null;
  let flags = 0;
  if (active(tags.bridge)) flags |= RF.BRIDGE;
  if (active(tags.tunnel) || tags.location === 'underground') flags |= RF.TUNNEL;
  if (active(tags.oneway)) flags |= RF.ONEWAY;
  if (highway && (tags.railway === 'tram' || active(tags.tram))) flags |= RF.TRAM_TRACKS;
  if (active(tags.lit)) flags |= RF.LIT;
  const left = tags['sidewalk:left'] ?? tags['sidewalk:both'] ?? tags.sidewalk;
  const right = tags['sidewalk:right'] ?? tags['sidewalk:both'] ?? tags.sidewalk;
  if (left === 'left' || left === 'both' || left === 'yes') flags |= RF.SIDEWALK_LEFT;
  if (right === 'right' || right === 'both' || right === 'yes') flags |= RF.SIDEWALK_RIGHT;
  if (active(tags.area) || active(tags['area:highway'])) flags |= RF.AREA_EDGE;
  const width = metres(tags.width);
  const lanes = Number.parseInt(tags.lanes, 10) || 0;
  const layer = Number.parseInt(tags.layer, 10) || 0;
  return {
    cls, width: Number.isFinite(width) && width > 0 ? width : ROAD_WIDTH[cls], flags,
    surface: tags.man_made === 'pier' && !SURFACES[tags.surface] ? SURF.WOOD : roadSurface(tags, cls, context),
    lanes: Math.max(0, Math.min(0xffffffff, lanes)), layer: Math.max(-0x80000000, Math.min(0x7fffffff, layer)),
    name: nameOf(tags.name),
  };
}

// Each area supplies a vector class, a raster class, and a priority. Stable feature-ID
// order resolves equal-priority overlaps. Broad land-use paints before local surfaces.
const AREA_TYPES = table({
  farmland: [AREA.FARMLAND, LC.FARMLAND, 10], vineyard: [AREA.VINEYARD, LC.VINEYARD, 11],
  orchard: [AREA.ORCHARD, LC.ORCHARD, 11], olive: [AREA.ORCHARD, LC.OLIVE_GROVE, 11],
  grass: [AREA.GRASS, LC.GRASS, 13], scrub: [AREA.SCRUB, LC.SCRUB, 14],
  sand: [AREA.SAND, LC.SAND, 17], beach: [AREA.BEACH, LC.SAND, 18],
  rock: [AREA.ROCK, LC.ROCK, 19], wetland: [AREA.WETLAND, LC.WETLAND, 21],
  forest: [AREA.FOREST, LC.FOREST_MIXED, 25], park: [AREA.PARK, LC.PARK, 31],
  garden: [AREA.GARDEN, LC.PARK, 32], playground: [AREA.PLAYGROUND, LC.PARK, 33],
  pitch: [AREA.PITCH, LC.SPORTS, 34], cemetery: [AREA.CEMETERY, LC.CEMETERY, 34],
  residential: [0, LC.RESIDENTIAL, 40], builtup: [0, LC.BUILTUP, 41],
  industrial: [AREA.INDUSTRIAL_YARD, LC.INDUSTRIAL, 42], railway: [AREA.RAILWAY_YARD, LC.RAILWAY, 43],
  airport: [0, LC.AIRPORT, 44], quarry: [AREA.INDUSTRIAL_YARD, LC.QUARRY, 45],
  construction: [AREA.CONSTRUCTION, LC.BUILTUP, 46], school: [AREA.SCHOOLYARD, LC.BUILTUP, 47],
  parking: [AREA.PARKING, LC.BUILTUP, 48], road: [AREA.ROAD_AREA, LC.ROAD_SURFACE, 49],
  plaza: [AREA.PLAZA, LC.PLAZA, 50], footway: [AREA.FOOTWAY_AREA, LC.PLAZA, 51],
  salt_pond: [AREA.SALT_PAN, LC.SALT_PAN, 55],
  water: [AREA.WATER, LC.WATER, 60], pool: [AREA.SWIMMING_POOL, LC.WATER, 61],
  marina: [AREA.MARINA, LC.WATER, 62], pier: [AREA.PIER, LC.DEFAULT, 0],
});
const NATURAL_AREAS = table({
  water: 'water', bay: 'water', wood: 'forest', scrub: 'scrub', heath: 'scrub',
  grassland: 'grass', sand: 'sand', beach: 'beach', shingle: 'beach', bare_rock: 'rock',
  scree: 'rock', wetland: 'wetland',
});
const LANDUSE_AREAS = table({
  farmland: 'farmland', farm: 'farmland', farmyard: 'farmland', allotments: 'farmland',
  vineyard: 'vineyard', orchard: 'orchard', grass: 'grass', meadow: 'grass', flowerbed: 'grass',
  forest: 'forest', cemetery: 'cemetery', residential: 'residential', retail: 'builtup',
  commercial: 'builtup', port: 'industrial', industrial: 'industrial', railway: 'railway',
  military: 'builtup', quarry: 'quarry', landfill: 'industrial', construction: 'construction',
  brownfield: 'construction', greenfield: 'grass', reservoir: 'water', basin: 'water',
  salt_pond: 'salt_pond', recreation_ground: 'park', village_green: 'park',
});
const LEISURE_AREAS = table({
  park: 'park', garden: 'garden', playground: 'playground', pitch: 'pitch', track: 'pitch',
  sports_centre: 'pitch', golf_course: 'pitch', stadium: 'pitch', swimming_pool: 'pool', marina: 'marina',
});
const AMENITY_AREAS = table({
  grave_yard: 'cemetery', school: 'school', kindergarten: 'school', college: 'school',
  university: 'school', parking: 'parking', parking_space: 'parking', marketplace: 'plaza',
});

export function mapArea(tags) {
  if (tags.area === 'no') return null;
  const highway = tags['area:highway'] || tags.highway;
  let type;
  if (tags.man_made === 'pier') type = 'pier';
  else if (tags.place === 'square' || highway === 'pedestrian') type = 'plaza';
  else if (highway === 'footway' || highway === 'path' || highway === 'cycleway' || highway === 'steps') type = 'footway';
  else if (tags['area:highway'] || HIGHWAYS[highway]) type = 'road';
  else if (tags.aeroway) type = 'airport';
  else if (tags.water || tags.waterway === 'riverbank') type = 'water';
  else type = NATURAL_AREAS[tags.natural] ?? LEISURE_AREAS[tags.leisure] ??
    AMENITY_AREAS[tags.amenity] ?? LANDUSE_AREAS[tags.landuse];
  if (type === 'orchard' && /(?:olive|olea)/i.test(tags.trees ?? tags.crop ?? tags.produce ?? '')) type = 'olive';
  const result = AREA_TYPES[type];
  if (!result) return null;
  let [cls, lc, priority] = result;
  if (type === 'forest') {
    const species = treeSpecies(tags);
    if (species === TREE.EUCALYPTUS) lc = LC.EUCALYPTUS;
    else if (species === TREE.CORK_OAK) lc = LC.CORK_OAK;
    else if ([TREE.CONIFER, TREE.MARITIME_PINE, TREE.STONE_PINE, TREE.CYPRESS].includes(species)) lc = LC.FOREST_CONIFER;
    else if (species !== undefined) lc = LC.FOREST_BROADLEAF;
  }
  return { cls, lc, priority, name: nameOf(tags.name) };
}

const SPECIES = [
  [/\b(pinus pinea|stone pine|pinheiro manso)\b/, TREE.STONE_PINE],
  [/\b(pinus pinaster|maritime pine|pinheiro bravo)\b/, TREE.MARITIME_PINE],
  [/\b(quercus suber|cork oak|sobreiro)\b/, TREE.CORK_OAK],
  [/\b(quercus (ilex|rotundifolia)|holm oak|azinheira)\b/, TREE.HOLM_OAK],
  [/\b(eucalyptus|eucalipto)\b/, TREE.EUCALYPTUS],
  [/\b(olea|olive|oliveira)\b/, TREE.OLIVE],
  [/\b(arecaceae|phoenix|washingtonia|chamaerops|trachycarpus|syagrus|livistona|archontophoenix|palms?|palmeiras?)\b/, TREE.PALM],
  [/\b(platanus|plane tree|platano)\b/, TREE.PLANE],
  [/\bjacaranda\b/, TREE.JACARANDA],
  [/\b(citrus|sweet orange|laranjeira)\b/, TREE.ORANGE],
  [/\b(chamaecyparis|thuja|cupressus|juniperus|taxus|cypress|cipreste)\b/, TREE.CYPRESS],
  [/\b(pinus|pines?|pinheiros?|pinaceae|cedrus|abies|picea|larix|pseudotsuga|tsuga|araucaria|casuarina)\b/, TREE.CONIFER],
  [/\b(sequoia|sequoiadendron|metasequoia|cryptomeria|taxodium|calocedrus|libocedrus)\b/, TREE.CONIFER],
  [/\b(castanea|sweet chestnut|castanheiro)\b/, TREE.CHESTNUT],
  [/\b(quercus|oak|carvalho)\b/, TREE.OAK],
  [/\b(populus|poplar|choupo)\b/, TREE.POPLAR],
  [/\b(laurus|persea|apollonias|laurel|loureiro)\b/, TREE.LAUREL],
  [/\b(celtis|cercis|tipuana|tilia|fraxinus|acer|melia|ginkgo|prunus|pyrus|grevillea|gleditsia|liquidambar|styphnolobium|ligustrum|koelreuteria|camellia|metrosideros|salix|alnus|betula|aesculus|fagus)\b/, TREE.BROADLEAF],
  [/\bchestnut\b/, TREE.CHESTNUT],
];

export function treeSpecies(tags) {
  for (const value of [tags.species, tags.genus, tags.trees]) {
    const name = normalizeName(value).replace(/[-_\s]+/g, ' ');
    if (!name) continue;
    for (const [pattern, species] of SPECIES) if (pattern.test(name)) return species;
  }
  if (tags.leaf_type === 'needleleaved') return TREE.CONIFER;
  if (tags.leaf_type === 'broadleaved') return TREE.BROADLEAF;
  return undefined;
}

export const PLACE_RANKS = table({
  city: PLACE.CITY, town: PLACE.TOWN, village: PLACE.VILLAGE, hamlet: PLACE.HAMLET,
  suburb: PLACE.SUBURB, neighbourhood: PLACE.NEIGHBOURHOOD, neighborhood: PLACE.NEIGHBOURHOOD,
  quarter: PLACE.QUARTER, locality: PLACE.LOCALITY, island: PLACE.ISLAND,
  isolated_dwelling: PLACE.ISOLATED_DWELLING, square: PLACE.SQUARE,
});
const AMENITY_POINTS = table({
  bench: PT.BENCH, fountain: PT.FOUNTAIN, waste_basket: PT.WASTE_BASKET,
  post_box: PT.POST_BOX, telephone: PT.TELEPHONE, recycling: PT.RECYCLING,
  pharmacy: PT.PHARMACY, fuel: PT.FUEL, parking_entrance: PT.PARKING_ENTRANCE, atm: PT.ATM,
  restaurant: PT.POI_FOOD, fast_food: PT.POI_FOOD, cafe: PT.POI_FOOD,
  bar: PT.POI_FOOD, pub: PT.POI_FOOD, food_court: PT.POI_FOOD, ice_cream: PT.POI_FOOD,
});
const HIGHWAY_POINTS = table({ street_lamp: PT.STREET_LAMP, bus_stop: PT.BUS_STOP, traffic_signals: PT.TRAFFIC_SIGNALS });
const RAILWAY_POINTS = table({ tram_stop: PT.TRAM_STOP, subway_entrance: PT.SUBWAY_ENTRANCE });
const MAN_MADE_POINTS = table({ lighthouse: PT.LIGHTHOUSE, windmill: PT.WINDMILL, cross: PT.CROSS });
const CARDINALS = table({ N: 0, NE: 45, E: 90, SE: 135, S: 180, SW: 225, W: 270, NW: 315 });

export function isShopPoint(tags) {
  return [tags.shop, tags.amenity, tags.craft, tags.office].some(active);
}

export function mapPoint(tags, regionalTree = TREE.BROADLEAF) {
  let kind, attr = 0;
  if (tags.natural === 'tree') {
    kind = PT.TREE;
    attr = treeSpecies(tags);
    if (attr === undefined) {
      const taxon = normalizeName(tags.species) || normalizeName(tags.genus);
      const unspecified = !taxon || /^(unknown|unidentified|unspecified|yes|no|nao identificad[ao])$/.test(taxon);
      attr = unspecified ? regionalTree : TREE.BROADLEAF;
    }
  } else if (tags.natural === 'peak') {
    kind = PT.PEAK;
    attr = Math.round(metres(tags.ele) || 0);
  } else if (PLACE_RANKS[tags.place] && nameOf(tags.name)) {
    kind = PT.PLACE_LABEL;
    attr = PLACE_RANKS[tags.place];
  } else {
    kind = RAILWAY_POINTS[tags.railway] ?? HIGHWAY_POINTS[tags.highway] ??
      AMENITY_POINTS[tags.amenity] ?? MAN_MADE_POINTS[tags.man_made];
    if (!kind && tags.public_transport === 'platform') kind = active(tags.tram) ? PT.TRAM_STOP : PT.BUS_STOP;
    if (!kind && (tags.historic === 'memorial' || tags.historic === 'monument')) kind = PT.MEMORIAL;
    if (!kind && tags.historic === 'pillory') kind = PT.POI_OTHER;
    if (tags.memorial === 'statue' || (tags.tourism === 'artwork' && tags.artwork_type === 'statue')) kind = PT.STATUE;
    if (!kind && tags.barrier === 'bollard') kind = PT.BOLLARD;
    if (!kind && tags.tourism === 'viewpoint') kind = PT.VIEWPOINT;
    if (!kind && tags.shop === 'kiosk') kind = PT.KIOSK;
    if (!kind && active(tags.shop)) kind = PT.POI_SHOP;
    if (!kind && (isShopPoint(tags) || active(tags.tourism))) kind = PT.POI_OTHER;
    if (kind === PT.STREET_LAMP && (tags.support === 'wall' || tags.location === 'wall')) attr = 1;
  }
  if (!kind) return null;
  attr ||= shopPointAttr(kind, tags);
  const direction = nameOf(tags.direction).toUpperCase();
  const value = CARDINALS[direction] ?? (direction ? Number(direction) : NaN);
  const dir = Number.isFinite(value) ? ((value % 360) + 360) % 360 : -1;
  return { kind, attr, dir, name: nameOf(tags.name) };
}
