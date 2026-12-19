import { ARCH, BF, LC, PLACE, PT, ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { local, piece } from './batches.js';
import { wallAt } from './sites.js';

const country = new Set([STYLE.MINHO_GRANITE, STYLE.TRAS_OS_MONTES, STYLE.BEIRA_SCHIST,
  STYLE.BEIRA_GRANITE, STYLE.CENTRO_LITORAL, STYLE.OESTE_RIBATEJO, STYLE.ALENTEJO_WHITE,
  STYLE.ALGARVE, STYLE.MADEIRA, STYLE.AZORES]);

export const regionalTown = style => country.has(style);

// A place label can fall in the next tile. Use sparse regional fabric
// there, but never use a settlement or a building flag as shop evidence.
export function villageContext(sites, count) {
  if (!count) return false;
  const labels = sites.points.filter(p => p.kind === PT.PLACE_LABEL);
  if (labels.some(p => p.attr === PLACE.VILLAGE || p.attr === PLACE.HAMLET)) return true;
  return country.has(sites.originStyle) && count <= 45 &&
    (labels.some(p => p.attr === PLACE.TOWN) || sites.buildings.length <= 240);
}

export function villageLettering(id, kind) {
  return ['pharmacy', 'butcher', 'grocery'].includes(kind) || hash32(id, 0x641) % 3 === 0
    ? 'villageEnamel' : 'villagePaint';
}

export function stripDoor(style, kind) {
  return (style === STYLE.ALENTEJO_WHITE || style === STYLE.ALGARVE) &&
    ['cafe', 'tasca', 'restaurant', 'grocery', 'butcher', 'pastry'].includes(kind);
}

const traffic = route => route.cls < ROAD.PEDESTRIAN;
function clearSite(tile, sites, a, width, depth, occupied) {
  if (occupied.some(b => Math.hypot(a.x-b.x, a.y-b.y) < 1.65)) return false;
  for (const x of [-width, 0, width]) for (const z of [-depth, depth]) {
    const [e,n] = local(a, x, 0, z);
    if (!sites.inside(e,n,2.1) || sites.buildingAt(e,n)) return false;
    const cover = tile.landcover;
    if (cover?.n) {
      const k = cover.n/sites.size;
      const cls = cover.cls[Math.floor(n*k)*cover.n + Math.floor(e*k)];
      if (cls === LC.SEA || cls === LC.WATER) return false;
    }
    const road = sites.roadAt(e,n,14,traffic);
    if (road && road.d2 < (road.segment.route.width/2+.24)**2) return false;
    if (Math.abs(sites.ground(e,n,a.h)-a.h) > .17) return false;
  }
  return true;
}

export function placeDoorBench(tile, sites, out, front, shop, occupied) {
  const { wall, offset } = front;
  const side = offset > wall.length/2 ? -1 : 1;
  for (const sign of [side,-side]) {
    const at = offset + sign*(shop.width/2+.79);
    if (at < .72 || at > wall.length-.72) continue;
    const a = wallAt(wall, at, .38);
    a.h = sites.ground(a.x,a.y,shop.anchor.h);
    if (!clearSite(tile,sites,a,.64,.27,occupied)) continue;
    const parts = [];
    const box = (...args) => parts.push(piece(a, 'box', ...args));
    for (const x of [-.47,.47]) box(x,.21,0,.115,.42,.39,0x948e80);
    for (const z of [-.14,0,.14]) box(0,.445,z,1.22,.052,.125,0x896044);
    for (const x of [-.47,.47]) box(x,.62,-.178,.045,.44,.048,0x33403b);
    for (const y of [.65,.78]) box(0,y,-.178,1.19,.095,.044,0x795238);
    if (out.add('doorBench', parts, [], '', { kind: 'doorBench', anchor: a,
      pointId: shop.pointId, halfWidth: .64, halfDepth: .27, feet: 2 })) {
      occupied.push(a);
      return true;
    }
  }
}

// A steep lane, a shared frontage or a low eave can rule out a full
// storefront. Keep the plaque on the mapped host and off existing bays.
function wallPlaque(sites, out, point, kind, color, title, occupied) {
  const host = sites.buildingAt(point.x,point.y);
  if (!host || !(host.building.flags & BF.HAS_SHOPS) ||
      [ARCH.CHURCH, ARCH.CHAPEL, ARCH.FORTIFICATION, ARCH.RUIN].includes(host.building.archetype)) return false;
  const target = sites.roadAt(point.x,point.y,32);
  const front = sites.wallNear(point.x,point.y,{ host, target, margin:.74, facing:!!target }) ??
    sites.wallNear(point.x,point.y,{ host, margin:.74, facing:false });
  if (!front) return false;
  const { wall, offset } = front;
  for (const shift of [0,2.4,-2.4,4.8,-4.8]) {
    if (offset+shift < .7 || offset+shift > wall.length-.7) continue;
    const a = wallAt(wall,offset+shift,.05);
    if (!sites.inside(a.x,a.y) || sites.buildingAt(a.x,a.y) ||
        occupied.some(b => Math.hypot(a.x-b.x,a.y-b.y) < 2.2)) continue;
    const b = host.building;
    const floor = sites.ground(a.x,a.y,b.groundZ);
    a.h = Math.min(floor+1.93,b.groundZ+b.height-(b.roofHeight||0)-.26);
    if (a.h < floor+1.34 || a.h < b.groundZ+(b.minHeight||0)+.25) continue;
    const face = wallAt(wall,offset+shift,.115);
    const labels = title ? [{ ...face, h:a.h, theme:'villageEnamel', title, subtitle:'',
      w:1.16, height:.35, horizontal:false }] : [];
    const parts = [piece(a,'box',0,0,0,1.22,.41,.118,color)];
    if (out.add('villagePlaque', parts, labels, '', { kind:'villagePlaque', pointId:point.id,
      shop:kind, anchor:a, hostId:b.id })) {
      occupied.push(a);
      return true;
    }
  }
  return false;
}

// Where the tile has a commercial point but no suitable wall, use a small
// enamel board on a post. Do not construct a fictitious shop building.
export function placeVillageSign(tile, sites, out, point, kind, color, title, occupied) {
  if (wallPlaque(sites,out,point,kind,color,title,occupied)) return;
  const road = sites.roadAt(point.x,point.y,32);
  const a = { x: point.x, y: point.y, yaw: 0 };
  const candidates = [];
  if (road) {
    const { dx, dy, route } = road.segment;
    const sign = (point.x-road.x)*dy - (point.y-road.y)*dx < 0 ? -1 : 1;
    const yaw = Math.atan2(-sign*dy,-sign*dx);
    a.yaw = yaw;
    const distance = Math.sqrt(road.d2);
    const setback = route.width/2 + .95;
    for (const shift of [0,1.8,-1.8,3.6,-3.6]) {
      const offset = Math.max(setback, Math.min(distance, setback+1.5));
      candidates.push({ x: road.x + sign*dy*offset + dx*shift,
        y: road.y - sign*dx*offset + dy*shift, yaw });
    }
  }
  candidates.push(a);
  for (const anchor of candidates) {
    if (Math.hypot(anchor.x-point.x,anchor.y-point.y) > 22) continue;
    anchor.h = sites.ground(anchor.x,anchor.y,point.z);
    if (!clearSite(tile,sites,anchor,.6,.15,occupied)) continue;
    const parts = [], box = (...args) => parts.push(piece(anchor, 'box', ...args));
    box(0,.89,0,.081,1.78,.081,0x32433c);
    box(0,.1,0,.22,.2,.22,0xa09887);
    box(0,1.5,.04,1.17,.43,.075,color);
    for (const y of [1.29,1.71]) box(0,y,.048,1.18,.026,.084,0xd7c9a7);
    if (kind === 'pharmacy') {
      for (const [w,h] of [[.45,.14],[.14,.45]])
        parts.push(piece(anchor,'lamp',0,1.96,0,w,h,.083,0x33e875));
    } else if (kind === 'cafe' || kind === 'pastry') {
      // A glazed cup and saucer identify an unnamed café without fake text.
      box(0,1.76,0,.42,.035,.075,0xf5ebca);
      box(-.015,1.855,0,.253,.165,.074,0xf5ebca);
      box(.145,1.87,0,.083,.086,.038,0xd3c59d);
      box(-.016,1.948,0,.29,.023,.074,color);
    }
    const [x,y,h] = local(anchor,0,1.5,.083);
    const labels = title ? [{ x,y,h,yaw:anchor.yaw,theme:'villageEnamel',
      title,subtitle:'',w:1.13,height:.38,horizontal:false }] : [];
    if (out.add('villageSign', parts, labels, '', { kind:'villageSign', anchor, shop:kind,
      pointId:point.id, halfWidth:.60, halfDepth:.15, feet:1 })) occupied.push(anchor);
    return;
  }
}

export function fitVillageFixture(item, matrixAt, surface, clear) {
  const { anchor:a, halfWidth, halfDepth, feet, refs } = item;
  if (!clear(a.x,a.y,a.yaw,halfWidth,halfDepth)) return;
  const ground = [];
  for (let i=0; i<feet; i++) {
    const { matrix, offset } = matrixAt(i);
    ground.push(surface ? surface(matrix[offset+12],-matrix[offset+14]) : a.h);
  }
  const high = Math.max(...ground);
  if (!Number.isFinite(high) || high-Math.min(...ground) > .18) return;
  const lift = high-a.h;
  const changes = refs.map((_,i) => {
    const { matrix, offset } = matrixAt(i);
    const extra = i < feet ? high-ground[i]+.004 : 0;
    return { height: matrix[offset+13]+lift-extra/2, scaleY: matrix[offset+5]+extra };
  });
  return { changes, lift };
}
