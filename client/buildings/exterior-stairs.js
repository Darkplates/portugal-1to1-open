import { ARCH, BF, LC, PLACE, PT, STYLE } from '../../shared/enums.js';
import { balconyType, FACADE_DEPTH_BIAS, PROFILES, TOWN_BAY_FINISH, TOWN_SASH_FINISH } from './appearance.js';
import { frontageIndex } from './modern-frontage.js';
import { minhoEdges } from './minho.js';
import { isConvex } from './polygon.js';
import { settlementAnchors } from './settlement-anchors.js';
import { buildingCentre, nearestSettlement, settlementDensity } from './settlement-heights.js';
import { MIN_TWO_TOWN_BAYS } from './town-roofs.js';
import { exteriorRunClear, wallPoint } from './vernacular-details.js';

const detached = new Set([ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE]);
const protectedFlags = BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND | BF.HAS_SHOPS;
const village = new Set([PLACE.VILLAGE, PLACE.HAMLET, PLACE.ISOLATED_DWELLING]);
const urban = new Set([PLACE.CITY, PLACE.TOWN, PLACE.SUBURB, PLACE.NEIGHBOURHOOD, PLACE.QUARTER]);
const width = 1.12, landing = 1.22, stepRun = .255;
const doorWidth = .76, doorHeight = 1.85;

export function transmontanoStairs(building, geometry) {
  return building.style === STYLE.TRAS_OS_MONTES || geometry.finish.style === STYLE.TRAS_OS_MONTES;
}

function stairSurroundings(environment) {
  const { tile, neighbours = [], centres } = environment;
  const places = [tile, ...neighbours].filter(t=>t.zone===tile.zone && t.level===tile.level).flatMap(source => (source.points ?? [])
    .filter(p => p.kind === PT.PLACE_LABEL && (village.has(p.attr) || urban.has(p.attr)))
    .map(p => ({ x: p.x + source.originX - tile.originX, y: p.y + source.originY - tile.originY,
      rank: urban.has(p.attr) ? 1 : 0, reach: p.attr === PLACE.CITY ? 550 : 325 })));
  for (const [e,n,rank] of settlementAnchors[tile.zone] ?? []) {
    const x=e-tile.originX,y=n-tile.originY,reach=rank===2 ? 550 : 325;
    if (x >= -reach && y >= -reach && x <= tile.size+reach && y <= tile.size+reach)
      places.push({x,y,rank,reach});
  }
  return { places, centres, density: settlementDensity(tile), frontage: frontageIndex(tile, neighbours) };
}

function isVillageHouse(building, geometry, environment, site) {
  const [x,y] = buildingCentre(building);
  const centre = nearestSettlement(site.places,x,y);
  if (centre?.rank || geometry.centre || site.centres?.some(c => {
    const dx = x + environment.tile.originX - c.e, dy = y + environment.tile.originY - c.n;
    return dx * dx + dy * dy < 320 * 320;
  })) return false;
  if (centre || /^(village|hamlet|isolated_dwelling)$/.test(building.tags?.place ?? '')) return true;
  const { tile } = environment;
  const n = tile.landcover?.n;
  const cover = (a,b) => tile.landcover?.cls[Math.floor(b*n/tile.size)*n+Math.floor(a*n/tile.size)];
  const density = site.density(x,y);
  return !!density && density.coverage < .14 && cover(x,y) !== LC.BUILTUP &&
    [[0,0],[9,0],[-9,0],[0,9],[0,-9]].some(([dx,dy])=>cover(x+dx,y+dy)===LC.FARMLAND);
}

function bayOffset(column, seed) {
  const fract = x => x-Math.floor(x);
  const u = column*.1031, v = seed*39*.1031;
  const nearWrap = x => x > 0 && Math.abs(x-Math.round(x)) < .00001;
  if (nearWrap(u) || nearWrap(v)) return [0,.075];
  const a=fract(u), b=fract(v);
  const dot = a*(b+33.33)+b*(a+33.33)+a*(a+33.33);
  const hash = fract((a+b+2*dot)*(a+dot));
  // The fragment shader evaluates the hash with 32-bit intermediates.
  // Include rounding and fall back to the full excursion near fract wraps.
  if (hash < .025 || hash > .975) return [0,.075];
  return [(hash-.5)*.15,.004];
}

// Bound every opening across both storeys, leaving the facade grid intact.
// Only the domestic grid is supported. Shops, overlaid frontage patterns
// and balconies wide enough to straddle the inter-bay piers are rejected.
export function domesticOpeningBands(wall, finish) {
  const { span, bay, material, wallBits, profileRow, appearance, seed } = wall;
  if (span < 1.15) return [];
  if (finish.porto || finish.village || finish.town || finish.modern || finish.utility ||
      finish.metro || finish.metroBelt || finish.fabric ||
      appearance & TOWN_BAY_FINISH && span >= MIN_TWO_TOWN_BAYS ||
      material >= 224 || material >= 64 && material < 208 || wallBits & FACADE_DEPTH_BIAS) return;
  const count = Math.max(1,Math.floor(span / Math.max(bay,1) + .5)), pitch = span / count;
  const profile = PROFILES[profileRow];
  if (!profile || profile.decoration.includes('alentejo-town')) return;
  const irregular = profile.bays.rhythm === 'irregular';
  const minho = profile.decoration.includes('minho-town') ? 1.14 : 1;
  const halfWindow = profile.window.width * .5 * minho;
  const enclosure = finish.balcony && finish.arch === ARCH.TERRACED_HOUSE && balconyType(profile.balcony.type) === 4 ? .17 : 0;
  const casing = finish.farm || appearance & TOWN_SASH_FINISH || minho > 1 ? .17 : .048 * pitch;
  const margin = Math.max(.058*pitch,casing,appearance & 128 ? .092*pitch : 0) + .015;
  const entrance = Math.min(count-1,Math.floor(count*(.34+seed*.32)));
  return Array.from({length:count}, (_, index) => {
    const [offset,error] = irregular ? bayOffset(index,seed) : [0,0];
    const centre = (index + .5 - offset) * pitch;
    const door = index === entrance ? Math.min(.24*pitch,.57) : 0;
    const width = Math.max((halfWindow + enclosure)*pitch,door) + margin + error*pitch;
    return [centre - width,centre + width];
  });
}

function facadeGaps(geometry, edge) {
  const from = (u, x, y) => (x - edge.a[0]) * edge.ux + (y - edge.a[1]) * edge.uy - u;
  let end = 0, bands;
  for (const wall of geometry.stairWalls()) {
    const [ax,ay] = wall.a, [bx,by] = wall.b;
    if (Math.abs((ax-edge.a[0])*edge.uy-(ay-edge.a[1])*edge.ux) > .015 ||
        Math.abs((bx-edge.a[0])*edge.uy-(by-edge.a[1])*edge.ux) > .015 ||
        Math.abs(from(wall.u,ax,ay)) > .015 || Math.abs(wall.span - edge.len) > .015 ||
        Math.abs(wall.u - end) > .015 || Math.min(...wall.top) < geometry.ground + geometry.finish.ground + doorHeight ||
        wall.bottom > geometry.ground + .1) continue;
    const openings = domesticOpeningBands(wall, geometry.finish);
    if (!openings) return [];
    bands = openings;
    end = from(0,bx,by);
  }
  if (Math.abs(end - edge.len) > .015) return [];
  const gaps = [];
  let left = .03;
  for (const [low,high] of [...bands,[edge.len-.03,edge.len]]) {
    if (low - left >= width + .04) gaps.push((low + left) * .5);
    left = Math.max(left,high);
  }
  return gaps;
}

export function openStoneStairSite(ring, building, finish, geometry, environment) {
  const { ground, eave, holes } = geometry;
  const { tile, neighbours, sampleSynthetic, context } = environment;
  if (!geometry.stairWalls || !sampleSynthetic || !isConvex(ring) || holes?.length ||
      building.levels !== 2 || building.flags & protectedFlags || building.landmark || building.userData?.synthetic ||
      building.tags?.shop || building.tags?.entrance || building.tags?.['building:entrance'] ||
      finish.ground < 2.15 || finish.ground > 3.65 || eave - ground - finish.ground < doorHeight ||
      !(detached.has(finish.arch) || finish.arch === ARCH.TERRACED_HOUSE)) return;
  const surroundings = environment.stairSurroundings ??= stairSurroundings(environment);
  if (!isVillageHouse(building,geometry,environment,surroundings)) return;
  const street = context.street();
  const edges = minhoEdges(ring);
  const attached = edges.filter(edge => street.partyRanges(edge,ground,building,.12).length);
  // Only a detached footprint or one end of a row qualifies.
  if (attached.length > 1 || finish.arch === ARCH.TERRACED_HOUSE && !attached.length) return;
  const gable = edge => geometry.pitch?.heightAt?.(wallPoint(edge,edge.len/2,0)) > eave+.08;
  const deck = ground + finish.ground - .045;
  edges.sort((a,b) => Number(gable(b)) - Number(gable(a)) || b.len - a.len);
  for (const edge of edges) {
    if (attached.includes(edge) || surroundings.frontage(edge)) continue;
    for (const u of facadeGaps(geometry,edge)) {
      const z = (along, out) => sampleSynthetic(...wallPoint(edge,along,out));
      const from = u - width/2, to = u + width/2;
      const footEstimate = z(u,landing + 3.4);
      const steps = Math.ceil((deck - footEstimate) / .19);
      const run = landing + steps * stepRun;
      if (steps < 7 || steps > 18 || !Number.isFinite(run)) continue;
      const foot = z(u,run);
      const rise = (deck - foot) / steps;
      if (rise < .145 || rise > .205 ||
          [from,to].some(side => Math.abs(z(side,run)-foot) > .075)) continue;
      const slices = Array.from({length:Math.ceil(run/.35)+1},(_,i) => i);
      const clear = slices.every(i => {
        const out = run * i / (slices.length - 1);
        const top = deck - Math.max(0, Math.floor((out-landing)/stepRun)) * rise;
        return exteriorRunClear(edge,from,to,out,building,ground,tile,neighbours,street) &&
          [from,u,to].every(side => z(side,out) <= top + .035);
      });
      if (clear) return { open:true, edge, u, width, landing, run, deck, foot, steps, stepRun, rise, doorWidth, doorHeight };
    }
  }
}

export const openStairTriangles = site => 12 * (site.steps + 1) + 88;

export function openStoneStair(mesh, site, stone, face, box) {
  const {edge,u,width,landing,run,deck,foot,steps,stepRun,rise,doorWidth,doorHeight} = site;
  const {ux,uy} = edge;
  // A stone tread and shallow edge of each riser remain visible either side.
  // The underside follows the pitch and leaves clear space below the flight.
  for (let i=0; i<=steps; i++) {
    const top = i === 0 ? deck : deck - (i-1)*rise;
    const out = i === 0 ? 0 : landing + (i-1)*stepRun;
    const length = i === 0 ? landing : stepRun;
    const [x,y] = wallPoint(edge,u,out + length/2);
    const grain = ((i*13 + 3)%9)-4;
    box(mesh,x,y,top-rise-.012,ux,uy,width,length,rise+.012,stone+grain*0x010101,3);
  }
  const at = (a, out, z) => wallPoint(edge,u+a,out,z);
  const [x,y] = at(0,.038,deck);
  box(mesh,x,y,deck,ux,uy,doorWidth,.085,doorHeight,0x514132);
  const [sillX,sillY] = at(0,.075,deck);
  box(mesh,sillX,sillY,deck,ux,uy,doorWidth+.09,.15,.06,stone+0x080808);
  const rail = 0x534539;
  for (const side of [-1,1]) {
    const along = side*(width/2-.055);
    const [postX,postY] = at(along,landing-.05,deck);
    box(mesh,postX,postY,deck,ux,uy,.085,.085,.84,rail);
    const [footX,footY] = at(along,run-.07,foot);
    box(mesh,footX,footY,foot,ux,uy,.085,.085,.84+rise,rail);
    const a=at(along-.043,0,deck+.77), b=at(along+.043,0,deck+.77);
    const c=at(along+.043,landing,deck+.77), d=at(along-.043,landing,deck+.77);
    const e=at(along-.043,run-.07,foot+.77+rise), f=at(along+.043,run-.07,foot+.77+rise);
    face(mesh,[d,c,b,a],rail);
    face(mesh,[e,f,c,d],rail);
    const la=at(along-.043,0,deck+.69), ld=at(along-.043,landing,deck+.69);
    const rb=at(along+.043,0,deck+.69), rc=at(along+.043,landing,deck+.69);
    face(mesh,[a,d,ld,la],rail);
    face(mesh,[d,e,at(along-.043,run-.07,foot+.69+rise),ld],rail);
    face(mesh,[rb,rc,c,b],rail);
    face(mesh,[rc,at(along+.043,run-.07,foot+.69+rise),f,c],rail);
    face(mesh,[f,at(along+.043,run-.07,foot+.69+rise),at(along-.043,run-.07,foot+.69+rise),e],rail);
  }
}
