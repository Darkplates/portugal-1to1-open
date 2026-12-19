import { matchingRows, readFeatureBuckets } from '../dem/feature-buckets.js';
import { cleanPoints } from './geometry.js';

function joinWays(ways) {
  const starts = new Map(), ends = new Map();
  for (const way of ways) {
    const start = way[0].join(','), end = way.at(-1).join(',');
    if (!starts.has(start)) starts.set(start, []);
    starts.get(start).push(way);
    ends.set(end, (ends.get(end) ?? 0) + 1);
  }
  const chains = [], visited = new Set();
  function follow(way) {
    if (visited.has(way)) return;
    const chain = [];
    for (let first = true; way && !visited.has(way); first = false) {
      visited.add(way);
      for (let i = first ? 0 : 1; i < way.length; i++) chain.push(...way[i]);
      const end = way.at(-1).join(',');
      const next = starts.get(end);
      if (next?.length !== 1 || ends.get(end) !== 1) break;
      way = next[0];
    }
    chains.push(chain);
  }
  for (const way of ways) {
    const start = way[0].join(',');
    if (ends.get(start) !== 1 || starts.get(start).length !== 1) follow(way);
  }
  for (const way of ways) follow(way);
  return chains;
}

/** Collect all coastline components for a zone independently of job bounds and shard. */
export async function readCoastlines(dir, zones) {
  const byZone = new Map();
  for await (const { zone, rows } of readFeatureBuckets(dir, zone => !zones || zones.has(zone))) {
    for (const { t, id, tags, pts } of matchingRows(rows, /"natural"\s*:\s*"coastline"/g)) {
      if (t !== 'l' || tags?.natural !== 'coastline' || !Number.isSafeInteger(id)) continue;
      if (!byZone.has(zone)) byZone.set(zone, new Map());
      const ways = byZone.get(zone);
      if (ways.has(id)) continue;
      const points = cleanPoints(pts);
      if (points.length > 1) ways.set(id, points);
    }
  }
  return Object.fromEntries([...byZone].map(([zone, ways]) => [
    zone, joinWays([...ways].sort(([a], [b]) => a - b).map(([, way]) => way)),
  ]));
}
