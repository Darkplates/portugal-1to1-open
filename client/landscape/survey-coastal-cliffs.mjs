import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { metres, matchingRows, readFeatureBuckets } from '../../pipeline/dem/feature-buckets.js';
import { SpatialBins, geometryBounds, insideRings } from '../../pipeline/dem/spatial.js';
import { openTerrainStore } from '../../pipeline/dem/terrain-store.js';
import { indexSegment, segments } from '../../pipeline/dem/waterfront-profiles.js';
import { project, unproject } from '../../shared/geo.js';
import { coastalLithology } from './cliff-lithology.js';
import { exportCoastalSurvey } from '../../pipeline/regional/export-coastal-survey.mjs';

const featureDir = resolve(process.argv.find(arg => arg.startsWith('--features='))?.slice(11) ?? 'data/features-v4');
const terrainDir = resolve(process.argv.find(arg => arg.startsWith('--terrain='))?.slice(10) ?? 'data/terrain-v6');
const terrain = openTerrainStore(terrainDir);
const { feet, beaches, beachEdges } = JSON.parse(readFileSync(resolve(terrainDir, 'shore-cuts.json'), 'utf8'));
const knownPortals = [[-8.6687, 37.0808, 190], [-8.6680, 37.0875, 130], [-8.4237, 37.0872, 108],
  [-8.4130, 37.0885, 280], [-8.4008, 37.0902, 135]].map(([lon, lat, radius]) => [...project(0, lon, lat), radius]);
const protectedPortal = (zone, e, n) => zone === 0 &&
  knownPortals.some(([x, y, radius]) => (x - e) ** 2 + (y - n) ** 2 < radius ** 2);
const modelledFormations = new Set([4648452192, 11608772986, 12305489023, 4648519604,
  5012093372, 160455812, 160455806]);
const rockAt = (zone, x, y) => coastalLithology(zone, ...unproject(zone, x, y));
const seen = new Set(), tagged = [], shapes = [], coast = new SpatialBins(), cliff = new SpatialBins();
const beach = new SpatialBins(), marine = new SpatialBins();
let coastWays = 0;
for await (const { zone, rows } of readFeatureBuckets(featureDir)) {
  for (const row of matchingRows(rows, /"natural"\s*:\s*"(?:cliff|coastline|stack|arch|bare_rock)"/g)) {
    const { t, id, tags, pts } = row, kind = tags.natural;
    const key = `${zone}/${t}/${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (t === 'l' && kind === 'coastline') {
      coastWays++;
      for (const piece of segments(pts)) indexSegment(coast, zone, piece, zone === 0 ? 155 : 385);
    } else if (t === 'l' && kind === 'cliff') {
      tagged.push({ zone, id, pts });
      for (const piece of segments(pts)) indexSegment(cliff, zone, piece, 100);
    } else if ((kind === 'stack' || kind === 'arch') && (t === 'p' || t === 'a') ||
        kind === 'bare_rock' && t === 'a') {
      shapes.push({ zone, ...row });
    }
  }
}
for (const { zone, rings } of beaches) {
  const bounds = geometryBounds(rings);
  if (bounds) beach.add(zone, rings, ...bounds.map((x, i) => x + (i < 2 ? -35 : 35)));
}
const segmentDistance = (segment, x, y) => {
  const dx = x - segment.x, dy = y - segment.y;
  const d = Math.min(segment.span, Math.max(0, dx * segment.ux + dy * segment.uy));
  return Math.hypot(dx - d * segment.ux, dy - d * segment.uy);
};
function nearest(index, zone, x, y, reach) {
  let result;
  for (const candidate of index.near(zone, x, y)) {
    const d = segmentDistance(candidate, x, y);
    if (d >= reach) continue;
    reach = d;
    result = candidate;
  }
  return result && { ...result, distance: reach };
}
const median = values => values.sort((a, b) => a - b)[1];
const midpoint = ({ x, y, ux, uy, span }) => [x + span * ux / 2, y + span * uy / 2];
const end = ({ x, y, ux, uy, span }) => [x + span * ux, y + span * uy];
const height = (zone, x, y) => terrain.sample(zone, x, y, 'open');
const records = Array.from({ length: 5 }, () => []);
const sourceCounts = { mappedFeet: 0, terrainFeet: 0, upperEdges: 0 };

// Shore cuts already corroborate coastal direction and exclude mapped sand.
// Prefer mapped cliffs, retaining steep DEM-supported coasts where OSM maps
// the shore but leaves the cliff untagged.
for (const piece of feet) {
  const { zone, x, y, uy, ux, crest, reach, span } = piece;
  const [e, n] = midpoint(piece);
  if (span < 0.6 || protectedPortal(zone, e, n)) continue;
  const mapped = nearest(cliff, zone, e, n, 90);
  if (!mapped && crest < 24) continue;
  const toe = Math.min(-1.35, median([8, 16, 24].map(d => height(zone, e + uy * d, n - ux * d))));
  const shoulder = Math.max(crest - 4, Math.min(crest + 4, height(zone, e - uy * reach, n + ux * reach)));
  const smoothed = (crest + shoulder) / 2;
  records[zone].push({ x, y, end: end(piece), crest: smoothed, toe, rock: rockAt(zone, e, n), shelf: false });
  indexSegment(marine, zone, piece, 125);
  sourceCounts[mapped ? 'mappedFeet' : 'terrainFeet']++;
}

for (const { zone, pts } of tagged) {
  for (const piece of segments(pts, false, 24)) {
    const { x, y, ux, uy, span } = piece;
    const [e, n] = midpoint(piece);
    if (span < 0.6 || protectedPortal(zone, e, n)) continue;
    // On the volcanic islands a cliff can rise behind a broad platform or
    // fajã. Keep the cliff's tagged inland position and measured shelf toe.
    const edge = nearest(coast, zone, e, n, zone === 0 ? 145 : 380);
    if (!edge || edge.distance < 19) continue; // Coastal feet already cover the immediate shore.
    const along = (e - edge.x) * -edge.uy + (n - edge.y) * edge.ux;
    if (along < -4) continue;
    const sectionHeight = d => height(zone, e - uy * d, n + ux * d);
    const crest = median([6, 12, 20].map(sectionHeight)), toe = median([-6, -12, -20].map(sectionHeight));
    if (crest < 9 || crest - toe < 7) continue;
    if (beach.near(zone, e, n).some(rings => insideRings(rings, e, n))) continue;
    records[zone].push({ x, y, end: end(piece), crest, toe, rock: rockAt(zone, e, n), shelf: true });
    sourceCounts.upperEdges++;
  }
}

const sand = Array.from({ length: 5 }, () => []);
const sandEdge = new SpatialBins();
for (const piece of beachEdges) indexSegment(sandEdge, piece.zone, piece, 48);
for (const { zone, rings } of beaches) {
  const bounds = geometryBounds(rings);
  if (!bounds || Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]) > 330) continue;
  const [x0, y0, x1, y1] = bounds, e = (x0 + x1) / 2, n = (y0 + y1) / 2;
  if (protectedPortal(zone, e, n) || !rings[0].some(([x, y]) =>
    nearest(sandEdge, zone, x, y, 24) && nearest(marine, zone, x, y, 65))) continue;
  // Only low pocket beaches. A raised dune or broad beach stays on the bake.
  const heights = rings[0].map(([x, y]) => height(zone, x, y)).sort((a, b) => a - b);
  if (heights[Math.floor(heights.length / 2)] > 5 || heights[Math.floor(heights.length * 0.8)] > 12) continue;
  sand[zone].push(rings.map(ring => ring.map(point => point.map(v => Math.round(v * 16) / 16))));
}

const formations = Array.from({ length: 5 }, () => []);
for (const { zone, x, y, rings, tags, id } of shapes) {
  const bounds = rings && geometryBounds(rings);
  const e = bounds ? (bounds[0] + bounds[2]) / 2 : x;
  const n = bounds ? (bounds[1] + bounds[3]) / 2 : y;
  if (!Number.isFinite(e + n) || modelledFormations.has(id) || protectedPortal(zone, e, n)) continue;
  const edge = nearest(coast, zone, e, n, 125);
  if (!edge) continue;
  const arch = tags.natural === 'arch';
  const widthOfBounds = bounds && Math.max(bounds[2] - bounds[0], bounds[3] - bounds[1]);
  // The v4 extractor contains no natural=stack records. Small offshore
  // bare-rock polygons can supply mapped footprints for detached stacks.
  if (tags.natural === 'bare_rock') {
    if (!(widthOfBounds >= 4 && widthOfBounds <= 38) || edge.distance > 65) continue;
    const side = (e - edge.x) * -edge.uy + (n - edge.y) * edge.ux;
    const underresolved = height(zone, e, n) < 3;
    if (side > -2 && !underresolved || terrain.sampleWater(zone, e, n) !== 1 && side > -6) continue;
  }
  const width = Math.min(32, Math.max(3, metres(tags.width) ??
    (widthOfBounds ?? (arch ? 12 : 7))));
  const h = Math.min(100, Math.max(4, metres(tags.height) ?? metres(tags.ele) ??
    Math.min(24, Math.max(width * 0.9, height(zone, e, n)))));
  const round = v => Math.round(v * 16) / 16;
  const packed = [id, round(e), round(n), round(width), round(h),
    Math.round(Math.atan2(edge.uy, edge.ux) * 1000), rockAt(zone, e, n), Number(arch)];
  if (!arch && rings?.[0].length <= 64) packed.push(rings[0].map(point => point.map(round)));
  formations[zone].push(packed);
}

function mergeSections(rows) {
  const key = (x, y) => `${Math.round(x * 8)}/${Math.round(y * 8)}`;
  const starts = new Map(), incoming = new Set(), used = new Set(), merged = [];
  for (const row of rows) {
    const from = key(row.x, row.y);
    if (!starts.has(from)) starts.set(from, []);
    starts.get(from).push(row);
    incoming.add(key(...row.end));
  }
  function follow(start) {
    if (used.has(start)) return;
    used.add(start);
    const result = { ...start };
    for (;;) {
      const candidates = starts.get(key(...result.end));
      if (candidates?.length !== 1) break;
      const [next] = candidates;
      if (used.has(next) || next.rock !== result.rock || next.shelf !== result.shelf ||
          Math.abs(next.crest - start.crest) > 1.4 || Math.abs(next.toe - start.toe) > 1.1) break;
      const dx = next.end[0] - result.x, dy = next.end[1] - result.y, span = Math.hypot(dx, dy);
      if (span > 38 || span < 1 ||
          Math.abs((next.x - result.x) * dy - (next.y - result.y) * dx) / span > 0.55) break;
      const prevDX = result.end[0] - result.x, prevDY = result.end[1] - result.y;
      if (prevDX * dx + prevDY * dy <= 0 || Math.hypot(prevDX, prevDY) >= span) break;
      used.add(next);
      result.end = next.end;
    }
    merged.push(result);
  }
  for (const row of rows) if (!incoming.has(key(row.x, row.y))) follow(row);
  rows.forEach(follow);
  return merged;
}

function surveyRows(rows) {
  rows.sort((a, b) => Math.floor(a.x / 512) - Math.floor(b.x / 512) || a.y - b.y || a.x - b.x);
  return rows.map(row => {
    const [x, y, ex, ey] = [row.x, row.y, ...row.end].map(v => Math.round(v * 8));
    return [x, y, ex - x, ey - y, Math.round(row.crest * 10), Math.round(row.toe * 10), row.rock | (row.shelf ? 8 : 0)];
  });
}

const merged = records.map(mergeSections);
console.log(JSON.stringify({ coastWays, taggedCliffWays: tagged.length, sourceCounts,
  profiles: merged.map(rows => rows.length), beaches: sand.map(rows => rows.length),
  formations: formations.map(rows => rows.length) }, null, 2));
if (process.argv.includes('--write')) console.log(await exportCoastalSurvey(merged.map(surveyRows), sand, formations));
