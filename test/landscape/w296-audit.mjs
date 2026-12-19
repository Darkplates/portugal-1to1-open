import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { isDeepStrictEqual } from 'node:util';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { packedColliders } from '../../client/workers/tile-worker.js';
import { planBuildingInfill } from '../../client/buildings/infill.js';
import { filterMonsantoTors } from '../../client/landscape/monsanto.js';
import { measurePairedRound, percentile, withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const json = file => JSON.parse(readFileSync(new URL(file, root)));
const quality = 'high';
const preserveMonsanto = process.argv.includes('--preserve-monsanto');
const controls = [
  ...json('tools/qa/cameras/tour-national.json').filter(({ name }) => ['arrabida', 'sintra-overcast',
    'evora-montado', 'fanal', 'serra-da-estrela', 'pinhao', 'sete-cidades'].includes(name)),
  ...json('test/landscape/hero-cameras.json').filter(({ name }) => name === 'braganca-cidadela-eye'),
  ...json('test/landscape/island-artefacts-cameras.json'),
  { name: 'Paul da Serra', lat: 32.754, lon: -17.089, h: 1535 },
  { name: 'Sortelha', lat: 40.332, lon: -7.212, h: 815 },
  { name: 'Ourique', lat: 37.65, lon: -8.21993, h: 195.48 },
  { name: 'São Jacinto', lat: 40.66973, lon: -8.72968, h: 4.07 },
  ...(preserveMonsanto ? [
    ...json('test/landscape/madeira-poios-cameras.json'),
    ...json('tools/qa/cameras/tour-national.json').filter(({ name }) => ['marinha', 'peniche'].includes(name)),
    { name: 'Berlenga', lat: 39.411, lon: -9.510, h: 18.01 },
    { name: 'Marvão', lat: 39.394, lon: -7.377, h: 760 },
    { name: 'Gerês', lat: 41.80, lon: -8.13, h: 800 },
  ] : []),
];
const poses = json('tools/qa/cameras/tour-w41.json').cameras.filter(({ name }) =>
  /^(?:arieiro-|pico-arieiro-|monsanto-)/.test(name));
const captureHeight = { 'monsanto-village-eye': 665, 'monsanto-air': 810 };

async function landscape(dir) {
  const [worker, renderer, models] = await Promise.all(['build', 'plugin', 'models'].map(name =>
    import(new URL(`client/landscape/${name}.js`, dir))));
  return { ...worker, ...renderer, catalogue: models.modelData() };
}

function readTile(zone, level, x, y) {
  const file = new URL(`data/tiles-v10/${zone}/${level}/${x}/${y}.bin.gz`, root);
  return decodeTile(gunzipSync(readFileSync(file)));
}

function windowFor(camera) {
  const zone = zoneForLonLat(camera.lon, camera.lat);
  const [e, n] = project(zone, camera.lon, camera.lat), [x, y] = tileOf(0, e, n);
  const tiles = [];
  for (let b = y - 2; b <= y + 2; b++) for (let a = x - 2; a <= x + 2; a++) {
    try {
      tiles.push(readTile(zone, 0, a, b));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const centre = tiles.find(tile => tile.x === x && tile.y === y);
  const h = camera.h ?? captureHeight[camera.name] ??
    terrainSampler(centre)(e - centre.originX, n - centre.originY) + (camera.eye ?? 1.7);
  return { tiles, centre, observer: { zone, e, n, h } };
}

async function measureTile(centre, apis) {
  const key = [centre.zone, centre.level, centre.x, centre.y].join('/');
  const batchSize = [48, 128, 256][centre.level];
  const variants = apis.map(({ build }) => ({ freshTile: () => centre, run: () => build(centre, { quality }) }));
  for (let i = 0; i < 24; i++) for (const { run } of variants) run();
  const samples = variants.map(() => ({ wall: [], cpu: [] }));
  await measurePairedRound(variants, samples, { batchSize, pairCount: 14 });
  const times = samples.map(({ wall, cpu }) =>
    [percentile(wall, 0.5), percentile(wall, 0.95), percentile(cpu, 0.5), percentile(cpu, 0.95)]);
  const ratios = times[1].map((value, i) => value / times[0][i]);
  const pairedCPU = samples[1].cpu.map((value, i) => value / samples[0].cpu[i]);
  console.log(JSON.stringify({ key, times, ratios, pairedCpuMedian: percentile(pairedCPU, 0.5) }));
}

function forwardTors(plan, { MODEL, MONSANTO_TOR_MODELS, MONSANTO_TOR_NEAR_MODELS }, { e, n, h }, { yaw, pitch }) {
  const direction = [-Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const groups = [...(MONSANTO_TOR_MODELS ?? [MODEL.TOR]), ...(MONSANTO_TOR_NEAR_MODELS ?? [MODEL.TOR_NEAR])]
    .flatMap(model => plan.groups[model]);
  const foreground = groups.filter(({ x, n: y, h: z, values, i }) => {
    const dx = x - e, dy = y - n, dz = z + values[i + 5] * 0.65 - h;
    const distance = Math.hypot(dx, dy, dz);
    const reach = pitch < -0.3 ? 520 : 240;
    return distance < reach && dx * direction[0] + dy * direction[1] + dz * direction[2] > 0.79 * distance;
  });
  return { submitted: groups.length, foreground: foreground.length,
    large: foreground.filter(({ values, i }) => values[i + 4] >= 5).length };
}

await withArchivedRevision(process.argv[2] ?? '6a131c2', 'pt-w296-', async baseline => {
  const apis = [await landscape(baseline), await landscape(root)];
  for (const camera of controls) {
    const { tiles, observer } = windowFor(camera);
    const entries = apis.map(({ build }) => tiles.map(tile => {
      const { data } = build(tile, { quality });
      return data?.cereal ? { ...data, terrain: tile.terrain } : data;
    }));
    assert.ok(isDeepStrictEqual(entries[1], entries[0]), `${camera.name} worker payload`);
    const plans = apis.map(({ planScatter, catalogue }, i) => {
      const plan = planScatter(entries[i].filter(Boolean), observer, quality, catalogue);
      return { ...plan, groups: plan.groups.flat() };
    });
    assert.ok(isDeepStrictEqual(plans[1], plans[0]), `${camera.name} scatter plan`);
    console.log(`Identical control: ${camera.name}, ${tiles.length} L0 tiles, ${plans[1].triangles} triangles`);
  }

  const measured = new Set();
  for (const camera of poses) {
    const { tiles, centre, observer } = windowFor(camera);
    if (camera.name.startsWith('monsanto')) {
      const counts = apis.map((api, revision) => {
        const entries = tiles.map(tile => {
          const { data } = api.build(tile, { quality });
          if ((!revision && !preserveMonsanto) || !data?.groups.some(({ model }) => model === api.MODEL.TOR)) return data;
          const colliders = packedColliders(tile, planBuildingInfill(tile));
          return { ...data, groups: data.groups.map(group => group.model === api.MODEL.TOR
            ? filterMonsantoTors(group, colliders, api.STRIDE, data.size) : group) };
        }).filter(Boolean);
        const plan = api.planScatter(entries, observer, quality, api.catalogue);
        assert.ok(plan.triangles <= api.QUALITY.high.budget);
        return { ...forwardTors(plan, api, observer, camera), draws: plan.draws, triangles: plan.triangles };
      });
      console.log(JSON.stringify({ camera: camera.name, counts }));
      if (preserveMonsanto) {
        assert.equal(counts[1].submitted, counts[0].submitted, camera.name);
        assert.equal(counts[1].large, counts[0].large, camera.name);
      } else {
        assert.ok(counts[1].large > counts[0].large, camera.name);
      }
    }
    const key = [centre.zone, centre.level, centre.x, centre.y].join('/');
    if (measured.has(key)) continue;
    measured.add(key);
    await measureTile(centre, apis);
  }
  if (preserveMonsanto) {
    const summit = poses.find(camera => camera.name === 'arieiro-air');
    const [e, n] = project(1, summit.lon, summit.lat);
    for (const level of [1, 2]) await measureTile(readTile(1, level, ...tileOf(level, e, n)), apis);
  }
});
