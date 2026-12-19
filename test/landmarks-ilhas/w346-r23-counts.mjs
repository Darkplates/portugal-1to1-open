import { createLandmark, LANDMARKS, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';
import { createHash } from 'node:crypto';
export function measure(id,quality,tier) {
  const built=createLandmark(id,{THREE,settings:{quality}},tier);
  try {
    let triangles=0,draws=0;
    const slots=new Set(), hash=createHash('sha256');
    built.traverse(obj=>{
      if(!obj.isMesh)return;
      const {geometry,material}=obj;
      if(material.visible===false)return;
      const count=geometry.index?.count??geometry.attributes.position.count;
      triangles+=count/3*(obj.isInstancedMesh?obj.count:1);
      draws+=Array.isArray(material)?geometry.groups.length:1;
      slots.add(material.name.split('.').at(-1));
      hash.update(material.name);
      geometry.attributes.position && hash.update(Buffer.from(geometry.attributes.position.array.buffer));
    });
    return {triangles,draws,slots:[...slots].sort(),digest:hash.digest('hex')};
  } finally {disposeLandmark(built)}
}
export const candidates=["fortaleza-de-sao-tiago","palacio-de-sao-lourenco","aquario-da-madeira","fortaleza-do-pico","forte-de-nossa-senhora-do-amparo","fortaleza-do-monte-brasil","forte-de-sao-bras","forte-de-sao-bras-santa-maria","forte-de-santa-cruz-horta","portas-da-cidade","ponte-dos-oito-arcos","ermida-da-mae-de-deus","se-do-funchal","se-de-angra","igreja-matriz-de-sao-sebastiao","vila-do-porto-matriz","igreja-matriz-de-machico","igreja-de-sao-miguel-arcanjo","igreja-de-sao-salvador-santa-cruz","currais-da-criacao-velha","cais-da-ponta-do-sol","torre-da-urzelina","torre-do-relogio-da-horta"];
export const presets=['low','medium','high','ultra'];
export function collect(ids=candidates) {
  return Object.fromEntries(ids.map(id=>[id,Object.fromEntries(presets.map(quality=>[quality,[0,1,2].map(tier=>measure(id,quality,tier))]))]));
}
if(import.meta.main) {
  const result=collect();
  if(process.argv[2]) (await import('node:fs')).writeFileSync(process.argv[2],JSON.stringify(result,null,2)+'\n',{flag:'wx'});
  for(const [id,p] of Object.entries(result)){
    const e=LANDMARKS.find(e=>e.id===id);
    console.log(id,e?.zone,e?.lat,e?.lon,p.high.map(o=>o.triangles+'/'+o.draws).join(' '),p.high[0].slots.join(' '));
  }
}
