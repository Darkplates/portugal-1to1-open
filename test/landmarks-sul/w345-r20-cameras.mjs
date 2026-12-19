import { generate } from './w345-r2-cameras.mjs';
import { project } from '../../shared/geo.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';

export const views = [
  ["algar-seco",0,2,1.3,-0.17,25,4],
  ["cemiterio-das-ancoras-do-barril",42,-11,1.2,0.35,32,8],
  ["aqueduto-agua-de-prata",255,200,-2,2.4,61,6],
  ["se-de-evora",-20,12,17,-1.34,48,22],
  ["aqueduto-da-amoreira",238,-70,-0.5,0.24,99,9],
  ["cromeleque-dos-almendres",0,0,0.8,1.08,57,12],
  ["cais-palafitico-da-carrasqueira",53,20,2,0.14,42,10],
  ["barragem-de-alqueva",-85,88,94,0.12,66,167],
];

// The pier and dam are built relative to sea level.
if (import.meta.main) {
  const world = createWorld(tileReader('data/tiles-v10'));
  generate(views.map(view=>{
    const row=LANDMARKS.find(l=>l.id===view[0]);
    if(row.heightRef!=='sea')return view;
    const ground=world.ground(0,...project(0,row.lon,row.lat)).h;
    return view.map((v,i)=>i===3||i===6?v-ground:v);
  }));
}
