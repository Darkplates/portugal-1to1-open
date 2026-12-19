import { generate } from './w345-r2-cameras.mjs';

export const views = [
  ["forte-de-nossa-senhora-da-queimada",0,-2,3,0.12,59,26],
  ["castelo-de-silves",34,-63,9,2.1,69,18],
  ["forte-de-santo-alberto-do-pessegueiro",0,-1.7,1,0.3,51,19],
  ["se-de-silves",7,1,10,1.22,66,21],
  ["mosteiro-de-flor-da-rosa",0,11,13,-0.36,74,19],
  ["loios-e-palacio-cadaval",-64,13,7,-0.26,65,21],
  ["ruinas-romanas-de-troia",1,24,1,0.42,58,33],
  ["fontes-de-alte",412.9,-105.62,6.2,-0.23,23,9],
];

if (import.meta.main) generate(views);
