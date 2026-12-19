// OSM contributors, ODbL. features-v4 natural=beach, checked in all
// five zones. v10 keeps IDs but can drop access and point annotations.
const excluded=new Set([
  -6172498,470523247,470544217, // access=no
  222679381,237132370,1252978463,208884486,843815183,1056515224,
  1243839258,1474143708,1239998563, // named naturist polygons
]);
const pointSites=[
  [-55041.37,94478.93], // 3859586882
  [-52900.48,102889.12], // 3859586884
  [-54381.8,196186.4], // 3859586886
];

export function restrictedBeach(area){
  const tags=area.tags??area;
  const privateUse=value=>value!=null && !['yes','permissive','public','designated'].includes(value);
  return excluded.has(area.id) || /naturist|nudist|interdit|restricted/i.test(area.name??tags.name??'') ||
    privateUse(tags.access) || privateUse(tags.foot) || tags.swimming==='no' || tags.bathing==='no' ||
    [tags.nudism,tags.naturism,tags.nudist,tags.clothing_optional].some(v=>v && v!=='no');
}

// A point-only designation has no precise limits. Suppress nearby rows
// on both sides of tile seams instead of hiding an entire long coast.
export function nearRestrictedBeach(tile,x,y){
  if(tile.zone!==0)return false;
  for(const [e,n] of pointSites){
    if((tile.originX+x-e)**2+(tile.originY+y-n)**2<350**2)return true;
  }
  return false;
}

export function coastalUses(tile) {
  return coastUse[[tile.zone, tile.x, tile.y].join('/')] ?? [];
}

export function bathingZones(tile) {
  return coastalUses(tile).flatMap(([id, kind, rings]) => {
    if (kind !== 'bath-zone') return [];
    const box = ringBounds(rings);
    return box ? [{ ...box, rings, id }] : [];
  });
}

export function inBathingZone(zones, x, y, radius = .72) {
  return zones.some(zone => x >= zone.west + radius && x <= zone.east - radius && y >= zone.south + radius &&
    y <= zone.north - radius && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
      [.71, .71], [-.71, .71], [.71, -.71], [-.71, -.71]]
      .every(([e, n]) => contains(zone, x + e * radius, y + n * radius)));
}

import { contains, ringBounds } from '../ground/water-footprint.js';
import { coastUse } from './coast-use-data.js';

