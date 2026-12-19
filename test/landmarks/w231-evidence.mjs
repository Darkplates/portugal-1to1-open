import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { buildAreas, buildRoads, buildTerrain, buildWater, prepareWaterfront } from '../../client/ground/build.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { volume } from '../../client/landmarks/gothic.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { LANDMARKS } from '../../client/landmarks/registry.js';
import * as centro from '../../client/landmarks/centro/index.js';
import { BF } from '../../shared/enums.js';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { splitPolygonRings } from '../../pipeline/bake/geometry.js';
import { indexLandmarkRegistries } from '../../pipeline/bake/inputs.js';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { measurePairedRound, percentile } from '../shared/paired-timing.mjs';
import { adapter, draw, meshStats, partsFor } from './elevations.mjs';
import { belem, fatima, aqueduct, frame, readSurvey, terrainReader } from './w231-survey.mjs';

const BASELINE = '2f7c368';
const TARGETS = {
  [belem]: ['lisbon', 'belem', ['lioz', 'marble', 'dark']],
  [fatima]: ['country', 'fatima', ['lioz', 'marble', 'tile', 'gold']],
  [aqueduct]: ['bridges', 'aqueduct', ['sandstone', 'granite', 'lioz']],
};
const controls = new Map(LANDMARKS.map(record => [record.id, record]));
const output = new URL('./evidence/w231/', import.meta.url);
const opts = { detail: 1, level: 0, quality: 'high', time: 15 };
const regionalIds = ['capelinha-das-aparicoes', 'basilica-da-santissima-trindade'];
const replacementIndex = indexLandmarkRegistries([LANDMARKS, centro.LANDMARKS]);

export async function legacyModel(id, THREE = adapter) {
  const [file, name, palette] = TARGETS[id];
  const source = execFileSync('git', ['show', `${BASELINE}:client/landmarks/${file}.js`], { encoding: 'utf8' });
  const base = new URL('../../client/landmarks/', import.meta.url);
  const code = source.replace(/from '(\.\/.+?)'/g, (_, path) => `from '${new URL(path, base).href}'`);
  const { [name]: model } = await import('data:text/javascript,' + encodeURIComponent(code));
  return () => {
    const g = new ModelBuilder(THREE, makeMaterials(THREE, palette), id);
    model(g);
    return g.finish();
  };
}

function recodedBuildings(tile) {
  return tile.buildings.map(building => {
    if (building.flags & BF.LANDMARK) return building;
    const landmark = replacementIndex.explicit.get(`${tile.zone}/${building.id}`);
    if (!TARGETS[landmark]) return building;
    return { ...building, flags: building.flags | BF.LANDMARK, landmark };
  });
}

async function loadTile(key) {
  const path = `data/tiles-v10/0/0/${key}.bin.gz`;
  return existsSync(path) ? gunzipSync(await readFile(path)) : null;
}

async function buildingFallbacks(id, THREE) {
  const { local, global } = frame(id);
  const record = controls.get(id);
  const ground = record.heightRef === 'sea' ? 0 : await terrainReader()(...global(0, 0));
  const around = [global(0, 0), global(0, 150), global(-100, 145), global(100, 145), global(-100, 0), global(100, 0)];
  const keys = new Set(around.map(point => tileOf(0, ...point).join('/')));
  const builder = new ModelBuilder(THREE, makeMaterials(THREE, ['marble']), 'v10 generic buildings');
  for (const key of keys) {
    const bytes = await loadTile(key);
    if (!bytes) continue;
    const tile = decodeTile(bytes);
    for (const part of tile.buildings) {
      if (!record.osmIds.includes(part.id) || part.flags & BF.LANDMARK) continue;
      const localRing = array => Array.from({ length: array.length / 2 }, (_, i) =>
        local(array[i * 2] + tile.originX, array[i * 2 + 1] + tile.originY));
      volume(builder, String(part.id), 'marble', [localRing(part.ring), ...part.holes.map(localRing)],
        part.baseZ - ground, part.groundZ + part.height - ground);
    }
  }
  return builder.finish();
}

export async function regionalModels(THREE = adapter) {
  const record = controls.get(fatima);
  const { local, global } = frame(fatima);
  const getHeight = terrainReader(), h = await getHeight(...global(0, 0));
  const group = new THREE.Group();
  for (const id of regionalIds) {
    const entry = centro.LANDMARKS.find(record => record.id === id);
    const en = project(0, entry.lon, entry.lat);
    const [x, z] = local(...en);
    const height = await getHeight(...en);
    const model = centro.createLandmark(id, { THREE, settings: { quality: 'high' }, groundZ: height });
    model.position.set(x, height - h, z);
    model.rotation.y = (record.rotationDeg - entry.rotationDeg) * Math.PI / 180;
    group.add(model);
  }
  return group;
}

const views = {
  plan: ([x, y, z]) => [x, -z, y],
  south: ([x, y, z]) => [x, y, z],
  north: ([x, y, z]) => [-x, y, -z],
  side: ([x, y, z]) => [z, y, -x],
};

function outwardPlan(feature) {
  return splitPolygonRings(feature.rings).flat().map(ring => ring.map(([x, z]) => [x, -z]));
}

export async function evidence(phase) {
  const survey = await readSurvey();
  await mkdir(output, { recursive: true });
  const results = {};
  for (const id of Object.keys(TARGETS)) {
    const original = phase === 'before';
    const root = original ? (await legacyModel(id))() : createLandmark(id, { THREE: adapter });
    const { global } = frame(id);
    const ground = terrainReader();
    const datum = original && id !== fatima ? await ground(...global(0, 0)) : 0;
    const structure = partsFor(root);
    const parts = structure.map(part => datum === 0 ? part : {
      ...part, points: part.points.map(([x, y, z]) => [x, y + datum, z]),
      triangles: part.triangles?.map(triangle => triangle.map(([x, y, z]) => [x, y + datum, z])),
    });
    if (id !== aqueduct && original) {
      const fallback = await buildingFallbacks(id, adapter);
      parts.push(...partsFor(fallback));
      disposeLandmark(fallback);
    }
    if (id === fatima) {
      const regional = await regionalModels();
      parts.push(...partsFor(regional));
      for (const child of regional.children) disposeLandmark(child);
    }
    const activeCa = original ? [root] : root.levels.map(level => level.object);
    results[id] = activeCa.map(meshStats);
    if (!original && id === fatima) results[id].forEach(tier => {
      const { triangles, draws } = meshStats(root.children.at(-1));
      tier.triangles += triangles;
      tier.draws += draws;
    });
    const surveyRings = id === belem ? Object.values(survey.belemPlan).flatMap(outwardPlan)
      : id === fatima ? Object.values(survey.fatimaPlan).flatMap(outwardPlan) : [];
    for (const name of id === belem ? ['plan', 'south', 'north'] : id === fatima ? ['plan', 'south', 'side'] : ['plan', 'south']) {
      const view = views[name];
      const frame = {
        [belem]: { plan: [-24, -25, 24, 27], elevation: [-24, -2, 24, 33] },
        [fatima]: { plan: [-110, -585, 110, 48], elevation: [-102, -15, 102, 69], side: [-54, -15, 578, 69] },
        [aqueduct]: { plan: [-487, -74, 487, 74], elevation: [-487, 24, 487, 118] },
      }[id];
      const [minX, minY, maxX, maxY] = frame[name] ?? frame.elevation;
      const lines = id === aqueduct ? [name === 'plan' ? survey.crossing.line.map(([x, z]) => [x, -z])
        : survey.crossing.profile.map(({ local, height }) => [local[0], height])] : [];
      const visible = id === fatima && name === 'south'
        ? parts.filter(part => part.points.every(([, , z]) => z < 147)) : parts;
      const image = draw(visible, name === 'plan' ? surveyRings : [], view, { minX, minY, maxX, maxY },
        { lines, shaded: true });
      await writeFile(new URL(`${id}-${name}-${phase}.png`, output), image);
    }
    disposeLandmark(root);
  }
  await writeFile(new URL(`${phase}.json`, output), JSON.stringify(results, null, 2) + '\n');
}

export async function timeBuilds() {
  const results = {};
  for (const id of Object.keys(TARGETS)) {
    const { global } = frame(id);
    const en = global(0, 0);
    const bytes = await loadTile(tileOf(0, ...en).join('/'));
    const old = await legacyModel(id);
    const newRoot = () => createLandmark(id, { THREE: adapter, groundZ: id === fatima ? 356.64 : 0 });
    const tileVariants = [false, true].map(candidate => ({
      async freshTile() {
        const tile = decodeTile(bytes);
        await Promise.all([prepareCoast(tile), prepareWaterfront(tile)]);
        if (candidate) tile.buildings = recodedBuildings(tile);
        return tile;
      },
      run(tile) {
        const buildOpts = { ...opts };
        const { meshes } = buildTerrain(tile, buildOpts);
        mergeTileMeshes([...meshes, ...buildRoads(tile, buildOpts), ...buildAreas(tile, buildOpts),
          ...buildWater(tile, buildOpts), ...buildBuildings(tile, buildOpts)]);
      },
    }));
    const modelVariants = [old, newRoot].map(create => ({
      freshTile() {},
      run() { disposeLandmark(create()); },
    }));
    results[id] = { key: tileOf(0, ...en).join('/'), worker: await paired(tileVariants, 6, 18),
      landmark: await paired(modelVariants, 128, 12) };
  }
  await mkdir(output, { recursive: true });
  await writeFile(new URL('timing.json', output), JSON.stringify(results, null, 2) + '\n');
  console.log(results);
}

async function paired(variants, batchSize, pairCount) {
  for (const variant of variants) for (let i = 0; i < 10; i++) variant.run(await variant.freshTile());
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize, pairCount });
  const [before, after] = samples.map(({ cpu, wall }) => ({
    cpuP50: percentile(cpu, .5), cpuP95: percentile(cpu, .95),
    wallP50: percentile(wall, .5), wallP95: percentile(wall, .95), builds: wall.length,
  }));
  return { before, after, cpuP50Ratio: after.cpuP50 / before.cpuP50 };
}

export async function cameras() {
  const ground = terrainReader();
  const shots = [];
  for (const [site, name, [x, z], [tx, tz], above, targetY] of [
    [belem, 'belem-waterfront-eye', [40, -52], [0, -4], 1.65, 12],
    [belem, 'belem-tower-aerial', [79, 83], [0, -1], 60, 12],
    [fatima, 'fatima-esplanade-eye', [2, 153], [0, 28], 1.65, 27],
    [fatima, 'fatima-sanctuary-aerial', [76, 222], [0, 46], 64, 15],
    [fatima, 'fatima-recinto-and-trinity', [-430, 225], [0, 210], 71, -9],
    [aqueduct, 'alcantara-valley-floor', [80, -35], [81, 16], 1.65, 69],
    [aqueduct, 'alcantara-arcade-aerial', [57, -291], [0, 15], 68, 75],
  ]) {
    const { global } = frame(site);
    const here = global(x, z), target = global(tx, tz);
    const [lon, lat] = unproject(0, ...here);
    const e = target[0] - here[0], n = target[1] - here[1];
    const h = await ground(...here) + above;
    const datum = site === fatima ? await ground(...global(0, 0)) : 0;
    shots.push({ name, lat: Number(lat.toFixed(7)), lon: Number(lon.toFixed(7)), h: Number(h.toFixed(2)),
      yaw: Number(Math.atan2(-e, n).toFixed(4)), pitch: Number(Math.atan2(datum + targetY - h, Math.hypot(e, n)).toFixed(4)),
      time: 15.5, wait: 35, mode: 'fly', date: '2026-06-21', weather: 'clear_nortada' });
  }
  return shots;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const phase = process.argv[2];
  if (phase === 'timing') await timeBuilds();
  else if (phase === 'cameras') {
    const json = JSON.stringify(await cameras(), null, 2) + '\n';
    await mkdir(output, { recursive: true });
    await writeFile(new URL('cameras.json', output), json);
    console.log(json);
  }
  else if (phase === 'before' || phase === 'after') await evidence(phase);
  else throw new Error('Usage: w231-evidence.mjs before|after|timing|cameras');
}
