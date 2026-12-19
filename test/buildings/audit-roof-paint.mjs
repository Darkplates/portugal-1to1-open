import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { roofHSV, roofPaint } from '../../client/buildings/paint.js';
import { ROOF } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';

function* levelZero(root) {
  for (const zone of readdirSync(root, { withFileTypes: true })) {
    if (!zone.isDirectory() || !/^\d+$/.test(zone.name)) continue;
    const level = join(root, zone.name, '0');
    for (const x of readdirSync(level, { withFileTypes: true })) {
      if (!x.isDirectory()) continue;
      const directory = join(level, x.name);
      for (const name of readdirSync(directory)) {
        if (name.endsWith('.bin.gz')) yield join(directory, name);
      }
    }
  }
}

function hasBuildings(bytes) {
  // PTT1 section directory. The regular decoder reads all building fields.
  const sections = bytes.readUInt16LE(32);
  for (let i = 0; i < sections; i++) {
    const offset = 34 + i * 10;
    if (bytes.readUInt16LE(offset) === 4) return bytes.readUInt32LE(bytes.readUInt32LE(offset + 2)) > 0;
  }
  return false;
}

const top = map => [...map].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 12)
  .map(([rgb, count]) => ['#' + rgb.toString(16).padStart(6, '0'), count]);

const root = process.argv[2] ?? 'data/tiles-v10';
const before = new Map(), after = new Map(), commonOrange = new Set();
const counts = {
  tiles: 0, buildingTiles: 0, buildings: 0, explicit: 0, unchanged: 0,
  vividBefore: 0, vividAfter: 0, pitchedWarm: 0, pitchedWarmOutsideHue: 0,
  vividEitherPitch: 0,
};
const vivid = ({ s, v }) => s > .75 && v > .6;
for (const path of levelZero(root)) {
  counts.tiles++;
  const bytes = gunzipSync(readFileSync(path));
  if (!hasBuildings(bytes)) continue;
  counts.buildingTiles++;
  const { buildings } = decodeTile(bytes);
  counts.buildings += buildings.length;
  for (const { roofColor, roofShape, roofHeight, style, seed } of buildings) {
    if (roofColor < 0 || roofShape === ROOF.NONE) continue;
    const pitched = roofShape !== ROOF.FLAT && roofHeight > 0;
    const color = roofPaint(roofColor, { pitched, style, seed });
    const input = roofHSV(roofColor), output = roofHSV(color);
    counts.explicit++;
    if (color === roofColor) counts.unchanged++;
    if (vivid(input)) counts.vividBefore++;
    if (vivid(output)) counts.vividAfter++;
    if (vivid(roofHSV(roofPaint(roofColor, { pitched: !pitched, style, seed }))) || vivid(output)) counts.vividEitherPitch++;
    if (pitched && input.s > .22 && (input.h < 43 || input.h >= 342)) {
      counts.pitchedWarm++;
      if (output.h < 10 || output.h > 28) counts.pitchedWarmOutsideHue++;
    }
    if (pitched && roofColor === 0xf56f42) commonOrange.add(color);
    before.set(roofColor, (before.get(roofColor) ?? 0) + 1);
    after.set(color, (after.get(color) ?? 0) + 1);
  }
}
console.log(JSON.stringify({ root, ...counts, inputSwatches: before.size, outputSwatches: after.size,
  orangePitchedVariants: commonOrange.size, topInput: top(before), topOutput: top(after) }, null, 2));
if (!counts.explicit || counts.vividEitherPitch || counts.pitchedWarmOutsideHue) process.exitCode = 1;
