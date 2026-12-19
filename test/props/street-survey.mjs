// Offline ID provenance and live placement audit. Run from the repository root.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { PT } from '../../shared/enums.js';
import { extraMeters, extraRacks, drinkingWater } from '../../client/props/street-survey.js';
import { buildProps } from '../../client/props/build.js';
import { FACADES, FREESTANDING } from '../../client/props/nameplates.js';

const read = tileReader('data/tiles-v10');
const cameras = JSON.parse(readFileSync('tools/qa/cameras/polish-w355.json'));
const centres = [...cameras.map(c=>[c.lat,c.lon]), [38.7351,-9.1504], [38.697,-9.203], [38.766,-9.097],
  [41.158,-8.63], [41.149,-8.605], [40.64,-8.65], [38.572,-7.91], [41.55,-8.426],
  [38.524,-8.891], [39.74,-8.81], [37.13,-8.537], [40.659,-7.913]];
const operators = new Set(['EMEL','Eporto','Ambifaro','Frente MarFunchal','DataRede','Saba','Soltráfego']);
const tiles = new Set(), found = new Set();
const total = new Map(), active = new Map();
const additions = new Map([['bike-rack',extraRacks],['parking-meter',extraMeters],['drinking-fountain',drinkingWater]]);
const plates = new Set(Array.from(FREESTANDING.values(), id=>'plate-'+id));
const walls = new Set(Array.from(FACADES.values(), id=>'wall-'+id));
const tally = (map, key, n) => map.set(key, (map.get(key) ?? 0) + n);
let loaded = 0;
for (const [lat,lon] of centres) {
  const z = zoneForLonLat(lon,lat);
  const [tx,ty] = tileOf(0,...project(z,lon,lat));
  const path = 'data/features-v4/'+z+'/'+Math.floor(tx/16)+'_'+Math.floor(ty/16)+'.ndjson.gz';
  const tags = new Map();
  for (const line of gunzipSync(readFileSync(path)).toString().split('\n')) {
    if (!line.includes('"t":"p"') || !/bicycle_parking|vending_machine|drinking_water/.test(line)) continue;
    const point = JSON.parse(line);
    tags.set(point.id, point.tags);
  }
  for (let x=tx-1; x<=tx+1; x++) for (let y=ty-1; y<=ty+1; y++) {
    const key = [z,x,y].join('/');
    if (tiles.has(key)) continue;
    tiles.add(key);
    const t = read(z,x,y);
    if (!t) continue;
    loaded++;
    for (const p of t.points) {
      if (p.kind !== PT.POI_OTHER || p.attr || !tags.has(p.id)) continue;
      const a = tags.get(p.id);
      if (extraMeters.has(p.id)) assert.ok(a.amenity === 'vending_machine' && operators.has(a.operator));
      else if (extraRacks.has(p.id)) assert.equal(a.amenity,'bicycle_parking');
      else if (drinkingWater.has(p.id)) assert.ok(a.amenity === 'drinking_water' &&
        !a.historic && !a.man_made && (!a.name || /bebedouro/i.test(a.name)));
      else continue;
      found.add(p.id);
    }
    for (const {model,matrices:m} of buildProps(t,{quality:'high',yards:false}).instances) {
      if (!additions.has(model) && !plates.has(model) && !walls.has(model) &&
          !['lisbon-post','bench-garden','tree-grate','tree-planter'].includes(model)) continue;
      const group = walls.has(model) ? 'wall plates' : plates.has(model) ? 'extra standalone' : model;
      tally(total,group,m.length/16);
      tally(active,group,1);
      const ids = additions.get(model);
      if (!ids) continue;
      for (let i=12; i<m.length; i+=16) {
        if (t.points.some(p=>ids.has(p.id) && Math.hypot(p.x-m[i],p.y+m[i+2]) < .001)) tally(total,'additional '+model,1);
      }
    }
  }
}
assert.equal(found.size, extraMeters.size + extraRacks.size + drinkingWater.size);
console.log({loaded,verifiedIDs:found.size,placements:Object.fromEntries(total),tiles:Object.fromEntries(active)});
