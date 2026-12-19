import { hasReplayControls } from './historical-control.mjs';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { inflateSync } from 'node:zlib';

const directory = new URL('./r27/',import.meta.url);
const pixelsPerPanel = 980;
const crop = {x:790,y:350,width:pixelsPerPanel,height:740};
const regions = {
  'lisboa-alfama-sao-miguel': {owner:1297779339,rect:[580,107,91,224]},
  'lisboa-rua-augusta': {owner:482118313,rect:[492,426,435,96]},
  'porto-santa-catarina': {owner:228881904,rect:[347,14,24,176]},
  'amadora-suburb': {owner:813667487,rect:[226,18,98,165]},
};
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const round = value => Number(value.toFixed(3));

// The capture writer stores RGB with zero PNG row filters and no resampling
// in the native panels. Read both ROIs from the exact published bytes.
export function nativePanels(bytes) {
  const width=bytes.readUInt32BE(16), height=bytes.readUInt32BE(20);
  assert.equal(bytes[24],8);
  assert.equal(bytes[25],2);
  const chunks=[];
  for (let i=8; i<bytes.length;) {
    const length=bytes.readUInt32BE(i);
    if (bytes.toString('ascii',i+4,i+8)==='IDAT') chunks.push(bytes.subarray(i+8,i+8+length));
    i+=length+12;
  }
  const image=inflateSync(Buffer.concat(chunks));
  const stride=1+3*width;
  for (let y=0;y<height;y++) assert.equal(image[y*stride],0);
  return {width,height,image,stride};
}

export function weatherPanels(assets=directory, before='R26', after='R27', suffix='-weather-panels') {
  return Object.entries(regions).map(([name,{owner,rect}])=>{
    const bytes=readFileSync(new URL(`${name}${suffix}.png`,assets));
    const {width,height,image,stride}=nativePanels(bytes);
    assert.equal(width,2*pixelsPerPanel);
    assert.equal(height,crop.height);
    const [left,top,w,h]=rect;
    const sample=panel=>{
      let sum=0,squares=0,lo=255,hi=0;
      for (let y=top; y<top+h; y++) {
        for (let x=left; x<left+w; x++) {
          const i=y*stride+1+3*(x+panel*pixelsPerPanel);
          const luma=.2126*image[i]+.7152*image[i+1]+.0722*image[i+2];
          sum+=luma;
          squares+=luma*luma;
          lo=Math.min(lo,luma);
          hi=Math.max(hi,luma);
        }
      }
      const n=w*h, mean=sum/n;
      return {mean:round(mean),sigma:round(Math.sqrt(squares/n-mean*mean)),minimum:round(lo),maximum:round(hi)};
    };
    return {name,owner,rect,pixels:w*h,nativePanelSHA256:sha256(bytes),[before]:sample(0),[after]:sample(1)};
  });
}

export function measureWeather(snapshot=process.env.W340_ROUND27) {
  const views=weatherPanels();
  if (!snapshot) return {...JSON.parse(readFileSync(new URL('weather.json',directory))),views};
  const shader=resolve(snapshot,'facade-surfaces.js');
  return {crop,weatherLocalTime:'2026-06-14T11:00:00+01:00',
    candidateShaderSHA256:sha256(readFileSync(shader,'utf8').replace(/\r\n/g,'\n')),views};
}

if (import.meta.main && hasReplayControls('W340_ROUND27')) {
  const report=JSON.stringify(measureWeather(),null,2)+'\n';
  writeFileSync(new URL('weather.json',directory),report);
  console.log(report);
}
