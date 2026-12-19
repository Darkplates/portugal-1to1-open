import { generate } from './w345-r2-cameras.mjs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ['anta-grande-do-zambujeiro', 0, 0, 4, 1.08, 31, 8],
  ['zona-ribeirinha-de-portimao', -36, -58, -0.8, 2.88, 72, 17],
  ['ponte-internacional-do-guadiana', 162, 0, 52, 0.52, 157, 48],
  ['ponte-romana-de-vila-formosa', 0, 0, 136, 0.34, 73, 145],
  ['foia', 86, 32, 5, 0.65, 84, 20],
  ['estatua-de-gil-eanes', 0, 0, 1.8, 0.29, 10, 3.8],
  ['praca-da-republica-elvas', -33.8, 14.17, 0.54, 2.65, 19, 6],
  ['fonte-do-giraldo', 0, 0, 2.34, 0.42, 18, 6],
];

// Both bridge meshes are built relative to sea level.
if (import.meta.main) {
  const world = createWorld(tileReader('data/tiles-v10'));
  generate(views.map(view=>{
    const row=LANDMARKS.find(l=>l.id===view[0]);
    if(row.heightRef!=='sea')return view;
    const ground=world.ground(0,...project(0,row.lon,row.lat)).h;
    return view.map((v,i)=>i===3||i===6?v-ground:v);
  }));
}
