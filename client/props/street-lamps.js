import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { lit } from './lighting-data.js';
import { AREA, BF, LC, PT, RF, ROAD, STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { insidePolygon, makeSites, wallAt } from '../decor/sites.js';
import { waterSites } from '../decor/water-sites.js';
import { waterfrontDecks } from '../ground/decks.js';
import { hasSidewalk, roadWidth } from '../ground/styles.js';
import { MAX_DECK_LIFT } from '../ground/water-footprint.js';
import { lampHeadReach, poolReach } from './street-light-profile.js';

const historic = new Set([STYLE.LISBOA_BAIXA_CHIADO, STYLE.LISBOA_ALFAMA_MOURARIA,
  STYLE.LISBOA_BAIRRO_ALTO, STYLE.PORTO_HISTORIC, STYLE.COIMBRA, STYLE.EVORA_HISTORIC,
  STYLE.SINTRA_ROMANTIC, STYLE.AVEIRO_NOUVEAU, STYLE.BELEM]);
// Restrict Minho lanterns to the two Guimaraes core masks, including Toural.
const cores = HISTORIC_CENTRES.filter(c=>c.name.startsWith('Guimar'));
function historicAt(tile,x,y,style) {
  return historic.has(style) || (tile.zone===0 && cores.some(c=>
    (tile.originX+x-c.e)**2+(tile.originY+y-c.n)**2<=c.radius**2));
}

const settled = new Set([LC.BUILTUP, LC.RESIDENTIAL, LC.INDUSTRIAL, LC.PLAZA]);
const cellSize = 24;
const cache = new WeakMap();

function isStreet(road) {
  return road.cls >= ROAD.MOTORWAY && road.cls <= ROAD.LINK &&
    !(road.flags & (RF.TUNNEL | RF.AREA_EDGE));
}

function coverAt(tile, size, x, y) {
  const { n, cls } = tile.landcover ?? {};
  if (!(x >= 0 && x < size && y >= 0 && y < size && n > 0)) return undefined;
  return cls?.[Math.floor(y / size * n) * n + Math.floor(x / size * n)];
}

// A link endpoint must meet the motorway itself, not just share a tile.
function motorwayJunctions(roads,links) {
  const result=[];
  if(!links.length)return result;
  for(const road of roads) {
    if(road.cls!==ROAD.MOTORWAY || road.flags & RF.BRIDGE)continue;
    const a=road.pts;
    for(let i=2;i<a?.length;i+=2) {
      const dx=a[i]-a[i-2],dy=a[i+1]-a[i-1],len=Math.hypot(dx,dy);
      if(len<.1)continue;
      for(const [x,y] of links) {
        const d=((x-a[i-2])*dx+(y-a[i-1])*dy)/len;
        if(d<-.5 || d>len+.5 || Math.abs((x-a[i-2])*dy-(y-a[i-1])*dx)>.6*len)continue;
        const z0=road.z?.[i/2-1],z1=road.z?.[i/2];
        const h=Number.isFinite(z0+z1)?z0+(z1-z0)*d/len:undefined;
        result.push({x,y,road,h,dx:dx/len,dy:dy/len});
      }
    }
  }
  return result;
}

function junctions(roads) {
  const result = [];
  for (const { cls, flags, pts } of roads) {
    if (cls !== ROAD.LINK || (flags & RF.BRIDGE) || !(pts?.length >= 4)) continue;
    for (const i of [0, pts.length - 2]) {
      if (Number.isFinite(pts[i]) && Number.isFinite(pts[i + 1])) result.push([pts[i], pts[i + 1]]);
    }
  }
  return result;
}

function lampPath(pts, size, vertices, stations) {
  vertices.length = stations.length = 0;
  if (!(pts?.length >= 4) || pts.length % 2) return;
  const max = 2 * size;
  let length = 0;
  for (let i = 0; i < pts.length; i += 2) {
    const x = pts[i], y = pts[i + 1];
    if (!(x >= -size && x <= max && y >= -size && y <= max)) return;
    if (vertices.length) {
      const last = vertices.at(-1);
      const dx = x - pts[last], dy = y - pts[last + 1];
      const step = Math.sqrt(dx * dx + dy * dy);
      if (step < 0.0001) continue;
      length += step;
    }
    vertices.push(i);
    stations.push(length);
  }
  return length;
}

const key = (i, j) => i + j * 128;
const yawToward = (dx, dy) => Math.atan2(-dx, dy);

function buildPlan(tile) {
  const lamps = [], cells = new Map();
  const waterPlacement = { droppedLamps: 0, movedLamps: 0 };
  const roads = (tile.roads ?? []).filter(isStreet);
  const explicit = (tile.points ?? []).filter(p => p.kind === PT.STREET_LAMP);
  const plazas = (tile.areas ?? []).filter(area => area.cls === AREA.PLAZA);
  let water;
  function add(lamp, moved = false) {
    const z = water?.touches(lamp.x, lamp.y) ? water.placementHeight(lamp.x, lamp.y, lamp.z) : lamp.z;
    if (z === undefined) {
      waterPlacement.droppedLamps++;
      return;
    }
    if (moved || z !== lamp.z) waterPlacement.movedLamps++;
    lamp.z = z;
    const east = -Math.sin(lamp.yaw) * lamp.scale;
    const north = Math.cos(lamp.yaw) * lamp.scale;
    lamp.headX = lamp.x + east * lampHeadReach(lamp.model);
    lamp.headY = lamp.y + north * lampHeadReach(lamp.model);
    lamp.poolX = lamp.x + east * poolReach(lamp.model);
    lamp.poolY = lamp.y + north * poolReach(lamp.model);
    lamp.index = lamps.length;
    lamps.push(lamp);
    const cell = key(Math.floor(lamp.poolX / cellSize), Math.floor(lamp.poolY / cellSize));
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(lamp);
  }

  function nearest(x, y, z, radius = 30) {
    if (!Number.isFinite(x + y + z + radius) || radius <= 0) return [];
    let first, second, best = radius * radius, next = best;
    for (let j = Math.floor((y - radius) / cellSize); j <= Math.floor((y + radius) / cellSize); j++) {
      for (let i = Math.floor((x - radius) / cellSize); i <= Math.floor((x + radius) / cellSize); i++) {
        for (const lamp of cells.get(key(i, j)) ?? []) {
          if (Math.abs(lamp.z - z) > 4) continue;
          const d = (lamp.poolX - x) ** 2 + (lamp.poolY - y) ** 2;
          if (d < best) {
            second = first;
            next = best;
            first = lamp;
            best = d;
          } else if (d < next) {
            second = lamp;
            next = d;
          }
        }
      }
    }
    return [first, second];
  }

  function hasLamp(x, y, z, radius) {
    if (!Number.isFinite(x + y + z)) return false;
    const radius2 = radius * radius;
    for (let j = Math.floor((y - radius) / cellSize); j <= Math.floor((y + radius) / cellSize); j++) {
      for (let i = Math.floor((x - radius) / cellSize); i <= Math.floor((x + radius) / cellSize); i++) {
        for (const lamp of cells.get(key(i, j)) ?? []) {
          if (Math.abs(lamp.z - z) <= 4 && (lamp.poolX - x) ** 2 + (lamp.poolY - y) ** 2 < radius2) return true;
        }
      }
    }
    return false;
  }

  if (!roads.length && !explicit.length && !plazas.length) return { lamps, nearest, waterPlacement };
  water = waterSites(tile);
  const decks = waterfrontDecks(tile).roads;
  const sites = makeSites(tile, { includeRoads: false });
  const links = junctions(roads), exits=motorwayJunctions(roads,links);

  for (const { x, y, z, attr, dir } of explicit) {
    if (![x, y, Math.fround(z)].every(Number.isFinite) || !sites.inside(x, y)) continue;
    const front = attr === 1 && sites.wallNear(x, y, { radius: 2, facing: false });
    const anchor = front ? wallAt(front.wall, front.offset, 0.035) : { x, y };
    if (!sites.inside(anchor.x, anchor.y)) continue;
    const yaw = front ? yawToward(front.wall.nx, front.wall.ny)
      : Number.isFinite(dir) && dir >= 0 ? -(dir % 360) * Math.PI / 180 : 0;
    // A mapped post is sufficient evidence only for that post. Require
    // a verge position by the same level of the interchange.
    const exit=!front && exits.find(j=>{
      const lateral=Math.abs((x-j.x)*j.dy-(y-j.y)*j.dx);
      const half=roadWidth(j.road,'road')/2;
      return Math.hypot(x-j.x,y-j.y)<38 && lateral>=half-.7 && lateral<=half+4 &&
        Math.abs(z-(j.h??z))<2;
    });
    const model = front ? 'lamp-wall' : exit ? 'lamp-mast' :
      historicAt(tile,x,y,sites.localStyle(x,y)) ? 'lamp-ornate' : 'lamp-modern';
    const side=exit && ((x-exit.x)*exit.dy-(y-exit.y)*exit.dx>0?1:-1);
    add({ ...anchor, z, yaw:exit ? yawToward(-exit.dy*side,exit.dx*side) : yaw, model, scale: 1 });
  }

  const vertices = [], stations = [];
  for (const source of roads) {
    const road = decks.get(source) ?? source;
    // RF.LIT keeps the ordinary poles on existing lit viaducts. The
    // stricter OSM way check applies only to the tall interchange head.
    if (road.cls===ROAD.MOTORWAY && !(road.flags & RF.LIT))continue;
    if (road.cls===ROAD.LINK && !(road.flags & RF.LIT) && exits.some(j=>
      [0,road.pts.length-2].some(i=>Math.hypot(j.x-road.pts[i],j.y-road.pts[i+1])<1)))continue;
    if (!(road.flags & RF.LIT) && (road.cls === ROAD.TRUNK
      ? !links.length : road.flags & RF.BRIDGE)) continue;
    const { pts, z } = road;
    const length = lampPath(pts, sites.size, vertices, stations);
    if (!(length >= 10)) continue;
    const width = Math.min(34, roadWidth(road, 'road'));
    const count = Math.max(1, Math.round(length / 30));
    const side = hash32(road.id) % 2 ? 1 : -1;
    let index = 0;
    for (let i = 0; i < count; i++) {
      const distance = length * (i + 0.5) / count;
      while (index + 2 < stations.length && stations[index + 1] < distance) index++;
      const a = vertices[index], b = vertices[index + 1];
      const x = pts[a], y = pts[a + 1], vx = pts[b] - x, vy = pts[b + 1] - y;
      const span = Math.sqrt(vx * vx + vy * vy), along = distance - stations[index];
      const dx = vx / span, dy = vy / span;
      const h0 = Number.isFinite(z?.[a / 2]) ? z[a / 2] : 0, h1 = Number.isFinite(z?.[b / 2]) ? z[b / 2] : 0;
      const p = { x: x + dx * along, y: y + dy * along, h: h0 + (h1 - h0) * along / span, dx, dy, style: undefined };
      if (!sites.inside(p.x, p.y) || hasLamp(p.x, p.y, p.h, 15)) continue;
      if (!eligible(road, p, width, sites, tile, links)) continue;
      const lamp = lampAt(p, road, width, side, sites, tile);
      if (lamp) {
        if(road.cls===ROAD.MOTORWAY && lit.has(road.id) && exits.some(j=>j.road===source && Math.hypot(p.x-j.x,p.y-j.y)<38))
          lamp.model='lamp-mast';
        let moved = false;
        const waterLevel = (road.waterfrontDeck || road.flags & RF.BRIDGE) && water?.touches(p.x, p.y)
          ? water.level(p.x, p.y) : -Infinity;
        if (waterLevel !== -Infinity && (road.waterfrontDeck || waterLevel - p.h > MAX_DECK_LIFT) &&
            !water.canPlace(lamp.x, lamp.y, lamp.z)) {
          // A narrow pier has no verge. Move the existing pole inside its
          // deck edge, on the same side of the centreline.
          const sign = Math.sign((lamp.x - p.x) * -p.dy + (lamp.y - p.y) * p.dx);
          const offset = sign * Math.max(0, width / 2 - 0.18);
          const x = p.x - p.dy * offset, y = p.y + p.dx * offset;
          const z = water.deckHeight(x, y, p.h);
          if (sites.inside(x, y) && !sites.buildingAt(x, y) && Number.isFinite(z) && water.canPlace(x, y, z)) {
            Object.assign(lamp, { x, y, z });
            moved = true;
          }
        }
        const reach = poolReach(lamp.model);
        const poolX = lamp.x - Math.sin(lamp.yaw) * reach;
        const poolY = lamp.y + Math.cos(lamp.yaw) * reach;
        if (!hasLamp(poolX, poolY, lamp.z, 16)) add(lamp, moved);
      }
    }
  }
  for (const { rings } of plazas) {
    const outer = rings?.[0];
    if (!outer || outer.length < 6) continue;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < outer.length; i += 2) {
      minX = Math.min(minX, outer[i]); maxX = Math.max(maxX, outer[i]);
      minY = Math.min(minY, outer[i + 1]); maxY = Math.max(maxY, outer[i + 1]);
    }
    // Phase the plaza grid in zone metres so a clipped square keeps one pattern.
    const spacing = 26;
    const first = (v, origin) => Math.ceil((Math.max(3, v) + origin) / spacing) * spacing - origin;
    for (let y = first(minY, tile.originY ?? 0); y < Math.min(maxY, sites.size - 3); y += spacing) {
      for (let x = first(minX, tile.originX ?? 0); x < Math.min(maxX, sites.size - 3); x += spacing) {
        if (![[x - 3, y], [x + 3, y], [x, y - 3], [x, y + 3]].every(([px, py]) => insidePolygon(rings, px, py)) ||
            sites.buildingAt(x, y)) continue;
        const z = sites.ground(x, y, 0);
        if (!hasLamp(x, y, z, 22)) add({ x, y, z, yaw: 0, model: historicAt(tile,x,y,sites.localStyle(x,y))?'lamp-ornate':'lamp-modern', scale: 1 });
      }
    }
  }
  return { lamps, nearest, waterPlacement };
}

function eligible(road, p, width, sites, tile, links) {
  if (road.flags & RF.LIT) return true;
  if (road.cls === ROAD.TRUNK) {
    return links.some(([x, y]) => Math.hypot(p.x - x, p.y - y) < 38);
  }
  if (road.flags & RF.BRIDGE) return false;
  const verge = width * 0.5 + 6;
  return settled.has(coverAt(tile, sites.size, p.x - p.dy * verge, p.y + p.dx * verge)) ||
    settled.has(coverAt(tile, sites.size, p.x + p.dy * verge, p.y - p.dx * verge)) ||
    Boolean(sites.city(p.x, p.y, p.style ??= sites.localStyle(p.x, p.y))) ||
    Boolean(sites.wallNear(p.x, p.y, { radius: verge + 3 }));
}

function lampAt(p, road, width, preferred, sites, tile) {
  const bridge = road.flags & RF.BRIDGE;
  if (!bridge && width <= 7 && road.cls >= ROAD.TERTIARY && road.cls <= ROAD.STEPS) {
    const front = sites.wallNear(p.x, p.y, { radius: width / 2 + 3, margin: 0.48 });
    if (front) {
      const { wall, offset } = front;
      const { building } = wall.model;
      const anchor = wallAt(wall, offset, 0.035);
      const z = Math.max(building.baseZ - 0.48, p.h);
      const side = ((anchor.x - p.x) * -p.dy + (anchor.y - p.y) * p.dx) >= 0 ? 1 : -1;
      if (sites.inside(anchor.x, anchor.y) &&
          Math.hypot(anchor.x - p.x, anchor.y - p.y) >= width / 2 - 0.3 &&
          z + 3.55 < building.groundZ + building.height - (building.roofHeight ?? 0) &&
          side * (-p.dy * wall.nx + p.dx * wall.ny) < -0.28 &&
          (historic.has(building.style) || building.flags & BF.HISTORIC ||
            historicAt(tile,p.x,p.y,p.style ??= sites.localStyle(p.x,p.y)))) {
        return { ...anchor, z, yaw: yawToward(wall.nx, wall.ny), model: 'lamp-wall', scale: 1 };
      }
    }
  }

  for (const side of [preferred, -preferred]) {
    const sidewalk = hasSidewalk(road, side);
    const distance = width / 2 + (sidewalk ? 1.18 : 0.68);
    const x = p.x - p.dy * side * distance, y = p.y + p.dx * side * distance;
    if (!sites.inside(x, y) || sites.buildingAt(x, y)) continue;
    const z = bridge || sidewalk ? p.h + (sidewalk ? 0.20 : 0.05)
      : Math.max(p.h - 1, Math.min(p.h + 1, sites.ground(x, y, p.h)));
    const model = road.cls>=ROAD.TERTIARY && width <= 10 && historicAt(tile,p.x,p.y,p.style ??= sites.localStyle(p.x,p.y)) ? 'lamp-ornate' : 'lamp-modern';
    return { x, y, z, yaw: yawToward(p.x - x, p.y - y), model, scale: 1 };
  }
  return null;
}

/** Tile-local fixtures and an elevation-aware lookup shared by props and paving. */
export function planStreetLamps(tile) {
  let plan = cache.get(tile);
  if (!plan) {
    plan = buildPlan(tile);
    cache.set(tile, plan);
  }
  return plan;
}
