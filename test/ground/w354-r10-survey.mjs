// Run node --import ./test/ground/w354-r10-survey.mjs test/ground/w354-r10-survey.mjs
import { isMainThread } from 'node:worker_threads';
import { TAG_KEYS } from '../../pipeline/osm/tags.js';
import { readPbf } from '../../pipeline/osm/pbf.js';
const keys=['cycleway','cycleway:left','cycleway:right','cycleway:both','cycleway:colour','cycleway:surface:colour','surface:colour','colour'];
if(!isMainThread) for(const key of keys) TAG_KEYS.add(key);
else {
  if(!process.execArgv.some(x=>x.includes('w354-r10-survey.mjs'))) throw Error('Run with --import');
  const lanes=[];
  for await(const b of readPbf('data/raw/portugal-latest.osm.pbf',{pass:'ways',threads:2})) for(const {id,tags:t} of b.ways??[]) {
    if(!t.highway || t.highway==='cycleway') continue;
    const fallback=t['cycleway:both']??t.cycleway;
    const one=t.oneway==='yes'||t.oneway==='1';
    const left=t['cycleway:left']??(!one||t['cycleway:both']?fallback:undefined);
    const right=t['cycleway:right']??fallback;
    const mask=(left==='lane'?1:0)+(right==='lane'?2:0);
    if(!mask)continue;
    const green=/green/i.test(t['cycleway:colour']??t['cycleway:surface:colour']??'');
    lanes.push([id,mask+(green?4:0)]);
  }
  console.log('// OpenStreetMap contributors (ODbL). See test/ground/w354-r10-survey.mjs.\n// Bits 0 and 1 designate left and right in way direction. Bit 2 selects green.\nexport const cycleLanes=new Map([');
  for(const row of lanes.sort((a,b)=>a[0]-b[0]))console.log('  '+JSON.stringify(row)+',');
  console.log(']);');
}