import { inlandSettlements } from '../../client/buildings/inland-towns.js';
import { buildingCentre } from '../../client/buildings/settlement-heights.js';
import { ARCH, BF, MAT, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { tileOf } from '../../shared/geo.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';

if (process.env.NODE_TEST_CONTEXT) process.exit(0);

const read = tileReader(process.argv[2] ?? 'data/tiles-v10');
const radius = 235;
const labels = values => Object.fromEntries(Object.entries(values).map(([name,value])=>[value,name]));
const [archetypes,materials,roofs,styles] = [ARCH,MAT,ROOF,STYLE].map(labels);

function count(buildings,key,label) {
  const counts = {};
  for (const b of buildings) {
    const value = label?.[b[key]] ?? b[key];
    counts[value] = (counts[value] ?? 0) + 1;
  }
  return counts;
}

for (const { name,e,n } of inlandSettlements) {
  const [tx,ty] = tileOf(0,e,n);
  const buildings = [];
  for (let x=tx-1;x<=tx+1;x++) for (let y=ty-1;y<=ty+1;y++) {
    const tile = read(ZONE.MAINLAND,x,y);
    if (!tile) continue;
    for (const b of tile.buildings) {
      const [x,y] = buildingCentre(b);
      if (Math.hypot(tile.originX+x-e,tile.originY+y-n) <= radius) buildings.push(b);
    }
  }
  console.log(JSON.stringify({
    name, cell:[ZONE.MAINLAND,tx,ty], radius, buildings:buildings.length,
    styles:count(buildings,'style',styles), archetypes:count(buildings,'archetype',archetypes),
    levels:count(buildings,'levels'), materials:count(buildings,'material',materials),
    roofs:count(buildings,'roofShape',roofs),
    measuredHeight:buildings.filter(b=>!(b.flags & BF.HEIGHT_ESTIMATED)).length,
    residualTags:buildings.filter(b=>Object.keys(b.tags ?? {}).length).length,
  }));
}
