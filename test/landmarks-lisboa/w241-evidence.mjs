import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { decodeTile } from '../../shared/tilecodec.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';
import { surveyFrame, surveySites, collectW241Features } from '../../client/landmarks/lisboa/w241-survey.mjs';
import { tileGround } from '../../client/landmarks/lisboa/w233-survey.mjs';
import { adapter as THREE, draw, partsFor, meshStats } from '../landmarks/elevations.mjs';
import { validateCameras } from '../../tools/qa/cameras.mjs';

const repo = new URL('../../', import.meta.url);
const out = new URL('./evidence/w241/', import.meta.url);
const baseline = 'bc1b95b';
const tiles = new Map();

export function tileAt(point, directory = 'tiles-v10') {
  const [x, y] = tileOf(0, ...point);
  const path = `data/${directory}/0/0/${x}/${y}.bin.gz`;
  if (!tiles.has(path)) tiles.set(path, readFile(new URL(path, repo)).then(bytes => decodeTile(gunzipSync(bytes))));
  return tiles.get(path);
}

export async function baselineFactory() {
  const root = new URL('client/landmarks/lisboa/', repo);
  const tag = '?w241-baseline';
  const originals = new Map(['index.js', 'registry.js', 'palaces.js'].map(file => [
    new URL(file, root).href,
    execFileSync('git', ['show', `${baseline}:client/landmarks/lisboa/${file}`],
      { cwd: fileURLToPath(repo), encoding: 'utf8' }),
  ]));
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      return context.parentURL?.endsWith(tag) && originals.has(result.url)
        ? { ...result, url: result.url + tag, shortCircuit: true } : result;
    },
    load(url, context, next) {
      const source = url.endsWith(tag) && originals.get(url.slice(0, -tag.length));
      return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
    },
  });
  try { return (await import(new URL('index.js' + tag, root))).createLandmark; }
  finally { hook.deregister(); }
}

const plan = ([x, y, z]) => [x, -z, y];
const south = ([x, y, z]) => [x, y, z];
const north = ([x, y, z]) => [-x, y, -z];
const elevation = (bearing, altitude = 0) => ([x, y, z]) => {
  const forward = Math.sin(bearing) * x + Math.cos(bearing) * z;
  return [Math.cos(bearing) * x - Math.sin(bearing) * z,
    Math.cos(altitude) * y - Math.sin(altitude) * forward,
    Math.cos(altitude) * forward + Math.sin(altitude) * y];
};
const renderSites = [
  [['plan', plan], ['square', elevation(.54)], ['pena', elevation(-.717, .21)]],
  [['plan', plan], ['arrival', south], ['lawn', north]],
  [['plan', plan], ['entrance', south]],
  [['plan', plan], ['plaza', south], ['oblique', ([x, y, z]) => [x * .866 + z * .5, y, z * .866 - x * .5]]],
  [['plan', plan], ['coast', south]],
];

function boxFor(points, view) {
  const mapped = points.map(view);
  return {
    minX: Math.floor(Math.min(...mapped.map(p => p[0])) - 3),
    minY: Math.floor(Math.min(...mapped.map(p => p[1])) - 3),
    maxX: Math.ceil(Math.max(...mapped.map(p => p[0])) + 3),
    maxY: Math.ceil(Math.max(...mapped.map(p => p[1])) + 3),
  };
}

async function render(phase) {
  const old = await baselineFactory(), sources = await collectW241Features(), ground = tileGround();
  const report = {};
  for (const [i, { id, refs }] of surveySites.entries()) {
    const frame = surveyFrame(id);
    const context = { THREE, settings: { quality: 'high' }, groundZ: await ground(frame.anchor) };
    const before = old(id, context);
    const after = phase === 'before' ? null : createLandmark(id, context);
    try {
      const beforeParts = partsFor(before), afterParts = after ? partsFor(after) : [];
      const footprint = refs.filter(ref => ref.startsWith('b/')).flatMap(ref => sources.get(ref).rings
        .map(ring => ring.map(frame.local).map(([x, z]) => [x, 0, z])));
      const lines = refs.filter(ref => ref.startsWith('l/') || /a\/(175811898|490740039|1342511936|1342511938)/.test(ref))
        .map(ref => {
          const feature = sources.get(ref);
          const points = feature.pts ?? feature.rings[0];
          return points.map(frame.local).map(([x, z]) => [x, 0, z]);
        });
      const points = [...beforeParts, ...afterParts].flatMap(part => part.points).concat(footprint.flat());
      for (const [name, view] of renderSites[i]) {
        const box = name === 'plan' && i === 4 ? { minX: -45, minY: -380, maxX: 385, maxY: 40 } :
          boxFor(name === 'plan' ? points.concat(lines.flat()) : points, view);
        const guides = footprint.map(ring => ring.map(view));
        const options = { shaded: true, lines: name === 'plan' ? lines.map(line => line.map(view)) : [] };
        await writeFile(new URL(`${id}-${name}-before.png`, out), draw(beforeParts, guides, view, box, options));
        if (after) {
          const visible = name === 'pena' ? partsFor(after.levels.at(-1).object, false) : afterParts;
          await writeFile(new URL(`${id}-${name}-after.png`, out), draw(visible, guides, view, box, options));
        }
      }
      report[id] = { before: meshStats(before),
        ...(after && { after: after.levels?.map(({ object }) => meshStats(object)) ?? [meshStats(after)] }) };
    } finally {
      disposeLandmark(before);
      if (after) disposeLandmark(after);
    }
  }
  await writeFile(new URL(phase === 'before' ? 'baseline.json' : 'geometry.json', out), JSON.stringify(report, null, 2) + '\n');
}

const shots = [
  [0, 'sintra-palace-square-eye', [34, 50], [10, 10, 15], 1.7],
  [0, 'sintra-palace-town-aerial', [73, 113], [6, 8, 12], 60],
  [0, 'sintra-palace-from-pena', [38.78838, -9.39377], [19, 1, 18], 75, true],
  [1, 'monserrate-lawn-eye', [-20, -48], [-1, -3, 10], 1.7],
  [1, 'monserrate-lawn-aerial', [-67, -100], [3, -29, 4], 60],
  [2, 'capuchos-forecourt-eye', [12.4, 17.4], [4, 4, 2], 1.7],
  [2, 'capuchos-forest-aerial', [27, 44], [1, -4, 2], 55],
  [3, 'mafra-plaza-eye', [35, 155], [2, 67, 25], 1.7],
  [3, 'mafra-plaza-aerial', [82, 241], [0, 67, 17], 65],
  [4, 'ericeira-pescadores-eye', [233, 142], [133, 186, -18], 1.7],
  [4, 'ericeira-pescadores-aerial', [200, 307], [133, 181, -10], 65],
];

export async function buildCameras() {
  const ground = tileGround();
  const poses = [];
  for (const [index, name, from, [x, z, y], above, geographic] of shots) {
    const frame = surveyFrame(surveySites[index].id);
    const observer = geographic ? project(0, from[1], from[0]) : frame.zone(from);
    const [lon, lat] = unproject(0, ...observer);
    const [e, n] = observer, [targetE, targetN] = frame.zone([x, z]);
    const surface = await ground(observer);
    const h = surface + above;
    const targetH = await ground(frame.anchor) + y;
    const yaw = Math.atan2(e - targetE, targetN - n);
    const pitch = Math.atan2(targetH - h, Math.hypot(targetE - e, targetN - n));
    const round = (value, digits = 3) => +value.toFixed(digits);
    poses.push({ name, lat: round(lat, 8), lon: round(lon, 8), h: round(h),
      yaw: round(yaw, 5), pitch: round(pitch, 5), time: 15, wait: 50, date: '2026-06-21',
      weather: 'clear_nortada', mode: 'fly' });
  }
  validateCameras(poses);
  return poses;
}

if (!process.env.NODE_TEST_CONTEXT && process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mkdir(out, { recursive: true });
  const phase = process.argv[2] ?? 'compare';
  if (phase !== 'cameras') await render(phase);
  if (phase !== 'before') {
    const shots = await buildCameras();
    await writeFile(new URL('cameras.json', out), '[\n  ' + shots.map(pose => JSON.stringify(pose)).join(',\n  ') + '\n]\n');
  }
}
