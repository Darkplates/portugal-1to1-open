import { project, zoneForLonLat } from '../../shared/geo.js';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const cameras = JSON.parse(readFileSync('tools/qa/cameras/tour-w79-infra.json'));
const sites = cameras.filter(s=>/airport|port|alcantara/.test(s.name));
const extra = [
  ['setubal',-8.86,38.51], ['oil',-8.88,37.947], ['ponta',-25.7,37.74],
  ['horta',-28.717,38.52], ['beja',-7.93,38.08], ['porto-santo',-16.35,33.07],
  ['flores',-31.13,39.45], ['terceira',-27.1,38.76], ['braganca',-6.71,41.86],
  ['pico',-28.44,38.55], ['santa-maria',-25.17,36.97], ['graciosa',-28.03,39.09],
  ['sao-jorge',-28.18,38.665],
];
for (const [name,lon,lat] of extra) sites.push({name,lon,lat});

export function* sources() {
  for (const {name,lon,lat} of sites.sort((a,b)=>a.name.localeCompare(b.name,'en'))) {
    const z=zoneForLonLat(lon,lat), [e,n]=project(z,lon,lat);
    const features=new Map();
    for (let i=Math.floor((e-2400)/8192); i<=(e+2400)/8192; i++) {
      for (let j=Math.floor((n-2400)/8192); j<=(n+2400)/8192; j++) {
        const path='data/features-v4/'+z+'/'+i+'_'+j+'.ndjson.gz';
        if (!existsSync(path)) continue;
        for (const line of gunzipSync(readFileSync(path)).toString().split('\n')) {
          if (!/aeroway|building|crane|industrial|port|harbour|quay|pier|container|coastline/.test(line)) continue;
          const f=JSON.parse(line), points=f.rings?.[0]??f.pts??[[f.x,f.y]];
          if (points.some(([x,y])=>Math.hypot(x-e,y-n)<2400)) features.set(f.t+f.id,f);
        }
      }
    }
    yield {name,z,e,n,all:[...features.values()]};
  }
}
