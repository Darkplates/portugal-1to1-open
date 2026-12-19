import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, unproject, tileOf } from '../../shared/geo.js';
import { tileReader } from '../../client/landmarks/sul/wave7-survey.mjs';
import { sources } from '../../client/landmarks/audit/sources.mjs';

const root=new URL('../../data/',import.meta.url);
const fold=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const rows=Object.values(sources).flatMap(s=>s.LANDMARKS);
const claimed=new Set(rows.flatMap(r=>[...r.osmIds??[],...r.buildingIds??[]]));
const names=new Set(rows.flatMap(r=>[r.id,r.name,...r.match?.names??[]]).filter(Boolean).map(fold));
const anchors=rows.filter(r=>r.lon>-12).map(r=>project(0,r.lon,r.lat));
const seen=new Set(), candidates=[];
const lines=file=>gunzipSync(readFileSync(file)).toString().trim().split('\n');
const stats={anchors:rows.length,named:0,identified:0,unclaimed:0,distant:0,unverified:0};
// Mainland CAOP districts Beja, Évora, Faro and Portalegre, plus
// Alcácer do Sal, Grândola, Santiago do Cacém and Sines.
const region=/^(02|07|08|12|1501|1505|1509|1513)/;
const dir=new URL('features-v4/0/',root);
for (const file of readdirSync(dir).sort()) {
  const match=/^(-?\d+)_(-?\d+)\.ndjson\.gz$/.exec(file);
  if (!match || +match[2]>-1 || +match[2]<-39) continue;
  const admin=new URL('enrich-v2/buildings-admin/0/'+file,root);
  if (!existsSync(admin)) continue;
  const towns=new Map();
  for (const l of lines(admin)) if (l && l.includes('municipalityCode')) {
    const row=JSON.parse(l);
    if (region.test(row.municipalityCode)) towns.set(row.id,row.municipality);
  }
  if (!towns.size) continue;
  for (const line of lines(new URL(file,dir))) {
    if (!line.includes('"name"')) continue;
    const {id,t,tags,rings}=JSON.parse(line);
    if (t!=='b'||!tags.name||!towns.has(id)||seen.has(id)) continue;
    seen.add(id);
    stats.named++;
    if (!/^Q\d+$/.test(tags.wikidata)) continue;
    stats.identified++;
    if (claimed.has(id)||names.has(fold(tags.name))) continue;
    stats.unclaimed++;
    const [e,n]=[0,1].map(k=>rings[0].reduce((s,p)=>s+p[k],0)/rings[0].length);
    const nearest=Math.min(...anchors.map(([x,y])=>Math.hypot(x-e,y-n)));
    if (nearest<=100) continue;
    stats.distant++;
    const [x,y]=tileOf(0,e,n);
    const b=tileReader(new URL('tiles-v10/',root))(0,x,y)?.buildings.find(b=>b.id===id);
    if (!b || b.landmark!=='' || !(b.height>0)) { stats.unverified++; continue; }
    const [lon,lat]=unproject(0,e,n);
    candidates.push([id,tags.name,towns.get(id),lat.toFixed(6),lon.toFixed(6),tags.wikidata,
      '0/'+x+'/'+y,Math.round(nearest),+b.height.toFixed(2),rings.map(r=>r.length),tags.height??'']);
  }
}
console.log(JSON.stringify({stats,candidates}));
