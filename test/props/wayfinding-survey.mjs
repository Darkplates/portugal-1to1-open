// Local provenance check. Pass --generate only to refresh the module table.
import { decodePbfBlob, decodeBlobHeader } from '../../pipeline/osm/pbf-decode.js';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readFileSync,writeFileSync } from 'node:fs';
for (const key of ['information','destination','destination:ref','exit_to','lifeguard','lifeguard:type','crossing','crossing:signals','traffic_signals','traffic_signals:direction','traffic_signals:pedestrian','marketplace','guidepost','beach','seasonal','beach_cabins','direction']) TAG_KEYS.add(key);
const data=readFileSync('data/raw/portugal-latest.osm.pbf'), nodes=[];
for (let offset=0;offset<data.length;) {
  const end=offset+4+data.readUInt32BE(offset);
  const {type,size}=decodeBlobHeader(data.subarray(offset+4,end));
  const block=decodePbfBlob(type,data.subarray(end,end+size),'nodes');
  offset=end+size;
  for (const {ids,lons,lats,tagged} of block.nodes ?? []) for (const {index,tags:a} of tagged) {
    if (a.highway==='traffic_signals'||a.tourism==='viewpoint'||a.highway==='motorway_junction'||a.information==='guidepost'||a.emergency==='lifeguard'||a.lifeguard||a.amenity==='marketplace'||a.shop==='kiosk'||a.man_made==='lifeguard_tower'||a.amenity==='beach_resort'||a.leisure==='beach_resort'||a.man_made==='beach_hut'||a.shop==='marketplace') nodes.push({id:ids[index],lon:lons[index]/1e7,lat:lats[index]/1e7,...a});
  }
}
import {project,tileOf,zoneForLonLat} from '../../shared/geo.js';
import assert from 'node:assert/strict';
const crossing = new Map(), guide = new Map(), locations = {}, fairs = new Set(), views = new Set();
const exits = new Set(['Sintra','Alverca','Lisboa','Porto','Faro','Loures','Palmela','Leiria','Bessa','Maia','Braga','Elvas','Montijo','Almada','Estoril']);
const sights = new Set(['Cabo da Roca','Praia Adraga','Farol','Castelo','Miradouro','Pena / Mouros']);
for (const p of nodes) {
  if (p.highway === 'traffic_signals' && (p.crossing === 'traffic_signals' ||
      p['crossing:signals'] === 'yes' || p.traffic_signals === 'pedestrian_crossing')) {
    crossing.set(p.id,p['traffic_signals:direction'] === 'backward' ? -1 : 1);
  }
  if (p.information === 'guidepost') {
    if (p.destination) guide.set(p.id,['urban',p.destination.split(';').at(-1)]);
    else if (sights.has(p.name)) guide.set(p.id,['tourist',p.name]);
  }
  if (p.amenity === 'marketplace' && /feira|mercado ao ar/i.test(p.name)) fairs.add(p.id);
  if (p.tourism === 'viewpoint' && ((Math.abs(p.lat-38.72)<.028 && Math.abs(p.lon+9.14)<.033) ||
      (Math.abs(p.lat-41.15)<.028 && Math.abs(p.lon+8.61)<.033) ||
      (Math.abs(p.lat-38.79)<.03 && Math.abs(p.lon+9.39)<.03))) views.add(p.id);
  const exit = p.highway === 'motorway_junction' && p.exit_to?.split(';').find(s=>exits.has(s));
  if (!exit && !['tower','base'].includes(p.lifeguard)) continue;
  const z = zoneForLonLat(p.lon,p.lat), [e,n] = project(z,p.lon,p.lat), [x,y] = tileOf(0,e,n);
  const item = [p.id,+(e-512*x).toFixed(2),+(n-512*y).toFixed(2),exit || p.lifeguard];
  (locations[[z,x,y].join('/')] ??= []).push(item);
}
const groups = {crossing,guide,locations,fairs,views};
if (process.argv.includes('--generate')) {
  let out = '// OSM nodes audited by test/props/wayfinding-survey.mjs. No runtime file reads.\n';
  for (const [k,v] of Object.entries(groups)) {
    if (k === 'locations') {
      out += 'export const locations = {\n';
      for (const [key,items] of Object.entries(v)) out += '  '+JSON.stringify(key)+': '+JSON.stringify(items)+',\n';
      out += '};\n';
    } else {
      out += 'export const '+k+' = new '+v.constructor.name+'([\n';
      const entries = Array.from(v,item=>JSON.stringify(item));
      while (entries.length) out += '  '+entries.splice(0,k==='guide'?1:6).join(',')+',\n';
      out += ']);\n';
    }
  }
  writeFileSync('client/props/wayfinding-data.js',out);
}
const catalog = await import('../../client/props/wayfinding-data.js');
for (const [k,v] of Object.entries(groups)) {
  assert.deepEqual(catalog[k],v);
  console.log(k,v.size ?? Object.keys(v).length);
}

import { tileReader } from '../../tools/qa/pose/world.mjs';
import { buildProps } from '../../client/props/build.js';
import { WAYS } from '../../client/props/wayfinding.js';

const read = tileReader('data/tiles-v10'), counts = {};
const tiles = [
  "0/-100/356", "0/-101/365", "0/-102/211", "0/-104/371", "0/-105/376", "0/-108/60",
  "0/-11/-544", "0/-114/18", "0/-115/479", "0/-12/-544", "0/-120/478", "0/-122/-235",
  "0/-125/-235", "0/-125/-236", "0/-125/-237", "0/-128/-235", "0/-129/-235", "0/-139/-206",
  "0/-140/-141", "0/-141/-141", "0/-142/-141", "0/-144/-151", "0/-155/-167", "0/-156/-167",
  "0/-156/-168", "0/-160/-164", "0/-165/-190", "0/-168/-204", "0/-168/-206", "0/-169/-199",
  "0/-169/-200", "0/-169/-206", "0/-169/-207", "0/-170/-203", "0/-170/-204", "0/-170/-205",
  "0/-170/-206", "0/-170/-207", "0/-171/-206", "0/-171/-207", "0/-171/-208", "0/-172/-205",
  "0/-172/-206", "0/-172/-207", "0/-172/-208", "0/-173/-207", "0/-173/-208", "0/-174/-203",
  "0/-174/-223", "0/-175/-197", "0/-175/-202", "0/-175/-207", "0/-175/-209", "0/-176/-204",
  "0/-177/-176", "0/-177/-200", "0/-177/-203", "0/-177/-204", "0/-177/-207", "0/-177/-208",
  "0/-178/-177", "0/-181/-205", "0/-182/-201", "0/-182/-205", "0/-183/-201", "0/-184/-205",
  "0/-185/-206", "0/-187/-199", "0/-188/-199", "0/-193/-194", "0/-193/-195", "0/-193/-206",
  "0/-194/-199", "0/-195/-200", "0/-203/-63", "0/-203/-64", "0/-203/-86", "0/-203/-88",
  "0/-208/-68", "0/-208/-69", "0/-209/-191", "0/-209/-65", "0/-21/118", "0/-211/-188",
  "0/-212/-188", "0/-213/-187", "0/-213/-189", "0/-213/-190", "0/-214/-186", "0/-214/-188",
  "0/-214/-189", "0/-214/-190", "0/-214/-191", "0/-215/-188", "0/-215/-189", "0/-215/-191",
  "0/-215/-194", "0/-216/-188", "0/-216/-208", "0/-217/-191", "0/-218/-141", "0/-22/302",
  "0/-230/-187", "0/-35/394", "0/-37/-87", "0/-38/225", "0/-38/424", "0/-45/304",
  "0/-47/-15", "0/-50/117", "0/-55/328", "0/-58/60", "0/-59/282", "0/-63/376",
  "0/-64/279", "0/-64/324", "0/-65/338", "0/-66/318", "0/-71/362", "0/-72/283",
  "0/-73/325", "0/-74/318", "0/-75/309", "0/-75/320", "0/-75/323", "0/-76/319",
  "0/-76/321", "0/-76/322", "0/-76/324", "0/-77/319", "0/-77/321", "0/-77/323",
  "0/-78/319", "0/-78/320", "0/-79/318", "0/-79/319", "0/-79/320", "0/-79/321",
  "0/-79/323", "0/-79/335", "0/-80/320", "0/-81/318", "0/-81/319", "0/-81/320",
  "0/-82/320", "0/-82/321", "0/-82/355", "0/-84/320", "0/-84/321", "0/-84/325",
  "0/-87/329", "0/-88/-230", "0/-89/326", "0/-89/349", "0/-91/328", "0/119/-86",
  "0/144/-117", "0/15/322", "0/310/409", "0/33/385", "0/40/54", "0/71/359",
  "0/71/360", "1/-4/-27", "3/-105/-11", "3/-105/-12", "3/-106/-11", "3/-109/-9",
  "3/-113/-28", "3/-123/-3",
];
for (const k of tiles) {
  const tile = read(...k.split('/').map(Number));
  assert.ok(tile,k);
  for (const {model, matrices} of buildProps(tile,{quality:'high',yards:false}).instances) {
    if (model !== 'crossing-signals' && !WAYS[model]) continue;
    const group=model.startsWith('guide-') ? model.split('-').slice(0,2).join('-') : model;
    counts[group]=(counts[group] ?? 0)+matrices.length/16;
  }
}
console.log(tiles.length,counts);
