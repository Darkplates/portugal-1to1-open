import { localShore,shoreRadius,shoreSites } from './coastal-sites.js';
import { localRail,railSites } from './rail-sites.js';
import { clocks, drinks, stone } from './lighting-data.js';
import { equipmentSites, localEquipment } from './equipment-sites.js';
import { townSites } from './town-sites.js';
import { paidParking } from './paid-parking.js';
import { addWays, localWays, wayPoint } from './wayfinding-sites.js';
import { toilets, cafes, hydrants } from './service-data.js';
import { AREA, LC, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { insidePolygon, isLisbon, isPorto, makeSites, sampleRoute, streetEnds } from '../decor/sites.js';
import { FACADES, POST_NAMES } from './nameplates.js';

const plates = new Map(Array.from(POST_NAMES, ([name,id])=>[name,'plate-'+id]));
const radius = {
  ...shoreRadius,
  'rail-cross':1.08, 'rail-barrier':1.08, 'rail-warning':1.08, 'rail-gate':1.08,
  'rail-times':.94, 'rail-seat':1.22, 'rail-shelter':2.24, 'lamp-modern':.24, 'stone-spout':.98, 'public-clock':.63, 'play-swings':1.94, 'play-slide':1.94, 'street-gym':1.61, 'charge-post':.5, 'public-phone':.51, 'cycle-dock':1.81, 'waste-basket':.28, 'lisbon-post':.14, 'bollard-stone':.18, 'rescue-tower':1.68, 'rescue-base':1.65, 'market-stall':1.52,
  'lookout-rail':2.03, 'lookout-seat':.99, 'crossing-signals':.58, hydrant:.28, 'public-wc':1.32, 'terrace-set':1.16, ecoponto: 1.94, 'parking-meter': .34, 'bike-rack': .99, 'no-entry': .34,
  'tree-grate': .64, 'tree-planter': .71, 'drinking-fountain': .36 };
const settled = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.PLAZA, LC.INDUSTRIAL, LC.ROAD_SURFACE]);
const street = r => r.cls <= ROAD.SERVICE;
const water = new Set([LC.WATER, LC.SEA, LC.WETLAND]);
const oneWayService = r => r.cls === ROAD.SERVICE && r.name && (r.flags & RF.ONEWAY) &&
  !(r.flags & (RF.BRIDGE | RF.TUNNEL | RF.AREA_EDGE));

function mapped(p) {
  if (p.kind === PT.RECYCLING && (!p.name || /ecoponto/i.test(p.name))) return 'ecoponto';
  if (p.kind !== PT.POI_OTHER || p.attr) return;
  if (paidParking.has(p.id)) return 'parking-meter';
  if (clocks.has(p.id)) return 'public-clock';
  if (stone.has(p.id)) return 'stone-spout';
  if (drinks.has(p.id) && (!p.name || /bebedouro/i.test(p.name))) return 'drinking-fountain';
}

// Keep out of the street-end wall slots used by Decor. Match the actual
// addressed building, the road name and the outward side of the wall.
function cornerPlates(sites, ends, placed) {
  const used = new Set();
  for (const {building, walls} of sites.buildings) {
    const name = building.address?.street?.trim();
    const id = FACADES.get(name) ?? POST_NAMES.get(name);
    if (!id || used.has(id) || building.minHeight > 0 || building.landmark) continue;
    const style = building.style || sites.originStyle;
    const tile = ['palma','prata','ouro','augusta'].includes(id);
    if (FACADES.has(name) && (tile ? !isLisbon(style) : !(isPorto(style) || style === STYLE.COIMBRA))) continue;
    for (const wall of walls) {
      if (wall.length < 2.6) continue;
      const {dx,dy,nx,ny} = wall;
      for (const distance of [1.08, wall.length - 1.08]) {
        const x = wall.x + distance * dx, y = wall.y + distance * dy;
        if (!sites.inside(x,y,1) || ends.some(e => Math.hypot(e.x-x,e.y-y) < 22)) continue;
        const road = sites.roadAt(x,y,16,r => r.name === name);
        if (!road || (road.x-x)*nx + (road.y-y)*ny < 1 ||
            Math.abs(road.segment.dx*dx + road.segment.dy*dy) < .8) continue;
        const z = sites.ground(x,y,NaN) + 2.86;
        if (!(z > building.groundZ + 1.95 &&
            z + .55 < building.groundZ + building.height - (building.roofHeight || 0))) continue;
        if ([-.45,0,.45].some(u => sites.buildingAt(x+dx*u+nx*.2, y+dy*u+ny*.2))) continue;
        if (placed.some(p => Math.hypot(p.x-x,p.y-y) < p.r+1)) continue;
        placed.push({model:'wall-' + id, x,y,z,yaw:Math.atan2(-nx,ny),r:.45});
        used.add(id);
        break;
      }
      if (used.has(id)) break;
    }
    if (used.size >= 3) break;
  }
}

function crossesRoute(roads, x, y, clearance) {
  for (const { pts, flags, width, cls } of roads) {
    if (!pts || flags & (RF.TUNNEL | RF.BRIDGE | RF.AREA_EDGE) || cls === ROAD.PEDESTRIAN) continue;
    const min = clearance + (Number.isFinite(width) && width > 0 ? width / 2 : 1);
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i-2], ay = pts[i-1], bx = pts[i], by = pts[i+1];
      if (x + min < Math.min(ax,bx) || x - min > Math.max(ax,bx) ||
          y + min < Math.min(ay,by) || y - min > Math.max(ay,by)) continue;
      const dx = bx - ax, dy = by - ay;
      const t = Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy) / (dx*dx + dy*dy || 1)));
      if ((x-ax-t*dx)**2 + (y-ay-t*dy)**2 < min*min) return true;
    }
  }
  return false;
}

export function streetSites(tile, lamps = [], treeLimit = 6000) {
  const { points = [], roads = [], areas = [], landcover, terrain } = tile;
  const size = tile.size || 512;
  const cover = (x, y) => landcover?.cls?.[Math.floor(y / size * landcover.n) * landcover.n +
    Math.floor(x / size * landcover.n)];
  const roadsideTree = p => {
    if (p.kind !== PT.TREE) return false;
    const lc = cover(p.x,p.y);
    return lc === LC.PLAZA || lc === LC.BUILTUP || lc === LC.RESIDENTIAL;
  };
  const hasPlate = roads.some(r => plates.has(r.name));
  const hasAddress = tile.buildings?.some(b => FACADES.has(b.address?.street?.trim()) || POST_NAMES.has(b.address?.street?.trim()));
  const hasService = roads.some(oneWayService);
  const hasTrees = roads.length && treeLimit > 0 && points.some(roadsideTree);
  const pillars = tile.mock ? [] : hydrants[[tile.zone,tile.x,tile.y].join('/')] ?? [];
  const dining = p => p.kind === PT.POI_FOOD && cafes.has(p.id);
  const town = tile.buildings?.length >= 6 && roads.some(r=>r.name && r.cls<=ROAD.PEDESTRIAN);
  const equipment = localEquipment(tile);
  const rail=localRail(tile);
  const shore=localShore(tile);
  const hasExtras = shore.length || rail.length || equipment.length || town || localWays(tile).length || points.some(wayPoint) || pillars.length || points.some(p => dining(p) || p.kind === PT.POI_OTHER && toilets.has(p.id));
  if (!terrain || (!hasExtras && !hasPlate && !hasAddress && !hasService && !hasTrees && !points.some(mapped))) return [];
  const sites = makeSites(tile);
  const placed = [];
  const wet = areas.filter(a => a.cls === AREA.WATER);

  function place(model, x, y, yaw, owner) {
    const board = model.startsWith('guide-');
    const r = board ? (model.startsWith('guide-exit-') ? 2.34 : 1.4) : radius[model] ?? .84;
    if (!Number.isFinite(x+y+yaw) || !sites.inside(x,y,r+.25)) return false;
    const z = sites.ground(x,y,NaN);
    if (!Number.isFinite(z) || (owner && !(Math.abs(owner.z-z) < .45))) return false;
    // Test the actual post position, including back-facing and short walls.
    if (model.startsWith('plate-') && sites.wallNear(x,y,{radius:3.001, margin:0, facing:false})) return false;
    if (model === 'ecoponto' && (!settled.has(cover(x,y)) ||
        placed.some(p=>p.model==='ecoponto' && Math.hypot(x-p.x,y-p.y)<85))) return false;
    if (crossesRoute(roads,x,y,r) || sites.buildingAt(x,y) ||
        sites.wallNear(x,y,{radius:r+.15, margin:0, facing:false})) return false;
    for (const p of points) {
      if (p === owner || p.kind === PT.PLACE_LABEL) continue;
      const gap = p.kind === PT.BUS_STOP || p.kind === PT.KIOSK ? 2 : .58;
      if ((p.x-x)**2 + (p.y-y)**2 < (r+gap)**2) return false;
    }
    if (lamps.some(p => (p.x-x)**2 + (p.y-y)**2 < (r+.34)**2) ||
        placed.some(p => (p.x-x)**2 + (p.y-y)**2 < (r+p.r+.25)**2)) return false;
    // The sign overhang is high above the pavement. Test grade over
    // the actual footing, retaining full clearance for the sign itself.
    const gate = model==='rail-barrier'||model==='rail-gate';
    const foot = board || model==='rail-cross' || model==='rail-warning' || model==='rail-times' || model === 'crossing-signals' || model.startsWith('plate-') || model === 'no-entry' ? .09 : r;
    const square = model.startsWith('beach-') || model === 'stone-spout' || model.startsWith('play-') || model === 'street-gym' || model === 'public-phone' || model === 'charge-post' || model.startsWith('rescue-') || model === 'market-stall' || model.startsWith('tree-') ||
      model === 'public-wc' || model === 'terrace-set';
    const depth = model==='rail-shelter' ? 1.02 : square ? r : .32*r;
    const tolerance = gate ? .14 : model === 'tree-grate' ? .025 : model === 'rescue-tower' ? .57 : model === 'rescue-base' ? .21 : .075;
    const across = Math.cos(yaw), north = Math.sin(yaw);
    for (const u of [-r, 0, r]) for (const v of [-depth, 0, depth]) {
      const a = x + u*across - v*north, b = y + u*north + v*across;
      // Only the cabinet side has a wide footing. The opposite side is air.
      const support = gate ? (u>0?.91:.115) : foot;
      if (!sites.inside(a,b) || water.has(cover(a,b)) || wet.some(area => insidePolygon(area.rings,a,b)) ||
          !(Math.abs(sites.ground(x + (a-x)*support/r, y + (b-y)*support/r, NaN)-z) <= tolerance)) return false;
    }
    const item = {model,x,y,z,yaw,r};
    if (model === 'crossing-signals' || model === 'lookout-rail') item.replaces = owner.id;
    placed.push(item);
    return true;
  }

  for (const p of points.filter(mapped).sort((a,b) => a.id-b.id)) {
    if (!Number.isFinite(p.x+p.y+p.z)) continue;
    const model = mapped(p);
    if (model === 'drinking-fountain' || model === 'stone-spout' || model === 'public-clock') {
      if (model!=='public-clock' && points.some(q => q.kind === PT.FOUNTAIN && Math.hypot(q.x-p.x,q.y-p.y)<6)) continue;
      const path = sites.roadAt(p.x,p.y,16);
      if (path || settled.has(cover(p.x,p.y)) || cover(p.x,p.y)===LC.PARK)
        place(model,p.x,p.y,path ? Math.atan2(p.x-path.x,path.y-p.y) : 0,p);
      continue;
    }
    const road = sites.roadAt(p.x,p.y,model === 'ecoponto' ? 10 : 24,street);
    if (!road) continue;
    const yaw = p.dir >= 0 ? -p.dir * Math.PI / 180 : Math.atan2(p.x-road.x,road.y-p.y);
    place(model,p.x,p.y,yaw,p);
  }
  // Decor owns facade plaques. Use freestanding enamel signs only on
  // named street ends with no supporting facade in its search radius.
  const ends = hasPlate || hasService || hasAddress ? streetEnds(sites) : [];
  if (hasAddress) cornerPlates(sites, ends, placed);
  if (hasPlate || hasService) for (const end of ends) {
    // The bake reverses oneway=-1. Only face the exit of a named
    // one-way service lane at a genuine junction, never a clipped end.
    if (end.end && oneWayService(end.road) && end.road.length >= 12 &&
        sites.inside(end.x, end.y, 6)) {
      const junction = sites.roadAt(end.x, end.y, .35, r => r.cls <= ROAD.LIVING_STREET);
      if (junction && Math.abs(junction.segment.dx * end.dx + junction.segment.dy * end.dy) < .75) {
        const along = junction.segment.route.width / 2 + 2.35;
        const side = end.road.width / 2 + .75;
        place('no-entry', end.x - end.dx * along - end.dy * side,
          end.y - end.dy * along + end.dx * side, Math.atan2(-end.dx, end.dy));
      }
    }
    const model = plates.get(end.road.name);
    if (!model || placed.some(p => p.model === model || p.model === 'wall-'+POST_NAMES.get(end.road.name)) || sites.wallNear(end.x,end.y,{radius:22})) continue;
    for (const inset of [5, 8, 11, 14, 18, 22, 26]) {
      if (end.road.length < inset) break;
      const {x, y, dx, dy} = sampleRoute(end.road, end.end ? end.road.length - inset : inset);
      const fitted = [-1, 1].some(side => {
        const offset = side * (end.road.width / 2 + 1.28);
        return place(model, x - dy * offset, y + dx * offset, Math.atan2(-side * dy, -side * dx));
      });
      if (fitted) break;
    }
  }
  if (hasTrees) {
    const first = placed.length;
    let count = 0, mappedCount = 0;
    for (const p of points) {
      if (p.kind !== PT.TREE || !sites.inside(p.x,p.y) || !Number.isFinite(Math.fround(p.z))) continue;
      if (++mappedCount > treeLimit) break;
      if (!roadsideTree(p) || Math.abs(sites.ground(p.x,p.y,NaN) - p.z) > .09) continue;
      const lc = cover(p.x,p.y);
      const verge = sites.roadAt(p.x,p.y,9,street);
      if (!verge || Math.sqrt(verge.d2) < verge.segment.route.width / 2 + .75) continue;
      const raised = lc === LC.PLAZA && Math.sqrt(verge.d2) > verge.segment.route.width / 2 + 2.5;
      if (place(raised ? 'tree-planter' : 'tree-grate',p.x,p.y,0,p) && ++count === 8) break;
    }
    // Keep a single treatment per block. A low grate can fit any of
    // these sites. Never widen a checked grate into a larger planter.
    const planters = placed.slice(first).filter(p => p.model === 'tree-planter');
    if (planters.length > count / 2) placed.splice(first, count, ...planters);
    else for (let i = first; i < placed.length; i++) {
      const p = placed[i];
      if (p.model !== 'tree-planter') continue;
      // Recheck the stricter grade requirement of a flush grate.
      if ([-.64,0,.64].some(dx => [-.64,0,.64].some(dy =>
        !(Math.abs(sites.ground(p.x+dx,p.y+dy,NaN)-p.z) <= .025)))) {
        placed.splice(i--,1);
      } else {
        p.model = 'tree-grate';
        p.r = radius['tree-grate'];
      }
    }
  }
  // Existing sites have priority. These optional additions cannot displace them.
  let facilities = 0, tables = 0, posts = 0;
  for (const p of points) {
    if (p.kind === PT.POI_OTHER && toilets.has(p.id) && !p.attr && facilities < 2) {
      const road = sites.roadAt(p.x,p.y,25);
      if (road && place('public-wc',p.x,p.y,Math.atan2(p.x-road.x,road.y-p.y),p)) facilities++;
    }
    if (!dining(p) || tables >= 3) continue;
    const road = sites.roadAt(p.x,p.y,28);
    if (!road) continue;
    const front = sites.wallNear(p.x,p.y,{radius:13,margin:1.55,target:road});
    if (!front) continue;
    const {nx,ny,dx,dy,length} = front.wall;
    // Keep away from Decor's central terrace and its two +/-2.35 m slots.
    // Use the same frontage, with room for a pedestrian lane behind the tables.
    for (const shift of [-5.25,5.25]) {
      if (front.offset+shift < 1.55 || front.offset+shift > length-1.55) continue;
      const x = front.x+3.18*nx+shift*dx, y = front.y+3.18*ny+shift*dy;
      if (!settled.has(cover(x,y)) || points.some(q=>q!==p && q.kind===PT.POI_FOOD &&
          Math.hypot(q.x-x,q.y-y)<6)) continue;
      if (place('terrace-set',x,y,Math.atan2(-nx,ny))) { tables++; break; }
    }
  }
  for (const [,x,y] of pillars) {
    if (posts >= 6) break;
    const road = sites.roadAt(x,y,12,street);
    if (road && settled.has(cover(x,y)) && place('hydrant',x,y,Math.atan2(x-road.x,road.y-y))) posts++;
  }
  addWays(tile,sites,place);
  if (equipment.length) equipmentSites(equipment,tile,sites,placed,place,cover);
  if (rail.length) railSites(rail,tile,sites,lamps,placed,place);
  if (town) townSites(tile,sites,placed,place,cover);
  if(shore.length)shoreSites(shore,tile,sites,lamps,placed,place);
  return placed;
}
