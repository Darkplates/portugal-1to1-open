import { buildBuildings } from '../../client/buildings/build.js';
import { BELT_PAINT, BELT_SHOP, BELT_WALL, NORTH_WALL, surveyPlaces } from '../../client/buildings/regional-roofscapes.js';
import { MUTED, RENDER } from '../../client/buildings/suburban-belts.js';
import { buildingCentre } from '../../client/buildings/settlement-heights.js';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { ARCH, BF, LC, ROOF, ZONE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';

const domestic = new Set([ARCH.GENERIC, ARCH.HISTORIC_TOWNHOUSE, ARCH.TERRACED_HOUSE,
  ARCH.DETACHED_HOUSE, ARCH.RURAL_HOUSE]);

export function auditPlace(read, {name, e, n, code, metro}, radius = 235) {
  const [tx, ty] = tileOf(0, e, n);
  const out = {name, code, cell:[0,tx,ty], footprints:0, eligible:0,
    gabled:0, hipped:0, farmland:0, measuredHeight:0, explicitMaterial:0, residualTags:0};
  for (let i=tx-1; i<=tx+1; i++) for (let j=ty-1; j<=ty+1; j++) {
    const tile = read(ZONE.MAINLAND,i,j);
    if (!tile) continue;
    for (const b of tile.buildings) {
      const [x,y] = buildingCentre(b);
      if (Math.hypot(tile.originX+x-e,tile.originY+y-n)>radius) continue;
      out.footprints++;
      if (b.roofShape===ROOF.GABLED) out.gabled++;
      if (b.roofShape===ROOF.HIPPED) out.hipped++;
      if (!(b.flags & BF.HEIGHT_ESTIMATED)) out.measuredHeight++;
      if (b.material) out.explicitMaterial++;
      if (Object.keys(b.tags ?? {}).length) out.residualTags++;
      if (b.landmark || b.flags & (BF.PART | BF.LANDMARK | BF.OUTLINE_HAS_PARTS | BF.UNDERGROUND)) continue;
      if (metro ? b.levels >= 6 && b.levels <= 12 && b.archetype === ARCH.MODERN_APARTMENT :
          b.levels >= 1 && b.levels <= 4 && domestic.has(b.archetype)) out.eligible++;
    }
    if (!metro && tile.landcover) {
      const {cls,n:side} = tile.landcover, step = tile.size/side;
      for (let p=0; p<cls.length; p++) {
        if (cls[p]!==LC.FARMLAND) continue;
        const x=tile.originX+(p%side+.5)*step, y=tile.originY+(Math.floor(p/side)+.5)*step;
        if (Math.hypot(x-e,y-n)<=radius) out.farmland++;
      }
    }
  }
  return out;
}

function renderedOwners(read, place) {
  const [tx,ty]=tileOf(0,place.e,place.n);
  const tiles=[-1,0,1].flatMap(a=>[-1,0,1].map(b=>read(0,tx+a,ty+b))).filter(Boolean).map(styleRuralBuildings);
  const marked=new Set(), paint=new Set(), shops=new Set(), inheritedShops=new Set();
  const marker=place.metro ? BELT_WALL : NORTH_WALL;
  for (const tile of tiles) {
    const spans=[];
    const facade=buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],
      neighbours:tiles.filter(t=>t!==tile),onGeometry(b,key,start,end) {
        if (key==='bld.facade' && b.caop?.municipalityCode===place.code) spans.push({b,start,end});
      }}).find(m=>m.key==='bld.facade');
    if (!facade) continue;
    for (const {b,start,end} of spans) {
      const [x,y]=buildingCentre(b);
      if (Math.hypot(tile.originX+x-place.e,tile.originY+y-place.n)>place.reach) continue;
      const finish=facade.attrs.aAppearance.array;
      const indices=facade.indices.subarray(start,end);
      if (!indices.some(i=>finish[4*i+3]&marker)) continue;
      marked.add(b.id);
      if (!place.metro) continue;
      if (indices.some(i=>finish[4*i+3]&BELT_PAINT)) paint.add(b.id);
      if (indices.some(i=>finish[4*i+3]&BELT_SHOP)) shops.add(b.id);
      const surface=facade.attrs.aFinish.array;
      if (b.flags&BF.HAS_SHOPS || indices.some(i=>{
        const code=surface[i];
        return code>=RENDER && code<=MUTED+1 && (code&1) ||
          code>=64 && code<208 && ((code>>4)-4)%3===1;
      })) inheritedShops.add(b.id);
    }
  }
  return place.metro ? {rendered:marked.size,newPaint:paint.size,newShops:shops.size,
    inheritedShops:inheritedShops.size} : {rendered:marked.size};
}

if (import.meta.main) {
  const args=process.argv.slice(2);
  const read=tileReader(args.find(arg=>!arg.startsWith('--')) ?? 'data/tiles-v10');
  for (const place of surveyPlaces) {
    const row=auditPlace(read,place);
    if (args.includes('--rendered')) Object.assign(row,renderedOwners(read,place));
    console.log(JSON.stringify(row));
  }
}
