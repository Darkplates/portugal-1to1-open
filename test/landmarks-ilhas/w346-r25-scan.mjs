import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as initial } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as wave4 } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as wave7 } from '../../client/landmarks/ilhas/wave7-survey.js';
import { layouts as wave8 } from '../../client/landmarks/ilhas/wave8-survey.js';
import { layouts as wave30 } from '../../client/landmarks/ilhas/w248-layouts.js';
import { layouts as wave37 } from '../../client/landmarks/ilhas/w289-layouts.js';
import { layouts as w346 } from '../../client/landmarks/ilhas/w346-sites.js';
import { auditThree as THREE } from './w346-r24-audit.mjs';

export const layouts = { ...wave8, ...wave7, ...wave4, ...initial, ...wave30, ...wave37, ...w346 };

function ringArea(ring) {
  return ring.reduce((sum,[x,z],i) => {
    const [u,v] = ring[(i+1)%ring.length];
    return sum+(x*v-z*u)/2;
  },0);
}

export function scan() {
  return LANDMARKS.filter(entry => entry.mode === 'replace').map(entry => {
    const { id } = entry;
    const layout = layouts[id];
    const part = layout?.parts?.main ?? layout?.parts?.find?.(p => p.role === 'main') ?? layout?.parts?.[0];
    const area = part?.rings?.length ? Math.abs(part.rings.reduce((sum,ring)=>sum+ringArea(ring),0)) : 0;
    const footprint = area || entry.widthM*entry.depthM || Math.PI*entry.radius**2;
    const model = createLandmark(id,{THREE,settings:{quality:'high'}},0);
    try {
      const slots = new Set();
      let triangles = 0, plain = 0;
      model.traverse(object => {
        if (!object.isMesh || object.material.visible === false) return;
        const { geometry, material } = object;
        const count = (geometry.index?.count ?? geometry.attributes.position.count)/3*
          (object.isInstancedMesh ? object.count : 1);
        slots.add(material.name);
        triangles += count;
        if (!material.map && !material.vertexColors && !material.userData?.islandCoursedStone) plain += count;
      });
      const density = triangles/footprint;
      // Lower values indicate candidates for a closer architecture review.
      const score = Math.log2(1+density) + slots.size/4 + (triangles-plain)/triangles;
      return {id,area:footprint,areaSource:area?'ring':'envelope',triangles,density,materials:slots.size,plain,score};
    } finally { disposeLandmark(model); }
  }).sort((a,b)=>a.score-b.score || a.id.localeCompare(b.id,'en'));
}

if (import.meta.main) {
  for (const row of scan()) console.log(row.id,row.area.toFixed(1),row.triangles,
    row.density.toFixed(2),row.materials,row.plain,row.score.toFixed(2),row.areaSource);
}
