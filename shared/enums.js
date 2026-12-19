// Shared numeric enums. CONTRACT FILE — owned by the architect (Claude).
// Workers must NOT edit this file. If you need a new value, list it in your NOTES.md
// under "Enum requests"; until it is added, map to the closest existing value.
// Isomorphic ES module: runs unchanged in Node 24 and in browsers.

export const ZONE = Object.freeze({
  MAINLAND: 0,   // PT-TM06 / ETRS89 (EPSG:3763)
  MADEIRA: 1,    // Madeira + Porto Santo
  AZORES_W: 2,   // Flores, Corvo
  AZORES_C: 3,   // Faial, Pico, Sao Jorge, Graciosa, Terceira
  AZORES_E: 4,   // Sao Miguel, Santa Maria
});

// Tile pyramid. Level L tile side in metres. L0 is full detail.
export const TILE_SIZE = Object.freeze([512, 2048, 8192, 32768]);
export const TERRAIN_N = 129;   // terrain samples per side, every level (edges inclusive)
export const LANDCOVER_N = 128; // landcover cells per side, every level

// Landcover raster classes (u8)
export const LC = Object.freeze({
  DEFAULT: 0, SEA: 1, WATER: 2, BUILTUP: 3, RESIDENTIAL: 4, GRASS: 5,
  FOREST_CONIFER: 6, FOREST_BROADLEAF: 7, FOREST_MIXED: 8, SCRUB: 9,
  FARMLAND: 10, VINEYARD: 11, ORCHARD: 12, OLIVE_GROVE: 13, SAND: 14,
  ROCK: 15, WETLAND: 16, PARK: 17, INDUSTRIAL: 18, CEMETERY: 19,
  SPORTS: 20, AIRPORT: 21, RAILWAY: 22, QUARRY: 23, CORK_OAK: 24, PLAZA: 25,
  EUCALYPTUS: 26, SALT_PAN: 27, ROAD_SURFACE: 28,
});

// Building archetypes (u8). Geometry/massing family; regional look comes from STYLE.
export const ARCH = Object.freeze({
  GENERIC: 0, POMBALINE_BLOCK: 1, HISTORIC_TOWNHOUSE: 2, ART_DECO_APARTMENT: 3,
  MODERN_APARTMENT: 4, CONTEMPORARY: 5, TOWER: 6, DETACHED_HOUSE: 7,
  RURAL_HOUSE: 8, TERRACED_HOUSE: 9, CHURCH: 10, CHAPEL: 11, FORTIFICATION: 12,
  PALACE: 13, CIVIC: 14, RETAIL_BOX: 15, INDUSTRIAL_SHED: 16, AGRICULTURAL: 17,
  GARAGE_SHED: 18, GREENHOUSE: 19, SPORTS_HALL: 20, TRANSPORT: 21, RUIN: 22,
  WINDMILL: 23, ROOF_ONLY: 24, KIOSK: 25, MONASTERY: 26, HOTEL: 27, SCHOOL: 28,
  HOSPITAL: 29, MARKET_HALL: 30,
});

// Regional style palettes (u8)
export const STYLE = Object.freeze({
  DEFAULT: 0, LISBOA_BAIXA_CHIADO: 1, LISBOA_ALFAMA_MOURARIA: 2, LISBOA_BAIRRO_ALTO: 3,
  LISBOA_AVENIDAS: 4, LISBOA_MODERN: 5, PORTO_HISTORIC: 6, PORTO_MODERN: 7,
  COIMBRA: 8, MINHO_GRANITE: 9, TRAS_OS_MONTES: 10, BEIRA_SCHIST: 11,
  BEIRA_GRANITE: 12, CENTRO_LITORAL: 13, OESTE_RIBATEJO: 14, ALENTEJO_WHITE: 15,
  ALGARVE: 16, MADEIRA: 17, AZORES: 18, SINTRA_ROMANTIC: 19, SUBURBAN_GENERIC: 20,
  AVEIRO_NOUVEAU: 21, EVORA_HISTORIC: 22, BELEM: 23,
});

// Wall material (u8). AUTO = let the style decide.
export const MAT = Object.freeze({
  AUTO: 0, PLASTER: 1, AZULEJO: 2, GRANITE: 3, SCHIST: 4, LIMESTONE: 5, BRICK: 6,
  CONCRETE: 7, GLASS: 8, METAL: 9, WOOD: 10, BASALT: 11, STONE: 12,
});

// Roof shapes (u8)
export const ROOF = Object.freeze({
  FLAT: 0, GABLED: 1, HIPPED: 2, PYRAMIDAL: 3, SKILLION: 4, DOME: 5, ONION: 6,
  MANSARD: 7, GAMBREL: 8, ROUND: 9, CONE: 10, HALF_HIPPED: 11, SAWTOOTH: 12,
  NONE: 13,
});

// Building flags (bitfield)
export const BF = Object.freeze({
  PART: 1,            // building:part (render it)
  HAS_SHOPS: 2,       // shop/amenity POI inside footprint -> shopfront ground floor
  LANDMARK: 4,        // replaced by a landmark model; do not render procedurally
  OUTLINE_HAS_PARTS: 8, // outline that has parts -> do not render (parts carry geometry)
  HISTORIC: 16,
  HEIGHT_ESTIMATED: 32, // no height/levels tags; height came from heuristics
  UNDERGROUND: 64,      // do not render
});

// Linear features (u8): roads, rails, waterways, walls
export const ROAD = Object.freeze({
  MOTORWAY: 1, TRUNK: 2, PRIMARY: 3, SECONDARY: 4, TERTIARY: 5, UNCLASSIFIED: 6,
  RESIDENTIAL: 7, LIVING_STREET: 8, SERVICE: 9, PEDESTRIAN: 10, FOOTWAY: 11,
  CYCLEWAY: 12, PATH: 13, STEPS: 14, TRACK: 15, LINK: 16,
  RAIL: 20, TRAM: 21, LIGHT_RAIL: 22, NARROW_GAUGE: 23, FUNICULAR: 24, SUBWAY: 25,
  RUNWAY: 30, TAXIWAY: 31,
  RIVER: 40, STREAM: 41, CANAL: 42, DRAIN: 43,
  WALL: 50, CITY_WALL: 51,
});

// Linear feature flags (bitfield)
export const RF = Object.freeze({
  BRIDGE: 1, TUNNEL: 2, ONEWAY: 4, TRAM_TRACKS: 8, LIT: 16,
  SIDEWALK_LEFT: 32, SIDEWALK_RIGHT: 64, AREA_EDGE: 128,
});

// Surfaces (u8). UNKNOWN = resolve from class + region.
export const SURF = Object.freeze({
  UNKNOWN: 0, ASPHALT: 1, CONCRETE: 2, SETT: 3, CALCADA: 4, GRAVEL: 5, DIRT: 6,
  GRASS: 7, WOOD: 8, METAL: 9, SAND: 10,
});

// Vector areas, L0 only (u8)
export const AREA = Object.freeze({
  PLAZA: 1, PARKING: 2, WATER: 3, PARK: 4, GRASS: 5, GARDEN: 6, PLAYGROUND: 7,
  PITCH: 8, BEACH: 9, FOREST: 10, FARMLAND: 11, CEMETERY: 12, INDUSTRIAL_YARD: 13,
  RAILWAY_YARD: 14, SAND: 15, SWIMMING_POOL: 16, FOOTWAY_AREA: 17, MARINA: 18,
  PIER: 19, VINEYARD: 20, ORCHARD: 21, SCRUB: 22, ROCK: 23, WETLAND: 24,
  SCHOOLYARD: 25, CONSTRUCTION: 26, SALT_PAN: 27, ROAD_AREA: 28,
});

// Point features (u8)
export const PT = Object.freeze({
  TREE: 1, STREET_LAMP: 2, BENCH: 3, BUS_STOP: 4, TRAM_STOP: 5, FOUNTAIN: 6,
  TRAFFIC_SIGNALS: 7, WASTE_BASKET: 8, KIOSK: 9, STATUE: 10, MEMORIAL: 11,
  POI_SHOP: 12, POI_FOOD: 13, POI_OTHER: 14, SUBWAY_ENTRANCE: 15,
  PLACE_LABEL: 16, PEAK: 17, BOLLARD: 18, POST_BOX: 19, TELEPHONE: 20,
  RECYCLING: 21, PHARMACY: 22, FUEL: 23, VIEWPOINT: 24, LIGHTHOUSE: 25,
  WINDMILL: 26, CROSS: 27, PARKING_ENTRANCE: 28, ATM: 29,
});

// Tree species for PT.TREE attr (u8)
export const TREE = Object.freeze({
  BROADLEAF: 0, CONIFER: 1, STONE_PINE: 2, MARITIME_PINE: 3, EUCALYPTUS: 4,
  CORK_OAK: 5, HOLM_OAK: 6, OLIVE: 7, PALM: 8, PLANE: 9, JACARANDA: 10,
  ORANGE: 11, CYPRESS: 12, CHESTNUT: 13, OAK: 14, POPLAR: 15, LAUREL: 16,
});

// Place label rank for PT.PLACE_LABEL attr
export const PLACE = Object.freeze({
  CITY: 1, TOWN: 2, VILLAGE: 3, HAMLET: 4, SUBURB: 5, NEIGHBOURHOOD: 6,
  QUARTER: 7, LOCALITY: 8, ISLAND: 9, ISOLATED_DWELLING: 10, SQUARE: 11,
});

export function enumName(table, value) {
  for (const k in table) if (table[k] === value) return k;
  return String(value);
}
