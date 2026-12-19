import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { project, unproject } from '../../shared/geo.js';
import { checkPose } from '../../tools/qa/pose-check.mjs';
import { createWorld, tileReader } from '../../tools/qa/pose/world.mjs';
import { fortMasonry } from '../../client/landmarks/sul/fort-masonry.js';
import { LANDMARKS } from '../../client/landmarks/sul/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/sul/index.js';
import { adapter, partsFor } from '../landmarks/elevations.mjs';
import { approachDistance, placement } from './approach-distance.mjs';

const world = createWorld(tileReader('data/tiles-v10'));
const cameraDir = 'tools/qa/cameras/';
const read = file => JSON.parse(readFileSync(file, 'utf8'));
const prior = readdirSync(cameraDir)
  .filter(name => /^polish-w345(?:-r(?:[1-9]|1\d|2[0-2]))?\.json$/.test(name))
  .flatMap(file => read(cameraDir + file));

function approach(site, from, to) {
  const [e, n] = project(0, site.lon, site.lat);
  const a = -site.rotationDeg * Math.PI / 180;
  const point = ([x, z]) => [e + x * Math.cos(a) + z * Math.sin(a), n + x * Math.sin(a) - z * Math.cos(a)];
  const [lon, lat] = unproject(0, ...point(from));
  const destination = point(to);
  const [targetLon, targetLat] = unproject(0, ...destination);
  const h = world.ground(0, ...destination).h + to[2];
  return { name: site.id, lon, lat, target: { lon: targetLon, lat: targetLat, h } };
}

function seeds(site) {
  if (site.id === 'muralhas-seiscentistas-de-elvas') {
    // Mapped southwest approach outside Porta da Esquina.
    return [approach(site, [-571, 60], [-563, 41, 4.3])];
  }
  if (site.id === 'capela-de-nossa-senhora-da-rocha') {
    // The dry neck of the headland, facing the surviving low fort return.
    return [approach(site, [-2, -76], [-2.4, -56.2, .5])];
  }
  if (site.id === 'castelo-de-paderne') {
    return [approach(site, [51, -12], [33, -10.7, 2.4]),
      approach(site, [-12, 45], [-10, 23, 3.1]),
      approach(site, [-45, -14], [-28, -12, 2.2])];
  }
  if (site.id === 'se-de-silves') {
    return [approach(site, [4, 43], [7, 19.8, 3.1]),
      approach(site, [37, 3], [16.4, 4.65, 2.3])];
  }
  if (site.id === 'muralhas-e-aqueduto-de-serpa') {
    return [approach(site, [-160, 57], [-134, 54, 2.8]),
      approach(site, [-155, 95], [-136, 92, 3.1])];
  }
  if (site.id === 'forte-de-santo-antonio-da-pedra-da-gale') {
    return [approach(site, [-37, -13], [-24.5, -12, .95]),
      approach(site, [5, -13], [-22.1, -6, .95]),
      approach(site, [21, -25], [17.6, -5, .76])];
  }
  if (site.id === 'torre-do-esporao') {
    return [approach(site, [22, -19], [5.1, -4.5, 6]),
      approach(site, [-25, 16], [-5.3, 4.1, 6])];
  }
  return prior.filter(c => c.target && (c.name === site.id || c.name.startsWith(site.id + '-')));
}

function eye(site, old, target, east, north, h) {
  const [te, tn] = project(0, target.lon, target.lat);
  const [lon, lat] = unproject(0, east, north);
  const [dx, dz] = [te - east, tn - north];
  return { name: site.id + '-masonry', lat, lon, h, yaw: Math.atan2(-dx, dz),
    pitch: Math.atan2(target.h - h, Math.hypot(dx, dz)), target,
    time: old.time ?? 15, wait: 60, mode: 'fly', date: old.date ?? '2026-06-21' };
}

export const reviewedForts = ['forte-da-graca', 'forte-de-santa-luzia'];

function reviewedApproach(site, references) {
  const frame = placement(site, world);
  const model = createLandmark(site.id, { THREE: adapter, settings: { quality: 'high' } }, 0);
  const parts = partsFor(model);
  disposeLandmark(model);
  for (const seed of references) {
    const [e, n] = project(0, seed.lon, seed.lat);
    const [te, tn] = project(0, seed.target.lon, seed.target.lat);
    const azimuth = Math.atan2(e - te, n - tn);
    for (const distance of [38, 42, 34, 46, 30, 50, 54, 58, 62]) {
      for (const shift of [0, -.2, .2, -.4, .4, -.6, .6, -.9, .9, -1.2, 1.2]) {
        const east = te + Math.sin(azimuth + shift) * distance;
        const north = tn + Math.cos(azimuth + shift) * distance;
        const clearance = approachDistance(parts, ...frame.local(east, north));
        if (clearance < 15 || clearance > 30) continue;
        const ground = world.ground(0, east, north);
        const target = { ...seed.target, h: world.ground(0, te, tn).h + 3.8 };
        const camera = eye(site, seed, target, east, north, ground.h + 1.65);
        if (!ground.water && Math.abs(camera.pitch) < .55 && !checkPose(world, camera).before.bad) return camera;
      }
    }
  }
  throw Error('No clear 15–30 m approach at ' + site.id);
}

function choose(site) {
  const references = seeds(site);
  if (reviewedForts.includes(site.id)) return reviewedApproach(site, references);
  for (const lift of [1.65, 2.8, 4.5, 6, 9]) for (const old of references) {
    const { target } = old;
    const [e, n] = project(0, old.lon, old.lat);
    const [te, tn] = project(0, target.lon, target.lat);
    const initialAzimuth = Math.atan2(e - te, n - tn);
    const initialDistance = Math.hypot(e - te, n - tn);
    for (const scale of [1, .84, 1.16, 1.4, .72]) {
      for (const shift of [0, -.18, .18, -.35, .35, -.65, .65]) {
        const angle = initialAzimuth + shift;
        const distance = Math.max(12, initialDistance * scale);
        const east = te + Math.sin(angle) * distance, north = tn + Math.cos(angle) * distance;
        const ground = world.ground(0, east, north);
        if (ground.water && site.id !== 'forte-de-santo-alberto-do-pessegueiro') continue;
        const camera = eye(site, old, target, east, north, ground.h + lift);
        if (Math.abs(camera.pitch) > .64) continue;
        if (!checkPose(world, camera).before.bad) return camera;
      }
    }
  }
  for (const old of references) {
    if (!Number.isFinite(old.h)) continue;
    const [e, n] = project(0, old.lon, old.lat);
    const camera = eye(site, old, old.target, e, n, old.h);
    if (!checkPose(world, camera).before.bad) return camera;
  }
  throw Error('Obstructed approach at ' + site.id);
}

if (import.meta.main) {
  const ids = process.argv.includes('--reviewed') ? reviewedForts : Object.keys(fortMasonry);
  const poses = [];
  for (const id of ids) {
    const site = LANDMARKS.find(row => row.id === id);
    try {
      poses.push(choose(site));
    } catch (error) {
      console.error(error.message);
    }
  }
  writeFileSync(process.argv[2], JSON.stringify(poses, null, 2) + '\n', { flag: 'wx' });
  if (poses.length !== ids.length) process.exitCode = 1;
}
