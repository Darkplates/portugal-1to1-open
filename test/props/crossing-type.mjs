import { ROAD } from '../../shared/enums.js';

// Explicit evidence beats inferred protection. Never upgrade a passive site.
export function crossingType({barrier='',light='',crossing=''},main,road){
  const gate=/^(yes|full|half|double_half|barrier|half_barrier|full_barrier|automatic_barrier)$/;
  const lights=light==='yes'||/^(light|lights|traffic_signals|flashing_lights|active|protected)$/.test(crossing);
  if(gate.test(barrier)||(!barrier&&gate.test(crossing)))return light==='no'?'rail-gate':'rail-barrier';
  if(!barrier && !crossing && light!=='no' && main && road>=ROAD.MOTORWAY && road<=ROAD.TERTIARY)return 'rail-barrier';
  return lights?'rail-warning':'rail-cross';
}
