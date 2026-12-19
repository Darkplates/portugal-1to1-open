import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { createLandmark as south, LANDMARKS as southern } from '../../client/landmarks/sul/index.js';
import { SURVEY } from '../../client/landmarks/sul/survey-data.js';
import { createLandmark as islands, LANDMARKS as islandRecords } from '../../client/landmarks/ilhas/index.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { grounding } from '../../client/landmarks/ilhas/w221-survey.js';
import { zoneFrame } from '../../client/landmarks/ilhas/w221-survey.mjs';
import { disposeLandmark } from '../../client/landmarks/models.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { heightOn } from '../landmarks-ilhas/evidence.mjs';
import { measurePairedRound, percentile } from '../shared/paired-timing.mjs';
import { adapter as THREE, draw, partsFor, meshStats, measurePlan } from './elevations.mjs';

const monte = 'igreja-do-monte';
const evora = 'se-de-evora';
const out = new URL('./evidence/w228/', import.meta.url);
const ctx = { THREE, settings: { quality: 'high' } };
const rootUrl = new URL('../../', import.meta.url);
const baseline = '9bd21f8';

async function baselineFactories() {
  const paths = ['sul/index.js', 'sul/civic.js', 'sul/materials.js', 'ilhas/index.js', 'ilhas/churches.js']
    .map(path => 'client/landmarks/' + path);
  const sources = new Map(paths.map(path => [new URL(path, rootUrl).href,
    execFileSync('git', ['show', `${baseline}:${path}`], { cwd: fileURLToPath(rootUrl), encoding: 'utf8' })]));
  const marker = '?w228-baseline';
  const hook = registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      if (context.parentURL?.endsWith(marker) && sources.has(result.url)) {
        return { ...result, url: result.url + marker, shortCircuit: true };
      }
      return result;
    },
    load(url, context, next) {
      const source = url.endsWith(marker) && sources.get(url.slice(0, -marker.length));
      return source ? { format: 'module', source, shortCircuit: true } : next(url, context);
    },
  });
  try {
    return await Promise.all(['sul', 'ilhas'].map(async name => {
      const { createLandmark } = await import(`../../client/landmarks/${name}/index.js${marker}`);
      return createLandmark;
    }));
  } finally { hook.deregister(); }
}

function localBuffers(meshes, tile, record) {
  const [e, n] = zoneFrame(record)([0, 0]);
  const yaw = record.rotationDeg * Math.PI / 180;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return meshes.filter(mesh => mesh.indices?.length).map(mesh => {
    const points = [];
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i] + tile.originX - e, z = mesh.positions[i + 2] + n - tile.originY;
      points.push([x * c + z * s, mesh.positions[i + 1], -x * s + z * c]);
    }
    const triangles = [];
    for (let i = 0; i < mesh.indices.length; i += 3) {
      triangles.push([points[mesh.indices[i]], points[mesh.indices[i + 1]], points[mesh.indices[i + 2]]]);
    }
    return { name: mesh.key, triangles, points };
  });
}

export async function monteGround() {
  const record = islandRecords.find(row => row.id === monte);
  const [tileX, tileY] = tileOf(0, ...zoneFrame(record)([-5, 43]));
  const file = new URL(`../../data/tiles-v10/${record.zone}/0/${tileX}/${tileY}.bin.gz`, import.meta.url);
  const tile = decodeTile(gunzipSync(await readFile(file)));
  const opts = { detail: 1, level: 0, quality: 'high' };
  const road = tile.roads.find(({ id }) => id === 117220999);
  const terrain = localBuffers(buildTerrain(tile, opts).meshes, tile, record);
  const roads = localBuffers(buildRoads(tile, opts), tile, record);
  const steps = localBuffers(buildRoads({ ...tile, roads: [road] }, opts), tile, record);
  const areas = localBuffers(buildAreas(tile, opts), tile, record);
  return { road, terrain, roads, steps, areas };
}

export function stairSamples(parts, ground) {
  const walk = parts.filter(({ name }) => name === 'stair: walk');
  const data = grounding[monte];
  const sample = (buffers, x, z, relative = false) => {
    const y = heightOn(buffers, x, z);
    return Number.isFinite(y) ? +(y + (relative ? data.anchorM : 0)).toFixed(3) : null;
  };
  return data.stair.slice(1).flatMap((point, i) => {
    const a = data.stair[i];
    return [.12, .37, .61, .86].flatMap(t => {
      const trace = a[0] + (point[0] - a[0]) * t, z = a[1] + (point[1] - a[1]) * t;
      return [-.45, .6, 2, 4, 6, 6.85].map(offset => {
        const x = trace + offset;
        return { segment: i, offset, x: +x.toFixed(3), z: +z.toFixed(3),
          walk: sample(walk, x, z, true), terrain: sample(ground.terrain, x, z),
          road: sample(ground.roads, x, z), mappedSteps: sample(ground.steps, x, z),
          area: sample(ground.areas, x, z) };
      });
    });
  });
}

async function render(phase) {
  await mkdir(out, { recursive: true });
  const [makeSouth, makeIslands] = phase === 'before' ? await baselineFactories() : [south, islands];
  const monteLayout = layouts[monte].parts;
  const stair = grounding[monte].stair;
  const reports = {};
  for (const [id, root, rings, views] of [
    [evora, makeSouth(evora, ctx), SURVEY[evora].parts.main.rings, {
      plan: { project: ([x, y, z]) => [x, -z, y], bounds: [-37, -42, 42, 52] },
      west: { project: ([x, y, z]) => [x, y, z], bounds: [-38, -9, 41, 47] },
      south: { project: ([x, y, z]) => [z, y, x], bounds: [-52, -9, 42, 47] },
    }],
    [monte, makeIslands(monte, ctx), monteLayout[0].rings, {
      plan: { project: ([x, y, z]) => [x, -z, y], bounds: [-17, -66, 14, 24] },
      south: { project: ([x, y, z]) => [x, y, z], bounds: [-17, -21, 14, 25] },
      east: { project: ([x, y, z]) => [z, y, x], bounds: [-24, -21, 66, 25] },
    }],
  ]) {
    try {
      const parts = partsFor(root);
      reports[id] = { levels: (root.levels?.map(({ object }) => object) ?? [root]).map(meshStats) };
      if (id === evora) reports[id].plan = measurePlan(parts, rings.map(ring => ring.map(([x, z]) => [x, -z])));
      if (id === monte) {
        const ground = await monteGround();
        reports[id].mappedStepsWidth = ground.road.width;
        reports[id].samples = stairSamples(parts, ground);
      }
      for (const [name, { project, bounds: [minX, minY, maxX, maxY] }] of Object.entries(views)) {
        const plan = name === 'plan';
        const lines = id === monte ? [stair.map(([x, z, y]) => project([x, y, z]))] : [];
        if (id === monte && plan) for (const edge of [0, 1]) {
          lines.push(stair.map(([, z, y], i) => project([grounding[monte].stairEdges[i][edge], y, z])));
        }
        const image = draw(parts, plan ? rings.map(ring => ring.map(([x, z]) => [x, -z])) : [],
          project, { minX, minY, maxX, maxY }, { lines, shaded: true });
        await writeFile(new URL(`${id}-${name}-${phase}.png`, out), image);
      }
    } finally { disposeLandmark(root); }
  }
  await writeFile(new URL(`metrics-${phase}.json`, out), JSON.stringify(reports, null, 2) + '\n');
  console.log(fileURLToPath(out));
}

async function timing() {
  const [beforeSouth, beforeIslands] = await baselineFactories();
  const settings = { batchSize: 32, pairCount: 12 };
  const results = {};
  for (const [name, id, before, after, tier] of [
    ['evora-all-tiers', evora, beforeSouth, south, undefined],
    ['evora-near', evora, beforeSouth, south, 0],
    ['monte-all-tiers', monte, beforeIslands, islands, undefined],
  ]) {
    const variants = [before, after].map((create, i) => ({
      freshTile: () => undefined,
      run: () => disposeLandmark(create(id, ctx, i ? tier : undefined)),
    }));
    const buffers = () => variants.map(() => ({ wall: [], cpu: [] }));
    const samples = buffers();
    await measurePairedRound(variants, buffers(), { ...settings, pairCount: 3 });
    await measurePairedRound(variants, samples, settings);
    const [old, current] = samples.map(({ wall, cpu }) => ({ wall: percentile(wall, .50), cpu: percentile(cpu, .50) }));
    results[name] = { baseline: old, candidate: current,
      ratio: { wall: current.wall / old.wall, cpu: old.cpu > 0 ? current.cpu / old.cpu : null } };
  }
  const json = JSON.stringify({ baseline, ...settings, results }, null, 2) + '\n';
  await writeFile(new URL('timing.json', out), json);
  console.log(json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const phase = process.argv[2];
  if (phase === 'timing') await timing();
  else if (phase === 'before' || phase === 'after') await render(phase);
  else throw new Error('Expected before, after or timing');
}
