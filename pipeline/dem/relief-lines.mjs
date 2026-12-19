import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { project, zoneForLonLat } from '../../shared/geo.js';
import { readPbf } from '../osm/pbf.js';
import { matchingRows, metres, readFeatureBuckets } from './feature-buckets.js';

const isBreakline = natural => ['cliff', 'coastline', 'ridge', 'arete'].includes(natural);
const featureKey = ({ zone, id }) => `${zone}/${id}`;

export function addReliefRows(found, zone, rows, includeSand = false) {
  const candidates = /"natural"\s*:\s*"(?:cliff|coastline|ridge|arete|beach|sand)"/g;
  for (const { id, t, pts, rings, tags } of matchingRows(rows, candidates)) {
    const kind = tags?.natural;
    if (!Number.isSafeInteger(id) ||
        !(t === 'l' && isBreakline(kind) || t === 'a' && (kind === 'beach' || includeSand && kind === 'sand'))) continue;
    const key = featureKey({ zone, id });
    if (!found.has(key)) found.set(key, {
      zone, id, kind, pts, rings, elevation: metres(tags.ele), drop: metres(tags.height),
    });
  }
}

/** Read the elevation breaklines and beach polygons emitted in W01 feature buckets. */
export async function readReliefBuckets(dir, includeBucket, includeSand = false) {
  const found = new Map();
  for await (const { zone, rows } of readFeatureBuckets(dir, includeBucket)) {
    addReliefRows(found, zone, rows, includeSand);
  }
  return found;
}

/** Resolve only the nodes referenced by omitted breakline ways in the local PBF. */
export async function readPbfRelief(path, threads = 4, missingKinds) {
  const ways = [];
  const nodes = new Map();
  for await (const { ways: batch } of readPbf(path, { threads, pass: 'ways' })) {
    for (const { id, tags, refs } of batch ?? []) {
      if (!isBreakline(tags.natural) || refs.length < 2 || (missingKinds && !missingKinds.has(tags.natural))) continue;
      ways.push({ id, kind: tags.natural, refs, elevation: metres(tags.ele), drop: metres(tags.height) });
      for (const ref of refs) nodes.set(ref, undefined);
    }
  }
  for await (const { nodes: batches } of readPbf(path, { threads, pass: 'nodes' })) {
    for (const { ids, lons, lats } of batches ?? []) {
      for (let i = 0; i < ids.length; i++) {
        if (nodes.has(ids[i])) nodes.set(ids[i], [lons[i] / 1e7, lats[i] / 1e7]);
      }
    }
  }
  const features = [];
  let unresolvedWays = 0;
  for (const { id, kind, refs, elevation, drop } of ways) {
    const coordinates = Array.from(refs, ref => nodes.get(ref));
    if (coordinates.some(point => !point)) {
      unresolvedWays++;
      continue;
    }
    const zone = zoneForLonLat(...coordinates[0]);
    const pts = coordinates.map(point => project(zone, ...point).map(value => Math.round(value * 100) / 100));
    features.push({ zone, id, kind, pts, elevation, drop });
  }
  return { features, unresolvedWays };
}

export async function collectReliefLines({ features, pbf, threads, log = console.log,
  buckets, preferBuckets = false }) {
  const byKey = buckets ?? await readReliefBuckets(features);
  const bucketRecords = byKey.size;
  log(`Feature buckets supplied ${bucketRecords} breaklines and beach polygons`);
  let pbfRecords = 0;
  let unresolvedWays = 0;
  const missingKinds = new Set(['cliff', 'coastline', 'ridge', 'arete']);
  if (preferBuckets) for (const { kind } of byKey.values()) missingKinds.delete(kind);
  if (pbf && missingKinds.size) {
    const local = await readPbfRelief(pbf, threads, missingKinds);
    ({ unresolvedWays } = local);
    for (const feature of local.features) {
      const key = featureKey(feature);
      if (byKey.has(key)) continue;
      byKey.set(key, feature);
      pbfRecords++;
    }
    log(`Local PBF supplied ${pbfRecords} additional breaklines (${unresolvedWays} unresolved ways)`);
  }
  return {
    features: [...byKey.values()].sort((a, b) => a.zone - b.zone || a.id - b.id),
    bucketRecords, pbfRecords, unresolvedWays,
  };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [features, pbf, output] = process.argv.slice(2);
  if (!features || !pbf || !output || process.argv.length !== 5) {
    console.error('Usage: node pipeline/dem/relief-lines.mjs FEATURES PBF OUTPUT.json');
    process.exitCode = 1;
  } else {
    try {
      const result = await collectReliefLines({ features, pbf: pbf === 'none' ? null : pbf });
      await writeFile(output, JSON.stringify(result), { flag: 'wx' });
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
