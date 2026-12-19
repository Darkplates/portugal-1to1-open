import { writeFileSync } from 'node:fs';
import { LANDMARKS } from '../../client/landmarks/lisboa/index.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { project } from '../../shared/geo.js';
import { SURVEYS as survey } from './w342-r25-audit.mjs';
import { FACADE_FOOTINGS } from '../../client/landmarks/lisboa/facade-footings.js';

const world=createWorld(tileReader('data/tiles-v10'));
const ids=["castelo-de-sao-jorge","castelo-de-palmela","castelo-de-sesimbra","cidadela-de-cascais","forte-de-sao-juliao-da-barra","fortaleza-de-sao-filipe","forte-de-santo-antonio-da-barra","fortaleza-de-santiago","farol-de-santa-marta","forte-de-sao-bruno","farol-do-bugio","farol-do-cabo-raso","ericeira-igreja-e-arriba","portinho-da-arrabida","farol-do-cabo-da-roca","miradouro-de-santa-luzia","mae-de-agua-das-amoreiras"];
ids.push('casa-das-historias-paula-rego');
const selectedParts={
 'castelo-de-sao-jorge': /wall|rampart|tower|gate|house/,
 'castelo-de-palmela': /wall|rampart|tower|keep|house|church/,
 'castelo-de-sesimbra': /wall|keep|tower|house|church|ruin/,
 'cidadela-de-cascais': /site|tower|house/,
 'forte-de-sao-juliao-da-barra': /site|outwork/,
 'fortaleza-de-sao-filipe': /site|fort/,
 'forte-de-santo-antonio-da-barra': /enceinte/,
 'fortaleza-de-santiago': /fort|bastion/,
 'farol-de-santa-marta': /site/,
 'forte-de-sao-bruno': /fort/,
 'farol-do-bugio': /fort/,
 'farol-do-cabo-raso': /fort/,
 'ericeira-igreja-e-arriba': /fort|wall/,
 'portinho-da-arrabida': /fort/,
 'farol-do-cabo-da-roca': /viewpoint-wall/,
 'miradouro-de-santa-luzia': /garden|wall/,
 'mae-de-agua-das-amoreiras': /./,
 'pavilhao-de-portugal': /portico|pier/,
 'casa-das-historias-paula-rego': /museum/,
 'torres-das-amoreiras': /tower/,
 'estadio-da-luz': /stadium/,
};
const sample={};
for(const id of new Set([...ids,...Object.keys(FACADE_FOOTINGS)])){
 const r=LANDMARKS.find(q=>q.id===id);
 const [e,n]=project(0,r.lon,r.lat),a=r.rotationDeg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const base=r.heightRef==='sea'?0:world.ground(0,e,n).h;
 const width=4;const offE=Math.floor(e/width),offN=Math.floor(n/width),g=new Map();
 for(const p of survey.get(id).filter(p=>selectedParts[id]?.test(p.role)||FACADE_FOOTINGS[id]?.includes(p.id))){
  const rings=p.points??[p.line]; 
  for(const ring of rings)for(let k=0;k<ring.length;k++){
   const [x,z]=ring[k],[u,v]=ring[(k+1)%ring.length],count=Math.max(1,Math.ceil(Math.hypot(u-x,v-z)/1.8));
   for(let j=0;j<=count;j++) {
    const X=x+(u-x)*j/count,Z=z+(v-z)*j/count;
    const ge=Math.floor((e+X*c-Z*s)/width),gn=Math.floor((n-X*s-Z*c)/width);
    const belt=ids.includes(id) ? 2 : 1;
    for(let i=ge-belt;i<=ge+belt+1;i++)for(let k=gn-belt;k<=gn+belt+1;k++){
     if(!g.has(k))g.set(k,new Map());
     const row=g.get(k);
     if(!row.has(i)) row.set(i,Math.round((world.ground(0,i*width,k*width).h-base)*100));
    }
   }
  }
 }
 const rows={};
 for(const [k,row] of [...g].sort((a,b)=>a[0]-b[0])){
  const spans=[];let last=-Infinity;
  for(const [i,h] of [...row].sort((a,b)=>a[0]-b[0])){
   if(i!==last+1)spans.push([i-offE]);
   spans.at(-1).push(h);last=i;
  }
  rows[k-offN]=spans;
 }
 sample[id]=[e/width-offE,n/width-offN,c,s,rows];
}
const body=Object.entries(sample).map(([id,row])=>'  '+JSON.stringify(id)+': '+JSON.stringify(row)+',').join('\n');
const src='// Sampled v10 L0 terrain nodes within 12 m of surveyed defensive walls.\n// Heights are centimetres relative to the engine placement datum.\n// Regenerate with test/landmarks-lisboa/w342-r25-terrain.mjs.\nexport const WALL_TERRAIN = {\n'+body+'\n};\n';
if (process.argv.includes('--write')) writeFileSync(new URL('../../client/landmarks/lisboa/wall-terrain-data.js', import.meta.url), src);
else process.stdout.write(src);
