// Reproduce the W341 screen over the four island projection zones.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { features } from '../../client/landmarks/ilhas/survey.mjs';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { project, unproject, zoneForLonLat } from '../../shared/geo.js';

import { readVectors } from '../../pipeline/enrich/vectors.js';
import { projectPolygons } from '../../pipeline/enrich/spatial.js';
import { pointInPolygon } from '../../pipeline/bake/geometry.js';
const municipalities = [];
for (const file of ['mad','aco-ce','aco-w']) {
  for await (const {geometry,properties,crs} of readVectors('data/caop/'+file+'.gpkg',
    {pickLayer:name=>name.endsWith('_municipios')})) {
    for (const p of projectPolygons(geometry,crs)) municipalities.push({...p,name:properties.municipio});
  }
}
function council(zone,e,n) {
  return municipalities.find(p=>p.zone===zone && e>=p.box.minX && e<=p.box.maxX &&
    n>=p.box.minY && n<=p.box.maxY && pointInPolygon(p.rings,e,n))?.name;
}

const added = new Set(["torre-solmar","torre-do-relogio-da-horta","farol-da-ponta-garca","igreja-inglesa-do-funchal","museu-da-electricidade-casa-da-luz","teatro-angrense",
  "savoy-palace","pestana-casino-park","centro-das-artes-casa-das-mudas","assembleia-legislativa-dos-acores","terra-nostra-garden-hotel","moinho-do-pico-vermelho"]);
const round13 = new Set(["museu-carlos-machado-santo-andre","igreja-das-angustias-horta","palacio-da-fonte-bela","igreja-do-porto-da-cruz","capela-de-santa-catarina-funchal","termas-do-carapacho",
  "aerogare-civil-das-lajes","hospicio-da-princesa-dona-maria-amelia","igreja-de-sao-martinho-funchal","pacos-do-concelho-de-velas","sociedade-amor-da-patria","octant-ponta-delgada"]);
const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const anchors = [], ids = new Set(), names = new Set();
for (const region of ['','lisboa/','norte/','centro/','sul/','ilhas/']) {
  const { LANDMARKS } = await import('../../client/landmarks/'+region+'registry.js');
  for (const row of LANDMARKS) {
    if ((process.argv.includes('--round13') || process.argv.includes('--round11')) && round13.has(row.id)) continue;
    if (process.argv.includes('--round11') && added.has(row.id)) continue;
    for (const id of row.osmIds ?? []) ids.add(id);
    for (const s of [row.name,row.id,...(row.match?.names ?? []),...(row.aliases ?? [])])
      if (typeof s==='string') names.add(normalize(s));
    const zone = zoneForLonLat(row.lon,row.lat);
    anchors.push([zone,...project(zone,row.lon,row.lat)]);
  }
}
const seen = new Set(), root = pathToFileURL(resolve('data/features-v4')+'/');
let linked = 0, screened = 0, verified = 0;
for (const zone of [1,2,3,4]) {
  for await (const f of features(zone,null,root)) {
    if (f.t!=='b' || !f.tags?.name || seen.has(f.id)) continue;
    seen.add(f.id);
    const {name,wikidata} = f.tags;
    if (!/^Q\d+$/.test(wikidata)) continue;
    linked++;
    if (ids.has(f.id) || names.has(normalize(name))) continue;
    const ring = f.rings[0];
    const mean = i => ring.reduce((s,p)=>s+p[i],0)/ring.length;
    const e = mean(0), n = mean(1);
    const distance = Math.min(...anchors.filter(a=>a[0]===zone).map(([,x,y])=>Math.hypot(x-e,y-n)));
    if (distance<=100) continue;
    screened++;
    const tile = await tileReader()(zone,e,n);
    const row = tile.buildings.find(o=>o.id===f.id);
    if (!row || row.height<=0 || row.landmark!=='') continue;
    verified++;
    const [lon,lat] = unproject(zone,e,n);
    console.log([zone,f.id,name,wikidata,lat.toFixed(7),lon.toFixed(7),tile.x,tile.y,
      distance.toFixed(1),row.height.toFixed(2),ring.length,f.rings.length,council(zone,e,n)].join('|'));
  }
}
console.error({anchors:anchors.length,named:seen.size,linked,screened,verified});
