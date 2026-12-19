import { lstat, mkdir, mkdtemp, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { ZONES, unproject } from '../../shared/geo.js';
import {
  boundsOf, intersectsBounds, nodeZone, normalizeRing, projectNode, projectPath,
  representativePoint, toMetres,
} from './geometry.js';
import { assembleRelation, isPolygonRelation } from './multipolygon.js';
import { DEGREE_SCALE, NodeIndex } from './nodes.js';
import { FeatureOutput } from './output.js';
import { DEFAULT_THREADS, readPbf } from './pbf.js';
import { classifyWay, isLandmark, ROUTE_MODES } from './tags.js';
import { isWaterfrontPavement, WaterfrontIndex, waterfrontKind } from './waterfront.js';

const emptyCounts = () => ({ b: 0, a: 0, l: 0, p: 0 });
const USAGE = 'node pipeline/osm/extract.mjs --pbf data/raw/portugal-latest.osm.pbf --out data/features [--bbox lon1,lat1,lon2,lat2] [--threads K]';
const FERRY_PATH_ROLES = new Set(['', 'forward', 'backward']);

function populationOf(value = '') {
  if (!/^\d+(?:[ ,\.\u00a0\u202f]\d{3})*$/.test(value.trim())) return 0;
  const result = Number(value.replace(/\D/g, ''));
  return Number.isSafeInteger(result) ? result : 0;
}

function validateBbox(bbox) {
  if (!Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite) ||
      bbox[0] < -180 || bbox[2] > 180 || bbox[1] < -90 || bbox[3] > 90 ||
      bbox[0] >= bbox[2] || bbox[1] >= bbox[3]) {
    throw new Error('Expected --bbox west,south,east,north in degrees with increasing bounds');
  }
  return bbox.map(value => value * DEGREE_SCALE);
}

function countsByZone() {
  return Object.fromEntries(Object.keys(ZONES).map(zone => [zone, emptyCounts()]));
}

async function assertAbsent(path) {
  try {
    await lstat(path);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  throw new Error(`Output already exists: ${path}`);
}

export async function extractFeatures({ pbf, out, bbox, threads = DEFAULT_THREADS, onProgress = () => {} }) {
  if (!pbf || !out) throw new Error('Both --pbf and --out are required');
  const filter = bbox === undefined ? null : validateBbox(bbox);
  if (!Number.isSafeInteger(threads) || threads < 1) throw new Error('Expected a positive --threads count');
  if (!(await stat(pbf)).isFile()) throw new Error(`PBF input is not a file: ${pbf}`);
  const outputPath = resolve(out);
  await assertAbsent(outputPath);
  await mkdir(dirname(outputPath), { recursive: true });
  const parent = await realpath(dirname(outputPath));
  const stage = await mkdtemp(join(parent, `.${basename(outputPath)}-`));
  const start = performance.now();
  let last = start;
  let peakRss = process.memoryUsage.rss();
  function sampleMemory() {
    peakRss = Math.max(peakRss, process.memoryUsage.rss());
  }
  const timer = setInterval(sampleMemory, 100);
  timer.unref();

  const counts = emptyCounts();
  const zones = countsByZone();
  const waterfront = { quay: 0, slipway: 0, pier: 0, square: 0 };
  const water = new WaterfrontIndex();
  const pavements = [];
  const timingsMs = {};
  const source = { nodes: 0, taggedNodes: 0, ways: 0, relations: 0, retainedWays: 0 };
  const discarded = { invalidRings: 0, invalidLines: 0, missingWayNodes: 0, missingRelationWays: 0, unassembledRelations: 0, invalidPoints: 0 };
  const nodes = new NodeIndex();
  const relations = new Map();
  const ferryWays = new Set();
  const routeWays = filter ? new Map() : null;
  let header;
  let published = false;

  function finishPass(pass) {
    sampleMemory();
    const now = performance.now();
    timingsMs[pass] = Math.round(now - last);
    last = now;
    onProgress(pass, timingsMs[pass]);
  }

  try {
    const output = new FeatureOutput(stage);
    const wanted = bounds => !filter || intersectsBounds(bounds, filter);

    function feature(zone, record, bounds) {
      if (record.waterfront) waterfront[record.waterfront]++;
      output.feature(zone, record, bounds);
      counts[record.t]++;
      zones[zone][record.t]++;
    }

    function shape(zone, t, id, tags, paths) {
      const record = { t, id, tags };
      const bounds = boundsOf(paths);
      if (t === 'l') record.pts = toMetres(paths[0]);
      else record.rings = paths.map(toMetres);
      const kind = waterfrontKind(record);
      if (kind) record.waterfront = kind;
      water.add(zone, record, paths);
      if (!kind && isWaterfrontPavement(record)) pavements.push({ zone, record, paths, bounds });
      else feature(zone, record, bounds);
    }

    function place(id, tags, zone, point, lonLat) {
      const [[x, y]] = toMetres([point.map(Math.round)]);
      const [lon, lat] = lonLat ?? unproject(zone, x, y);
      output.place({ id, name: tags.name ?? '', kind: tags.place || 'landmark', lat, lon, zone, x, y,
        population: populationOf(tags.population) });
    }

    function pointFeature(batch, { index, tags }) {
      const id = batch.ids[index];
      const lon = batch.lons[index], lat = batch.lats[index];
      const geoBounds = [lon, lat, lon, lat];
      if (!wanted(geoBounds)) return;
      const zone = nodeZone(batch, index);
      const point = projectNode(batch, index, zone);
      if (!point) {
        discarded.invalidPoints++;
        return;
      }
      const [[x, y]] = toMetres([point]);
      feature(zone, { t: 'p', id, tags, x, y }, [...point, ...point]);
      if (tags.place || isLandmark(tags)) place(id, tags, zone, point, [lon / DEGREE_SCALE, lat / DEGREE_SCALE]);
    }

    // Reserve member ways from the relation metadata in the first scan, independent of file order.
    for await (const block of readPbf(pbf, { threads, pass: 'nodes' })) {
      if (block.header) {
        header = block.header;
        continue;
      }
      for (const batch of block.nodes) {
        nodes.add(batch);
        source.nodes += batch.ids.length;
        source.taggedNodes += batch.tagged.length;
        for (const tagged of batch.tagged) pointFeature(batch, tagged);
      }
      for (const relation of block.relations) {
        const { route } = relation.tags;
        if (route === 'ferry' || (routeWays && ROUTE_MODES.has(route))) {
          for (const { id, kind, role } of relation.members) {
            if (kind !== 1) continue;
            if (routeWays) routeWays.set(id, false);
            if (route === 'ferry' && FERRY_PATH_ROLES.has(role)) ferryWays.add(id);
          }
        }
        if (!isPolygonRelation(relation) && !isLandmark(relation.tags)) continue;
        for (const { id, kind } of relation.members) {
          if (kind === 1) relations.set(id, null);
        }
      }
    }
    nodes.finish();
    finishPass('nodes');

    function wayFeature({ id, tags, resolved, type, closed, suppressed, suppressedLandmark }) {
      const landmark = !suppressedLandmark && isLandmark(tags);
      if ((!type || suppressed) && !landmark) return;
      if (!resolved || !wanted(resolved.bounds)) return;
      const zone = nodeZone(nodes, resolved.indices[0]);
      const path = projectPath(nodes, resolved.indices, zone);
      const polygon = type === 'a' || type === 'b';
      let ring;
      if (polygon && !suppressed) {
        ring = normalizeRing(path);
        if (ring) shape(zone, type, id, tags, [ring]);
        else discarded.invalidRings++;
      } else if (type === 'l') {
        if (path?.length >= 2) shape(zone, 'l', id, tags, [path]);
        else discarded.invalidLines++;
      }
      if (landmark && path?.length) {
        ring ??= closed ? normalizeRing(path) : null;
        place(id, tags, zone, representativePoint(ring ?? path, Boolean(ring)));
      }
    }

    for await (const block of readPbf(pbf, { threads, pass: 'ways' })) {
      if (block.header) continue;
      source.ways += block.ways.length;
      for (const way of block.ways) {
        const { id, refs } = way;
        let { tags } = way;
        const needed = relations.has(id);
        const closed = refs.length > 1 && refs[0] === refs[refs.length - 1];
        let type = classifyWay(tags, closed);
        // Keep an otherwise unmapped ferry link addressable by its original way ID.
        if (!type && ferryWays.has(id) && !tags.route && tags.area !== 'yes') {
          tags = { ...tags, route: 'ferry' };
          type = 'l';
        }
        const forRoute = routeWays?.has(id);
        const emit = needed || type || isLandmark(tags);
        if (!emit && !forRoute) continue;
        const resolved = refs.length ? nodes.resolve(refs) : null;
        if (forRoute && resolved && wanted(resolved.bounds)) routeWays.set(id, true);
        if (!emit) continue;
        if (!resolved) discarded.missingWayNodes++;
        const item = { ...way, tags, resolved, closed, type };
        if (needed) {
          relations.set(id, item);
          source.retainedWays++;
        } else {
          wayFeature(item);
        }
      }
    }
    ferryWays.clear();
    finishPass('ways');

    function relationPlace(relation, tags) {
      for (const member of relation.members) {
        if (member.kind === 0) {
          const index = nodes.find(member.id);
          if (index < 0) continue;
          const lon = nodes.lons[index], lat = nodes.lats[index];
          if (!wanted([lon, lat, lon, lat])) continue;
          const zone = nodeZone(nodes, index);
          const point = projectNode(nodes, index, zone);
          if (!point) continue;
          place(-relation.id, tags, zone, point, [lon / DEGREE_SCALE, lat / DEGREE_SCALE]);
          return;
        }
        if (member.kind === 1) {
          const way = relations.get(member.id);
          if (!way?.resolved || !wanted(way.resolved.bounds)) continue;
          const zone = nodeZone(nodes, way.resolved.indices[0]);
          const path = projectPath(nodes, way.resolved.indices, zone);
          if (!path?.length) continue;
          const ring = way.closed ? normalizeRing(path) : null;
          place(-relation.id, tags, zone, representativePoint(ring ?? path, Boolean(ring)));
          return;
        }
      }
    }

    for await (const block of readPbf(pbf, { threads, pass: 'relations' })) {
      if (block.header) continue;
      source.relations += block.relations.length;
      for (const relation of block.relations) {
        const { route, ref, name, colour, network } = relation.tags;
        if (ROUTE_MODES.has(route)) {
          const ways = relation.members.filter(member => member.kind === 1);
          const wayIds = ways.map(member => member.id);
          if (!routeWays || wayIds.some(id => routeWays.get(id))) {
            const record = { id: -relation.id, tags: { route, ref, name, colour, network }, wayIds };
            if (route === 'ferry' && ways.some(member => member.role)) {
              record.wayRoles = ways.map(member => member.role);
            }
            output.route(record);
          }
        }
        if (!isPolygonRelation(relation)) {
          if (isLandmark(relation.tags)) relationPlace(relation, relation.tags);
          continue;
        }
        const assembled = assembleRelation(relation, relations, nodes, filter);
        if (!assembled) {
          if (isLandmark(relation.tags)) relationPlace(relation, relation.tags);
          continue;
        }
        const { type, tags, zone, groups, bounds, suppressed, invalid, missing } = assembled;
        discarded.invalidRings += invalid;
        discarded.missingRelationWays += missing;
        if (!groups.length) {
          if (type) discarded.unassembledRelations++;
          if (isLandmark(tags)) relationPlace(relation, tags);
          continue;
        }
        if (!wanted(bounds)) continue;
        const rings = groups.flatMap(({ ring, holes }) => [ring, ...holes.map(hole => hole.ring)]);
        shape(zone, type, -relation.id, tags, rings);
        const landmark = isLandmark(tags);
        if (landmark) {
          const largest = groups.reduce((a, b) => a.area >= b.area ? a : b);
          place(-relation.id, tags, zone, representativePoint(largest.ring, true));
        }
        for (const id of suppressed) {
          const way = relations.get(id);
          way.suppressed = true;
          if (landmark && way.tags.wikidata === tags.wikidata) way.suppressedLandmark = true;
        }
      }
    }
    for (const way of relations.values()) if (way) wayFeature(way);
    relations.clear();
    for (const { zone, record, paths, bounds } of pavements) {
      if (water.touches(zone, paths)) record.waterfront = 'square';
      feature(zone, record, bounds);
    }
    pavements.length = 0;
    water.clear();
    finishPass('relations');

    const sizes = await output.finish(threads);
    finishPass('gzip');
    const stats = {
      version: 1, bbox: bbox ?? null, threads, header, counts, zones, source, discarded, waterfront, ...sizes,
      timingsMs: { ...timingsMs, total: Math.round(performance.now() - start) },
      sampledPeakRssBytes: peakRss,
      peakRssBytes: Math.max(peakRss, process.resourceUsage().maxRSS * 1024),
    };
    await writeFile(join(stage, 'stats.json'), `${JSON.stringify(stats, null, 2)}\n`, { flag: 'wx' });
    await assertAbsent(outputPath);
    await rename(stage, outputPath);
    published = true;
    return stats;
  } finally {
    clearInterval(timer);
    if (!published) {
      const current = await realpath(stage);
      const name = relative(parent, current);
      if (current === stage && name === basename(stage)) await rm(current, { recursive: true, force: true });
    }
  }
}

async function main() {
  const args = process.argv.slice(2);
  for (let i = 0; i + 1 < args.length; i++) {
    if (args[i] === '--bbox' && /^-\d|^-\.\d/.test(args[i + 1])) {
      args.splice(i, 2, `--bbox=${args[i + 1]}`);
    }
  }
  const { values } = parseArgs({ args, options: {
    pbf: { type: 'string' }, out: { type: 'string' }, bbox: { type: 'string' },
    threads: { type: 'string' }, help: { type: 'boolean', short: 'h' },
  } });
  if (values.help) {
    console.log(USAGE);
    return;
  }
  const bbox = values.bbox?.split(',').map(value => value.trim() ? Number(value) : NaN);
  const stats = await extractFeatures({
    pbf: values.pbf, out: values.out, bbox, threads: values.threads === undefined ? DEFAULT_THREADS : Number(values.threads),
    onProgress: (pass, ms) => console.log(`${pass}: ${(ms / 1000).toFixed(2)} s`),
  });
  console.log(JSON.stringify({ counts: stats.counts, zones: stats.zones, buckets: stats.buckets, routes: stats.routes,
    waterfront: stats.waterfront, totalMs: stats.timingsMs.total, peakRssBytes: stats.peakRssBytes }, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch(error => {
    console.error(`OSM extraction failed: ${error.message}`);
    process.exitCode = 1;
  });
}
