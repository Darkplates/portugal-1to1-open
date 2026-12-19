// Run node --import ./test/ground/w354-r8-tags.mjs test/ground/w354-r8-survey.mjs
// Use the original local extract. The baked area does not retain capacity tags.
import { readPbf } from '../../pipeline/osm/pbf.js';
const access=[], excluded=[],fuel=[];
for await(const {ways} of readPbf('data/raw/portugal-latest.osm.pbf',{pass:'ways',threads:2})) {
  for(const {id,tags,refs} of ways??[]) {
    if(tags.amenity==='fuel') fuel.push(id);
    if(tags.amenity!=='parking' || refs.length<4 || refs[0]!==refs.at(-1)) continue;
    if((tags.parking && tags.parking!=='surface') || /underground|indoor|rooftop/.test(tags.location) || tags.building && tags.building!=='no') excluded.push(id);
    else if(/^(yes|[1-9]\d*)$/.test(tags['capacity:disabled'])) access.push(id);
  }
}
// Sorted deltas keep the national exclusion table small.
const lines=['// Generated from the local OSM extract by test/ground/w354-r8-survey.mjs.',
  '// Positive capacity only. Unspecified parking is treated as surface parking.'];
for (const [key,ids] of Object.entries({accessibleLots:access,otherParking:excluded,fuelWays:fuel})) {
  let prev=0;
  lines.push('export const '+key+' = new Set([',...ids.sort((a,b)=>a-b).map(id=>{
    const delta=id-prev;prev=id;return delta;
  }).reduce((rows,n,i)=>{
    if(i%20===0) rows.push('  ');
    rows[rows.length-1]+=n+',';
    return rows;
  },[]),'].map((delta,i,ids)=>ids[i]=delta+(ids[i-1]??0)));','');
}
console.log(lines.join('\n'));
