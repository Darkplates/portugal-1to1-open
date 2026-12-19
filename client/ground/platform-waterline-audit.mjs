import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { coastBox, coastForTile, prepareCoast } from './coast-source.js';
import { COAST_LAND, COAST_SEA } from './coastline.js';
import { PLATFORM_KEY } from './platforms.js';
import { buildAreas, buildRoads, buildTerrain } from './build.js';
import { build as buildOcean } from '../ocean/build.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, withArchivedRevision } from '../../test/shared/paired-timing.mjs';

const controls = [
  ['Espichel', '-186/-271'], ['Peniche shelf', '-215/-66'], ['Ericeira shelf', '-218/-151'],
  ['Piedade shelf', '-93/-561'], ['Leixões pier', '-95/328'], ['Nazaré pier', '-159/-18'],
  ['Peniche pier', '-210/-68'], ['Sines pier', '-128/-373'],
];
const budgetSites = new Set(['Espichel', 'Ericeira shelf', 'Piedade shelf']);
const tilesDir = process.argv[3] ?? 'data/tiles-v10';
const readTile = (zone, key) => decodeTile(gunzipSync(readFileSync(`${tilesDir}/${zone}/0/${key}.bin.gz`)));

function hash(meshes, ...buffers) {
  const digest = createHash('sha256');
  for (const mesh of meshes) {
    digest.update(mesh.key);
    for (const data of [mesh.positions, mesh.normals, mesh.indices, mesh.uvs, mesh.colors,
      ...Object.values(mesh.attrs ?? {}).map(attr => attr.array)].filter(Boolean)) digest.update(data);
  }
  for (const data of buffers.filter(Boolean)) digest.update(data);
  return digest.digest('hex');
}

function measureShelf(mesh) {
  const { indices, positions: p, attrs } = mesh;
  let exposed = 0, area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    if (attrs.aGroundStyle.array[indices[i] * 2] === 1) continue;
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const projected = ((p[b + 2] - p[a + 2]) * (p[c] - p[a]) - (p[b] - p[a]) * (p[c + 2] - p[a + 2])) / 2;
    area += projected;
    if (Math.min(p[a + 1], p[b + 1], p[c + 1]) >= 0.1) exposed += projected;
  }
  return { triangles: indices.length / 3, area, exposed };
}

async function paired(revision, budget = false) {
  const batchSize = budget ? 12 : 4, pairCount = budget ? 18 : 6;
  await withArchivedRevision(revision, 'pt-intertidal-', async root => {
    const [ground, coast, ocean] = await Promise.all(['ground/build', 'ground/coast-source', 'ocean/build']
      .map(path => import(new URL(`client/${path}.js`, root))));
    const implementations = [
      { ...ground, ocean: ocean.build, prepareCoast: coast.prepareCoast },
      { buildAreas, buildRoads, buildTerrain, ocean: buildOcean, prepareCoast },
    ];
    for (const [site, key] of controls) {
      if (budget && !budgetSites.has(site)) continue;
      const summary = [];
      const variants = implementations.map(api => ({
        async freshTile() {
          const tile = readTile(0, key);
          await api.prepareCoast(tile);
          return tile;
        },
        run(tile) {
          const terrain = api.buildTerrain(tile).meshes;
          const water = api.ocean(tile).data;
          return { terrain, water };
        },
      }));
      for (let i = 0; i < variants.length; i++) {
        const { freshTile, run } = variants[i], api = implementations[i], tile = await freshTile();
        const { terrain, water } = run(tile);
        const platform = terrain.find(mesh => mesh.key === PLATFORM_KEY);
        const other = terrain.filter(mesh => mesh.key !== PLATFORM_KEY);
        const meshes = [...other, ...api.buildAreas(tile), ...api.buildRoads(tile)];
        summary.push({
          platform: platform && measureShelf(platform),
          ground: hash(meshes),
          meshes: Object.fromEntries([...new Set(meshes.map(mesh => mesh.key))]
            .map(key => [key, hash(meshes.filter(mesh => mesh.key === key))])),
          shelf: platform && hash([platform]),
          ocean: hash([], water?.cells, water?.shore),
        });
        for (let warmup = 0; warmup < (budget ? 24 : 6); warmup++) run(await freshTile());
      }
      const samples = variants.map(() => ({ cpu: [], wall: [] }));
      await measurePairedRound(variants, samples, { batchSize, pairCount });
      const timing = samples.map(({ cpu, wall }) => ({ cpu50: percentile(cpu, 0.5), cpu95: percentile(cpu, 0.95),
        wall50: percentile(wall, 0.5), wall95: percentile(wall, 0.95) }));
      const changedMeshKeys = [...new Set(summary.flatMap(result => Object.keys(result.meshes)))]
        .filter(key => summary[0].meshes[key] !== summary[1].meshes[key]);
      console.log(JSON.stringify({ site, key, baseline: summary[0].platform, candidate: summary[1].platform,
        equal: Object.fromEntries(['ground', 'shelf', 'ocean'].map(key => [key, summary[0][key] === summary[1][key]])),
        changedMeshKeys, timing, batchSize, pairCount,
        cpuRatio: { p50: timing[1].cpu50 / timing[0].cpu50, p95: timing[1].cpu95 / timing[0].cpu95 } }));
    }
  });
}

async function national() {
  const { zones } = JSON.parse(readFileSync(new URL('../regional/coast/index.json', import.meta.url)));
  const start = performance.now();
  for (const [zoneText, regions] of Object.entries(zones)) {
    const zone = Number(zoneText);
    let coastal = 0, decoded = 0, narrowed = 0, wetSamples = 0;
    for (const key of Object.keys(regions)) {
      const [rx, ry] = key.split('_').map(Number);
      await prepareCoast({ zone, level: 0, originX: rx * 4096, originY: ry * 4096, size: 4096 });
      for (let y = ry * 8; y < (ry + 1) * 8; y++) for (let x = rx * 8; x < (rx + 1) * 8; x++) {
        const box = coastBox(x * 512, y * 512, 512);
        const raw = coastForTile({ zone, level: 0, originX: box.minX, originY: box.minY, size: 512 }, { raw: true });
        if (!raw?.precise || !raw.index.edges(box).size) continue;
        coastal++;
        let tile;
        try {
          tile = readTile(zone, `${x}/${y}`);
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
          continue;
        }
        decoded++;
        const coast = coastForTile(tile);
        if (!coast.shelfWaterline) continue;
        narrowed++;
        const before = raw.index.raster(box, 128), after = coast.index.raster(box, 128);
        for (let i = 0; i < after.length; i++) {
          if ((typeof before === 'number' ? before : before[i]) === COAST_LAND && after[i] === COAST_SEA) wetSamples++;
        }
      }
    }
    console.log(JSON.stringify({ zone, coastal, decoded, narrowed, wetSamples }));
  }
  console.log(`Elapsed ${((performance.now() - start) / 1000).toFixed(2)} s`);
}

if (process.argv[2] === '--national') await national();
else if (process.argv[2] === '--budget') await paired('24b1834', true);
else await paired(process.argv[2] ?? '24b1834');
