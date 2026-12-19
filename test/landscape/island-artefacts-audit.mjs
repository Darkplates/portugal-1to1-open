import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { prepareCoast } from '../../client/ground/coast-source.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { fitSurveyShelf } from '../../client/landscape/cliff-relief.js';
import { buildCliffPatch, hasAuthoredCliffTerrain } from '../../client/landscape/cliffs.js';
import { coastalShards, decodeCoastalShard } from '../../client/landscape/coastal-survey.js';
import { hasHeadlandProfiles, headlandSurface } from '../../client/landscape/headlands.js';
import { isPoio } from '../../client/landscape/madeira-poios.js';
import { modelData } from '../../client/landscape/models.js';
import { planScatter } from '../../client/landscape/plugin.js';
import { matchingRows, readFeatureBuckets } from '../../pipeline/dem/feature-buckets.js';
import { SpatialBins } from '../../pipeline/dem/spatial.js';
import { indexSegment, segments } from '../../pipeline/dem/waterfront-profiles.js';
import { LC, ZONE } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { hitHeadland, loadHeadland } from './headland-audit.mjs';
import { measurePairedRound, percentile, withArchivedRevision } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const t10 = 'data/tiles-v10';
const quality = 'high';

function readTile(zone, x, y) {
  const file = new URL(`${t10}/${zone}/0/${x}/${y}.bin.gz`, root);
  return existsSync(file) ? decodeTile(gunzipSync(readFileSync(file))) : undefined;
}

function classifyCliff(index, zone, x, y, { ux, uy }) {
  let best = 1, match;
  for (const segment of index.near(zone, x, y)) {
    if (ux * segment.ux + uy * segment.uy < 0.9) continue;
    const dx = x - segment.x, dy = y - segment.y;
    const along = Math.max(0, Math.min(segment.span, dx * segment.ux + dy * segment.uy));
    const distance = Math.hypot(dx - along * segment.ux, dy - along * segment.uy);
    if (distance < best) {
      best = distance;
      match = segment.id;
    }
  }
  return match;
}

async function national() {
  const quarry = Array.from({ length: 5 }, () => new Map());
  const index = new SpatialBins(), ways = new Set();
  for await (const { zone, rows } of readFeatureBuckets(fileURLToPath(new URL('data/features-v4', root)))) {
    for (const { t, id, tags, pts } of matchingRows(rows, /"(?:natural"\s*:\s*"cliff|landuse"\s*:\s*"quarry)"/g)) {
      if (t === 'a' && tags.landuse === 'quarry') quarry[zone].set(id, tags);
      if (t !== 'l' || tags.natural !== 'cliff' || ways.has(`${zone}/${id}`)) continue;
      ways.add(`${zone}/${id}`);
      for (const section of segments(pts)) indexSegment(index, zone, { ...section, id }, 1);
    }
  }
  for (let zone = 0; zone < quarry.length; zone++) {
    const viaTile = new Map(), seen = new Set();
    const stats = { shelfSections: 0, missing: 0, authored: 0, headland: 0, reduced: 0, flattened: 0, unmatched: 0 };
    const affectedWays = new Set();
    const dir = new URL(`client/regional/coastal-survey/${zone}/`, root);
    for (const name of readdirSync(dir)) {
      const { profiles } = decodeCoastalShard(JSON.parse(readFileSync(new URL(name, dir))));
      for (const profile of profiles) {
        const { x, y, ux, uy, span, shelf } = profile;
        if (!shelf) continue;
        const key = `${x}/${y}/${ux}/${uy}/${span}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const e = x + ux * span / 2, n = y + uy * span / 2;
        const tileKey = tileOf(0, e, n).join('/');
        if (!viaTile.has(tileKey)) viaTile.set(tileKey, []);
        viaTile.get(tileKey).push({ e, n, profile });
      }
    }
    for (const [key, entries] of viaTile) {
      stats.shelfSections += entries.length;
      const tile = readTile(zone, ...key.split('/').map(Number));
      if (!tile) {
        stats.missing += entries.length;
        continue;
      }
      if (zone === ZONE.MAINLAND) {
        if (hasAuthoredCliffTerrain(tile)) {
          stats.authored += entries.length;
          continue;
        }
        const shards = coastalShards(tile);
        if (hasHeadlandProfiles(tile, shards)) {
          await prepareCoast(tile);
          if (headlandSurface(tile, shards)) {
            stats.headland += entries.length;
            continue;
          }
        }
      }
      const sample = terrainSampler(tile);
      for (const { e, n, profile } of entries) {
        const { a, toeA, ux, uy } = profile;
        const tall = Math.max(0, Math.min(1, (a - 135) / 80));
        const weight = zone === ZONE.MADEIRA ? 1 - tall ** 2 * (3 - 2 * tall) : 1;
        const fit = fitSurveyShelf({ ...profile, weight, cross: 0, nx: -uy, nz: -ux, crest: a, toe: toeA },
          e - tile.originX, n - tile.originY, tile.size, 4, sample);
        if (weight * (a - toeA) - fit.weight * (fit.crest - fit.toe) <= 1) continue;
        stats.reduced++;
        if (!fit.weight) stats.flattened++;
        const id = classifyCliff(index, zone, e, n, profile);
        if (id) affectedWays.add(id);
        else stats.unmatched++;
      }
    }
    console.log(zone, { ...stats, affectedWays: affectedWays.size, quarries: quarry[zone].size,
      plainQuarries: [...quarry[zone].values()].filter(tags => Object.keys(tags).length === 1).length });
  }
  console.log('Matas tags', quarry[ZONE.MADEIRA].get(623961275));
}

function buildWindow(pose) {
  const zone = zoneForLonLat(pose.lon, pose.lat), [e, n] = project(zone, pose.lon, pose.lat);
  const [tx, ty] = tileOf(0, e, n), tiles = [];
  for (let y = ty - 2; y <= ty + 2; y++) for (let x = tx - 2; x <= tx + 2; x++) {
    const tile = readTile(zone, x, y);
    if (tile) tiles.push(tile);
  }
  assert.ok(tiles.length, pose.name);
  return { tiles, observer: { zone, e, n, h: pose.h } };
}

function grassCoverage(tiles, entries) {
  let mask = 0, geometry = 0, quarryBoulders = 0;
  for (let i = 0; i < tiles.length; i++) {
    const { landcover: { cls } } = tiles[i], data = entries[i];
    if (!data) continue;
    const rows = data.groups.find(g => g.model === MODEL.POIO)?.values ?? [];
    const rocks = data.groups.find(g => g.model === MODEL.BOULDER)?.values ?? [];
    const cell = (values, at) => Math.floor(-values[at + 2] / 4) * 128 + Math.floor(values[at] / 4);
    for (let j = 0; j < rocks.length; j += STRIDE) if (cls[cell(rocks, j)] === LC.QUARRY) quarryBoulders++;
    const covered = new Set();
    for (let j = 0; j < rows.length; j += STRIDE) if (cls[cell(rows, j)] === LC.GRASS) covered.add(cell(rows, j));
    geometry += covered.size;
    for (let j = 0; j < cls.length; j++) if (cls[j] === LC.GRASS && isPoio(data.mask[4 * j + 1])) mask++;
  }
  return { grassMaskCells: mask, grassRiserCells: geometry, quarryBoulders };
}

function readJSON(file) {
  return JSON.parse(readFileSync(new URL(file, root)));
}

async function compare(revision) {
  await withArchivedRevision(revision, 'pt-w277-', async baseline => {
    const old = url => import(new URL(`client/landscape/${url}.js`, baseline));
    const [{ build: previousBuild }, { buildCliffPatch: previousCliff }] = await Promise.all([old('build'), old('cliffs')]);
    const builders = [previousBuild, build];
    const tour = [...readJSON('tools/qa/cameras/tour-national.json'), ...readJSON('test/landscape/hero-cameras.json')
      .filter(({ name }) => name === 'braganca-cidadela-eye')];
    const controls = ['pinhao', 'sete-cidades', 'sintra-overcast', 'evora-montado', 'arrabida', 'fanal',
      'serra-da-estrela', 'braganca-cidadela-eye'];
    const [capelinhos, portoSanto, madeira] = readJSON('test/landscape/island-artefacts-cameras.json');
    const controlPoses = controls.map(name => tour.find(pose => pose.name === name));
    const catalogue = modelData();
    const beforeCereal = ({ cereal, ...legacy }) => legacy;
    for (const pose of [madeira, portoSanto, ...controlPoses]) {
      const { tiles, observer } = buildWindow(pose);
      const data = builders.map(worker => tiles.map(tile => worker(tile, { quality }).data));
      const plans = data.map(entries => planScatter(entries.flatMap((entry, i) =>
        entry ? [entry.cereal ? { ...entry, terrain: tiles[i].terrain } : entry] : []), observer, quality, catalogue));
      for (const plan of plans) {
        assert.equal(plan.groups[MODEL.WHEAT_BED].length + plan.groups[MODEL.STRAW_BALE].length, 0, pose.name);
      }
      if (controls.includes(pose.name)) {
        const [before, after] = data.map(entries => entries.map(entry => entry && beforeCereal(entry)));
        assert.deepEqual(after, before, pose.name);
      } else console.log(pose.name, data.map((entries, i) => ({
        ...grassCoverage(tiles, entries), triangles: plans[i].triangles,
      })));
    }
    console.log('Identical worker buffers', controls);

    const scene = await loadHeadland(capelinhos, 1);
    const pixels = [[315, 590], [300, 525], [377, 508], [449, 468], [490, 443], [515, 421], [545, 398], [595, 358]];
    const cliffBuilders = [previousCliff, buildCliffPatch];
    for (const patch of cliffBuilders) {
      const patches = new Map([...scene.tiles].map(([key, { tile, mesh, shards }]) =>
        [key, patch(mesh, tile, quality, undefined, shards, null)]));
      const rays = hitHeadland(scene, pixels, true, 0, ({ tile, mesh }) => {
        const patch = patches.get(`${tile.x}/${tile.y}`);
        return [{ ...(patch?.ground ?? mesh), key: mesh.key },
          ...(patch?.faces ?? []).map(face => ({ ...face, key: `cliff.${face.rock}` }))];
      });
      console.log('Capelinhos', { rays: rays.map(({ x, y, key, h }) => [x, y, key, +h.toFixed(2)]),
        triangles: [...patches.values()].reduce((sum, p) => sum + (p?.faces ?? []).reduce((n, f) => n + f.cutTriangles, 0), 0) });
    }
    const { tile, mesh, shards } = scene.tiles.get('-141/-12');
    const runs = cliffBuilders.map(fn => ({ freshTile: () => tile, run: () => fn(mesh, tile, quality, undefined, shards, null) }));
    for (const run of runs) for (let i = 0; i < 12; i++) run.run();
    const results = runs.map(() => ({ cpu: [], wall: [] }));
    await measurePairedRound(runs, results, { batchSize: 8, pairCount: 12 });
    console.log('Capelinhos L0 paired timings', results.map(({ cpu, wall }) =>
      [cpu, wall].map(values => [percentile(values, 0.5), percentile(values, 0.95)])));
  });
}

if (process.argv.includes('--national')) await national();
else await compare(process.argv[2] ?? '921dc5d');
