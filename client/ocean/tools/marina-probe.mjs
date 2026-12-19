import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localTimeToUtc, timeZoneFor } from '../../engine/solar.js';
import { zoneForLonLat } from '../../../shared/geo.js';
import { harbourSites } from './small-water-probe.mjs';

export const MARINA_BASELINE = 'eef27dc';
const controls = new Set(['belem-night', 'ribeira-quay', 'nazare', 'faro']);
const width = 1280, height = 720;

export function marinaSites() {
  const tour = JSON.parse(readFileSync(new URL('../../../tools/qa/cameras/tour-national.json', import.meta.url), 'utf8'));
  const survey = harbourSites();
  const basins = [
    { ...survey['horta-marina-13h'], pitch: -0.10, name: 'horta-marina' },
    survey['angra-harbour'], survey['funchal-harbour'], survey['ponta-delgada-harbour'], survey['cascais-harbour'],
    { name: 'lagos-marina', lat: 37.1062, lon: -8.6801, height: 115, yaw: -0.66, pitch: -0.24 },
    { name: 'vilamoura-marina', lat: 37.0748, lon: -8.1309, height: 105, yaw: -1.57, pitch: -0.18 },
    { name: 'alcantara-dock', lat: 38.704, lon: -9.179, height: 125, yaw: -2.05, pitch: -0.19 },
  ];
  const shots = [
    ...tour.filter(shot => controls.has(shot.name) || shot.name === 'horta'),
    survey['horta-marina-13h'],
    ...basins.flatMap(shot => [
      ...(shot.name === 'horta-marina' ? [] : [{ ...shot, time: 13, name: shot.name + '-noon' }]),
      { ...shot, time: 23, name: shot.name + '-night' },
    ]),
  ];
  return Object.fromEntries(shots.map(shot => {
    const zone = zoneForLonLat(shot.lon, shot.lat);
    return [shot.name, {
      ...shot, zone, height: shot.height ?? shot.h,
      date: localTimeToUtc('2026-06-21', shot.time, timeZoneFor(zone)),
      weather: 'clear_nortada', shoreLightProbe: true, preciseCoast: true, stormProbe: true, marinaProbe: true,
    }];
  }));
}

export const marinaProbeFragment = shader => 'uniform int oProbeTerm;\n' +
  shader.replace('gl_FragColor = vec4(color, 1.0);', `
    if (oProbeTerm == 17) {
      gl_FragColor = vec4(${shader.includes('marinaGlitter') ? 'min(vec3(1.0), marinaGlitter * 4.0)' : 'vec3(0.0)'}, 1.0);
    } else {
      gl_FragColor = vec4(max(0.0, coastProfile(rasterOccupancy)), surfLace, min(1.0, dist / 2040.0), 1.0);
    }`);

export function streaks(frame) {
  const seen = new Uint8Array(width * height), shapes = [];
  for (let i = 0; i < seen.length; i++) {
    if (seen[i] || frame[i * 4] < 16) continue;
    const queue = [i];
    seen[i] = 1;
    let minX = width, maxX = 0, minY = height, maxY = 0;
    for (let head = 0; head < queue.length; head++) {
      const current = queue[head], x = current % width, y = Math.floor(current / width);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      for (let j = Math.max(0, y - 1); j <= Math.min(height - 1, y + 1); j++) {
        for (let k = Math.max(0, x - 1); k <= Math.min(width - 1, x + 1); k++) {
          const next = j * width + k;
          if (seen[next] || frame[next * 4] < 16) continue;
          seen[next] = 1;
          queue.push(next);
        }
      }
    }
    if (queue.length >= 5) shapes.push({ pixels: queue.length, w: maxX - minX + 1, h: maxY - minY + 1 });
  }
  return shapes.sort((a, b) => b.pixels - a.pixels);
}

const luma = (image, i) => image[i] * 0.2126 + image[i + 1] * 0.7152 + image[i + 2] * 0.0722;

export function reportMarinas(directory, sites) {
  const failures = [];
  const check = (condition, message) => { if (!condition) failures.push(message); };
  for (const id of Object.keys(sites)) {
    const read = (variant, term) => readFileSync(join(directory, `${id}-${variant}.bin.${term}.rgba`));
    const before = read('before', 0), after = read('after', 0);
    const oldMask = read('before', 16), mask = read('after', 16);
    const lamp = read('after', 17);
    const pairs = Array.from({ length: 255 }, () => ({ basin: 0, open: 0, before: 0, after: 0, exposed: 0 }));
    let basin = 0, foam = 0, changedInside = 0, changedOutside = 0, covered = 0, newWater = 0;
    let classified = 0, meanBefore = 0, meanAfter = 0;
    for (let i = 0; i < mask.length; i += 4) {
      const inside = mask[i] > 127 && mask[i + 3] !== 0;
      const changed = before.readUInt32LE(i) !== after.readUInt32LE(i);
      if (!inside && changed) changedOutside++;
      if (inside && changed) changedInside++;
      if (inside) covered++;
      if (inside && !before[i + 3]) newWater++;
      if (!mask[i + 3] || !before[i + 3]) continue;
      const x = (i / 4) % width, y = height - 1 - Math.floor(i / 4 / width);
      // Avoid mixing the foreground and far horizon into the Horta statistic.
      if (id === 'horta' && (x < 300 || x >= 1000 || y < 430 || y >= 700)) continue;
      const group = pairs[mask[i + 2]];
      if (inside) {
        basin++;
        classified += Number(oldMask[i] <= 127);
        foam += Number(mask[i + 1] > 31);
        meanBefore += luma(before, i);
        meanAfter += luma(after, i);
        if (group) {
          group.basin++;
          group.before += luma(before, i);
          group.after += luma(after, i);
        }
      } else if (group) {
        group.open++;
        group.exposed += luma(after, i);
      }
    }
    let nPair = 0, old = 0, water = 0, open = 0;
    for (const bin of pairs) {
      if (bin.basin === 0 || bin.open === 0) continue;
      const n = Math.min(bin.basin, bin.open);
      nPair += n;
      old += n * bin.before / bin.basin;
      water += n * bin.after / bin.basin;
      open += n * bin.exposed / bin.open;
    }
    const shapes = streaks(lamp);
    const summary = { basin, covered, newWater, classified, foam, changedInside, changedOutside, nPair,
      basinLuma: basin ? [meanBefore / basin, meanAfter / basin] : null,
      matchedLuma: nPair ? [old / nPair, water / nPair, open / nPair] : null,
      streaks: shapes.length, strongest: shapes.slice(0, 5) };
    console.log(id, JSON.stringify(summary));
    check(changedOutside === 0, id + ' changed water outside the shelter mask');
    if (id === 'horta') {
      check(nPair > 1000 && water >= open && water > old, 'Horta must meet exposed-water luma at matched range');
      check(shapes.some(({ w, h }) => h >= 2 * w && h >= 4), 'Horta needs vertical lamp streaks');
    }
    if (id === 'horta-marina-13h') check(basin > 1000 && foam === 0, 'Horta noon should have no basin surf');
    if (controls.has(id)) check(before.equals(after), id + ' must be byte-identical');
    else check(covered > 1000, id + ' must cover a classified marina');
  }
  assert.deepEqual(failures, [], 'Marina acceptance checks');
}
