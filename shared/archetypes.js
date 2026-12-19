import { ARCH, BF, MAT, ROOF, STYLE } from './enums.js';
import { encodeAppearanceCode } from './appearance-code.js';
import { hash32 } from './hash.js';
import { unproject } from './geo.js';
import { isCostaNova, localCeramicVariant, styleAt, styleAtLonLat, styleProfile } from './regions.js';
import { alentejoTownBuilding, alentejoTownProfile, eraFromTags, historicCentreArchetype, historicCentreAt,
  historicCentreEvidence, historicCentreHeightDisagrees, historicCentreProfile, regionalChurchProfile,
  regionalVernacularVariant, taviraTesouraSite, yearFromStartDate } from './style-data.js';

export { hash32 };

const buildingTypes = Object.freeze({
  apartments: ARCH.MODERN_APARTMENT, condominium: ARCH.MODERN_APARTMENT, dormitory: ARCH.MODERN_APARTMENT,
  house: ARCH.DETACHED_HOUSE, detached: ARCH.DETACHED_HOUSE, bungalow: ARCH.DETACHED_HOUSE,
  semidetached_house: ARCH.TERRACED_HOUSE, terrace: ARCH.TERRACED_HOUSE, townhouse: ARCH.TERRACED_HOUSE,
  farm: ARCH.RURAL_HOUSE, farmhouse: ARCH.RURAL_HOUSE, cabin: ARCH.RURAL_HOUSE, static_caravan: ARCH.RURAL_HOUSE,
  church: ARCH.CHURCH, cathedral: ARCH.CHURCH, basilica: ARCH.CHURCH, temple: ARCH.CHURCH,
  mosque: ARCH.CHURCH, synagogue: ARCH.CHURCH, shrine: ARCH.CHAPEL, chapel: ARCH.CHAPEL,
  castle: ARCH.FORTIFICATION, fort: ARCH.FORTIFICATION, bunker: ARCH.FORTIFICATION,
  palace: ARCH.PALACE, manor: ARCH.PALACE, monastery: ARCH.MONASTERY, convent: ARCH.MONASTERY,
  civic: ARCH.CIVIC, public: ARCH.CIVIC, government: ARCH.CIVIC, fire_station: ARCH.CIVIC,
  museum: ARCH.CIVIC, library: ARCH.CIVIC, prison: ARCH.CIVIC,
  office: ARCH.CONTEMPORARY, commercial: ARCH.CONTEMPORARY, skyscraper: ARCH.TOWER, tower: ARCH.TOWER,
  retail: ARCH.RETAIL_BOX, supermarket: ARCH.RETAIL_BOX, mall: ARCH.RETAIL_BOX, department_store: ARCH.RETAIL_BOX,
  warehouse: ARCH.INDUSTRIAL_SHED, industrial: ARCH.INDUSTRIAL_SHED, factory: ARCH.INDUSTRIAL_SHED,
  manufacture: ARCH.INDUSTRIAL_SHED, works: ARCH.INDUSTRIAL_SHED, service: ARCH.INDUSTRIAL_SHED,
  barn: ARCH.AGRICULTURAL, farm_auxiliary: ARCH.AGRICULTURAL, stable: ARCH.AGRICULTURAL,
  cowshed: ARCH.AGRICULTURAL, sty: ARCH.AGRICULTURAL, livestock: ARCH.AGRICULTURAL,
  slurry_tank: ARCH.AGRICULTURAL, silo: ARCH.AGRICULTURAL,
  garage: ARCH.GARAGE_SHED, garages: ARCH.GARAGE_SHED, shed: ARCH.GARAGE_SHED, hut: ARCH.GARAGE_SHED,
  allotment_house: ARCH.GARAGE_SHED, parking: ARCH.GARAGE_SHED, carport: ARCH.ROOF_ONLY,
  greenhouse: ARCH.GREENHOUSE, conservatory: ARCH.GREENHOUSE,
  sports_centre: ARCH.SPORTS_HALL, sports_hall: ARCH.SPORTS_HALL, stadium: ARCH.SPORTS_HALL,
  grandstand: ARCH.SPORTS_HALL, riding_hall: ARCH.SPORTS_HALL, swimming_pool: ARCH.SPORTS_HALL,
  train_station: ARCH.TRANSPORT, station: ARCH.TRANSPORT, transportation: ARCH.TRANSPORT,
  terminal: ARCH.TRANSPORT, hangar: ARCH.TRANSPORT,
  roof: ARCH.ROOF_ONLY, kiosk: ARCH.KIOSK, ruins: ARCH.RUIN, ruin: ARCH.RUIN, windmill: ARCH.WINDMILL,
  hotel: ARCH.HOTEL, hostel: ARCH.HOTEL, school: ARCH.SCHOOL, kindergarten: ARCH.SCHOOL,
  college: ARCH.SCHOOL, university: ARCH.SCHOOL, hospital: ARCH.HOSPITAL, clinic: ARCH.HOSPITAL,
  marketplace: ARCH.MARKET_HALL, market: ARCH.MARKET_HALL,
});

const amenities = Object.freeze({
  monastery: ARCH.MONASTERY, townhall: ARCH.CIVIC, courthouse: ARCH.CIVIC, library: ARCH.CIVIC,
  police: ARCH.CIVIC, fire_station: ARCH.CIVIC, post_office: ARCH.CIVIC, community_centre: ARCH.CIVIC,
  theatre: ARCH.CIVIC, cinema: ARCH.CIVIC, arts_centre: ARCH.CIVIC, prison: ARCH.CIVIC,
  hospital: ARCH.HOSPITAL, clinic: ARCH.HOSPITAL, school: ARCH.SCHOOL, kindergarten: ARCH.SCHOOL,
  college: ARCH.SCHOOL, university: ARCH.SCHOOL, public_bookcase: ARCH.KIOSK,
  marketplace: ARCH.MARKET_HALL, bus_station: ARCH.TRANSPORT, ferry_terminal: ARCH.TRANSPORT,
  fuel: ARCH.ROOF_ONLY, parking: ARCH.GARAGE_SHED,
});

const roofShapes = Object.freeze({
  flat: ROOF.FLAT, gabled: ROOF.GABLED, hipped: ROOF.HIPPED, pyramidal: ROOF.PYRAMIDAL,
  pyramidal_hipped: ROOF.PYRAMIDAL, skillion: ROOF.SKILLION, shed: ROOF.SKILLION, lean_to: ROOF.SKILLION,
  dome: ROOF.DOME, onion: ROOF.ONION, mansard: ROOF.MANSARD, gambrel: ROOF.GAMBREL,
  round: ROOF.ROUND, barrel: ROOF.ROUND, cone: ROOF.CONE, conical: ROOF.CONE,
  half_hipped: ROOF.HALF_HIPPED, saltbox: ROOF.GABLED, sawtooth: ROOF.SAWTOOTH, none: ROOF.NONE,
});

const materials = Object.freeze({
  plaster: MAT.PLASTER, stucco: MAT.PLASTER, render: MAT.PLASTER, lime: MAT.PLASTER, lime_plaster: MAT.PLASTER,
  azulejo: MAT.AZULEJO, tiles: MAT.AZULEJO, tile: MAT.AZULEJO, ceramic: MAT.AZULEJO,
  granite: MAT.GRANITE, schist: MAT.SCHIST, slate: MAT.SCHIST, limestone: MAT.LIMESTONE,
  sandstone: MAT.STONE, stone: MAT.STONE, masonry: MAT.STONE, rubble: MAT.STONE,
  brick: MAT.BRICK, bricks: MAT.BRICK, concrete: MAT.CONCRETE, reinforced_concrete: MAT.CONCRETE,
  glass: MAT.GLASS, mirror: MAT.GLASS, metal: MAT.METAL, steel: MAT.METAL, aluminium: MAT.METAL,
  aluminum: MAT.METAL, wood: MAT.WOOD, timber: MAT.WOOD, basalt: MAT.BASALT,
});

const historicStyles = new Set([
  STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO,
  STYLE.PORTO_HISTORIC, STYLE.COIMBRA, STYLE.SINTRA_ROMANTIC, STYLE.EVORA_HISTORIC,
  STYLE.AVEIRO_NOUVEAU, STYLE.BELEM,
]);
const modernStyles = new Set([STYLE.LISBOA_MODERN, STYLE.PORTO_MODERN, STYLE.SUBURBAN_GENERIC]);
const ruralStyles = new Set([
  STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_GRANITE, STYLE.BEIRA_SCHIST,
  STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE, STYLE.ALGARVE, STYLE.MADEIRA, STYLE.AZORES,
]);
const oneStorey = new Set([
  ARCH.INDUSTRIAL_SHED, ARCH.AGRICULTURAL, ARCH.GARAGE_SHED, ARCH.GREENHOUSE, ARCH.KIOSK,
  ARCH.RETAIL_BOX, ARCH.ROOF_ONLY, ARCH.SPORTS_HALL, ARCH.MARKET_HALL, ARCH.CHAPEL,
  ARCH.CHURCH, ARCH.RUIN, ARCH.WINDMILL,
]);

const directions = ['n', 'nne', 'ne', 'ene', 'e', 'ese', 'se', 'sse', 's', 'ssw', 'sw', 'wsw', 'w', 'wnw', 'nw', 'nnw'];
const fullDirections = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];

// CSS named opaque colours (including the grey spelling aliases).
const namedColors = Object.fromEntries((
  'aliceblue:f0f8ff antiquewhite:faebd7 aqua:00ffff aquamarine:7fffd4 azure:f0ffff beige:f5f5dc bisque:ffe4c4 black:000000 blanchedalmond:ffebcd blue:0000ff blueviolet:8a2be2 brown:a52a2a burlywood:deb887 cadetblue:5f9ea0 chartreuse:7fff00 chocolate:d2691e coral:ff7f50 cornflowerblue:6495ed cornsilk:fff8dc crimson:dc143c cyan:00ffff ' +
  'darkblue:00008b darkcyan:008b8b darkgoldenrod:b8860b darkgray:a9a9a9 darkgreen:006400 darkgrey:a9a9a9 darkkhaki:bdb76b darkmagenta:8b008b darkolivegreen:556b2f darkorange:ff8c00 darkorchid:9932cc darkred:8b0000 darksalmon:e9967a darkseagreen:8fbc8f darkslateblue:483d8b darkslategray:2f4f4f darkslategrey:2f4f4f darkturquoise:00ced1 darkviolet:9400d3 deeppink:ff1493 deepskyblue:00bfff dimgray:696969 dimgrey:696969 dodgerblue:1e90ff ' +
  'firebrick:b22222 floralwhite:fffaf0 forestgreen:228b22 fuchsia:ff00ff gainsboro:dcdcdc ghostwhite:f8f8ff gold:ffd700 goldenrod:daa520 gray:808080 green:008000 greenyellow:adff2f grey:808080 honeydew:f0fff0 hotpink:ff69b4 indianred:cd5c5c indigo:4b0082 ivory:fffff0 khaki:f0e68c lavender:e6e6fa lavenderblush:fff0f5 lawngreen:7cfc00 lemonchiffon:fffacd ' +
  'lightblue:add8e6 lightcoral:f08080 lightcyan:e0ffff lightgoldenrodyellow:fafad2 lightgray:d3d3d3 lightgreen:90ee90 lightgrey:d3d3d3 lightpink:ffb6c1 lightsalmon:ffa07a lightseagreen:20b2aa lightskyblue:87cefa lightslategray:778899 lightslategrey:778899 lightsteelblue:b0c4de lightyellow:ffffe0 lime:00ff00 limegreen:32cd32 linen:faf0e6 magenta:ff00ff maroon:800000 ' +
  'mediumaquamarine:66cdaa mediumblue:0000cd mediumorchid:ba55d3 mediumpurple:9370db mediumseagreen:3cb371 mediumslateblue:7b68ee mediumspringgreen:00fa9a mediumturquoise:48d1cc mediumvioletred:c71585 midnightblue:191970 mintcream:f5fffa mistyrose:ffe4e1 moccasin:ffe4b5 navajowhite:ffdead navy:000080 oldlace:fdf5e6 olive:808000 olivedrab:6b8e23 orange:ffa500 orangered:ff4500 orchid:da70d6 ' +
  'palegoldenrod:eee8aa palegreen:98fb98 paleturquoise:afeeee palevioletred:db7093 papayawhip:ffefd5 peachpuff:ffdab9 peru:cd853f pink:ffc0cb plum:dda0dd powderblue:b0e0e6 purple:800080 rebeccapurple:663399 red:ff0000 rosybrown:bc8f8f royalblue:4169e1 saddlebrown:8b4513 salmon:fa8072 sandybrown:f4a460 seagreen:2e8b57 seashell:fff5ee sienna:a0522d silver:c0c0c0 ' +
  'skyblue:87ceeb slateblue:6a5acd slategray:708090 slategrey:708090 snow:fffafa springgreen:00ff7f steelblue:4682b4 tan:d2b48c teal:008080 thistle:d8bfd8 tomato:ff6347 turquoise:40e0d0 violet:ee82ee wheat:f5deb3 white:ffffff whitesmoke:f5f5f5 yellow:ffff00 yellowgreen:9acd32'
).split(' ').map(entry => {
  const [name, hex] = entry.split(':');
  return [name, Number.parseInt(hex, 16)];
}));

function tag(value) {
  return String(value ?? '').trim().toLowerCase();
}

function tagged(value) {
  return value !== '' && !['no', 'false', '0', 'disused', 'abandoned', 'vacant', 'none'].includes(value);
}

function scalar(value) {
  const text = tag(value).replace(',', '.');
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN;
}

function metres(value) {
  const text = tag(value).replace(',', '.');
  const decimal = text.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))\s*(m|metres?|meters?|cm|mm|ft|feet|in)?$/);
  if (decimal) {
    const factors = { cm: .01, mm: .001, ft: .3048, feet: .3048, in: .0254 };
    return Number(decimal[1]) * (factors[decimal[2]] ?? 1);
  }
  const imperial = text.match(/^(\d+(?:\.\d+)?)\s*['′]\s*(?:(\d+(?:\.\d+)?)\s*["″]?)?$/);
  return imperial ? Number(imperial[1]) * .3048 + Number(imperial[2] ?? 0) * .0254 : NaN;
}

function colour(value) {
  for (let part of tag(value).split(';')) {
    part = part.trim();
    if (Object.hasOwn(namedColors, part)) return namedColors[part];
    if (/^#?[0-9a-f]{6}$/.test(part)) return Number.parseInt(part.replace(/^#/, ''), 16);
    if (/^#[0-9a-f]{3}$/.test(part)) return Number.parseInt([...part.slice(1)].map(c => c.repeat(2)).join(''), 16);
    if (/^#[0-9a-f]{6}ff$/.test(part)) return Number.parseInt(part.slice(1, 7), 16);
    if (/^#[0-9a-f]{3}f$/.test(part)) return Number.parseInt([...part.slice(1, 4)].map(c => c.repeat(2)).join(''), 16);
  }
  return -1;
}

function geometry(feature) {
  const ring = feature.rings?.[0] ?? [];
  const flat = typeof ring[0] === 'number';
  const stride = flat ? 2 : 1;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let sum = 0, perimeter = 0, longest = 0, dx = 0, dy = 0, vertices = 0;
  let previousX, previousY, firstX, firstY;
  function edge(x, y) {
    const xStep = x - previousX;
    const yStep = y - previousY;
    const length = Math.hypot(xStep, yStep);
    sum += (previousX - firstX) * (y - firstY) - (previousY - firstY) * (x - firstX);
    perimeter += length;
    if (length > longest) { longest = length; dx = xStep; dy = yStep; }
  }
  for (let i = 0; i < ring.length; i += stride) {
    const x = flat ? ring[i] : ring[i]?.[0];
    const y = flat ? ring[i + 1] : ring[i]?.[1];
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === previousX && y === previousY)) continue;
    if (vertices++) edge(x, y);
    else { firstX = x; firstY = y; }
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
    previousX = x; previousY = y;
  }
  if (vertices > 1) {
    if (previousX === firstX && previousY === firstY) vertices--;
    else edge(firstX, firstY);
  }
  const along = Math.atan2(dx, dy) * 180 / Math.PI;
  // Project onto the longest edge and its normal so rotated terraces keep their aspect ratio.
  let distanceU = 0, distanceV = 0;
  if (longest) {
    let loU = Infinity, hiU = -Infinity, loV = Infinity, hiV = -Infinity;
    for (let i = 0; i < ring.length; i += stride) {
      const x = (flat ? ring[i] : ring[i]?.[0]) - firstX;
      const y = (flat ? ring[i + 1] : ring[i]?.[1]) - firstY;
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const u = (x * dx + y * dy) / longest;
      const v = (y * dx - x * dy) / longest;
      loU = Math.min(loU, u); hiU = Math.max(hiU, u);
      loV = Math.min(loV, v); hiV = Math.max(hiV, v);
    }
    distanceU = hiU - loU; distanceV = hiV - loV;
  }
  const length = Math.max(distanceU, distanceV);
  const width = Math.min(distanceU, distanceV);
  return {
    area: Number.isFinite(feature.area) && feature.area >= 0 ? feature.area : Math.abs(sum / 2),
    perimeter: Number.isFinite(feature.perimeter) && feature.perimeter > 0 ? feature.perimeter : perimeter,
    centroid: feature.centroid ?? [(minX + maxX) / 2, (minY + maxY) / 2],
    width, vertices, aspect: length / Math.max(1, width), bearing: (along + (distanceV > distanceU ? 90 : 0) + 360) % 180,
  };
}

const residential = new Set([ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE, ARCH.TERRACED_HOUSE,
  ARCH.HISTORIC_TOWNHOUSE, ARCH.POMBALINE_BLOCK, ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY]);

function archetypeFor(tags, shape, style, ctx, year, explicitHeight, explicitLevels, material, censusOld) {
  const { area, perimeter, aspect, vertices } = shape;
  const building = tag(tags.building);
  const part = tag(tags['building:part']);
  const historic = tag(tags.historic);
  const amenity = tag(tags.amenity);
  const tourism = tag(tags.tourism);
  const density = Math.max(0, ctx.density || 0);
  const shared = Math.max(0, ctx.sharedWallRatio || 0);
  const compactness = perimeter ? 4 * Math.PI * area / (perimeter * perimeter) : 0;
  const attached = shared >= .24 || (density >= 40 && aspect >= 1.65 && compactness >= .35);
  const old = year < 1925 || (!Number.isFinite(year) && (historicStyles.has(style) || (attached && censusOld)));
  const datedModern = year >= 1965;
  const type = Object.hasOwn(buildingTypes, part) ? part : building;
  const explicit = Object.hasOwn(buildingTypes, type) ? buildingTypes[type] : undefined;

  if (tagged(tag(tags.ruins)) || ['ruins', 'ruin'].includes(historic) || explicit === ARCH.RUIN) return ARCH.RUIN;
  if (tag(tags.man_made) === 'windmill' || explicit === ARCH.WINDMILL) return ARCH.WINDMILL;
  if (historic === 'fort' || historic === 'city_gate' || (historic === 'tower' && year < 1900)) return ARCH.FORTIFICATION;
  if (historic === 'castle') return ['palace', 'manor', 'stately'].includes(tag(tags.castle_type)) ? ARCH.PALACE : ARCH.FORTIFICATION;
  if (historic === 'palace' || historic === 'manor') return ARCH.PALACE;
  if (historic === 'monastery' || historic === 'convent') return ARCH.MONASTERY;
  if (explicit === ARCH.CHURCH || explicit === ARCH.CHAPEL) return explicit;
  if (amenity === 'place_of_worship' || (tagged(tag(tags.religion)) && (explicit === undefined || explicit === ARCH.CIVIC))) {
    return area < 90 ? ARCH.CHAPEL : ARCH.CHURCH;
  }
  const institutional = Object.hasOwn(amenities, amenity) ? amenities[amenity] : undefined;
  if (explicit === ARCH.CIVIC && (building === 'public' || building === 'civic') && institutional !== undefined) return institutional;
  if (explicit !== undefined && ![ARCH.DETACHED_HOUSE, ARCH.TERRACED_HOUSE, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY].includes(explicit)) return explicit;
  if (institutional !== undefined) return institutional;
  if (tourism === 'hotel' || tourism === 'motel' || tourism === 'hostel') return ARCH.HOTEL;
  if (tourism === 'museum' || tourism === 'gallery') return ARCH.CIVIC;
  if (tagged(tag(tags.aeroway)) || tag(tags.railway) === 'station' || tag(tags.railway) === 'train_station') return ARCH.TRANSPORT;
  if (tag(tags.leisure) === 'sports_centre' || tag(tags.leisure) === 'stadium') return ARCH.SPORTS_HALL;
  if (explicitHeight >= 47 || explicitLevels >= 15) return ARCH.TOWER;
  if (explicit === ARCH.CONTEMPORARY || (material === MAT.GLASS && area >= 100)) return ARCH.CONTEMPORARY;
  const shop = tag(tags.shop);
  if (['supermarket', 'department_store', 'mall', 'wholesale', 'doityourself'].includes(shop) ||
      (tagged(shop) && area >= 450 && !attached)) return ARCH.RETAIL_BOX;
  // Narrow houses are common even where the mapped frontage is split into
  // several edges and a shared wall has no identical segment in the neighbour.
  if (style === STYLE.PORTO_HISTORIC && old && !part &&
      ['', 'yes', 'house', 'residential', 'terrace', 'apartments'].includes(building) &&
      area >= 32 && area <= 240 && shape.width >= 3 && shape.width <= 10 &&
      (attached || aspect >= 1.45)) return ARCH.HISTORIC_TOWNHOUSE;
  if (explicit === ARCH.MODERN_APARTMENT || (area >= 95 && !['detached', 'bungalow'].includes(building))) {
    if (style === STYLE.LISBOA_BAIXA_CHIADO && !datedModern && (area >= 85 || explicitLevels >= 3)) return ARCH.POMBALINE_BLOCK;
    if ((style === STYLE.LISBOA_AVENIDAS && (!Number.isFinite(year) || (year >= 1900 && year < 1965))) ||
        (style === STYLE.AVEIRO_NOUVEAU && year >= 1890 && year < 1935)) return ARCH.ART_DECO_APARTMENT;
    if (old && (attached || historicStyles.has(style) || (area < 280 && aspect > 1.3))) return ARCH.HISTORIC_TOWNHOUSE;
    if (explicit === ARCH.MODERN_APARTMENT || explicitLevels >= 4 ||
        (area >= 210 && (density >= 25 || modernStyles.has(style)))) return ARCH.MODERN_APARTMENT;
  }
  if (explicit === ARCH.TERRACED_HOUSE || (attached && area >= 24 && area < 360 && building !== 'detached')) {
    return old ? ARCH.HISTORIC_TOWNHOUSE : ARCH.TERRACED_HOUSE;
  }
  if (explicit === ARCH.DETACHED_HOUSE || (area >= 28 && area < 280)) {
    return ruralStyles.has(style) && density < 18 && (!datedModern || year < 1990) ? ARCH.RURAL_HOUSE : ARCH.DETACHED_HOUSE;
  }
  if (area > 0 && area < 28) return ARCH.GARAGE_SHED;
  if (area >= 550 && (tag(tags.landuse) === 'industrial' || (compactness > .55 && vertices <= 8 && density < 10))) return ARCH.INDUSTRIAL_SHED;
  return ARCH.GENERIC;
}

export function buildingStyleProfile(archetype, style, era = null, variant = '') {
  if (!era && !variant) {
    if (archetype === ARCH.POMBALINE_BLOCK) variant = 'pombaline';
    if (archetype === ARCH.ART_DECO_APARTMENT && style === STYLE.LISBOA_AVENIDAS) variant = 'art-deco';
    if (archetype === ARCH.MODERN_APARTMENT) variant = 'postwar-apartment';
    if (archetype === ARCH.CONTEMPORARY || archetype === ARCH.TOWER) variant = 'contemporary';
  }
  return styleProfile(style, era, variant);
}

export function floorHeights(archetype, style, area = 0, seed = 0, profile = buildingStyleProfile(archetype, style)) {
  if (archetype === ARCH.TOWER) return { floor: 3.35, ground: 4.6 };
  if (archetype === ARCH.INDUSTRIAL_SHED || archetype === ARCH.SPORTS_HALL || archetype === ARCH.TRANSPORT) {
    const height = 6 + Math.min(3.2, Math.sqrt(Math.max(0, area)) / 22) + (seed % 11) * .08;
    return { floor: height, ground: height };
  }
  const fixed = {
    [ARCH.CHURCH]: 7.5, [ARCH.CHAPEL]: 3.8, [ARCH.FORTIFICATION]: 4.2,
    [ARCH.AGRICULTURAL]: 4, [ARCH.GARAGE_SHED]: 2.45, [ARCH.GREENHOUSE]: 2.9,
    [ARCH.ROOF_ONLY]: 3.5, [ARCH.KIOSK]: 2.55, [ARCH.RUIN]: 2.6,
    [ARCH.RETAIL_BOX]: 5.5, [ARCH.WINDMILL]: 4.3, [ARCH.MARKET_HALL]: 5.8,
  }[archetype];
  return fixed ? { floor: fixed, ground: fixed } : { floor: profile.floors.upper, ground: profile.floors.ground };
}

function inferredLevels(archetype, style, area, seed) {
  if (oneStorey.has(archetype)) return 1;
  const r = (seed >>> 0) / 4294967296;
  area = Number.isFinite(area) ? area : 0;
  switch (archetype) {
    case ARCH.POMBALINE_BLOCK: return area >= 85 ? 4 + Number(r > .20) : 3 + Number(r > .30);
    case ARCH.HISTORIC_TOWNHOUSE:
      return style === STYLE.PORTO_HISTORIC ? 3 + Number(r > .20) + Number(area > 65 && r > .50) +
        Number(area > 95 && r > .88) :
        2 + Number(r > .27) + Number(area > 110 && r > .69);
    case ARCH.ART_DECO_APARTMENT: return 4 + Number(area > 120 && r > .20) + Number(area > 320 && r > .60);
    case ARCH.MODERN_APARTMENT: return 3 + Number(area > 115 && r > .18) + Number(area > 200 && r > .37) + Number(area > 370 && r > .56);
    case ARCH.CONTEMPORARY: return 2 + Number(area > 130) + Number(area > 300 && r > .32) + Number(area > 600 && r > .58);
    case ARCH.TOWER: return area < 110 ? 4 + Math.floor(r * 3) : 14 + Math.floor(r * 8);
    case ARCH.HOTEL: case ARCH.HOSPITAL: return 2 + Number(area > 150) + Number(area > 300 && r > .23) + Number(area > 750 && r > .64);
    case ARCH.FORTIFICATION: return 1 + Number(area > 55 && r > .21);
    case ARCH.PALACE: case ARCH.CIVIC: case ARCH.MONASTERY: case ARCH.SCHOOL:
      return 2 + Number(area > 230 && r > .49);
    case ARCH.RURAL_HOUSE:
      return 1 + Number(area > 55 && r > (style === STYLE.ALENTEJO_WHITE || style === STYLE.ALGARVE ? .84 : .39));
    default: return 1 + Number(area >= 58 && r > .35) + Number(archetype === ARCH.TERRACED_HOUSE && area > 105 && r > .79);
  }
}

export function estimateLevels(archetype, style, area, seed, profile = buildingStyleProfile(archetype, style)) {
  const levels = inferredLevels(archetype, style, area, seed);
  if (!residential.has(archetype) || !compatibleMassing(archetype, profile)) return levels;
  const [min, max] = profile.massing.storeys;
  return Math.max(min, Math.min(max, levels));
}

function compatibleMassing(archetype, profile) {
  const type = profile.massing.type;
  if (archetype === ARCH.POMBALINE_BLOCK) return /perimeter|tenement/.test(type);
  if (archetype === ARCH.ART_DECO_APARTMENT || archetype === ARCH.MODERN_APARTMENT)
    return /apartment|tenement|narrow-decorated-front/.test(type);
  if (archetype === ARCH.CONTEMPORARY) return type === 'offset-volumes';
  return !/apartment|perimeter|tenement/.test(type);
}

function forcedRoof(archetype) {
  if ([ARCH.CONTEMPORARY, ARCH.TOWER, ARCH.RETAIL_BOX, ARCH.RUIN].includes(archetype)) return ROOF.FLAT;
  if (archetype === ARCH.WINDMILL) return ROOF.CONE;
  if ([ARCH.CHURCH, ARCH.CHAPEL, ARCH.GREENHOUSE, ARCH.AGRICULTURAL, ARCH.INDUSTRIAL_SHED,
    ARCH.SPORTS_HALL, ARCH.MARKET_HALL].includes(archetype)) return ROOF.GABLED;
  if (archetype === ARCH.ROOF_ONLY || archetype === ARCH.FORTIFICATION) return ROOF.FLAT;
  return null;
}

export function roofOptionFor(profile, seed, shape = null, allowMansard = true) {
  const options = profile.roof.options;
  if (shape !== null) return options.find(option => option.shape === shape && (allowMansard || shape !== ROOF.MANSARD));
  if (options.length === 1) return allowMansard || options[0].shape !== ROOF.MANSARD ? options[0] : undefined;
  let total = 0;
  for (const option of options) if (allowMansard || option.shape !== ROOF.MANSARD) total += option.weight;
  let choice = hash32(seed, 0x726f6f66) % total;
  for (const option of options) {
    if (!allowMansard && option.shape === ROOF.MANSARD) continue;
    choice -= option.weight;
    if (choice < 0) return option;
  }
}

export function nominalRoofRise(shape, span, option, seed) {
  if (shape === ROOF.FLAT || shape === ROOF.NONE) return 0;
  const [min, max] = option?.pitch ?? [19, 28];
  const pitch = min + (max - min) * (hash32(seed, 0x70697463) / 4294967296);
  const tangent = Math.tan(pitch * Math.PI / 180);
  const rise = shape === ROOF.MANSARD ?
    span * (0.18 * tangent + 0.32 * Math.tan(15 * Math.PI / 180)) : span * 0.5 * tangent;
  return Math.max(.45, Math.min(3.4, rise));
}

function censusPeriod(value) {
  const period = /^(?:(before-))?(\d{4})(?:-(\d{4}))?$/.exec(value ?? '');
  if (!period) return {};
  const [, before, first, last] = period;
  if (last && Number(last) < Number(first)) return {};
  const start = before ? null : eraFromTags({ start_date: Number(first) });
  const end = last ? eraFromTags({ start_date: Number(last) }) : start;
  return { era: start === end ? start : null, old: Number(last ?? first) < 1925 };
}

function observedHeight(ctx, levels, nominal, roofHeight) {
  const { height, coverage, samples } = ctx.lidar ?? {};
  if (!Number.isFinite(height) || height < 2 || height > 80 || !(coverage >= .6 && coverage <= 1) ||
      !(Number.isInteger(samples) && samples >= 3)) return null;
  const wall = nominal.ground + (levels - 1) * nominal.floor;
  if (height < wall * .74 || height > (wall + roofHeight) * 1.26) return null;
  return height;
}

function roofDirectionFor(tags, shape) {
  const text = tag(tags['roof:direction']).replace(/[°º]$/, '').trim();
  const compass = directions.indexOf(text);
  if (compass >= 0) return compass * 22.5;
  const fullCompass = fullDirections.indexOf(text.replace(/[\s-]/g, ''));
  if (fullCompass >= 0) return fullCompass * 45;
  const degrees = scalar(text);
  if (Number.isFinite(degrees) && degrees >= 0 && degrees <= 360) return degrees % 360;
  if (tag(tags['roof:orientation']) === 'across' && shape.width > 0) return shape.bearing;
  return -1;
}

export function classifyBuilding(feature, ctx = {}) {
  const tags = feature.tags ?? {};
  const shape = geometry(feature);
  let { lon, lat } = ctx;
  if ((!Number.isFinite(lon) || !Number.isFinite(lat)) && ctx.zone === 0 && shape.centroid.every(Number.isFinite)) {
    [lon, lat] = unproject(ctx.zone, ...shape.centroid);
  }
  const style = Number.isFinite(lon) && Number.isFinite(lat) ?
    styleAtLonLat(lon, lat) : styleAt(ctx.zone, ...shape.centroid);
  const seed = hash32(feature.id);
  const year = yearFromStartDate(tags.start_date) ?? NaN;
  const explicitEra = eraFromTags(tags);
  const explicitHeight = metres(tags.height);
  const explicitLevels = scalar(tags['building:levels'] ?? tags.levels);
  const minLevel = scalar(tags['building:min_level']);
  const minHeightTag = metres(tags.min_height);
  const roofLevels = scalar(tags['roof:levels']);
  const roofHeightTag = metres(tags['roof:height']);
  const materialTag = tag(tags['building:material']).split(';')[0].trim();
  let material = Object.hasOwn(materials, materialTag) ? materials[materialTag] : MAT.AUTO;
  const census = censusPeriod(ctx.bgri?.epoch);
  const isPart = tagged(tag(tags['building:part']));
  const specialized = isPart || ctx.landmark || ctx.outlineHasParts;
  let measuredHeight = explicitHeight > 0;
  const measuredLevels = explicitLevels >= 0;
  let archetype = archetypeFor(tags, shape, style, ctx, year, explicitHeight, explicitLevels, material,
    !specialized && !measuredLevels && !measuredHeight && census.old);
  const [e, n] = shape.centroid;
  const centre = !specialized && !(minHeightTag > 0) && !(minLevel > 0)
    ? historicCentreAt(style, ctx.zone ?? 0, e, n, ctx.landcover) : undefined;
  const historic = tagged(tag(tags.historic)) || tagged(tag(tags.heritage)) || year < 1915;
  const centreEvidence = centre && historicCentreEvidence(centre, e, n);
  const townArch = centre && historicCentreArchetype(archetype, material, {
    ...centreEvidence, area: shape.area, historic,
    levels: measuredLevels ? explicitLevels : measuredHeight ? Math.ceil(explicitHeight / 3.65) :
      inferredLevels(archetype, style, shape.area, seed),
    year, era: explicitEra,
  });
  const inferredHeight = townArch !== undefined && (!centreEvidence.minho || centreEvidence.square) && measuredHeight &&
    measuredLevels && historicCentreHeightDisagrees(explicitHeight, explicitLevels);
  if (inferredHeight) measuredHeight = false;
  if (townArch !== undefined) archetype = townArch;
  const ordinary = !specialized && residential.has(archetype) && archetype !== ARCH.CONTEMPORARY;
  const usePriors = ordinary && !measuredLevels && !measuredHeight && !(minHeightTag > 0) && !(minLevel > 0);
  // The census period is a block-wide prior. Keep it from becoming a
  // building-specific veto when the old-town profile is read back.
  const era = explicitEra ?? (usePriors && townArch === undefined ? census.era : null);
  const { municipality, freguesia: parish } = ctx.caop ?? {};
  let variant = '';
  if (style === STYLE.AVEIRO_NOUVEAU && shape.area < 210 && isCostaNova(lon, lat) &&
      [ARCH.DETACHED_HOUSE, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE].includes(archetype) &&
      (material === MAT.WOOD || material === MAT.AUTO)) {
    variant = 'costa-nova-palheiro';
    material = MAT.WOOD;
  } else if (ordinary && archetype !== ARCH.MODERN_APARTMENT && shape.area >= 28 && shape.area <= 500 &&
      (!Number.isFinite(year) || (year >= 1850 && year < 1940))) {
    variant = localCeramicVariant(ctx.zone ?? 0, ...shape.centroid, lon, lat, municipality);
  }
  if (!variant && style === STYLE.ALGARVE && ordinary && shape.area < 180 &&
      lon >= -7.847 && lon <= -7.838 && lat >= 37.023 && lat <= 37.03 &&
      (!parish || tag(parish).normalize('NFD').replace(/\p{M}/gu, '') === 'olhao') &&
      (!Number.isFinite(year) || year < 1960)) variant = 'olhao-terrace';
  if (!variant && archetype === ARCH.POMBALINE_BLOCK && year >= 1870 && year < 1930 &&
      shape.area >= 95 && shape.aspect >= 1.25 && ((ctx.sharedWallRatio ?? 0) >= .18 || explicitLevels >= 4)) {
    variant = 'gaioleiro';
  }
  if (!variant && !specialized && !(minHeightTag > 0) && !(minLevel > 0)) {
    variant = regionalVernacularVariant({
      zone: ctx.zone, e, n, style, archetype, area: shape.area, levels: explicitLevels,
      era: explicitEra, name: tags.name, material, landcover: ctx.landcover, density: ctx.density,
      sharedWallRatio: ctx.sharedWallRatio, historic: tag(tags.historic),
      roofMaterial: tag(tags['roof:material']),
    });
  }
  const worship = !variant && regionalChurchProfile(archetype, style);
  if (worship && material === MAT.AUTO) material = MAT.PLASTER;
  const town = !specialized && !variant && alentejoTownBuilding(archetype, material, era)
    ? alentejoTownProfile(style, ...shape.centroid, ctx.density >= 18 &&
      (archetype === ARCH.HISTORIC_TOWNHOUSE || tagged(tag(tags.historic)) || year < 1960)) : undefined;
  const profile = variant ? buildingStyleProfile(archetype, style, era, variant) :
    townArch !== undefined ? historicCentreProfile(centre, material, seed, e, n) :
      worship ?? town ?? buildingStyleProfile(archetype, style, era, variant);
  const storeys = floorHeights(archetype, style, shape.area, seed, profile);
  const roofTag = tag(tags['roof:shape']).replace(/[\s-]+/g, '_');
  const mappedRoof = Object.hasOwn(roofShapes, roofTag);
  const tesoura = !specialized && !mappedRoof && !tagged(tag(tags['roof:material'])) &&
    taviraTesouraSite(ctx.zone, e, n, style, archetype, shape.area, explicitLevels, explicitEra, material);
  const preferredShape = mappedRoof ? roofShapes[roofTag] :
    tesoura ? ROOF.HIPPED : variant === 'santana-thatch' ? ROOF.GABLED : forcedRoof(archetype);
  const option = roofOptionFor(profile, seed, preferredShape, preferredShape !== null ||
    (shape.area >= 85 && 4 * Math.PI * shape.area >= .42 * shape.perimeter ** 2 && shape.vertices <= 10));
  const roofShape = preferredShape ?? option?.shape ?? ROOF.HIPPED;
  const isFlat = roofShape === ROOF.FLAT || roofShape === ROOF.NONE;
  const span = shape.width || Math.sqrt(shape.area);
  const thatchedFrame = variant === 'santana-thatch' && roofShape === ROOF.GABLED && !(explicitLevels > 1) && !measuredHeight;
  const pitchedHeight = thatchedFrame ? Math.min(5.2, Math.max(1.7, span * .79)) :
    tesoura ? nominalRoofRise(roofShape, Math.min(span, 6), { pitch: [33, 41] }, seed) :
      nominalRoofRise(roofShape, span, option, seed);
  let roofHeight = isFlat ? 0 : (roofHeightTag >= 0 && Number.isFinite(roofHeightTag) ? roofHeightTag :
    roofLevels >= 0 && Number.isFinite(roofLevels) ? roofLevels * storeys.floor * .8 : pitchedHeight);
  const roofOnly = archetype === ARCH.ROOF_ONLY;
  const estimated = inferredHeight || !measuredHeight && !measuredLevels;
  let levels = measuredLevels ? Math.min(65535, Math.ceil(explicitLevels)) :
    measuredHeight ?
      Math.max(roofOnly ? 0 : 1, Math.min(65535, 1 + Math.round((explicitHeight - roofHeight - storeys.ground) / storeys.floor))) :
      estimateLevels(archetype, style, shape.area, seed, profile);
  const floorsEst = ctx.bgri?.floorsEst;
  if (usePriors && Number.isFinite(floorsEst) && floorsEst >= 1 && floorsEst <= 100) {
    const suggested = levels + Math.sign(Math.round(floorsEst) - levels);
    const [min, max] = profile.massing.storeys;
    if (!compatibleMassing(archetype, profile) || (suggested >= min && suggested <= max)) levels = suggested;
  }
  const impliedMin = minLevel >= 1 && Number.isFinite(minLevel) ? storeys.ground + (minLevel - 1) * storeys.floor : 0;
  let minHeight = minHeightTag >= 0 && Number.isFinite(minHeightTag) ? minHeightTag : impliedMin;
  if (!Number.isFinite(explicitLevels) && !Number.isFinite(explicitHeight) && impliedMin > 0) {
    levels = Math.min(65535, Math.max(levels, Math.ceil(minLevel) + 1));
  }
  const wallHeight = thatchedFrame ? .32 : levels === 0 ? (roofOnly || roofHeight > 0 ? .25 : storeys.ground) :
    storeys.ground + (Math.max(1, Number.isFinite(explicitLevels) ? explicitLevels : levels) - 1) * storeys.floor;
  let height = measuredHeight ? explicitHeight : (usePriors ? observedHeight(ctx, levels, storeys, roofHeight) : null) ??
    (Math.max(wallHeight, minHeight + .25) + roofHeight);
  // Keep pathological measurements representable by the tile codec and the mesh.
  height = Math.min(3000, Math.max(.01, height));
  minHeight = Math.min(minHeight, Math.max(0, height - .01));
  roofHeight = Math.min(roofHeight, Math.max(0, height - minHeight - (roofOnly ? .01 : Math.min(.25, height * .25))));
  if (roofOnly && minHeight === 0) minHeight = Math.max(0, height - roofHeight - .22);

  let flags = estimated ? BF.HEIGHT_ESTIMATED : 0;
  if (isPart) flags |= BF.PART;
  const amenity = tag(tags.amenity);
  if (ctx.hasShops || tagged(tag(tags.shop)) || tagged(tag(tags.craft)) ||
      ['cafe', 'restaurant', 'bar', 'pub', 'fast_food', 'pharmacy', 'bank', 'ice_cream'].includes(amenity)) flags |= BF.HAS_SHOPS;
  if (historic || [ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE].includes(archetype)) flags |= BF.HISTORIC;
  if (tag(tags.location) === 'underground' || (explicitLevels < 0 && !(explicitHeight > 0)) ||
      (scalar(tags.layer) < 0 && tag(tags.tunnel) === 'yes')) flags |= BF.UNDERGROUND;
  if (ctx.landmark) flags |= BF.LANDMARK;
  if (ctx.outlineHasParts) flags |= BF.OUTLINE_HAS_PARTS;
  const appearanceCode = encodeAppearanceCode(era, variant);
  return {
    archetype, style, material, roofShape, roofHeight, roofDirection: roofDirectionFor(tags, shape),
    height, minHeight, levels, facadeColor: colour(tags['building:colour'] ?? tags.colour),
    roofColor: colour(tags['roof:colour']), flags,
    ...(appearanceCode ? { appearanceCode } : {}),
    ...(era ? { appearanceEra: era } : {}),
    ...(variant ? { appearanceVariant: variant } : {}),
  };
}
