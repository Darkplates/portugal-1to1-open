// Individual static-scene controls for the two reviewed Carmona poses.
import { mkdirSync, writeFileSync } from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import { MASTER, bridgeCameras, makeRevisionReader, replayBridge, behindBridgeWater, comparePixels }
  from './bridge-r25-evidence.mjs';

const scenarios=[
  ['candidate', { candidate:true }],
  ['no-national-model', {}],
  ['no-structure-mask', { candidate:true,masks:false }],
  ['no-national-pavement', { candidate:true,omit:'landmark.bridgePavement' }],
  ['no-national-soffit', { candidate:true,omit:'landmark.weatheredLimestone' }],
  ['no-national-piers', { candidate:true,omit:'landmark.concrete' }],
  ['no-national-truss', { candidate:true,omit:'landmark.iron' }],
  ['no-ground-asphalt', { candidate:true,omitGround:'gnd.asphalt' }],
];
const old=await makeRevisionReader(MASTER), current=await makeRevisionReader();
const write=process.argv.includes('--write');
const out='test/landmarks/r25';
if(write) mkdirSync(out,{recursive:true});
for(const pose of bridgeCameras.filter(c=>c.name.includes('carmona'))) {
  const base=await replayBridge(pose,old), broad=behindBridgeWater(pose,base);
  const distant=behindBridgeWater(pose,base,pose.h<50?437:238);
  if(write)writeFileSync(out+'/'+pose.name+'-master.png',encodePng(base));
  for(const [name,opts] of scenarios) {
    const image=await replayBridge(pose,current,opts);
    const all=comparePixels(base,image,broad), open=comparePixels(base,image,distant);
    console.log(pose.name,name,JSON.stringify({broad:all,distant:open}));
    if(write && name==='candidate')
      writeFileSync(out+'/'+pose.name+'-current.png',encodePng(image));
  }
}
