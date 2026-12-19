import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { PROFILES, TOWN_BAY_FINISH } from '../../client/buildings/appearance.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { historicCentreLocation } from '../../client/buildings/historic-centres.js';
import { northernTownContext } from '../../client/buildings/northern-towns.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { townBayCount } from '../../client/buildings/town-roofs.js';
import { MAT } from '../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../shared/geo.js';
import { HISTORIC_CENTRES } from '../../shared/style-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { measurePairedRound, percentile, total } from '../shared/paired-timing.mjs';
import { withoutCanopyPosts } from './fixture.js';
import { buildWindow, hitRecords, pixelHits } from './wave21-audit.mjs';

const root = new URL('../../', import.meta.url);
export const survey = JSON.parse(readFileSync(new URL('tools/qa/cameras/towns-w33.json', root)));
const controls = JSON.parse(readFileSync(new URL('tools/qa/cameras/tour-national.json', root)));
const unchanged = new Set(['baixa-noon', 'alfama-golden', 'boavista', 'ribeira-quay']);
export const v10 = new URL('data/tiles-v10/', root);

export function townWindow(shot, radius = 240) {
  const zone = zoneForLonLat(shot.lon, shot.lat);
  const [e, n] = project(zone, shot.lon, shot.lat), [x0, y0] = tileOf(0, e - radius, n - radius);
  const [x1, y1] = tileOf(0, e + radius, n + radius);
  const tiles = [], neighbours = [];
  for (let x = x0 - 1; x <= x1 + 1; x++) for (let y = y0 - 1; y <= y1 + 1; y++) {
    const url = new URL(`${zone}/0/${x}/${y}.bin.gz`, v10);
    if (!existsSync(url)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(url)));
    neighbours.push(tile);
    if (x >= x0 && x <= x1 && y >= y0 && y <= y1) tiles.push(tile);
  }
  return { e, n, zone, tiles, neighbours };
}

export function baselineBuilder(revision) {
  const tagged = new Set(['client/buildings/build.js', 'client/buildings/historic-centres.js',
    'client/buildings/appearance.js', 'shared/style-data.js', 'shared/archetypes.js', 'shared/regions.js']);
  const memo = new Map();
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (context.parentURL?.endsWith('?town-baseline') && specifier.startsWith('.')) {
        const url = new URL(specifier, context.parentURL);
        if (tagged.has(url.href.slice(root.href.length))) return next(url.href + '?town-baseline', context);
      }
      return next(specifier, context);
    },
    load(url, context, next) {
      if (!url.endsWith('?town-baseline')) return next(url, context);
      const path = url.slice(root.href.length, url.indexOf('?'));
      if (!memo.has(path)) memo.set(path, execFileSync('git', ['show', `${revision}:${path}`],
        { cwd: root, encoding: 'utf8' }));
      return { format: 'module', source: memo.get(path), shortCircuit: true };
    },
  });
  return import(new URL('client/buildings/build.js?town-baseline', root)).finally(() => hooks.deregister());
}

function metrics(window, base, candidate, postSpans) {
  let triangles = 0, before = 0, draws = 0, drawBefore = 0, worst = 0, longest = 0;
  let canopyTriangles = 0, fullWorst = 0;
  let decorated = 0, physical = 0, physicalGuards = 0, otherGlass = 0;
  const glass = [];
  const deviations = [];
  for (const [i, batch] of candidate.entries()) {
    const count = meshes => meshes.reduce((sum, mesh) => sum + mesh.indices.length / 3, 0);
    const previous = count(base[i].meshes), current = count(batch.meshes);
    const newPosts = (postSpans.get(batch.meshes) ?? []).reduce((sum, span) => sum + (span.endIndex - span.firstIndex) / 3, 0);
    const ratio = previous ? (current - newPosts) / previous : 1;
    canopyTriangles += newPosts;
    fullWorst = Math.max(fullWorst, previous ? current / previous : 1);
    worst = Math.max(worst, ratio);
    if (ratio > 1.08 || batch.meshes.length > base[i].meshes.length || current > Math.max(120_000, previous)) {
      deviations.push([batch.tile.x, batch.tile.y, previous, current, base[i].meshes.map(m => m.key), batch.meshes.map(m => m.key)]);
    }
    before += previous; triangles += current;
    drawBefore += base[i].meshes.length; draws += batch.meshes.length;
    const priorRoof = new Map(base[i].ranges.filter(r => r.key.startsWith('bld.roof.')).map(r => [r.record.id, r.key]));
    for (const { key, record, start, end } of batch.ranges) {
      const mesh = batch.byKey.get(key);
      const ring = cleanRing(record.ring);
      if (!ring) continue;
      const e = batch.tile.originX + ring.reduce((s, p) => s + p[0], 0) / ring.length;
      const n = batch.tile.originY + ring.reduce((s, p) => s + p[1], 0) / ring.length;
      if ((e - window.e) ** 2 + (n - window.n) ** 2 > 330 ** 2) continue;
      if (key === 'bld.glass') {
        if (HISTORIC_CENTRES.some(c => c.zone === window.zone && c.style === record.style &&
          (e - c.e) ** 2 + (n - c.n) ** 2 <= c.radius ** 2)) {
          glass.push([record.id, record.name, record.appearanceEra, record.material, record.archetype, record.levels]);
        }
        else otherGlass++;
      }
      if (key === 'bld.roof.tile' && signedArea(ring) > 320) {
        if (priorRoof.get(record.id) === 'bld.roof.flat') physical++;
        if (record.id === 257149957 || record.id === 122726296) physicalGuards++;
      }
      if (key !== 'bld.facade') continue;
      let mark = false;
      for (let j = start; j < end; j++) {
        const v = mesh.indices[j], bits = mesh.attrs.aAppearance.array[v * 4 + 1];
        if (!(bits & TOWN_BAY_FINISH)) continue;
        mark = true;
        const width = mesh.attrs.aWallW.array[v];
        longest = Math.max(longest, width / townBayCount(width));
      }
      if (mark) decorated++;
    }
  }
  return { tiles: candidate.length, triangles: [before, triangles], draws: [drawBefore, draws], worst,
    canopyTriangles, fullWorst, decorated, physical, physicalGuards, longest, glass, otherGlass, deviations };
}

const northernFacadeAttributes = new Set(['aAppearance', 'aBayW', 'aColor', 'aFinish', 'aFloorH', 'aGroundFloorH']);

function northernExteriorRows(window) {
  const rows = new Set();
  for (const { tile, byKey, ranges } of window) {
    const northernTown = northernTownContext(tile);
    for (const { key, record, start } of ranges) {
      if (key !== 'bld.facade') continue;
      const ring = cleanRing(record.ring);
      if (!ring || historicCentreLocation(record.style, tile, ring)) continue;
      const finish = northernTown?.(record, ring, signedArea(ring), record.appearanceEra);
      const facade = byKey.get(key);
      const profile = PROFILES[facade.attrs.aAppearance.array[4 * facade.indices[start]]];
      if (finish && finish.profile === profile) rows.add(record.id);
    }
  }
  return rows;
}

function meshDigest(window, postSpans, exteriorRows) {
  const hash = createHash('sha256');
  const bytes = array => {
    hash.update(`${array.constructor.name}/${array.byteLength}/`);
    hash.update(Buffer.from(array.buffer, array.byteOffset, array.byteLength));
  };
  for (const { tile, ranges, meshes: original } of window) {
    const meshes = withoutCanopyPosts(original, postSpans?.get(original) ?? []);
    hash.update(`${tile.zone}/${tile.x}/${tile.y}/${meshes.length}/`);
    for (const mesh of meshes) {
      hash.update(mesh.key + '/');
      const exteriorVertices = exteriorRows && mesh.key === 'bld.facade' ? new Set() : undefined;
      if (exteriorVertices) for (const { record, key, start, end } of ranges) {
        if (key !== mesh.key || !exteriorRows.has(record.id)) continue;
        for (let i = start; i < end; i++) exteriorVertices.add(mesh.indices[i]);
      }
      for (const array of [mesh.indices, mesh.positions, mesh.normals, mesh.colors, mesh.uvs]) {
        if (array) bytes(array);
        else hash.update('-/');
      }
      for (const [name, { array, itemSize }] of Object.entries(mesh.attrs ?? {})) {
        hash.update(`${name}/${itemSize}/`);
        if (exteriorVertices?.size && northernFacadeAttributes.has(name)) {
          const copy = array.slice();
          for (const i of exteriorVertices) copy.fill(0, i * itemSize, (i + 1) * itemSize);
          bytes(copy);
        } else bytes(array);
      }
    }
  }
  return hash.digest('hex');
}

async function timing(baseline, shot) {
  const { e, n, tiles, neighbours } = townWindow(shot);
  const tile = tiles.find(tile => tile.x === Math.floor(e / 512) && tile.y === Math.floor(n / 512));
  const opts = { detail: 1, quality: 'high', infillPlan: [], neighbours };
  const variants = [baseline, buildBuildings].map(build => ({ freshTile: () => tile, run: tile => build(tile, opts) }));
  for (let i = 0; i < 10; i++) for (const variant of variants) variant.run(tile);
  const samples = variants.map(() => ({ cpu: [], wall: [] }));
  await measurePairedRound(variants, samples, { batchSize: 4, pairCount: 12 });
  const results = samples.map(({ wall, cpu }) => [percentile(wall, .5), percentile(wall, .95), total(cpu) / cpu.length]);
  return { tile: [tile.zone, tile.x, tile.y], timings: results.map(row => row.map(n => +n.toFixed(3))),
    ratios: results[1].map((n, i) => +(n / results[0][i]).toFixed(3)), builds: samples[0].wall.length };
}

async function main() {
  const revision = process.argv[2] ?? '56a5f8a';
  const { buildBuildings: baseline } = await baselineBuilder(revision);
  const accepted = new Set(revision === '8d55bda'
    ? ['lagos-gil-eanes-air', 'vila-real-air', 'angra-praca-velha-air'] : []);
  const shots = [...survey.filter(shot => shot.name.endsWith('-air')),
    ...controls.filter(shot => ['baixa-noon', 'alfama-golden', 'boavista', 'ribeira-quay', 'evora'].includes(shot.name) ||
      shot.name.startsWith('braga')).slice(0, 9)];
  if (!existsSync(v10)) return console.log('SKIP: v10 tiles unavailable');
  for (const shot of shots) {
    const window = townWindow(shot);
    if (!window.tiles.length) {
      console.log(`SKIP: ${shot.name} has no v10 L0 tiles`);
      continue;
    }
    const opts = { neighbours: window.neighbours };
    const base = buildWindow(window, shot, { ...opts, build: baseline });
    const postSpans = new Map();
    const candidate = buildWindow(window, shot, { ...opts, build(tile, options) {
      const spans = [];
      const meshes = buildBuildings(tile, { ...options, onCanopySupports(_building, _posts, span) { spans.push(span); } });
      if (spans.length) postSpans.set(meshes, spans);
      return meshes;
    } });
    const report = metrics(window, base, candidate, postSpans);
    console.log(JSON.stringify({ name: shot.name, ...report }));
    assert.deepEqual(report.deviations, [], `${shot.name}: triangle or draw budget`);
    assert.ok(report.longest <= 12, `${shot.name}: facade run exceeds 12 m`);
    assert.ok(report.glass.every(record => record[3] === MAT.GLASS), `${shot.name}: inferred curtain wall inside core`);
    if (unchanged.has(shot.name) || accepted.has(shot.name)) {
      // The Vila Real audit window also contains ordinary streets beyond the
      // W261 centre. W284 changes six attributes on the selected facades there.
      // Continue comparing their positions, indices, roof batches and all core bytes.
      const exterior = shot.name === 'vila-real-air' ? northernExteriorRows(candidate) : undefined;
      assert.equal(meshDigest(candidate, postSpans, exterior), meshDigest(base, undefined, exterior), shot.name);
    }
    if (process.argv.includes('--timings') && ['guimaraes-oliveira-air', 'lamego-air', 'ribeira-quay',
      'funchal-se-air', 'vila-real-air', 'baixa-noon'].includes(shot.name)) {
      console.log(JSON.stringify({ name: shot.name, ...(await timing(baseline, shot)) }));
    }
  }
  for (const [name, crop] of [
    ['angra-praca-velha-eye2', [0, 100, 780, 720]],
    ['vila-real-eye1', [400, 0, 1280, 580]],
  ]) {
    const shot = survey.find(s => s.name === name), window = townWindow(shot);
    const hits = pixelHits(window, shot,
      buildWindow(window, shot, { neighbours: window.neighbours }), { crop, step: 10, profiles: PROFILES });
    console.log(JSON.stringify({ name, hits: hitRecords(hits).slice(0, 3) }));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href && !process.env.NODE_TEST_CONTEXT) {
  await main();
}
