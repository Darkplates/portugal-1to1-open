import { ARCH, AREA, BF, PT, ROAD, STYLE, SURF } from '../../shared/enums.js';
import { floorHeights } from '../../shared/archetypes.js';
import { hash32 } from '../../shared/hash.js';
import { styleProfile, STYLE_PALETTES } from '../../shared/regions.js';
import { regionalTown } from './village.js';
import { condenser, dryingPlaces, historicHome, marquise, windowLine } from './upper.js';
import { placeDoorstepPots, placeWallGreenery, placeWindowBox, startGreenery } from './plantings.js';
import { beam, box, collector, local, piece, PRESETS } from './batches.js';
import { buildCommerce, label } from './commerce.js';
import { addPublicArt } from './public-art.js';
import { kerbStonePlanner } from './kerb-stones.js';
import { fold } from './poi.js';
import { insidePolygon, isLisbon, isOldQuarter, isPorto, makeSites, sampleRoute, streetEnds, wallAt } from './sites.js';

const iron = 0x333a37, linen = [0xe8e5d7, 0x92a6b0, 0xbd684f, 0xcfaf6e, 0x6d7f91];
const festa = [0xe65b42, 0xe9aa36, 0x6f9a53, 0x5287ab, 0xa9779b];
const resid = new Set([ARCH.GENERIC, ARCH.POMBALINE_BLOCK, ARCH.HISTORIC_TOWNHOUSE,
  ARCH.ART_DECO_APARTMENT, ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER,
  ARCH.DETACHED_HOUSE, ARCH.TERRACED_HOUSE]);

function placeStreetSigns(sites, out) {
  const placed = new Map();
  const ends = streetEnds(sites).sort((a, b) => a.road.cls - b.road.cls ||
    fold(a.road.name).localeCompare(fold(b.road.name), 'pt-PT') || a.road.id - b.road.id);
  for (const end of ends) {
    if (!out.canLabel('streetPlate')) break;
    const near = sampleRoute(end.road, end.end ? Math.max(0, end.road.length - 4.5) : Math.min(end.road.length, 4.5));
    const front = sites.wallNear(end.x, end.y, { radius: 21, margin: .87, target: near });
    if (!front) continue;
    const { wall, offset } = front;
    const { building } = wall.model;
    const style = building.style || sites.localStyle(end.x, end.y);
    const key = fold(end.road.name);
    const sign = wallAt(wall, offset, .09);
    const follows = placed.get(key) ?? [];
    if (follows.some(p => (p.x - sign.x) ** 2 + (p.y - sign.y) ** 2 < 2 ** 2)) continue;
    const theme = isLisbon(style) ? 'lisbon' : isPorto(style) || style === STYLE.MINHO_GRANITE ||
      style === STYLE.BEIRA_GRANITE ? 'granite' : 'enamel';
    const w = Math.min(1.72, .89 + end.road.name.length * .028);
    const h = Math.min(building.groundZ + building.height - .32, sites.ground(sign.x, sign.y, building.groundZ) + 2.82);
    const color = theme === 'lisbon' ? 0xebe3d0 : theme === 'granite' ? 0xa89b8c : 0x234966;
    const subtitle = isLisbon(style) ? sites.parish(end.x, end.y, style, building.id) : '';
    if (out.add('streetPlate', [box(sign.x, sign.y, h, w, .46, .06, sign.yaw, color)],
      [label({ ...wallAt(wall, offset, .127), h }, theme, end.road.name, subtitle, w - .028, .424)])) {
      placed.set(key, [...follows, sign]);
    }
  }
}

function facadeBay(wall, offset) {
  const { building, area } = wall.model;
  const style = STYLE_PALETTES[building.style] ?? STYLE_PALETTES[STYLE.DEFAULT];
  const storeys = floorHeights(building.archetype, building.style, area, building.seed);
  const height = building.height - (building.roofHeight ?? 0);
  const nominal = storeys.ground + Math.max(0, (building.levels || 1)-1)*storeys.floor;
  const scale = Math.max(.60, Math.min(1.7, height/nominal));
  const floor = storeys.floor*scale, ground = storeys.ground*scale;
  const bays = Math.max(1, Math.round(wall.length / style.bayWidth));
  const width = wall.length / bays;
  const at = (Math.min(bays - 1, Math.floor(offset / width)) + .5) * width;
  const window = style.windowWidth * width;
  const halfH = floor * style.windowHeight / 2;
  const centre = building.groundZ + ground + .55 * floor;
  if (centre + halfH + .08 > building.groundZ + building.height - (building.roofHeight ?? 0)) return null;
  return { at, width: window, centre, halfH, pitch:width, floor };
}

function anchoredFacade(sites, model) {
  let best = null, score = Infinity;
  for (const wall of model.walls) {
    if (wall.length < 2.6) continue;
    const face = wallAt(wall, wall.length / 2, .4);
    if (!sites.inside(face.x, face.y) || sites.buildingAt(face.x, face.y)) continue;
    const road = sites.roadAt(face.x, face.y, 13);
    if (!road || (road.x - face.x) * wall.nx + (road.y - face.y) * wall.ny <= 0) continue;
    const distance = road.d2 + 11 / wall.length;
    if (distance < score) { best = { wall, road }; score = distance; }
  }
  return best;
}

function planter(anchor, color, basil) {
  const pieces = [
    piece(anchor, 'cylinder', 0, .11, 0, .2, .21, .2, 0xa8563a),
    piece(anchor, 'cylinder', 0, .21, 0, .235, .045, .235, 0xb8674a),
    piece(anchor, 'leaves', 0, .34, 0, .31, basil ? .25 : .22, .30, basil ? 0x6d9a4e : 0x5d8a46),
    piece(anchor, 'leaves', .06, .38, -.03, .22, .16, .20, basil ? 0x5d8a46 : 0x4f7a3c),
  ];
  if (basil) {
    pieces.push(piece(anchor, 'box', .02, .38, 0, .012, .36, .012, 0x98724a),
      piece(anchor, 'pennant', .08, .55, 0, .12, .09, .012, 0xf0eee0));
  } else {
    for (const [x, z] of [[-.09, .07], [.08, -.05], [.04, .10], [-.02, -.10]]) {
      pieces.push(piece(anchor, 'leaves', x, .44, z, .10, .075, .10, color));
    }
  }
  return pieces;
}

function residentialDoor(sites, wall, style, hosts) {
  const b = wall.model.building;
  if (!regionalTown(style) || hosts.has(b.id) || b.flags & BF.HAS_SHOPS ||
      b.minHeight > .05 || wall.length < 3 || wall.length > 16) return;
  // Match the Buildings entrance column, including the packed facade seed.
  const seed = ((b.seed >>> 8) & 65535) / 65536;
  const bays = styleProfile(style).bays;
  const spacing = bays.width * (bays.rhythm === 'irregular' ? .87 + seed*.28 : 1);
  const count = Math.max(1, Math.round(wall.length/spacing));
  const column = Math.floor(count*(.34+seed*.32));
  const at = (column+.5)*wall.length/count;
  if (at < 1 || at > wall.length-1) return;
  const anchor = wallAt(wall, at, .024);
  const outside = wallAt(wall, at, .30);
  if (sites.buildingAt(outside.x,outside.y)) return;
  anchor.h = sites.ground(outside.x,outside.y,b.groundZ);
  const room = b.groundZ+b.height-(b.roofHeight||0)-anchor.h;
  if (room < 2.26 || Math.abs(anchor.h-b.groundZ) > .53) return;
  return { kind:'doorway', anchor, at, hostId:b.id, color: seed < .5 ? 0x4a3730 : 0x30443f };
}

// Window boxes and doorstep pots for one facade. Two distinct window columns
// are tried, and a column can carry boxes on several floors: a viewer facing
// one facade then sees a planted stack, not a lone box, which is what makes
// greenery read at 5-15 m. `quota` bounds how many boxes one facade may take
// in a round, so the first round can touch every street before any street
// gets a second facade. The per-tile caps and the collector budget still
// bound the total.
function placeFacadeGreenery(sites, out, wall, style, seed, green, quota = Infinity) {
  const spacing = styleProfile(style).bays?.width ?? 3;
  const bays = Math.max(1, Math.round(wall.length / spacing));
  const first = Math.floor(bays * (.18 + ((seed >>> 3) % 4) * .16));
  const second = (first + Math.max(1, Math.floor(bays / 2))) % bays;
  const b = wall.model.building;
  const top = b.groundZ + b.height - (b.roofHeight ?? 0);
  let placed = 0;
  for (const index of first === second ? [first] : [first, second]) {
    if (green.boxes >= green.maxBoxes || placed >= quota) break;
    const bay = facadeBay(wall, (index + .5) * wall.length / bays);
    if (!bay || bay.width < .62) continue;
    const floors = 1 + ((seed >>> (5 + index)) % 3);
    for (let floor = 0; floor < floors && green.boxes < green.maxBoxes && placed < quota; floor++) {
      const raised = { ...bay, centre: bay.centre + floor * bay.floor };
      if (raised.centre + raised.halfH + .08 > top) break;
      if (placeWindowBox(sites, out, wall, raised, style, hash32(seed, index + floor * 31))) { green.boxes++; placed++; }
    }
  }
  if (green.pots < green.maxPots && seed % 2 === 0 && placeDoorstepPots(sites, out, wall, seed)) green.pots++;
  return placed;
}

function facadeDetails(tile, sites, out, config, hosts, dry, green) {
  const frequency = config.detail * Math.min(.54, 170 / sites.buildings.length);
  const greenFrequency = Math.min(.54, 340 / sites.buildings.length) * (0.55 + config.detail * 0.45);
  // Spread admission across streets: group buildings by their nearest road
  // and interleave rounds (first building of every road, then the second,
  // ...). Id order clusters OSM ids along a few streets, so without this the
  // first cap/budget winners would all sit in one corner and most streets
  // would stay bare. Deterministic: sites.buildings is id-sorted and the
  // groups keep that order.
  const byRoad = new Map();
  for (const model of sites.buildings) {
    const cx = (model.minX + model.maxX) / 2, cy = (model.minY + model.maxY) / 2;
    const road = sites.roadAt(cx, cy, 18);
    const key = road ? `r${road.segment.route.id ?? road.segment.route.name ?? Math.round(road.x)}` :
      `c${Math.floor(cx / 128)},${Math.floor(cy / 128)}`;
    if (!byRoad.has(key)) byRoad.set(key, []);
    byRoad.get(key).push(model);
  }
  const groups = [...byRoad.values()];
  const ordered = [];
  for (let round = 0; ; round++) {
    let added = false;
    for (const group of groups) {
      if (round < group.length) { ordered.push({ model: group[round], round }); added = true; }
    }
    if (!added) break;
  }
  for (const { model, round } of ordered) {
    const b = model.building;
    if (!resid.has(b.archetype)) continue;
    const seed = hash32(b.id);
    const mapped = tile.decor?.houseNumbers?.[b.id] ?? b.tags?.['addr:housenumber'];
    const greenPass = seed % 100 < 100 * greenFrequency;
    if (seed % 100 >= 100 * frequency && !mapped && !greenPass) continue;
    const front = anchoredFacade(sites, model);
    if (!front) continue;
    const { wall } = front;
    const style = b.style || sites.localStyle(wall.x, wall.y);
    // Greenery goes first: a window box costs ~72 triangles against ~200 for a
    // sill planter or ~84 for a shutter, and it is what a street viewer
    // notices. The heavier facade extras take what the shared budget leaves.
    const planted = green
      ? placeFacadeGreenery(sites, out, wall, style, seed, green,
        round === 0 ? 2 : round === 1 ? 4 : Infinity) : 0;
    if (seed % 100 >= 100 * frequency && !mapped) continue;
    const bay = facadeBay(wall, wall.length * (.26 + (seed % 19) * .026));
    const modern = [ARCH.MODERN_APARTMENT, ARCH.CONTEMPORARY, ARCH.TOWER].includes(b.archetype);
    if (seed % 3 === 0 || mapped) {
      const door = residentialDoor(sites, wall, style, hosts);
      const offset = door ? door.at-.76 : Math.max(.45, wall.length / 2 - .81);
      const placement = wallAt(wall, offset, .045);
      const h = sites.ground(placement.x, placement.y, b.groundZ) + 1.91;
      const number = mapped ?? String(2 + seed % 158);
      if (h < b.groundZ + b.height - .18) out.add('houseNumber',
        [box(placement.x, placement.y, h, .24, .20, .034, placement.yaw, 0xe7e2d4)],
        [label({ ...wallAt(wall, offset, .067), h }, 'number', number, '', .214, .174)], '', door);
    }
    if (!bay) continue;
    const variation = hash32(b.id, 353);
    // Keep room for street furniture on dense mixed-age island and Coimbra tiles.
    const home = historicHome(tile,wall) && (isOldQuarter(style) || variation%5<3);
    if (home && variation%3===0 && bay.centre+bay.floor+bay.halfH+.1 <
        b.groundZ+b.height-(b.roofHeight||0)) bay.centre += bay.floor;
    const anchor = { ...wallAt(wall, bay.at, .10), h: bay.centre };
    const year = Number.parseInt(b.tags?.start_date ?? b.startDate,10);
    const block = Number.isFinite(year) ? year>=1970 && year<=2010 : b.archetype===ARCH.MODERN_APARTMENT;
    if (modern && block && seed%3!==0 && variation%5===3 && config.detail>=.6) {
      const outside = wallAt(wall,bay.at,1);
      const enclosure = marquise(wall,bay,variation);
      if (enclosure && !sites.buildingAt(outside.x,outside.y) && out.add('marquise',enclosure)) continue;
    }
    if (variation % 5 < 2 && bay.width >= .72 && config.detail >= .6) {
      // A paired textile edge leaves the centre of the glazing visible.
      const recess = { ...anchor, ...wallAt(wall, bay.at, .031) };
      const tint = [0xc1b3a0, 0x9ba9ad, 0xd5cdbc][variation % 3];
      const fullness = home ? .14+((variation>>>6)%5)*.043 : .19;
      out.add('curtain', [-1, 1].map(side => piece(recess, 'cloth', side*bay.width*(home ? .45-fullness/2 : .34),
        0, 0, bay.width*fullness, bay.halfH*1.72, .038, tint)));
    }
    const historic = home || isOldQuarter(style) || style === STYLE.LISBOA_BAIXA_CHIADO || style === STYLE.AVEIRO_NOUVEAU;
    if (!historic && variation % 7 === 0 && bay.width > .80 && (!modern || seed % 3 !== 0)) {
      const sill = { ...wallAt(wall,bay.at,0), h: bay.centre-bay.halfH-.04 };
      out.add('flowerPot', [piece(sill, 'box', 0, 0, .09, bay.width, .09, .42, 0xb9ad98),
        ...planter({ ...wallAt(wall, bay.at, .17), h: sill.h+.040 }, 0xbc6955, false)]);
    }
    if (modern) {
      if (Number.isFinite(year) && !block) continue;
      if (seed % 3 === 0) {
        out.add('airConditioner', condenser(wall,bay));
      } else {
        out.add('satelliteDish', [piece(anchor, 'dish', .35, -.38, .33, .70, .60, .40, 0xc3c7c4, -.35),
          piece(anchor, 'box', .35, -.68, .18, .056, .46, .08, iron),
          piece(anchor, 'box', .35, -.88, .04, .056, .058, .34, iron),
          piece(anchor, 'box', .35, -.47, .57, .045, .046, .42, 0xa9aea9)]);
      }
    } else if (historic) {
      const side = seed % 2 ? 1 : -1;
      const shutterW = Math.min(.51, bay.width * .46);
      const shutter = { ...wallAt(wall, bay.at + side * bay.width * .41, .019), h: bay.centre };
      const opening = side * (.28 + ((home ? seed>>>4 : seed) % 9) * .112);
      const frame = [0x38594b, 0x745144, 0xd3cbbc][seed % 3];
      const pieces = [piece(shutter, 'box', Math.cos(opening) * side * shutterW / 2, 0, Math.sin(Math.abs(opening)) * shutterW / 2,
        shutterW, bay.halfH * 1.81, .047, frame, -opening)];
      const unfolded = { ...shutter, yaw: shutter.yaw - opening, x: pieces[0][1], y: pieces[0][2] };
      for (let i = 1; i < 7; i++) pieces.push(piece(unfolded, 'box', 0, (i - 3.5) * bay.halfH * .218, .028,
        shutterW * .88, .024, .012, frame === 0xd3cbbc ? 0xa6a196 : 0x36463b));
      out.add('shutter', pieces);
      const sill = { ...wallAt(wall,bay.at,0), h: bay.centre - bay.halfH - .04 };
      if (seed % 3 !== 2 && !planted) {
        const basket = home && variation%4===2 && bay.width>.86;
        const flowers = home ? [0xc83d3d,0xda7086,0xb33547,0xe3d6c6][(variation>>>5)%4] : 0xb55151;
        const plants = planter({ ...wallAt(wall, bay.at+(home ? -side : 1)*.16, basket ? .43 : .25), h: sill.h+.04 },flowers,false);
        const base = [piece(sill,'box',0,0,basket ? .28 : .18,Math.max(.59,bay.width*.93),.09,basket ? .62 : .42,0xc7b99e)];
        if (basket) {
          base.push(...planter({ ...wallAt(wall,bay.at+side*.16,.43), h:sill.h+.04 },0xd64551,false));
          for (const x of [-.35,.35]) base.push(piece(sill,'box',x,-.08,.25,.043,.08,.56,iron));
          base.push(piece(sill,'box',0,.14,.56,bay.width*.94,.034,.035,iron));
          for (const x of [-1,1]) base.push(piece(sill,'box',x*bay.width*.44,.08,.56,.03,.16,.03,iron));
        }
        out.add('flowerPot', [...base,...plants]);
      }
      if (seed % 3 === 1 && isOldQuarter(style)) {
        out.add('basil', [
          piece(sill, 'box', 0, 0, .245, bay.width * .93, .09, .56, 0xc7b99e),
          ...planter({ ...wallAt(wall, bay.at+(home ? side : -1)*.17, .20), h: sill.h + .04 }, 0x6a914c, true),
        ], [], 'june');
      }
      if (home && seed%4===0) {
        const line = windowLine(wall,bay,seed,linen);
        if (line) dry(front.road.segment.route,anchor,'windowLine',line);
      } else if (home && seed%4===1) {
        const rack = { ...sill, h: sill.h + .62 };
        const clothes = [];
        for (const x of [-.47, .47]) clothes.push(piece(rack, 'box', x, 0, .43, .032, .032, 1.05, iron),
          piece(rack,'box',x,-.32,.68,.032,.66,.032,iron));
        clothes.push(piece(rack,'box',0,-.64,.68,.97,.028,.028,iron));
        for (let i = 0; i < 3; i++) clothes.push(piece(rack, 'box', 0, 0, .66 + i * .14, .95, .014, .014, iron));
        for (let i = 0; i < 3; i++) clothes.push(piece(rack, 'cloth', -.32 + i * .32, -.19 + i*.025, .94 - i * .14,
          .23, .38 - i * .05, .075, linen[(seed + i) % linen.length]));
        dry(front.road.segment.route,anchor,'estendal',clothes);
      }
    }
  }
}

function overhead(road, p, sites, out, config, tile, dry) {
  const walls = [];
  for (const side of [-1, 1]) {
    const offset = (road.width / 2 + .9) * side;
    const face = sites.wallNear(p.x - p.dy * offset, p.y + p.dx * offset, { radius: 10, target: p, margin: 1.1 });
    if (!face) return;
    const { wall } = face;
    const lateral = ((face.y - p.y) * p.dx - (face.x - p.x) * p.dy) * side;
    if (lateral < road.width / 2 || Math.abs(wall.ny * p.dx - wall.nx * p.dy) < .55) return;
    walls.push(face);
  }
  const style = walls[0].wall.model.building.style || sites.localStyle(p.x, p.y);
  const christmas = style === STYLE.LISBOA_BAIXA_CHIADO;
  if (!christmas && !isOldQuarter(style)) return;
  const bays = walls.map(({ wall, offset }) => facadeBay(wall, offset));
  if (bays.some(bay => !bay)) return;
  const h0 = bays[0].centre - .12, h1 = bays[1].centre - .12;
  const clearance = sites.ground(p.x, p.y, Number.isFinite(p.h) ? p.h : 0) + (road.cls < ROAD.PEDESTRIAN ? 4.9 : 3.8);
  if (Math.min(h0, h1) - .55 < clearance || Math.abs(h0 - h1) > 2.5) return;
  const a = wallAt(walls[0].wall, bays[0].at, 0), b = wallAt(walls[1].wall, bays[1].at, 0);
  const span = Math.hypot(b.x - a.x, b.y - a.y);
  if (span < 2.5 || span > 23) return;
  const yaw = Math.atan2(b.y - a.y, b.x - a.x);
  const curve = t => [a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, h0 + (h1 - h0) * t - 2.0 * t * (1 - t)];
  const cable = (color) => Array.from({ length: 5 }, (_, i) => beam(curve(i / 5), curve((i + 1) / 5), .023, .026, color));
  const at = (t, drop) => {
    const [x, y, h] = curve(t);
    return { x, y, h: h - drop, yaw };
  };
  const seed = hash32(road.id, Math.round(p.x), Math.round(p.y));
  if (!christmas && span < 11 && seed % 3 !== 0 &&
      walls.every(({wall})=>historicHome(tile,wall))) {
    const laundry = cable(0x74706b);
    for (let i = 1; i <= 5; i++) laundry.push(piece(at(i / 6, (.71 - i * .057)/2), 'cloth', 0, 0, 0, .31 + (i % 3) * .1,
      .71 - i * .057, .09, linen[(i + seed) % linen.length], (i % 3 - 1) * .08));
    dry(road,p,'laundry',laundry);
  }
  const june = cable(0x555344);
  const count = Math.ceil(span / (config.detail < .7 ? .97 : .58));
  for (let i = 1; i < count; i++) {
    const fish = i % 5 === 0;
    june.push(piece(at(i / count, fish ? .235 : .15), fish ? 'fish' : 'pennant', 0, 0, 0,
      fish ? .46 : .31, fish ? .18 : .31, .038, festa[(i + seed) % festa.length]));
  }
  out.add('santos', june, [], 'june');
  if (christmas) {
    const lights = cable(0x56514a);
    for (let i = 1; i < count * 2; i++) lights.push(piece(at(i / (count * 2), .045), 'lamp', 0, 0, 0,
      .068, .068, .068, i % 5 ? 0xffcd83 : 0xe8f5ff));
    const centre = at(.5, .52);
    for (let i = 0; i < 8; i++) {
      const angle = i * Math.PI / 4;
      const pos = local(centre, .43 * Math.cos(angle), .43 * Math.sin(angle), 0);
      lights.push(beam(local(centre, .09 * Math.cos(angle), .09 * Math.sin(angle), 0), pos, .045, .045, 0xffd18c));
      lights.push(piece({ ...centre, x: pos[0], y: pos[1], h: pos[2] }, 'lamp', 0, 0, 0, .09, .09, .09, 0xffdfa3));
    }
    lights.push(beam(curve(.5), local(centre, 0, 0, 0), .024, .024, iron));
    out.add('christmas', lights, [], 'december');
  }
}

function spansAndCovers(sites, out, config, tile, dry) {
  for (const road of sites.roads) {
    if (road.length < 7 || road.cls === ROAD.STEPS) continue;
    const seed = hash32(road.id);
    const residential = road.cls >= ROAD.UNCLASSIFIED && road.cls <= ROAD.PEDESTRIAN;
    if (residential && road.width <= 16) {
      for (let d = 8 + seed % 7; d <= road.length - 4; d += 21 / config.detail) {
        overhead(road, sampleRoute(road, d), sites, out, config, tile, dry);
      }
    }
    if (residential && road.length >= 16 && road.cls <= ROAD.SERVICE && seed % 3 !== 0 && out.canLabel('manhole')) {
      const p = sampleRoute(road, road.length * (.34 + seed % 31 / 100));
      const city = sites.city(p.x, p.y, sites.localStyle(p.x, p.y)) ?? sites.city(p.x, p.y, sites.originStyle);
      if (city && sites.inside(p.x, p.y, .47) && !sites.buildingAt(p.x, p.y)) {
        const anchor = { ...p, h: (Number.isFinite(p.h) ? p.h : sites.ground(p.x, p.y)) + .060 };
        const plate = { ...anchor, h: anchor.h + .028 };
        out.add('manhole', [
          piece(anchor, 'cylinder', 0, 0, 0, .78, .025, .78, 0x77736a),
          piece(anchor, 'cylinder', 0, .016, 0, .69, .020, .69, 0x545450),
        ], [label(plate, 'manhole', city, 'SANEAMENTO', .46, .24, true)]);
      }
    }
  }
}

function roadsides(tile, sites, out, config) {
  const explicit = sites.points.filter(p => p.kind === PT.BOLLARD);
  const covered = new Set();
  const stride = 3.4 / config.detail;
  const kerbStone = kerbStonePlanner(tile, sites);
  for (const road of sites.roads) {
    if (road.length < 7) continue;
    const seed = hash32(road.id);
    const stones = road.surface === SURF.CALCADA || road.surface === SURF.SETT;
    const residential = road.cls >= ROAD.UNCLASSIFIED && road.cls <= ROAD.PEDESTRIAN;
    const middle = sampleRoute(road, road.length / 2);
    const style = sites.localStyle(middle.x, middle.y);
    const lisbon = isLisbon(style) || isLisbon(sites.originStyle);
    if (!residential || !stones && !lisbon) continue;
    for (let d = 5 + seed % 3; d < road.length - 3; d += stride) {
      if (!out.canFit(24)) return;
      const p = sampleRoute(road, d);
      for (const side of [-1, 1]) {
        const offset = road.width / 2 + .34;
        const x = p.x - p.dy * offset * side, y = p.y + p.dx * offset * side;
        if (!sites.inside(x, y, .20) || sites.buildingAt(x, y)) continue;
        const other = sites.roadAt(x, y, road.width * .5 + 2);
        if (other?.segment.route !== road && other && other.d2 < (other.segment.route.width / 2 + .25) ** 2) continue;
        const key = `${Math.round(x * .8)},${Math.round(y * .8)}`;
        if (covered.has(key)) continue;
        covered.add(key);
        const h = Math.max(sites.ground(x, y, 0), Number.isFinite(p.h) ? p.h : -Infinity);
        const anchor = { x, y, yaw: p.yaw, h: h + .07 };
        if (stones && out.canFit(24)) {
          const color = (hash32(seed, Math.round(d), side) % 4) ? 0xd6cbb1 : 0x706c63;
          if (!kerbStone(out, road, p, side, color)) out.reserve(24);
        }
        if (lisbon && road.width <= 6.7 && (road.name || explicit.length) &&
          !explicit.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 1.4 ** 2)) {
          out.add('pilarete', [piece(anchor, 'cylinder', 0, .348, 0, .095, .70, .095, iron),
            piece(anchor, 'cylinder', 0, .690, 0, .115, .085, .115, 0x444943),
            piece(anchor, 'cylinder', 0, .10, 0, .142, .16, .142, 0x3c413c)]);
        }
      }
    }
  }
}

function railing(sites, out, point, areas) {
  const near = sites.roadAt(point.x, point.y, 18);
  const yard = areas.find(a => insidePolygon(a.rings, point.x, point.y));
  const h = sites.ground(point.x, point.y, point.z);
  let yaw = near ? Math.atan2(point.x - near.x, near.y - point.y) : 0;
  if (point.dir >= 0) yaw = Math.PI - point.dir * Math.PI / 180;
  else {
    let lowest = h - .8;
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * i / 4;
      const floor = sites.ground(point.x + Math.sin(a) * 7, point.y - Math.cos(a) * 7, h);
      if (floor < lowest) { yaw = a; lowest = floor; }
    }
  }
  const base = { x: point.x, y: point.y, h, yaw };
  for (const offset of [-4, -2, 0, 2, 4]) {
    const edge = local(base, offset, 0, 1.8);
    if (!sites.inside(edge[0], edge[1], .45) || sites.buildingAt(edge[0], edge[1]) ||
      yard && !insidePolygon(yard.rings, edge[0], edge[1])) continue;
    const street = sites.roadAt(edge[0], edge[1], 12);
    if (street?.segment.route.cls < ROAD.PEDESTRIAN && street.d2 < (street.segment.route.width / 2 + 1.2) ** 2) continue;
    const anchor = { x: edge[0], y: edge[1], h: sites.ground(edge[0], edge[1], h), yaw };
    const parts = [];
    for (const y of [.23, 1.03]) parts.push(piece(anchor, 'box', 0, y, 0, 2, .055, .055, iron));
    for (let i = -4; i <= 4; i++) parts.push(piece(anchor, 'box', i * .215, .61, 0, .03, .82, .037, iron));
    parts.push(piece(anchor, 'cylinder', -.982, .53, 0, .095, 1.06, .095, iron),
      piece(anchor, 'cylinder', -.982, 1.09, 0, .107, .13, .107, iron));
    for (const dx of [-.53, .53]) {
      parts.push(beam(local(anchor, dx - .15, .55, 0), local(anchor, dx, .80, 0), .022, .031, iron),
        beam(local(anchor, dx, .80, 0), local(anchor, dx + .15, .55, 0), .022, .031, iron),
        beam(local(anchor, dx + .15, .55, 0), local(anchor, dx, .38, 0), .022, .031, iron),
        beam(local(anchor, dx, .38, 0), local(anchor, dx - .15, .55, 0), .022, .031, iron));
    }
    out.add('railing', parts);
  }
}

function viewpoints(tile, sites, out) {
  const areas = (tile.areas ?? []).filter(a => [AREA.PLAZA, AREA.PARK, AREA.GARDEN, AREA.FOOTWAY_AREA].includes(a.cls));
  const mapped = sites.points.filter(p => p.kind === PT.VIEWPOINT);
  for (const point of mapped) railing(sites, out, point, areas);
  for (const area of areas) {
    const ring = area.rings?.[0];
    if (!/\bmiradouro\b/i.test(area.name ?? '') || !ring?.length) continue;
    let x = 0, y = 0;
    for (let i = 0; i < ring.length; i += 2) { x += ring[i]; y += ring[i + 1]; }
    x /= ring.length / 2; y /= ring.length / 2;
    if (sites.inside(x, y, 1) && insidePolygon(area.rings, x, y) &&
      !mapped.some(p => Math.hypot(p.x - x, p.y - y) < 20)) railing(sites, out, { x, y, z: area.z, dir: -1 }, [area]);
  }
}

export function build(tile, opts = {}) {
  if (!tile || (opts.level ?? tile.level ?? 0) !== 0) return {};
  const quality = Object.hasOwn(PRESETS, opts.quality) ? opts.quality : 'high';
  const config = PRESETS[quality];
  const out = collector(config);
  const sites = makeSites(tile);
  placeStreetSigns(sites, out);
  const hosts = buildCommerce(tile, sites, out, config);
  addPublicArt(tile,sites,out);
  viewpoints(tile, sites, out);
  const dry = dryingPlaces(out,config.detail>1 ? 4 : 3);
  spansAndCovers(sites, out, config, tile, dry);
  const green = startGreenery(config, quality);
  // Wall climbers run before the late kerb/pilarete pass: on dense tiles the
  // shared triangle budget would otherwise be exhausted first and no climber
  // would reach the instanced batches the client draws.
  placeWallGreenery(tile, sites, out, green);
  facadeDetails(tile, sites, out, config, hosts, dry, green);
  roadsides(tile, sites, out, config);
  const data = out.finish();
  return data.draws ? { data } : {};
}
