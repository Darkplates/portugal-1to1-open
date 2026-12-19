import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { withArchivedRevision, measurePairedRound, percentile } from '../shared/paired-timing.mjs';

const root = new URL('../../', import.meta.url);
const tour = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
const street = JSON.parse(readFileSync(new URL('tools/qa/cameras/wave30-street.json', root)));
const sites = ['arrabida', 'sintra-overcast', 'evora-montado', 'fanal', 'braganca-cidadela-eye',
  'serra-da-estrela', 'pinhao', 'sete-cidades'];

async function landscape(source) {
  const [build, plugin, models] = await Promise.all(['build', 'plugin', 'models'].map(name =>
    import(new URL(`client/landscape/${name}.js`, source))));
  return { ...build, ...plugin, catalogue: models.modelData() };
}

function tilesAt({ lon, lat, h }) {
  const zone = zoneForLonLat(lon, lat), [e, n] = project(zone, lon, lat);
  const [tx, ty] = tileOf(0, e, n);
  const tiles = [];
  for (let x = tx - 2; x <= tx + 2; x++) for (let y = ty - 2; y <= ty + 2; y++) {
    try { tiles.push(decodeTile(gunzipSync(readFileSync(new URL(`data/tiles-v10/${zone}/0/${x}/${y}.bin.gz`, root))))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const centre = tiles.find(tile => tile.x === tx && tile.y === ty);
  const cameraHeight = h ?? terrainSampler(centre)(e - centre.originX, n - centre.originY) + 1.7;
  return { tiles, tx, ty, observer: { e, n, h: cameraHeight, zone } };
}

function meshDigest(groups, catalogue) {
  const hash = createHash('sha256');
  for (const [model, instances] of groups.entries()) {
    if (!instances.length) continue;
    const data = catalogue[model];
    hash.update(`${model}:`);
    for (const name of ['positions', 'colors', 'normals', 'parts']) if (data[name]) {
      const array = data[name];
      hash.update(new Uint8Array(array.buffer, array.byteOffset, array.byteLength));
    }
    for (const { values, i, x, n } of instances) {
      hash.update(`${x}/${n}/`);
      hash.update(new Uint8Array(values.buffer, values.byteOffset + 4 * i, 40));
    }
  }
  return hash.digest('hex');
}

function summarize(plan, catalogue) {
  const { groups, triangles, count, draws } = plan;
  const tiles = new Map();
  for (const [model, instances] of groups.entries()) for (const { x, n } of instances) {
    const key = tileOf(0, x, n).join('/');
    tiles.set(key, (tiles.get(key) ?? 0) + catalogue[model].tris);
  }
  return { triangles, count, draws, tiles, digest: meshDigest(groups, catalogue) };
}

async function paired(variants) {
  for (let i = 0; i < 10; i++) for (const variant of variants) variant.run();
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 8, pairCount: 8 });
  return samples.map(({ wall, cpu }) => ({ wall50: percentile(wall, 0.50), wall95: percentile(wall, 0.95),
    cpu50: percentile(cpu, 0.50), cpu95: percentile(cpu, 0.95) }));
}

const baseline = process.argv[2] ?? 'ba83536';
await withArchivedRevision(baseline, 'pt-w257-landscape-', async archive => {
  const versions = [await landscape(archive), await landscape(root)];
  for (const name of sites) {
    const camera = [...tour, ...street].find(camera => camera.name === name);
    const { tiles, observer, tx, ty } = tilesAt(camera);
    const runs = [];
    for (const api of versions) {
      for (const tile of tiles) await api.prepare(tile);
      const entries = tiles.map(tile => api.build(tile, { quality: 'high' }).data).filter(Boolean);
      const plan = () => api.planScatter(entries, observer, 'high', api.catalogue);
      runs.push({ plan, summary: summarize(plan(), api.catalogue) });
    }
    const [before, after] = runs.map(run => run.summary);
    const tileDelta = [...after.tiles].map(([key, triangles]) => ({ key, triangles, before: before.tiles.get(key) ?? 0 }));
    tileDelta.sort((a, b) => (b.triangles - b.before) - (a.triangles - a.before));
    const maxTileRatio = Math.max(...tileDelta.map(tile => tile.triangles / (tile.before || Infinity)));
    console.log(JSON.stringify({ name, tiles: tiles.length, before: { ...before, tiles: before.tiles.size },
      after: { ...after, tiles: after.tiles.size }, worstTile: tileDelta[0], maxTileRatio,
      changedTiles: tileDelta.filter(tile => tile.triangles !== tile.before).length }));
    if (['serra-da-estrela', 'pinhao', 'sete-cidades'].includes(name)) assert.equal(after.digest, before.digest, name);
    if (name === 'sintra-overcast' || name === 'evora-montado') {
      const tile = tiles.find(tile => tile.x === tx && tile.y === ty);
      const builds = versions.map(api => ({ freshTile: () => tile, run: () => api.build(tile, { quality: 'high' }) }));
      const plans = runs.map(({ plan }) => ({ freshTile: () => undefined, run: plan }));
      console.log(JSON.stringify({ name, tile: [tile.zone, tx, ty], worker: await paired(builds), plan: await paired(plans) }));
    }
  }
});
