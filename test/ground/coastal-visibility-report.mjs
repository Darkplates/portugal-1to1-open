import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { parseArgs } from 'node:util';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { camera: { type: 'string' }, level: { type: 'string' }, time: { type: 'string' }, compare: { type: 'string' },
    cameras: { type: 'string' }, directory: { type: 'string', default: 'test/ground/r13' },
    'before-beach': { type: 'boolean' } },
});
const label = positionals[0];
if (positionals.length !== 1 || !/^[a-z0-9-]+$/.test(label) ||
    values.compare && !/^[a-z0-9-]+$/.test(values.compare)) {
  throw Error('Usage: node test/ground/coastal-visibility-report.mjs label [--camera r13-site] [--level 0] [--time 15] [--compare before] [--cameras file] [--directory path] [--before-beach]');
}
if (values['before-beach']) registerHooks({
  resolve(specifier, context, next) {
    if (specifier === './beach-profile.js' && context.parentURL?.includes('/client/ground/')) {
      const source = 'export const beachLandcover = (_, cover) => cover; export const beachTerrain = tile => tile; export const beachCoast = (_, coast) => coast;';
      return { url: 'data:text/javascript,' + encodeURIComponent(source), shortCircuit: true };
    }
    return next(specifier, context);
  },
});
const { cameras, makeCoastalReader, renderCoastalView } = await import('./coastal-visibility.mjs');
const directory = values.directory;
const input = values.cameras ? JSON.parse(readFileSync(values.cameras, 'utf8')) : cameras;
const selected = values.camera ? input.filter(camera => camera.name === values.camera) : input;
if (!selected.length) throw Error('Unknown camera ' + values.camera);
const read = makeCoastalReader();
const file = (name, suffix) => directory + '/' + name + '-' + suffix + '.png';

function isSea(rgba, offset) {
  return rgba[offset] === 33 && rgba[offset + 1] === 99 && rgba[offset + 2] === 145;
}

function compare(current, previous, width, height) {
  let changed = 0, recoveredSea = 0, lostSea = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width * 2 + x) * 4, mask = i + width * 4;
    if (current[i] !== previous[i] || current[i + 1] !== previous[i + 1] || current[i + 2] !== previous[i + 2]) changed++;
    const oldSea = isSea(previous, mask), newSea = isSea(current, mask);
    if (newSea && !oldSea) recoveredSea++;
    if (oldSea && !newSea) lostSea++;
  }
  return { changed, changedPercent: +(changed / (width * height) * 100).toFixed(3), recoveredSea, lostSea };
}

mkdirSync(directory, { recursive: true });
for (const camera of selected) {
  const pose = values.time ? { ...camera, time: Number(values.time) } : camera;
  const view = await renderCoastalView(pose, read, { level: Number(values.level ?? 0) });
  const { width, height, rgba, debug, metrics, tide } = view;
  const pair = new Uint8Array(width * height * 8);
  for (let y = 0; y < height; y++) {
    const start = y * width * 4, end = start + width * 4;
    pair.set(rgba.subarray(start, end), start * 2);
    pair.set(debug.subarray(start, end), start * 2 + width * 4);
  }
  writeFileSync(file(camera.name, label), encodePng({ width: width * 2, height, rgba: pair }));
  const previous = values.compare && decodePng(readFileSync(file(camera.name, values.compare)));
  if (previous && (previous.width !== width * 2 || previous.height !== height)) throw Error('Mismatched proof size');
  console.log(camera.name, JSON.stringify({
    tide, ...previous && compare(pair, previous.rgba, width, height), metrics,
  }));
}
