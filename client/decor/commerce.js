import { ARCH, AREA, BF, MAT, PLACE, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { floorHeights } from '../../shared/archetypes.js';
import { hash32 } from '../../shared/hash.js';
import { piece } from './batches.js';
import { fold, shopKind } from './poi.js';
import { insidePolygon, wallAt } from './sites.js';
import { placeTerrace } from './terrace.js';
import { weeklyHours } from './trading.js';
import { placeDoorBench, placeVillageSign, regionalTown, stripDoor, villageContext, villageLettering } from './village.js';
import { placeShopPot } from './plantings.js';

const paint = {
  barber: 0x30485c, pastry: 0x68423a, cafe: 0x34564b,
  pharmacy: 0x226749, post: 0xb12c22, atm: 0x315377, tasca: 0x7d3432,
  restaurant: 0x35312d, butcher: 0x823538, grocery: 0x3e6042, florist: 0x655262,
  tobacconist: 0x673a2b, kiosk: 0x30574e, shop: 0x443f38,
};
const pedestrian = road => road.cls === ROAD.PEDESTRIAN;
const dining = new Set(['cafe', 'pastry', 'restaurant', 'tasca']);
const outdoorTables = tags => ['yes','terrace','patio','sidewalk','street'].includes(tags?.outdoor_seating);
// Decoded tiles can carry a shop name without any brand metadata. In
// historic districts keep opaque names off the sign unless the source
// supplies tags. Reserve the original atlas slot to keep placement stable.
const tradeName = /\b(farmacia|drogaria|retrosaria|mercearia|minimercado|pastelaria|confeitaria|padaria|cafe|cafeteria|restaurante|tasca|taberna|taverna|cervejaria|bar|livraria|papelaria|florista|talho|barbearia|cabeleireiro|ourivesaria|joalharia|relojoaria|optica|otica|tecidos|modas|antiquarios|sapataria|chapelaria|camisaria|bazar|tabacaria|cutelaria|cutelarias|perfumaria|alfaiate|loja|armazem|casa)\b/;
export function label(anchor, theme, title, subtitle, w, height, horizontal = false) {
  return { ...anchor, theme, title, subtitle, w, height, horizontal };
}

function titleFor(point, kind) {
  const title = point.name?.trim() || '';
  if (!title) return '';
  if (kind === 'post') return title?.replace(/\bCTT\b/gi, '').replace(/^[\s–—-]+|[\s–—-]+$/g, '') || '';
  if (kind === 'atm') return title?.replace(/\b(multibanco|atm)\b/gi, '').replace(/^[\s–—-]+|[\s–—-]+$/g, '') || '';
  return title;
}

function floorAnchor(sites, front, h, offset = 0, depth = .08) {
  const anchor = wallAt(front.wall, front.offset + offset, depth);
  return { ...anchor, h: sites.ground(anchor.x, anchor.y, h) };
}

function anchorsClear(sites, anchor, clearance) {
  for (const [dx, dy] of [[0, 0], [clearance, 0], [-clearance, 0], [0, clearance], [0, -clearance]]) {
    const x = anchor.x + dx, y = anchor.y + dy;
    if (!sites.inside(x, y, .02) || sites.buildingAt(x, y)) return false;
    const road = sites.roadAt(x, y, 14, route => route.cls < ROAD.PEDESTRIAN);
    if (road && road.d2 < (road.segment.route.width / 2 + .12) ** 2) return false;
  }
  return true;
}

function menu(sites, out, front, h, color) {
  const shift = front.wall.length - front.offset > 3 ? 1.22 : -1.22;
  const anchor = floorAnchor(sites, front, h, shift, .58);
  if (!anchorsClear(sites, anchor, .28)) return;
  out.add('menu', [
    piece(anchor, 'box', 0, .52, 0, .48, .82, .09, color),
    piece(anchor, 'box', -.21, .1, -.06, .055, .20, .22, 0x8c644b),
    piece(anchor, 'box', .21, .1, -.06, .055, .20, .22, 0x8c644b),
  ], [label({ ...wallAt(front.wall, front.offset + shift, .632), h: anchor.h + .56 },
    'menu', 'Ementa', 'Prato do dia', .39, .66)]);
}

function kiosk(sites, out, point, kind, color, tags) {
  const road = sites.roadAt(point.x, point.y, 22);
  const route = road?.segment.route;
  const yaw = point.dir >= 0 ? Math.PI - point.dir * Math.PI / 180 :
    (road ? Math.atan2(road.x - point.x, point.y - road.y) : 0);
  const anchor = { x: point.x, y: point.y, yaw, h: sites.ground(point.x, point.y, point.z) };
  if (!anchorsClear(sites, anchor, .45)) return;
  const model = [];
  // A mapped PT.KIOSK already has a body in W08; the stand is independent.
  if (point.kind !== PT.KIOSK) {
    model.push(piece(anchor, 'cylinder', 0, .72, 0, 2.1, 1.44, 2.1, color),
      piece(anchor, 'cylinder', 0, 1.88, 0, 2.04, .8, 2.04, 0x455754),
      piece(anchor, 'cone', 0, 2.47, 0, 2.5, .65, 2.5, 0x28463e),
      piece(anchor, 'box', 0, 1.17, 1.04, 1.64, .1, .34, 0xc29665),
      piece(anchor, 'box', 0, 1.65, 1.028, 1.55, .81, .10, 0x8fafa4));
  }
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const placard = { ...anchor, x: anchor.x + s * 1.14, y: anchor.y - c * 1.14, h: anchor.h + 2.15 };
  out.add('kiosk', model, [label(placard, 'heritage', titleFor(point, kind), '', 1.43, .28)], '',
    { kind: 'kiosk', anchor, modern: hash32(point.id) % 3 === 0, radius: point.kind === PT.KIOSK ? 1.48 : 1.05 });
  if (point.kind === PT.KIOSK || /\b(jornal|tabacaria|imprensa)\b/.test(fold(point.name))) {
    const stand = { ...anchor, x: anchor.x + c * 1.5 + s * .75, y: anchor.y + s * 1.5 - c * .75 };
    if (!anchorsClear(sites, stand, .33)) return;
    stand.h = sites.ground(stand.x, stand.y, anchor.h);
    const pieces = [piece(stand, 'box', 0, .58, 0, .59, 1.14, .16, 0x344c44)];
    for (let row = 0; row < 3; row++) for (let i = 0; i < 2; i++) {
      pieces.push(piece(stand, 'box', i * .255 - .128, .27 + row * .27, .12, .23, .24, .085, i % 2 ? 0xd5c8ae : 0xdfdad0));
      pieces.push(piece(stand, 'box', i * .255 - .128, .347 + row * .27, .167, .17, .032, .008, row % 2 ? 0x41464a : 0x85352e));
    }
    out.add('newsstand', pieces);
  } else if (route && kind === 'kiosk' && outdoorTables(tags)) {
    const a = { ...anchor, x: anchor.x + c * 2.5, y: anchor.y + s * 2.5 };
    if (anchorsClear(sites, a, .99)) placeTerrace(sites, out, a, color, true);
  }
}

function awning(sites, out, front, h, fasciaY, width, color, height, shop, floors, id) {
  const { wall, offset } = front;
  const top = Math.min(height - .16, fasciaY + .40), depth = Math.min(1.05, width * .38);
  if (top < 2.45 || wall.ny > .20 || !anchorsClear(sites, wallAt(wall, offset, depth), .20)) return;
  const anchor = { ...wallAt(wall, offset, .17), h };
  const frontEdge = depth - .17;
  const pieces = [];
  for (let i = 0; i < 7; i++) {
    const stripe = width / 7, x = (i - 3) * stripe;
    const fabric = i % 2 ? 0xf0dfbb : color;
    const panel = piece(anchor, 'box', x, top - .095, frontEdge / 2, stripe, .036,
      Math.hypot(frontEdge, .19), fabric);
    pieces.push([...panel, 0, Math.atan2(.19, frontEdge)],
      piece(anchor, 'box', x, top - .24, frontEdge, stripe, .13, .028, fabric));
  }
  // Match the Buildings storey scale conservatively, including sloping streets.
  const b = wall.model.building;
  const eave = b.height - (b.roofHeight || 0);
  const nominal = floors.ground + Math.max(0, (b.levels || 1)-1) * floors.floor;
  const ceiling = b.groundZ - h + Math.min(eave, floors.ground * Math.min(1, eave/nominal));
  const safeTop = Math.min(top, ceiling-.16);
  const spread = width*.47;
  const extend = shop.shop !== 'pharmacy' && safeTop >= Math.max(2.5, fasciaY+.27) &&
    [-spread, spread].every(dx => anchorsClear(sites, wallAt(wall, offset+dx, depth), .12));
  if (out.add('awning', pieces, [], '', { kind: 'awning', anchor, top: safeTop, frontEdge, width,
    extend, ceiling, plain: hash32(id, 354) % 3 === 0, fasciaY, signId: shop.town ? id : undefined })) {
    shop.canopy.extended = extend;
    return true;
  }
}

export function buildCommerce(tile, sites, out, config) {
  const hosts = new Set();
  const occupied = new Map();
  const tables = [];
  const publicAreas = (tile.areas ?? []).filter(a => [AREA.PLAZA, AREA.FOOTWAY_AREA].includes(a.cls));
  const squares = sites.points.filter(p => (p.kind===PT.PLACE_LABEL && p.attr===PLACE.SQUARE) ||
    p.tags?.place==='square');
  const groups = new Map();
  for (const point of sites.points) {
    const tags = tile.decor?.poiTags?.[point.id] ?? point.tags;
    // A name on an unrelated POI (e.g. a museum) is not commerce evidence.
    if (point.kind === PT.POI_OTHER && !point.attr && !tags?.shop &&
        !['cafe','bar','pub','restaurant','fast_food','pharmacy','post_office','atm'].includes(tags?.amenity)) continue;
    if (['no','vacant','closed','disused','abandoned'].includes(tags?.shop)) continue;
    const typed = shopKind(point, tags);
    const kind = typed ?? (point.kind === PT.POI_SHOP || (point.kind === PT.POI_OTHER && tags?.shop) ? 'shop' : null);
    if (!kind) continue;
    const cell = `${Math.floor(point.x / 34)}/${Math.floor(point.y / 34)}`;
    if (!groups.has(cell)) groups.set(cell, []);
    groups.get(cell).push({ point, kind });
  }
  // Spread the tile's sign allowance along the street grid. Without this, a
  // cluster with early OSM IDs can use the allowance for the entire tile.
  const candidates = Array.from(groups.values(), group => group.sort((a, b) =>
    Number(a.kind === 'shop') - Number(b.kind === 'shop') || a.point.id - b.point.id));
  const points = [];
  for (let rank = 0, pending = true; pending; rank++) {
    pending = false;
    for (const group of candidates) if (group[rank]) { points.push(group[rank]); pending = true; }
  }
  const village = villageContext(sites, points.length);
  const unplaced = new Map(), benches = [], fixtures = [], canopies = [];
  for (const { point, kind } of points) {
    if (!village && config.detail < .5 && hash32(point.id) % 4 === 0) continue;
    let color = paint[kind];
    if (kind === 'kiosk') {
      kiosk(sites, out, point, kind, color, tile.decor?.poiTags?.[point.id] ?? point.tags);
      continue;
    }
    if (village && !['atm','post'].includes(kind)) unplaced.set(point.id, { point, kind, color });
    if (!out.canLabel(kind)) continue;
    const foot = sites.roadAt(point.x, point.y, 16, pedestrian);
    const road = sites.roadAt(point.x, point.y, 32);
    const inside = sites.buildingAt(point.x, point.y);
    // An indoor POI belongs to its own footprint, even on a narrow street.
    const search = { radius: inside ? 23 : 7, margin: kind === 'atm' ? .85 : 1.34, host: inside };
    const front = (foot && (!road || foot.d2 <= road.d2 + 20) &&
      sites.wallNear(point.x, point.y, { ...search, target: foot })) ||
      sites.wallNear(point.x, point.y, { ...search, target: road }) ||
      (village && inside && sites.wallNear(point.x, point.y, { ...search, facing:false }));
    if (!front) continue;
    const wall = front.wall;
    const { building, area } = wall.model;
    const region = building.style || sites.originStyle;
    const town = regionalTown(region);
    const tags = tile.decor?.poiTags?.[point.id] ?? point.tags;
    const historic = !village && kind !== 'atm' && kind !== 'post' &&
      [STYLE.LISBOA_BAIXA_CHIADO, STYLE.PORTO_HISTORIC].includes(building.style) &&
      [ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE, ARCH.ART_DECO_APARTMENT].includes(building.archetype);
    const variant = hash32(building.id, point.id, 353);
    const iron = historic && kind !== 'pharmacy' && (building.material === MAT.METAL ||
      (building.material !== MAT.WOOD && variant % 3 === 0));
    if (historic) color = kind === 'pharmacy' ? 0x205343 : iron ? 0x25383d :
      [0x63342d, 0x254942, 0x303f54, 0x50342b][(variant >>> 5) % 4];
    const facadeSlots = occupied.get(wall) ?? [];
    const retail = building.archetype === ARCH.RETAIL_BOX;
    const mixed = Boolean(building.flags & BF.HAS_SHOPS);
    if ([ARCH.CHURCH, ARCH.CHAPEL, ARCH.FORTIFICATION, ARCH.RUIN, ARCH.GARAGE_SHED,
      ARCH.ROOF_ONLY, ARCH.AGRICULTURAL, ARCH.GREENHOUSE].includes(building.archetype)) continue;
    if (!inside && !mixed && !retail && front.d2 > (village ? 5 : 2.5) ** 2) continue;
    if ((building.minHeight ?? 0) > .45) continue;
    const h = Math.max(building.baseZ, sites.ground(front.x, front.y, building.groundZ));
    const floors = floorHeights(building.archetype, building.style, area, building.seed);
    const storey = floors.ground;
    const eave = building.height - (building.roofHeight || 0);
    const nominal = storey + Math.max(0, (building.levels || 1)-1)*floors.floor;
    const headroom = building.groundZ - h + Math.min(eave, storey * Math.min(1.7, eave/nominal));
    if (!(headroom >= (kind === 'atm' ? 1.9 : village ? 2.48 : 2.58))) continue;

    // Leave room for a domestic entrance and keep neighbours disjoint.
    const limit = retail || (village && inside && wall.length < 4)
      ? wall.length*.92 : wall.length - (mixed ? 1.27 : 1.62);
    const desired = kind === 'grocery' || retail ? 4.35 : kind === 'barber' ? 2.85 : 3.45;
    const width = kind === 'atm' ? .9 : Math.min(desired, village ? 2.92 : Infinity, limit, front.offset*1.86,
      (wall.length-front.offset)*1.86);
    if (kind !== 'atm' && width < 2.32) continue;
    if (facadeSlots.some(s => Math.abs(s.at-front.offset) < (s.width+width)/2+.13)) continue;
    const occupiedWidth = facadeSlots.reduce((total, s) => total+s.width, 0);
    if (occupiedWidth+width > limit) continue;
    const anchor = { ...wallAt(wall, front.offset), h };
    const fasciaY = Math.min(village ? 2.62 : 3.16, Math.max(2.4, storey*.8), headroom-.28);
    const model = [];
    const labels = [];
    if (kind === 'atm') {
      model.push(piece(anchor, 'box', 0, 1.2, 0, .82, 1.18, .24, color),
        piece(anchor, 'box', 0, 1.30, .13, .41, .28, .024, 0x4d8c91),
        piece(anchor, 'box', 0, 1.045, .15, .29, .039, .035, 0x202c30));
      const title = titleFor(point, kind);
      labels.push(label({ ...wallAt(wall, front.offset, .21), h: h + 1.63 }, 'atm', title,
        '', .72, .18));
    } else {
      const glazingY = fasciaY * .48, jamb = Math.min(.18, Math.max(.115, .47/width));
      model.push(piece(anchor, 'box', 0, fasciaY, .055, width, .46, .14, color),
        piece(anchor, 'box', 0, glazingY, -.046, width * .9, fasciaY * .87, .04, 0x334749));
      for (const x of [-.44, -jamb, jamb, .44]) {
        model.push(piece(anchor, 'box', width * x, glazingY, .01, .045, fasciaY * .87, .06, color));
      }
      model.push(piece(anchor, 'box', 0, .075, -.012, width * jamb*2, .15, .05, color));
      // Only a local name may enter the historic sign. Never copy a brand,
      // operator, logo or trademark from the optional source metadata.
      const name = titleFor(point, kind);
      const title = historic && (tags?.brand || tags?.['brand:wikidata'] || /[®™]/.test(name)) ? '' : name;
      const theme = historic ? (iron ? 'shopEnamel' : 'gilt') :
        village ? villageLettering(point.id, kind) : 'painted';
      labels.push({ ...label({ ...wallAt(wall, front.offset, .206), h: h + fasciaY }, theme,
        title, '', width * .96, .40), paint: color, fascia: true });
      if (historic && title && !tags && !tradeName.test(fold(title))) labels[0].neutral = true;
    }
    if (kind === 'pharmacy') {
      const cross = { ...wallAt(wall, front.offset + Math.min(width * .36, .86), .26), h };
      for (const [w, height] of [[.45, .13], [.13, .45]]) {
        model.push(piece(cross, 'lamp', 0, fasciaY + .31, .035, w, height, .075, 0x33e875));
      }
    }
    const shop = { kind: 'front', canopy: {}, anchor, shop: kind, width, fasciaY, color,
      pointId: point.id, hostId: building.id, tiled: hash32(building.id, point.id) % 4 === 0 };
    if (town && kind !== 'atm') {
      shop.town = true;
      shop.reveal = [STYLE.MINHO_GRANITE, STYLE.BEIRA_GRANITE, STYLE.TRAS_OS_MONTES].includes(region) ||
        building.material === MAT.GRANITE;
    }
    if (historic) {
      shop.frame = iron ? 'iron' : 'timber';
      shop.granite = building.style === STYLE.PORTO_HISTORIC;
      shop.tiled = building.material === MAT.AZULEJO ||
        ['building:material','building:cladding','facade:material'].some(key =>
          ['azulejo','tiles','ceramic_tiles'].includes(tags?.[key] ?? building.tags?.[key]));
      if (kind === 'pharmacy') shop.display = 'apothecary';
    }
    if (village) {
      shop.village = true;
      shop.strips = stripDoor(building.style || sites.originStyle, kind);
    }
    // Opaque retail names often have no baked subtype. Keep identifiable
    // bookshops, opticians and jewellers off the generic garment rail.
    if (kind === 'shop') {
      const shelves = tags?.shop ? !['clothes', 'fashion', 'boutique'].includes(tags.shop)
        : /livraria|optica|otica|ourives|joalharia|papelaria|perfumar|souvenir/.test(fold(point.name));
      if (shelves) shop.display = 'shelves';
      if (tags?.shop==='books' || (!tags?.shop && /\blivraria\b/.test(fold(point.name)))) shop.display='books';
      if (['haberdashery','sewing','wool'].includes(tags?.shop) ||
          (!tags?.shop && /\bretrosaria\b/.test(fold(point.name)))) shop.display = 'haberdashery';
    }
    const hours = tags?.opening_hours?.trim();
    const service = ['cafe','restaurant','tasca','pharmacy'].includes(kind) ||
      ['bar','pub','cafe','restaurant','fast_food'].includes(tags?.amenity);
    if (service && hours !== '24/7') shop.service = true;
    if (!service && hours !== '24/7' && (['shop', 'grocery', 'butcher', 'florist', 'tobacconist', 'barber'].includes(kind) ||
        (town && kind === 'pastry'))) {
      shop.shutter = hash32(point.id, 353) % 100;
      if (town && !hours) shop.nightClose = true;
    }
    if (hours && (shop.service || shop.shutter !== undefined)) shop.hours = weeklyHours(hours);
    if (!out.add(kind, model, labels, '', shop)) continue;
    if (kind === 'florist' || (dining.has(kind) && hash32(point.id, 77) % 3 === 0)) {
      placeShopPot(sites, out, front, width, hash32(point.id, 78), h);
    }
    hosts.add(building.id);
    unplaced.delete(point.id);
    occupied.set(wall, [...facadeSlots, { at: front.offset, width }]);
    if (!village && (kind === 'restaurant' || kind === 'tasca')) menu(sites, out, front, h, color);
    if (village) {
      fixtures.push(anchor);
      if (dining.has(kind) || kind === 'grocery') benches.push({ front, shop });
    }
    const pedestrianFront = sites.roadAt(front.x, front.y, 12, pedestrian);
    const distance = pedestrianFront && Math.sqrt(pedestrianFront.d2);
    const facesPedestrian = pedestrianFront && distance >= 1.6 &&
      (pedestrianFront.x - front.x) * wall.nx + (pedestrianFront.y - front.y) * wall.ny >= distance * .65;
    const shade = village ? (dining.has(kind) || kind === 'grocery') &&
      !canopies.some(p => p.hostId === building.id ||
        Math.hypot(p.anchor.x-anchor.x,p.anchor.y-anchor.y) < 45)
      : facesPedestrian && hash32(point.id) % 4 !== 0;
    if (shade) {
      const installed = awning(sites, out, front, h, fasciaY, width, color, building.groundZ + building.height - h, shop, floors, point.id);
      if (village && installed) canopies.push(shop);
    }
    if (dining.has(kind)) {
      let terraceAnchor = floorAnchor(sites, front, h, 0, 1.52);
      const inferred = !outdoorTables(tags);
      const onSquare = squares.some(p => Math.hypot(p.x-terraceAnchor.x,p.y-terraceAnchor.y)<14 &&
        (p.x-front.x)*wall.nx+(p.y-front.y)*wall.ny>0) ||
        publicAreas.some(a => a.cls===AREA.PLAZA && insidePolygon(a.rings,terraceAnchor.x,terraceAnchor.y));
      const paved = publicAreas.some(a => insidePolygon(a.rings, terraceAnchor.x, terraceAnchor.y));
      // v10 pastry points include bakeries with no surviving seating tag.
      // Require a mapped pedestrian frontage or paved area, never a path alone.
      const pastryFront=kind==='pastry' && !tags && (facesPedestrian || paved || onSquare);
      if (inferred && (tags?.outdoor_seating != null ||
          !(pastryFront || service && (facesPedestrian || onSquare)))) continue;
      const walkable = facesPedestrian || onSquare ||
        road?.segment.route.flags & (RF.SIDEWALK_LEFT | RF.SIDEWALK_RIGHT) ||
        paved;
      if (!walkable) continue;
      if (pastryFront && sites.roadAt(terraceAnchor.x,terraceAnchor.y,1.3,r=>r.cls===ROAD.STEPS)) {
        // Keep the table against the frontage and leave the centre of the steps clear.
        terraceAnchor=floorAnchor(sites,front,h,0,1.10);
      }
      const central = facesPedestrian && distance >= 4.1 &&
        !sites.buildingAt(pedestrianFront.x + wall.nx * 3.6, pedestrianFront.y + wall.ny * 3.6);
      const row = !village && (!inferred || (!tags && pedestrianFront?.segment.route.name &&
        distance>=4.8 && pedestrianFront.segment.route.width>=4.5));
      const candidates = central ? (row ? [0, -2.35, 2.35] : [0]).map(shift => {
        const segment = pedestrianFront.segment;
        const x = pedestrianFront.x + shift * segment.dx, y = pedestrianFront.y + shift * segment.dy;
        return { x, y, yaw: Math.atan2(segment.dy, segment.dx), h: sites.ground(x, y, h) };
      }) : [terraceAnchor];
      if (pastryFront && paved && !central && !village) {
        const extra=floorAnchor(sites,front,h,-2.35,1.52);
        if (publicAreas.some(a=>[-.9,.9].every(dx=>{
          const x=extra.x+dx*Math.cos(extra.yaw), y=extra.y+dx*Math.sin(extra.yaw);
          return insidePolygon(a.rings,x,y);
        }))) candidates.push(extra);
      }
      for (const position of candidates) {
        if (tables.some(a => Math.hypot(a.x - position.x, a.y - position.y) < 2.2) ||
            !anchorsClear(sites, position, 1.05)) continue;
        if (placeTerrace(sites, out, position, color, config.detail >= .6,
          central && anchorsClear(sites, position, 1.25),shop)) tables.push(position);
      }
    }
  }
  if (!village) return hosts;
  fixtures.push(...tables);
  for (const { point, kind, color } of unplaced.values())
    placeVillageSign(tile, sites, out, point, kind, color, titleFor(point, kind), fixtures);
  const seated = [];
  for (const { front, shop } of benches) {
    if (seated.some(a => Math.hypot(a.x-shop.anchor.x,a.y-shop.anchor.y) < 11)) continue;
    if (placeDoorBench(tile, sites, out, front, shop, fixtures)) seated.push(shop.anchor);
  }
  return hosts;
}
