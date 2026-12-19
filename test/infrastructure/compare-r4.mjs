// Isolated coverage of the newly introduced layer. The turbine comparison
// uses compare-w356.mjs with the saved pre-change turbines.js as reference.
import assert from 'node:assert/strict';
import {model} from '../../client/infrastructure/models.js';
import {raster} from './raster.mjs';

const controls={
  signvia:[-6.5,5.86,0,-1.34],toll:[0,4,0,-1.11],gantry:[0,5.6,0,-1.26],
  screen:[0,1.8,0,.62],contact:[-18,6,0,.39],platform:[0,3,0,.41],
  crossing:[6,2.4,4,1.12],waterTower:[0,17,0,.81],mast:[0,29,0,.69],
  access:[0,.1,0,1.16],
};
function assemble(kind){
  const positions=[],indices=[],colors=[];
  function part(name,shift){
    const g=model(name,0,true),offset=positions.length/3;
    for(let i=0;i<g.positions.length;i+=3){
      positions.push(g.positions[i]+shift,g.positions[i+1],g.positions[i+2]);
    }
    indices.push(...g.indices.map(i=>i+offset));
    colors.push(...g.colors);
  }
  if(kind==='access'||kind==='screen'){
    const pitch=kind==='access'?3:6;
    for(let i=-2;i<=2;i++)part(kind,i*pitch);
  }else part(kind,0);
  if(kind==='contact'){
    part('pole',-20);
    part('pole',20);
  }
  return {positions,indices,colors};
}
for(const [kind,view] of Object.entries(controls)){
  const mesh=assemble(kind);
  const fractions=[10,50,200].map(distance=>{
    const before=raster(view,distance,{positions:[],indices:[],colors:[]});
    const after=raster(view,distance,mesh);
    const changed=after.reduce((count,v,i)=>count+(v!==before[i]),0);
    assert.ok(changed>0,kind+' at '+distance+' m');
    return (changed*100/after.length).toFixed(4);
  });
  console.log(kind,...fractions);
}
