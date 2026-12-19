import {planBeachPlay} from './shore-play.js';
import {bathingZones,inBathingZone,nearRestrictedBeach,restrictedBeach} from './beach-access.js';
import { planActivities } from './context-sites.js';
import { AREA, LC, RF, ROAD, STYLE, ZONE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { hash32 } from '../../shared/hash.js';
import { prepareCoast } from '../ground/coast-source.js';
import { roadWidth } from '../ground/styles.js';
import { contains, ringBounds } from '../ground/water-footprint.js';
import { BOAT_DIMENSIONS, BOAT_STRIDE } from './fishing-grounds.js';
import { ANIMAL, BEACH } from './outdoor-layout.js';
import { beachRows, beachShore, dryStrip } from './beach-rows.js';
import { planCoast } from './coast-sites.js';
import { planFestivals } from './festival-sites.js';

const BEACH_LIMITS = [104, 100, 4];
const BEACH_COST = [232, 152, 32]; // Conservative near triangle counts.
const BEACH_BUDGET = 25_100; // Reserve the balance of 30k for a full herd.
const SHORE_PROBES = [[1, 0], [-1, 0], [0, 1], [0, -1], [.707, .707], [-.707, -.707], [.707, -.707], [-.707, .707]];

const NAZARE = -6143763;
const [nazareE, nazareN] = project(0, -9.07448, 39.59090);
// The beach's urban edge runs about seven degrees east of north.
const TENT_ANGLE = -.125;
const s = Math.sin(TENT_ANGLE), c = Math.cos(TENT_ANGLE);
const leziria = Float64Array.from([
  [-9.02, 38.83], [-8.87, 38.79], [-8.67, 38.90], [-8.72, 39.04],
  [-8.58, 39.20], [-8.75, 39.25], [-8.89, 39.09], [-9.01, 38.98],
].flatMap(([lon, lat]) => project(0, lon, lat)));
const leziriaShape = { ...ringBounds([leziria]), rings: [leziria] };

const exclusions = new Set([AREA.PLAZA, AREA.PARKING, AREA.PARK, AREA.GARDEN, AREA.PLAYGROUND,
  AREA.PITCH, AREA.CEMETERY, AREA.FOOTWAY_AREA, AREA.ROAD_AREA, AREA.PIER, AREA.SCHOOLYARD]);
function groundClass(tile) {
  const { n, cls } = tile.landcover ?? {};
  const scale = n / tile.size;
  return (x, y) => {
    const i = Math.floor(x * scale), j = Math.floor(y * scale);
    return i >= 0 && j >= 0 && i < n && j < n ? cls?.[j * n + i] : undefined;
  };
}
const rand = (seed, salt) => hash32(seed, salt) / 2 ** 32;
const inBounds = (box, x, y, pad = 0) => x >= box.west - pad && x <= box.east + pad &&
  y >= box.south - pad && y <= box.north + pad;

function bounds(pts) {
  const box = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (let i = 0; i < pts.length; i += 2) {
    box.west = Math.min(box.west, pts[i]);
    box.east = Math.max(box.east, pts[i]);
    box.south = Math.min(box.south, pts[i + 1]);
    box.north = Math.max(box.north, pts[i + 1]);
  }
  return box;
}

function distance2(ax, ay, bx, by, x, y) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return (x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2;
}

function lineNear(pts, x, y, pad, closed = false) {
  for (let i = 0, j = closed ? pts.length - 2 : 0; i < pts.length; j = i, i += 2) {
    if (distance2(pts[j], pts[j + 1], pts[i], pts[i + 1], x, y) < pad * pad) return true;
  }
  return false;
}

function clearance(tile, plaza = false, activity = false) {
  const polygons = [];
  for (const { ring, holes } of tile.buildings ?? []) {
    if (ring?.length >= 6) polygons.push({ ...bounds(ring), rings: [ring, ...(holes ?? [])] });
  }
  for (const { cls, rings } of tile.areas ?? []) {
    if (activity && cls === AREA.PIER) continue;
    if (plaza && (cls === AREA.PLAZA || cls === AREA.FOOTWAY_AREA)) continue;
    if (!exclusions.has(cls) && !(plaza && cls === AREA.WATER)) continue;
    const box = ringBounds(rings);
    if (box) polygons.push({ ...box, rings });
  }
  const lines = (tile.roads ?? []).filter(r => !(activity && [ROAD.FOOTWAY,ROAD.PEDESTRIAN,ROAD.PATH,ROAD.CYCLEWAY].includes(r.cls)) && !(r.flags & RF.TUNNEL) && r.pts?.length >= 4)
    .map(r => ({ ...bounds(r.pts), pts: r.pts,
      width: r.cls <= 16 ? roadWidth(r, 'road') / 2 : Math.max(.5, (r.width || 1) / 2) }));
  return (x, y, pad) => !polygons.some(p => inBounds(p, x, y, pad) &&
    (contains(p, x, y) || p.rings.some(ring => lineNear(ring, x, y, pad, true)))) &&
    !lines.some(l => inBounds(l, x, y, pad + l.width) && lineNear(l.pts, x, y, pad + l.width));
}

const fieldConflicts = new Set([AREA.INDUSTRIAL_YARD, AREA.RAILWAY_YARD, AREA.VINEYARD, AREA.ORCHARD,
  AREA.CONSTRUCTION, AREA.SALT_PAN, AREA.SWIMMING_POOL, AREA.WATER, AREA.WETLAND, AREA.MARINA]);

function livestockRegion(tile, style) {
  const e = tile.originX + tile.size / 2, n = tile.originY + tile.size / 2;
  if (tile.zone >= ZONE.AZORES_W && tile.zone <= ZONE.AZORES_E) return [ANIMAL.COW];
  if (tile.zone !== ZONE.MAINLAND) return;
  if (style === STYLE.MINHO_GRANITE || style === STYLE.TRAS_OS_MONTES) return [ANIMAL.BARROSA];
  // Serra da Estrela uplands. Keep sheep out of valley towns.
  if (e>32605 && e<63378 && n>62443 && n<97064) return [ANIMAL.SHEEP];
  if (contains(leziriaShape, e, n)) return [ANIMAL.BULL, ANIMAL.HORSE];
  if (style === STYLE.ALENTEJO_WHITE || style === STYLE.EVORA_HISTORIC) return [ANIMAL.SHEEP, ANIMAL.PIG];
}

function livestock(tile, style, land, heightAt, water, clear) {
  const kinds = livestockRegion(tile, style);
  if (!kinds || !tile.landcover?.cls || (tile.x + tile.y) % 2 !== 0) return;
  const montado = kinds.includes(ANIMAL.PIG);
  // Grass is the v10 pasture class. Reject dense settlement tiles and
  // require open space beyond the actual hoof footprint.
  if ((tile.buildings?.length ?? 0) > 60) return;
  const eligible = cls => cls === LC.GRASS || cls === LC.FARMLAND;
  // Avoid searching a sparse tile and reserve a compact, stable group in open ground.
  let samples = 0, oak = 0;
  for (let i = 0; i < tile.landcover.cls.length; i += 5) {
    const cls = tile.landcover.cls[i];
    if (eligible(cls)) samples++;
    if (cls === LC.CORK_OAK) oak++;
  }
  if (samples < tile.landcover.cls.length * .006) return;
  const seed = hash32(tile.zone, tile.x, tile.y, 253);
  // Thin homogeneous crop country. Retain the original pasture cadence.
  if (!tile.landcover.cls.includes(LC.GRASS) && hash32(seed,77)%4) return;
  const kind = montado ? (oak >= samples * .12 && rand(seed, 1) < .48 ? ANIMAL.PIG : ANIMAL.SHEEP) :
    kinds[hash32(seed, 1) % kinds.length];
  const count = kind === ANIMAL.HORSE ? 5 : kind === ANIMAL.SHEEP ? 12 : 7 + hash32(seed, 2) % 4;
  const extent = kind === ANIMAL.SHEEP || kind === ANIMAL.PIG ? 23 : 29;
  const lowland = kind === ANIMAL.BULL || kind === ANIMAL.HORSE;
  // In mixed tiles a coarse pasture cell can cover an entire small orchard.
  const conflicts = (tile.areas ?? []).filter(a=>fieldConflicts.has(a.cls))
    .map(a=>({...ringBounds(a.rings),rings:a.rings}));
  const patch = (x, y) => {
    if (!eligible(land(x, y)) || conflicts.some(p=>inBounds(p,x,y) && contains(p,x,y))) return false;
    const h = heightAt(x, y);
    return Number.isFinite(h) && (!lowland || h < 13) && (montado || kind !== ANIMAL.SHEEP || h > 600) && !Number.isFinite(water?.level(x, y));
  };
  const nearOak = (x, y) => land(x, y) === LC.CORK_OAK ||
    land(x - 24, y) === LC.CORK_OAK || land(x + 24, y) === LC.CORK_OAK ||
    land(x, y - 24) === LC.CORK_OAK || land(x, y + 24) === LC.CORK_OAK;
  for (let attempt = 0; attempt < 36; attempt++) {
    const x = 33 + rand(seed, 10 + attempt * 2) * (tile.size - 66);
    const y = 33 + rand(seed, 11 + attempt * 2) * (tile.size - 66);
    if (!patch(x, y) || kind === ANIMAL.PIG && !nearOak(x, y) || !clear(x, y, 9)) continue;
    if (!eligible(land(x+9,y)) || !eligible(land(x-9,y)) ||
        !eligible(land(x,y+9)) || !eligible(land(x,y-9))) continue;
    const herd = [];
    for (let slot = 0; slot < count * 4 && herd.length < count; slot++) {
      const animal = hash32(seed, attempt, slot), angle = rand(animal, 1) * Math.PI * 2;
      const reach = 2 + Math.sqrt(rand(animal, 2)) * (extent - 2);
      const ax = x + Math.cos(angle) * reach, ay = y + Math.sin(angle) * reach;
      if ((kind === ANIMAL.PIG && !nearOak(ax,ay)) || !patch(ax, ay) || !patch(ax + 2.2, ay) || !patch(ax - 2.2, ay) ||
          !patch(ax, ay + 2.2) || !patch(ax, ay - 2.2)) continue;
      if (herd.some(a => (a[0] - ax) ** 2 + (a[1] - ay) ** 2 < 3.4 ** 2) || !clear(ax, ay, 7)) continue;
      const foot = heightAt(ax, ay);
      const yaw = rand(animal, 3) * Math.PI * 2;
      const de = -Math.sin(yaw), dn = Math.cos(yaw);
      const rise = heightAt(ax + de, ay + dn) - heightAt(ax - de, ay - dn);
      const cross = heightAt(ax + dn, ay - de) - heightAt(ax - dn, ay + de);
      if (Math.abs(rise) > .45 || Math.abs(cross) > .43) continue;
      herd.push([ax, ay, foot, yaw, .86 + rand(animal, 4) * .27, kind, animal & 0xffffff, Math.atan(rise / 2)]);
    }
    if (herd.length >= 5) return Float32Array.from(herd.flat());
  }
}

function beachLife(tile, land, heightAt, water, clear, fishingBoats, play, reserveCoast) {
  const beaches = [];
  for (const area of tile.areas ?? []) {
    if (area.cls !== AREA.BEACH || restrictedBeach(area)) continue;
    const box = ringBounds(area.rings);
    if (box) beaches.push({ ...box, rings: area.rings, id: area.id, named: Boolean(area.name) });
  }
  if (!beaches.length) return;
  const shore = beachShore(tile);
  const zones = bathingZones(tile);
  const rows = [], counts = [0, 0, 0, 0, 0, 0], used = new Map();
  // Only test neighbours in the surrounding cells on a packed beach.
  const crowded = (x, y, radius) => {
    const key = Math.floor(x / 4) + Math.floor(y / 4) * 256;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      if (used.get(key + i + j * 256)?.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < (p.radius + radius) ** 2)) return true;
    }
    return false;
  };
  function occupy(x, y, radius) {
    const key = Math.floor(x / 4) + Math.floor(y / 4) * 256;
    if (!used.has(key)) used.set(key, []);
    used.get(key).push({ x, y, radius });
  }
  let triangles = 0;
  const { originX: ox, originY: oy, size } = tile;
  const onSand = (area, x, y) => contains(area, x, y) && land(x, y) === LC.SAND &&
    !Number.isFinite(water?.level(x, y));
  if(water && shore)play.push(...planBeachPlay(tile,beaches,shore,beachShore(tile,true),heightAt,(area,x,y)=>
    onSand(area,x,y) && clear(x,y,1.15) && !area.rings.some(r=>lineNear(r,x,y,.65,true)) &&
    !(fishingBoats?.some((v,i)=>i%BOAT_STRIDE===0 && (v-x)**2+(fishingBoats[i+1]-y)**2<12**2)),occupy));
  const reservations = reserveCoast();
  const vacant = (x, y, pad) => reservations.every(([e, n, radius]) => Math.hypot(e - x, n - y) > radius + pad);
  const place = (area, x, y, kind, seed, yaw, radius) => {
    if ((!shore && (counts[kind] >= BEACH_LIMITS[kind] || triangles + BEACH_COST[kind] > BEACH_BUDGET)) ||
        (kind === BEACH.FLAG && counts[kind] >= BEACH_LIMITS[kind]) ||
        x <= radius || y <= radius ||
        x >= size - radius || y >= size - radius || nearRestrictedBeach(tile,x,y) || !onSand(area, x, y)) return false;
    const h = heightAt(x, y);
    if (!(h >= 1.19) || crowded(x, y, radius) || !dryStrip(shore, x, y)) return false;
    for (let i = 0; i < (fishingBoats?.length ?? 0); i += BOAT_STRIDE) {
      if (!fishingBoats[i + 7]) continue;
      const half = BOAT_DIMENSIONS[fishingBoats[i + 5]].length * fishingBoats[i + 4] / 2 + radius;
      if ((fishingBoats[i] - x) ** 2 + (fishingBoats[i + 1] - y) ** 2 < half ** 2) return false;
    }
    for (const [dx, dy] of SHORE_PROBES) {
      const e = x + radius * dx, n = y + radius * dy;
      const support = heightAt(e, n);
      if (!onSand(area, e, n) || !(support >= 1.01) || Math.abs(support - h) > .18) return false;
    }
    if (area.rings.some(ring => lineNear(ring, x, y, radius, true)) || !clear(x, y, radius + .6) ||
        !vacant(x, y, radius)) return false;
    const scale = kind === BEACH.FLAG ? 1 : .9 + rand(seed, 19) * .15;
    rows.push(x, y, h + .025, yaw, scale, kind, seed & 0xffffff, 0);
    occupy(x, y, radius);
    counts[kind]++;
    if (!shore) triangles += BEACH_COST[kind];
    return true;
  };
  for (const area of beaches) {
    if (tile.zone !== ZONE.MAINLAND || area.id !== NAZARE) continue;
    // Generate straight rows in the promenade frame. The area clips their ends.
    const corners = [[area.west, area.south], [area.west, area.north], [area.east, area.south], [area.east, area.north]];
    const stations = corners.map(([x, y]) => (y + oy - nazareN) * c - (x + ox - nazareE) * s);
    for (let row = 0; row < 7; row++) {
      const across = row * 5 + 6;
      for (let i = Math.max(0, Math.ceil(Math.min(...stations) / 5)); i * 5 < Math.min(1080, Math.max(...stations)); i++) {
        if (i % 12 === 11) continue; // Cross aisles to the sea.
        const x = nazareE + across * c - i * 5 * s - ox, y = nazareN + across * s + i * 5 * c - oy;
        place(area, x, y, BEACH.TENT, hash32(NAZARE, row, i), Math.PI / 2 + TENT_ANGLE, 1.65);
      }
    }
  }
  for (const area of beaches) {
    if (shore) {
      beachRows(tile, area, shore, place, (x, y, seed, yaw) => {
        if (x < 2 || y < 2 || x > size - 2 || y > size - 2 || crowded(x, y, 1.8) || nearRestrictedBeach(tile,x,y) ||
            !inBathingZone(zones, x, y) || heightAt(x, y) > .3 || !clear(x, y, 1) || !vacant(x, y, 1)) return;
        rows.push(x, y, 0, yaw, .9 + rand(seed, 12) * .15, BEACH.SWIM, seed & 0xffffff, 0);
        occupy(x, y, 1.8);
      });
      continue;
    }
    const gap = area.named ? 11 : 17;
    let sinceFlag = 11;
    for (let i = Math.floor(area.west / gap); i * gap < area.east; i++) {
      for (let j = Math.floor(area.south / gap); j * gap < area.north; j++) {
        const seed = hash32(tile.zone, tile.x, tile.y, i, j);
        const x = (i + .16 + .68 * rand(seed, 1)) * gap, y = (j + .16 + .68 * rand(seed, 2)) * gap;
        if (tile.zone === ZONE.MAINLAND && area.id === NAZARE) {
          const station = (y + oy - nazareN) * c - (x + ox - nazareE) * s;
          if (station >= 0 && station < 1080 && (x + ox - nazareE) * c + (y + oy - nazareN) * s > 3) continue;
        }
        if (place(area, x, y, BEACH.PARASOL, seed, rand(seed, 3) * 6.2831853, 1.65) && ++sinceFlag >= 12 &&
            area.named && place(area, x + 3.8, y, BEACH.FLAG, seed, .8, .9)) sinceFlag = 0;
      }
    }
  }
  if (rows.length) return Float32Array.from(rows);
}

// OSM features-v4, OpenStreetMap contributors (ODbL). Projected anchors
// select one owner tile and one open portion of each mapped plaza.
const squares=[
  [1317749306,-87501,-105437], // Rossio
  [-3012011,-40110,164466], // Aliados
  [677181958,-87257,-106167], // Terreiro do Paco
];

function squareBirds(tile,height,water) {
  if(tile.zone!==0)return;
  for(const [id,e,n] of squares) {
    const cx=e-tile.originX,cy=n-tile.originY;
    if(cx<0 || cy<0 || cx>=tile.size || cy>=tile.size)continue;
    const square=tile.areas?.find(a=>a.cls===AREA.PLAZA && a.id===id);
    if(!square)continue;
    const shape={...ringBounds(square.rings),rings:square.rings};
    const clear=clearance(tile,true);
    for(let i=0;i<32;i++){
      const x0=cx+rand(id,i*2)*22-11,y0=cy+rand(id,i*2+1)*32-16;
      const birds=[];
      for(let j=0;j<34 && birds.length<9;j++){
        const seed=hash32(id,i,j);
        const x=x0+rand(seed,2)*5-2.5,y=y0+rand(seed,3)*4-2;
        if(!contains(shape,x,y) || x<2 || y<2 || x>510 || y>510 ||
            Number.isFinite(water?.level(x,y)) || !clear(x,y,.62) ||
            birds.some(b=>(b.x-x)**2+(b.y-y)**2<.58**2))continue;
        const h=height(x,y);
        if(Number.isFinite(h))birds.push({x,y,h,yaw:6.283*rand(seed,4),seed});
      }
      if(birds.length>=6)return birds;
    }
  }
}

// Restrict the roof search to mapped fish markets, including split halls.
const marketHalls = new Map([
  ['50/-574', [100977739, 100977788]], // Olhao
  ['-92/329', [107811578]], // Matosinhos
  ['-210/-66', [138912277]], // Peniche
]);

function seaBirds(tile,boats,height) {
  const {zone,originX:e,originY:n}=tile;
  const seed=hash32(zone,tile.x,tile.y,7358);
  // One roost per tile even when both market halls and boats are present.
  const ids = zone === 0 && marketHalls.get(tile.x + '/' + tile.y);
  if (ids) {
    const hall = tile.buildings?.find(b => ids.includes(b.id));
    if (hall?.ring?.length >= 6 && Number.isFinite(hall.height)) {
      const b=bounds(hall.ring), x=(b.east+b.west)/2, y=(b.north+b.south)/2;
      return {x,y,h:height(x,y)+hall.height+7,count:9,seed};
    }
  }
  if(zone===0 && e===-40448 && n===163328 && tile.areas?.some(a=>a.id===-19092924))
    return {x:192,y:104,h:13,count:10,seed};
  if(boats?.length){
    const i=seed%(boats.length/BOAT_STRIDE)*BOAT_STRIDE;
    const x=boats[i],y=boats[i+1];
    const busy=zone===0 && busyPorts.some(([a,b])=>(e+x-a)**2+(n+y-b)**2<1600**2);
    return {x,y,h:boats[i+2]+13,count:busy?10:4,seed};
  }
  if(seed%3)return;
  for(const area of tile.areas??[]){
    if(area.cls!==AREA.BEACH)continue;
    const b=ringBounds(area.rings);
    if(!b || (b.east-b.west)*(b.north-b.south)<2400)continue;
    const x=(b.east+b.west)/2,y=(b.north+b.south)/2;
    if(contains({...b,rings:area.rings},x,y))return {x,y,h:height(x,y)+12,count:3,seed};
  }
}
const busyPorts=[[-8.697,41.18],[-9.37,39.35],[-9.073,39.59],[-7.84,37.024]]
  .map(([lon,lat])=>project(0,lon,lat));

export function prepareBeachLife(tile, signal) {
  if (tile.level === 0 && tile.areas?.some(area => area.cls === AREA.BEACH)) return prepareCoast(tile, signal);
}

export function planOutdoorLife(tile, style, heightAt, water, fishingBoats) {
  if (tile.level !== 0 || tile.sea) return {};
  const land = groundClass(tile);
  let clear;
  const clearAt = (x, y, pad) => (clear ??= clearance(tile))(x, y, pad);
  const herds = livestock(tile, style, land, heightAt, water, clearAt);
  let activityClear;
  const clearActivity = (x,y,pad) => (activityClear ??= clearance(tile,true,true))(x,y,pad);
  const activities=planActivities(tile,heightAt,water,clearActivity);
  const play=[];
  let coastal, measured = false;
  function reserveCoast() {
    measured = true;
    coastal = planCoast(tile,heightAt,water,(x,y,pad)=>clearActivity(x,y,pad) && !play.some(p=>
      distance2(p.x-p.half*p.dx,p.y-p.half*p.dy,p.x+p.half*p.dx,p.y+p.half*p.dy,x,y) < (pad+1.4)**2),fishingBoats);
    return (coastal ?? []).flatMap(p => {
      if (p.kind === 'haul') return p.items.map(q => [q.x + q.dx * .5, q.y + q.dy * .5, q.radius + 2.8]);
      if (p.kind === 'guard' || p.kind === 'dry-fish') return [[p.x, p.y, p.kind === 'guard' ? 3.5 : 4.7]];
      return [];
    });
  }
  const beach = beachLife(tile, land, heightAt, water, clearAt, fishingBoats, play, reserveCoast);
  if (!measured) reserveCoast();
  const festivals = planFestivals(tile,heightAt,water,activities);
  const gulls=seaBirds(tile,fishingBoats,heightAt), pigeons=squareBirds(tile,heightAt,water);
  return { ...(play.length && {play}), ...(activities && {activities}), ...(coastal && {coastal}), ...(festivals && {festivals}),
    ...(gulls && {gulls}), ...(pigeons && {pigeons}), ...(herds && { herds }), ...(beach && { beach }) };
}
