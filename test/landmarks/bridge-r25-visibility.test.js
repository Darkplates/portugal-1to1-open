import assert from 'node:assert/strict';
import test from 'node:test';
import { bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';
import { withCarmonaCaptureVariant } from './bridge-r25-visibility.mjs';

function object(extra) {
  const value={children:[],visible:true,userData:{},position:{x:0,z:0},layers:{mask:1},...extra};
  value.traverse=visit=>{
    visit(value);
    for(const child of value.children)child.traverse(visit);
  };
  return value;
}

test('the Carmona diagnostic changes only the requested objects and restores their prior flags',async ()=>{
  const id='ponte-marechal-carmona', attribute=bridgeForLandmark(id).attribute;
  const [pavement,soffit,piers,truss]=['bridgePavement','weatheredLimestone','concrete','iron']
    .map(name=>object({isMesh:true,material:{name:'landmark.'+name}}));
  const root=object({userData:{landmark:id},children:[pavement,soffit,piers,truss]});
  const mask=object({visible:false,geometry:{attributes:{[attribute]:{}}}});
  const asphalt=object({userData:{meshKey:'gnd.asphalt'}});
  const otherRoad=object({userData:{meshKey:'gnd.asphalt'}});
  const dock=object({userData:{meshKey:'prop.dock-cleat'}});
  const adjacent=object({children:[otherRoad]});
  const tile=object({children:[mask,asphalt,dock]});
  const lights=object({name:'Bridge light heads'});
  const otherLights=object({name:'Bridge light heads',position:{x:120,z:0}});
  const scene=object({children:[root,tile,adjacent,lights,otherLights]});
  const state=()=>[root,pavement,soffit,piers,truss,mask,asphalt,otherRoad,dock,lights,otherLights]
    .map(node=>Boolean(node.visible && node.layers.mask));
  const initial=state();
  for(const [variant,index] of [['model',0],['pavement',1],['soffit',2],['piers',3],['truss',4],
    ['restore-ground',5],['ground-road',6],['dock-props',8],['lights',9]]) {
    const expected=initial.slice();
    if(variant==='model')expected.fill(false,1,5);
    else expected[index]=!expected[index];
    await withCarmonaCaptureVariant(scene,variant,async()=>assert.deepEqual(state(),expected));
    assert.deepEqual(state(),initial);
  }
  await assert.rejects(withCarmonaCaptureVariant(scene,'truss',async()=>{throw new Error('capture aborted');}),
    /capture aborted/);
  assert.deepEqual(state(),initial);
});
