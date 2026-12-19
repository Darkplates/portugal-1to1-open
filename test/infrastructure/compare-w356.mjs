// Offline geometry comparison. Run from the repository root with Node 24.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { model } from '../../client/infrastructure/models.js';
import { model as turbine } from '../../client/energy/turbines.js';
import { LifeModels } from '../../client/life/models.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const paths = ['client/infrastructure/models.js','client/energy/turbines.js'];
// Accept two saved modules when the review baseline is an uncommitted tree.
const files=process.argv.slice(2);
if(files.length && files.length!==2)throw Error('Expected baseline models.js and turbines.js');
const baseline = new Map(paths.map((path,i)=>[pathToFileURL(path).href+'?before',
  files.length?readFileSync(files[i],'utf8'):execFileSync('git',['show','d885414:'+path],{encoding:'utf8'})]));
for(const source of baseline.values())console.log(createHash('sha256').update(source).digest('hex'));
const hooks = registerHooks({
  load(url,context,next) {
    if (!baseline.has(url)) return next(url,context);
    return {format:'module',source:baseline.get(url),shortCircuit:true};
  }
});
const [old,wind] = await Promise.all([...baseline.keys()].map(url=>import(url)));
hooks.deregister();

import { raster } from './raster.mjs';
// Aim at a visible detail. Distance is to the target, including camera elevation.
const views = {
  jet:[0,4,-5,1.15], wide:[0,6,-7,1.15], prop:[0,3,-4,1.15],
  van:[0,1,0,.92], crane:[9,40,31,1.15], stack:[0,6,6,.63],
  ship:[-73,21,11,.45], tanker:[-56,21,11,.45], turbine:[0,80,-1,1.12],
  ferry:[3,3,6,1.18], catamaran:[4,3,6,1.18]
};

// Exercise the real Life hull factory without creating a WebGL context.
function passenger(kind,before){
  class Color {
    constructor(rgb){this.rgb=rgb;}
    toArray(){return [16,8,0].map(shift=>((this.rgb>>shift&255)/255)**2.2);}
  }
  const stub={
    batches:new Map(),ctx:{THREE:{...HEADLESS_THREE,Color}},
    makeInstances:(_,geometry)=>({geometry})
  };
  const {attributes}=LifeModels.prototype.batch.call(stub,kind).mesh.geometry;
  const positions=Array.from(attributes.position.array), colors=Array.from(attributes.color.array);
  const indices=Array.from({length:positions.length/3},(_,i)=>i);
  if(!before){
    const fittings=model(kind,0,true), offset=indices.length;
    positions.push(...fittings.positions);
    colors.push(...fittings.colors);
    indices.push(...fittings.indices.map(i=>i+offset));
  }
  return {positions,colors,indices};
}

function geometry(kind,before) {
  if(kind==='ferry'||kind==='catamaran')return passenger(kind,before);
  if(kind!=='turbine')return (before?old.model:model)(kind,2,true);
  const {positions,parts}=(before?wind.model:turbine)(0);
  const colors=[], indices=[];
  parts.forEach((p,i)=>{
    if(p===0)positions[i*3+1]*=80;
    if(p>=2)positions[i*3+1]+=80;
    if(p!==4)indices.push(i);
    colors.push(...(p===5?[.055,.12,.16]:p===1?[.37,.36,.33]:[.84,.86,.87]));
  });
  return {positions,colors,indices};
}

for(const kind of Object.keys(views)){
  const a=geometry(kind,true),b=geometry(kind,false);
  const fractions=[10,50,200].map(distance=>{
    const before=raster(views[kind],distance,a,kind==='turbine'), after=raster(views[kind],distance,b,kind==='turbine');
    let changed=0;
    for(let i=0;i<before.length;i++)if(before[i]!==after[i])changed++;
    return (100*changed/before.length).toFixed(4);
  });
  console.log(kind,a.indices.length/3,b.indices.length/3,...fractions);
}
