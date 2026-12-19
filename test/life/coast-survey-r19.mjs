import { project, tileOf, unproject, zoneForLonLat } from '../../shared/geo.js';
import { BEACH, OUTDOOR_STRIDE } from '../../client/life/outdoor-layout.js';
import { BOAT_STRIDE, BOAT_TYPE } from '../../client/life/fishing-grounds.js';
import { activityPose } from '../../client/life/context-runtime.js';
import { haulPose } from '../../client/life/coast-runtime.js';
import { build, prepare } from '../../client/life/build.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { bakeReader } from '../bake.mjs';

const read = bakeReader(), world = createWorld(read);
const targets = {
  'porto-pim-swimmers': ['swim', -28.63, 38.525, '2026-07-18', 11, 17],
  'angra-swimmers': ['swim', -27.2196, 38.6536, '2026-07-18', 11, 17],
  'nazare-summer': ['beach', -9.0743, 39.5981, '2026-07-18', 12, 14],
  'caparica-summer': ['beach', -9.2425, 38.6363, '2026-08-03', 12, 14],
  'carcavelos-summer': ['beach', -9.3347, 38.6782, '2026-08-03', 12, 15],
  'caparica-guard': ['guard', -9.2425, 38.6363, '2026-08-03', 12, 13],
  'angra-guard': ['guard', -27.2196, 38.6536, '2026-07-18', 11, 13],
  'porto-pim-guard': ['guard', -28.63, 38.525, '2026-07-18', 11, 13],
  'nazare-fish': ['dry-fish', -9.0737, 39.6005, '2026-07-18', 10, 9],
  'nazare-xavega': ['boat', -9.0737, 39.6005, '2026-07-18', 10, 13],
  'caparica-hauling': ['haul', -9.2425, 38.6356, '2026-07-18', 6.75, 12],
  'supertubos-surf': ['surf', -9.358, 39.3426, '2026-07-16', 11, 38],
  'ericeira-surf': ['surf', -9.419, 38.988, '2026-07-16', 11, 38],
  'caparica-surf': ['surf', -9.2425, 38.6363, '2026-07-16', 11, 38],
  'supertubos-boards': ['board', -9.358, 39.3426, '2026-07-16', 10, 10],
  'ericeira-boards': ['board', -9.419, 38.988, '2026-07-16', 10, 10],
  'caparica-boards': ['board', -9.2425, 38.6363, '2026-07-16', 10, 10],
  'cascais-paredao': ['walk', -9.400, 38.7041, '2026-07-19', 9.5, 13],
  'foz-paredao': ['run', -8.6744, 41.1495, '2026-07-19', 9.5, 13],
  'figueira-paredao': ['ride', -8.8684, 40.1541, '2026-07-19', 9.5, 13],
  'figueira-walk': ['walk', -8.8684, 40.1541, '2026-07-19', 9.5, 13],
  'cascais-cycle': ['ride', -9.400, 38.7041, '2026-07-19', 9.5, 13],
  'foz-cycle': ['ride', -8.6744, 41.1495, '2026-07-19', 9.5, 13],
  'cascais-ice': ['ice', -9.416, 38.7003, '2026-07-19', 15, 8],
  'foz-ice': ['ice', -8.6759, 41.1502, '2026-07-19', 15, 8],
  'figueira-ice': ['ice', -8.8684, 40.1541, '2026-07-19', 15, 8],
};

const elapsed = 8.766666666666667;
const cached = new Map();
async function load(zone, x, y) {
  const key = [zone, x, y].join('/');
  if (!cached.has(key)) {
    const raw = read(zone, x, y);
    if (!raw?.terrain || raw.sea) cached.set(key, undefined);
    else {
      const tile = { ...raw, x, y, zone, originX: x * 512, originY: y * 512, level: 0, size: 512 };
      await prepare(tile);
      cached.set(key, { tile, data: build(tile).data });
    }
  }
  return cached.get(key);
}

function actors(kind, data, day) {
  if (kind === 'beach' || kind === 'swim') {
    const points = [];
    for (let i = 0; data.beach && i < data.beach.length; i += OUTDOOR_STRIDE) {
      const [x,y,h,yaw, ,role,id] = data.beach.subarray(i, i + OUTDOOR_STRIDE);
      if (kind === 'swim' ? role === BEACH.SWIM : [BEACH.PARASOL, BEACH.TOWEL].includes(role)) points.push({ x,y,h,yaw,id,role });
    }
    return points.map(p => ({ kind, id: p.id, points: [p,...points.filter(q => q !== p && Math.hypot(p.x-q.x,p.y-q.y)<9)].slice(0,7) }));
  }
  if (kind === 'boat') {
    const out = [];
    for (let i = 0; data.fishingBoats && i < data.fishingBoats.length; i += BOAT_STRIDE) {
      const [x,y,h,yaw, ,type,id,beached] = data.fishingBoats.subarray(i,i+BOAT_STRIDE);
      if (beached && type === BOAT_TYPE.XAVEGA) out.push({ kind, id, points: [{ x,y,h:h+1,yaw }] });
    }
    return out;
  }
  if (kind === 'surf') {
    const active = [...(data.activities ?? []), ...(data.coastal ?? [])].filter(p => p.kind === 'surf');
    return active.length ? [{ kind, id: active[0].id, source: active[0].id, points: active.map(p => activityPose(p,elapsed)) }] : [];
  }
  return (data.coastal ?? []).filter(p => p.kind === kind).map(p => ({ ...p, points: p.items?.map(i => haulPose(i,p,day,elapsed)) ??
    (p.line ? [activityPose(p,elapsed)] : p.spots?.length ? [p,...p.spots] : [p]) }));
}

function cameras(tile, event, name, date, time, distance) {
  const { kind, id, points, source } = event;
  const mean = p => points.reduce((sum,q) => sum + q[p],0) / points.length;
  const e = mean('x') + tile.originX, n = mean('y') + tile.originY;
  const targetH = mean('h') + ({guard:1.75, boat:.5, beach:.72, swim:.23, surf:.56, haul:.75}[kind] ?? .88);
  const target = unproject(tile.zone, e, n), localHeight = terrainSampler(tile);
  const candidates = [];
  const waterView = kind === 'surf' || kind === 'swim';
  const modes = kind === 'surf' ? [28, 38, 48, 65, 92, 130] : kind === 'swim' ? [11, distance, 24, 35] : [distance,distance-2.5,distance+3];
  for (const distance of modes) for (let i = 0; i < 24; i++) {
    const direction = (i + .32) * Math.PI / 12, dx = Math.cos(direction) * distance, dy = Math.sin(direction) * distance;
    const x = e + dx, y = n + dy, ground = world.ground(tile.zone,x,y);
    if ((!waterView || !ground.water) && !(ground.h >= .55 && ground.h < 18)) continue;
    const eye = kind === 'haul' ? 2.35 : 1.74, h = ground.water ? (kind === 'surf' ? 3.08 : 2.95) : ground.h + eye;
    if (world.blocked(tile.zone,x,y,h,0,0,0,false,true)) continue;
    const seen = points.filter(p => !world.blocked(tile.zone,x,y,h,tile.originX+p.x-x,tile.originY+p.y-y,p.h+.95-h));
    if (!seen.length) continue;
    const yaw = Math.atan2(dx,-dy), pitch = Math.atan2(targetH-h,distance);
    if (world.blocked(tile.zone,x,y,h,-8*Math.cos(pitch)*Math.sin(yaw),8*Math.cos(pitch)*Math.cos(yaw),8*Math.sin(pitch))) continue;
    if (world.blocked(tile.zone,x,y,h,e-x,n-y,targetH-h)) continue;
    const [lon,lat] = unproject(tile.zone,x,y);
    const lateral = Math.abs(Math.cos(direction-(points[0].yaw??0)));
    const higher = waterView ? Math.min(h,10)*.35 : h-localHeight(mean('x'),mean('y'));
    const close = waterView ? -distance * .028 : 0;
    candidates.push({ score: seen.length*3+Math.min(2.5,higher)*.4+close+lateral*(kind==='haul'||kind==='boat' ? .85 : .22),
      name, h,lon,lat,yaw,pitch,time,date,mode:'fly',wait:50,weather:'clear_nortada',
      target:{lon:target[0],lat:target[1],h:targetH}, coastal:{kind,id,source,tile:[tile.zone,tile.x,tile.y].join('/')} });
  }
  return candidates.sort((a,b) => b.score-a.score);
}

async function survey(name, [kind,lon,lat,date,time,distance], radius, alternatives) {
  const zone = zoneForLonLat(lon,lat), [e,n] = project(zone,lon,lat), [cx,cy] = tileOf(0,e,n), cells = [];
  const day = Date.parse(date+'T00:00:00Z') / 86400000;
  for (let x=cx-radius;x<=cx+radius;x++) for (let y=cy-radius;y<=cy+radius;y++)
    cells.push({x,y,d:Math.hypot(x*512+256-e,y*512+256-n)});
  const observed = {};
  for (const {x,y} of cells.sort((a,b) => a.d-b.d)) {
    const item = await load(zone,x,y);
    if (!item) continue;
    for (const site of item.data.coastal ?? []) observed[site.kind] = (observed[site.kind]??0)+1;
    const sites = actors(kind,item.data,day);
    let best = [];
    for (const site of sites.slice(0,48)) {
      if (kind === 'beach' && ![BEACH.PARASOL,BEACH.TOWEL].every(k=>site.points.some(p=>p.role===k))) continue;
      best.push(...cameras(item.tile,site,name,date,time,distance).slice(0,alternatives));
    }
    best = best.sort((a,b) => b.score-a.score).slice(0,alternatives).map(({score,...view})=>view);
    if (best.length) return alternatives === 1 ? best[0] : best;
  }
  return alternatives === 1 ? { name, unavailable:true, nearby:observed } : [];
}

if (import.meta.main) {
  const args=process.argv.slice(2), names=args.filter(s=>!s.startsWith('--'));
  const numberOf=(name,value)=>Number(args.find(s=>s.startsWith('--'+name+'='))?.split('=')[1]??value);
  for (const [name,settings] of Object.entries(targets).filter(([name])=>!names.length||names.some(n=>name.includes(n))))
    console.log(JSON.stringify(await survey(name,settings,numberOf('radius',3),numberOf('alternatives',1))));
}
