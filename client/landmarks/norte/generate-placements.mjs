import { writeFileSync } from 'node:fs';
import { featureCenter, readNearby } from './inspect-osm.mjs';
import { project, unproject } from '../../../shared/geo.js';
import { openTerrainStore } from '../../../pipeline/dem/terrain-store.js';
import { SURVEY } from './survey.mjs';
import { BRIDGE_PLACEMENTS } from '../bridge-decks.js';

const rad = Math.PI / 180;
const deg = 1 / rad;
const wrap = a => ((a + 540) % 360) - 180;
const round = value => Math.round(value * 100) / 100;
const bearing = ([ax, ay], [bx, by]) => Math.atan2(bx - ax, by - ay) * deg;
const average = points => [0, 1].map(axis =>
  points.reduce((sum, point) => sum + point[axis], 0) / points.length);

function facade(ring, preferred) {
  const edges = ring.map((point, i) => {
    const next = ring[(i + 1) % ring.length];
    return { theta: bearing(point, next), length: Math.hypot(next[0] - point[0], next[1] - point[1]) };
  });
  const longest = Math.max(...edges.map(edge => edge.length));
  const axes = edges.filter(edge => edge.length >= longest * 0.6)
    .flatMap(({ theta }) => [theta, theta + 90, theta + 180, theta + 270].map(wrap));
  return axes.sort((a, b) => Math.abs(wrap(a - preferred)) - Math.abs(wrap(b - preferred)))[0] ?? preferred;
}

function frame([e, n], rotation) {
  const c = Math.cos(rotation * rad), s = Math.sin(rotation * rad);
  return ([x, y]) => [round((x - e) * c - (y - n) * s), round(-(x - e) * s - (y - n) * c)];
}

function bounds(vertices) {
  if (!vertices.length) return [0, 0, 0, 0];
  return [Math.min(...vertices.map(p => p[0])), Math.min(...vertices.map(p => p[1])),
    Math.max(...vertices.map(p => p[0])), Math.max(...vertices.map(p => p[1]))];
}

const [features = 'data/features', terrainDir = 'data/terrain'] = process.argv.slice(2);
const terrain = openTerrainStore(terrainDir);
const cache = new Map();
const output = {};

for (const [id, , kind, , preferred, lat, lon, ids, options = {}] of SURVEY) {
  const query = project(0, lon, lat);
  const searchRadius = Math.max(kind === 'set' ? 350 : 150, (options.length ?? 0) * 0.7);
  const nearby = readNearby(features, ...query, searchRadius, cache);
  const selected = ids.map(osmId => {
    const matches = nearby.filter(f => f.id === osmId);
    const feature = matches.find(f => f.t === 'b') ?? matches.find(f => f.t === 'l') ?? matches[0];
    if (!feature) throw new RangeError(`${id}: missing OSM ID ${osmId}`);
    return feature;
  });
  if (options.granaries) {
    selected.push(...nearby.filter(f => f.t === 'b' && f.id >= 919171976 && f.id <= 919172028)
      .sort((a, b) => a.id - b.id));
  }
  const primary = selected[0];
  let anchor = kind === 'set' ? query : featureCenter(primary);
  let azimuth = preferred;
  if (kind === 'building' && primary.rings) azimuth = facade(primary.rings[0], preferred);
  if (kind === 'bridge') {
    const axes = selected.filter(f => f.pts?.length).map(f => {
      const a = f.pts[0], b = f.pts.at(-1), heading = bearing(a, b);
      return { heading: Math.abs(wrap(heading - preferred)) <= 90 ? heading : wrap(heading + 180),
        length: Math.hypot(b[0] - a[0], b[1] - a[1]), center: featureCenter(f) };
    });
    const longest = Math.max(...axes.map(axis => axis.length));
    const centerAxes = axes.filter(axis => axis.length > longest * 0.8);
    anchor = average(centerAxes.map(axis => axis.center));
    azimuth = centerAxes[0].heading;
    const shift = options.shift ?? 0;
    anchor = [anchor[0] + Math.sin(azimuth * rad) * shift, anchor[1] + Math.cos(azimuth * rad) * shift];
  }
  const rotation = wrap(azimuth - (kind === 'bridge' ? 90 : 180));
  const local = frame(anchor, rotation);
  const elevation = xy => terrain.sample(0, ...xy, 'open');
  const ground = elevation(anchor);
  const parts = selected.map(f => {
    const center = featureCenter(f);
    const offset = local(center);
    const ring = f.rings?.[0];
    const rings = f.rings?.map(vertices => vertices.map(local));
    const partAzimuth = ring ? facade(ring, kind === 'set' ? 0 : azimuth) : azimuth;
    const partBounds = ring ? bounds(ring.map(frame(center, wrap(partAzimuth - 180)))) : [0, 0, 0, 0];
    return {
      id: f.id, type: f.t, at: [offset[0], round(elevation(center) - ground), offset[1]],
      ...(rings && { rings, bounds: bounds(rings.flat()), partBounds, yaw: round(wrap(azimuth - partAzimuth)) }),
      ...(f.pts && kind !== 'bridge' && { line: f.pts.map(local) }),
    };
  });
  const [outLon, outLat] = unproject(0, ...anchor);
  let envelope = bounds(parts.flatMap(part =>
    part.rings?.flat() ?? part.line ?? [[part.at[0], part.at[2]]]));
  if (kind === 'bridge') {
    const length = BRIDGE_PLACEMENTS[id]?.[3] ?? options.length;
    envelope = [-length / 2, -options.width / 2, length / 2, options.width / 2];
  }
  if (kind === 'point') envelope = [-options.width / 2, -options.depth / 2, options.width / 2, options.depth / 2];
  if (options.stairs) {
    // Include the balustrades and reach of the terraces beyond their control points.
    const [left, back, right, front] = envelope;
    envelope = [left - 7, back - 5, right + 7, front + 5];
  }
  const radius = Math.max(5, Math.ceil(Math.hypot(
    Math.max(Math.abs(envelope[0]), Math.abs(envelope[2])),
    Math.max(Math.abs(envelope[1]), Math.abs(envelope[3])))) + 4);
  output[id] = {
    lat: +outLat.toFixed(7), lon: +outLon.toFixed(7), rotationDeg: round(rotation),
    radius, bounds: envelope, groundM: round(ground), datumM: options.datum ?? null,
    parts,
  };
}

const header = '// Generated by generate-placements.mjs from the OSM extraction and Copernicus terrain.\n';
const rows = Object.entries(output).map(([id, value]) => `  ${JSON.stringify(id)}: ${JSON.stringify(value)},`);
writeFileSync(new URL('./placements.js', import.meta.url), header + 'export const PLACEMENTS = {\n' + rows.join('\n') + '\n};\n');
console.log(`Generated ${rows.length} landmark placements`);
