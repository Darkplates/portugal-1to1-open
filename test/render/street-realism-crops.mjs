// Make 1:1 crops from the two 1280-by-720 panels of the native comparisons.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';

const round3 = process.argv.includes('--round3');
const directory = new URL(round3 ? './street-realism/round3-native/' : './street-realism/round2/', import.meta.url);
const crops = round3 ? {
  'amorosa-window': [0, 0, 490, 540],
  'odivelas-white-window': [433, 203, 626, 512],
} : {
  'amorosa-street': [54, 120, 397, 436],
  'odivelas-facades-street': [21, 119, 417, 552],
  'porto-ramalde-facades-street': [1012, 231, 268, 291],
};
const metrics = {};
const luma = (rgba, index) => 0.2126*rgba[index] + 0.7152*rgba[index+1] + 0.0722*rgba[index+2];
for (const [view, [left,top,width,height]] of Object.entries(crops)) {
  const frame = round3 ? 'odivelas-facades-street' : view;
  const full = decodePng(readFileSync(new URL(frame+'.png', directory)));
  const panel = full.width / 2;
  assert.equal(panel, 1280);
  assert.equal(full.height, 720);
  assert.ok(left+width <= panel && top+height <= full.height);
  const rgba = Buffer.alloc(width*height*8);
  let changed = 0, contrast = 0;
  for (let row=0; row<height; row++) {
    for (let side=0; side<2; side++) {
      const first = 4*((top+row)*full.width+side*panel+left);
      rgba.set(full.rgba.subarray(first,first+width*4),4*(row*width*2+side*width));
    }
    for (let column=0; column<width; column++) {
      const a = 4*(row*width*2+column), b = a+width*4;
      const delta = Math.abs(luma(rgba,a)-luma(rgba,b));
      changed += Number(delta >= 1);
      contrast += Number(delta >= 20);
    }
  }
  assert.ok(contrast > 1000, view+' must show clear differences at 100%');
  metrics[view] = { rect:crops[view], pixels:width*height, changed, contrast };
  writeFileSync(new URL(view+'-100.png',directory), encodePng({width:width*2,height,rgba}));
}
writeFileSync(new URL('crops.json',directory),JSON.stringify(metrics,null,2)+'\n');
console.log(metrics);
