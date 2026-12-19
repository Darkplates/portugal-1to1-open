import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { bounds, cleanPoints, pointInPolygon, polygonMetrics, splitPolygonRings } from '../../../pipeline/bake/geometry.js';
import { ownerOfBuilding } from '../../../pipeline/bake/features.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { l2CellOf, project } from '../../../shared/geo.js';
import { triangulatePolygon } from '../../buildings/polygon.js';
import { WAVE8_SITES as centro } from '../centro/wave8-sites.js';
import { sites as ilhas } from '../ilhas/wave8-sites.mjs';
import { WAVE8_SITES as lisboa } from '../lisboa/wave8-sites.js';
import { planStrips } from '../lisboa/wave8-geometry.js';
import { surveySites as lisboaW233 } from '../lisboa/w233-survey.mjs';
import { W342_SURVEY } from '../lisboa/w342-survey.js';
import { gapEntries } from '../centro/w344-r12-data.js';
import { entries as islandEntries } from '../ilhas/w346-sites.js';
import { featureCenter } from '../norte/inspect-osm.mjs';
import { WAVE8_SURVEY as norte } from '../norte/wave8-survey.mjs';
import { sites as sul } from '../sul/wave8-sites.mjs';
import { lineCentre, longAxis } from './geometry.mjs';

const ref = (type, id) => `${type}/${id}`;
const centimetres = value => Math.round(value * 100) / 100 || 0;
const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const midpoint = ({ minX, minY, maxX, maxY }) => [(minX + maxX) / 2, (minY + maxY) / 2];

// Node-only audit. Discover numbered worker surveys in stable order.
// W233 predates the array schema. W241 and W250 remeasure existing
// Wave 7 and W234 controls. Never silently drop a new duplicate ID.
async function regionalSurveys() {
  const sites = [];
  const rechecks = new Map([
    ['norte/w236-survey.mjs', ['livraria-lello']],
    ['lisboa/w241-survey.mjs', ['palacio-nacional-de-sintra', 'palacio-de-monserrate',
      'convento-dos-capuchos', 'palacio-de-mafra', 'ericeira-igreja-e-arriba']],
    ['sul/w250-survey.mjs', ['se-de-silves', 'rochedos-da-praia-da-rocha', 'arribas-da-falesia-acoteias']],
  ]);
  for (const region of ['lisboa', 'norte', 'centro', 'sul', 'ilhas']) {
    const dir = new URL('../' + region + '/', import.meta.url);
    for (const file of (await readdir(dir)).sort()) {
      if (!/^w\d+-survey\.mjs$/.test(file)) continue;
      const key = region + '/' + file;
      if (key === 'lisboa/w233-survey.mjs') continue;
      const { surveySites } = await import(new URL(file, dir));
      if (surveySites === undefined) continue;
      for (const site of surveySites) {
        if (rechecks.get(key)?.includes(site.id)) continue;
        if (site.region !== region) throw new Error(key + ': wrong region for ' + site.id);
        sites.push(site);
      }
    }
  }
  return sites;
}

// These catalogues publish building IDs rather than surveySites.
// Use positions only to locate source files. Recompute the control
// from features-v4, including the Lisbon interior strip convention.
function buildings(region, rows, method) {
  return rows.map(({ id, zone, lat, lon, radius, osmIds }) => ({
    id, region, zone, seed: [lat, lon], radius: radius + 100, method,
    refs: osmIds.map(osmId => ref('b', osmId)),
  }));
}

export const surveySites = [
  ...[['lisboa', lisboa], ['centro', centro]].flatMap(([region, catalogue]) =>
    catalogue.map(([id, , lat, lon, , , parts]) => ({
      id, region, zone: 0, seed: [lat, lon], radius: 190, method: 'strip',
      refs: parts.map(([type, osmId]) => ref(type, osmId)),
    }))),
  ...norte.map(([id, , , lat, lon, , buildings, lines = []]) => ({
    id, region: 'norte', zone: 0, seed: [lat, lon], radius: 250, method: 'clearance',
    refs: [...buildings.map(osmId => ref('b', osmId)), ...lines.map(osmId => ref('l', osmId))],
  })),
  ...[['sul', sul], ['ilhas', ilhas]].flatMap(([region, catalogue]) =>
    catalogue.map(({ id, zone, seed, parts }) => ({
      id, region, zone, seed, radius: 1200, method: 'triangle',
      refs: Object.values(parts).map(source => source[0] + '/' + source.slice(1)),
    }))),
  // W86 added this entry during Wave 9. The point controls the opening.
  { id: 'arco-natural-da-albandeira', region: 'sul', zone: 0, seed: [37.09, -8.40], radius: 100,
    method: 'point', refs: ['p/4648519604'] },
  { id: 'convento-de-cristo', region: 'national', zone: 0, seed: [39.60361, -8.419], radius: 155,
    method: 'centroid', refs: ['b/462184109', 'b/-6826254', 'b/-6826253', 'b/462184108', 'b/946166088'] },
  { id: 'basilica-do-bom-jesus', region: 'national', zone: 0, seed: [41.55474, -8.37695], radius: 65,
    method: 'centroid', refs: ['b/146373021'] },
  ...Object.keys(lisboaW233).filter(id => !['quinta-da-regaleira', 'farol-do-cabo-da-roca'].includes(id)).map(id => {
    const { near: seed, anchor, parts } = lisboaW233[id];
    const primary = parts.find(([, osmId]) => osmId === anchor);
    const refs = [primary, ...parts.filter(part => part !== primary)].map(([type, osmId]) => ref(type, osmId));
    return { id, region: 'lisboa', zone: 0, seed, radius: 300,
      method: primary[0] === 'p' ? 'point' : 'centroid', refs };
  }),
  ...await regionalSurveys(),
  ...buildings('lisboa', W342_SURVEY, 'strip'),
  ...buildings('centro', gapEntries, 'outerMean'),
  ...buildings('ilhas', islandEntries, 'centroid'),
  // W232 (wave 32): the Madeira runway platform and the Câmara de Lobos bay.
  { id: 'aeroporto-da-madeira-pista', region: 'ilhas', zone: 1, seed: [32.7039, -16.7675], radius: 500,
    method: 'line', refs: ['l/1181455177', 'a/133790788', 'l/1425301605'] },
  { id: 'baia-de-camara-de-lobos', region: 'ilhas', zone: 1, seed: [32.6466, -16.9747], radius: 500,
    method: 'point', refs: ['p/13721351765', 'p/1832777805', 'l/670481363', 'l/1116563563', 'l/1116563564'] },
];

function stripAnchor(rings, boxCentre) {
  if (pointInPolygon(rings, ...boxCentre)) return boxCentre;
  const candidates = Array.from(planStrips(rings), strip => [
    strip.reduce((sum, point) => sum + point[0], 0) / 4, (strip[0][1] + strip[1][1]) / 2,
  ]);
  return nearestInterior(candidates, rings, boxCentre);
}

function clearanceAnchor(feature) {
  const { rings } = feature;
  const { minX, minY, maxX, maxY } = bounds(rings[0]);
  // Match the Norte survey's centroid-first tie break and 32×32 interior grid.
  const candidates = [featureCenter(feature)];
  for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) {
    candidates.push([minX + (maxX - minX) * (i + 0.5) / 32, minY + (maxY - minY) * (j + 0.5) / 32]);
  }
  const edges = rings.flatMap(ring => ring.map((point, i) => [ring.at(i - 1), point]));
  let best, clearance = 0;
  for (const [e, n] of candidates) {
    if (!pointInPolygon(rings, e, n)) continue;
    let nearest = Infinity;
    for (const [[x, y], [u, v]] of edges) {
      const dx = u - x, dy = v - y;
      const t = Math.max(0, Math.min(1, ((e - x) * dx + (n - y) * dy) / (dx * dx + dy * dy || 1)));
      nearest = Math.min(nearest, Math.hypot(e - x - t * dx, n - y - t * dy));
    }
    if (nearest > clearance) [best, clearance] = [[e, n], nearest];
  }
  return best;
}

function nearestInterior(points, rings, target) {
  let best, closest = Infinity;
  for (const point of points) {
    const gap = distance(point, target);
    if (gap < closest && pointInPolygon(rings, ...point)) [best, closest] = [point, gap];
  }
  return best;
}

function triangleAnchor(rings, centroid) {
  if (pointInPolygon(rings, ...centroid)) return centroid;
  const [outer, ...holes] = rings.map(ring => ring.flat());
  const mesh = triangulatePolygon(outer, holes);
  if (!mesh) return undefined;
  const candidates = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = mesh.indices.slice(i, i + 3).map(index => mesh.points[index]);
    candidates.push([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3]);
  }
  return nearestInterior(candidates, rings, centroid);
}

function geometry(feature) {
  if (feature.t === 'p' && [feature.x, feature.y].every(Number.isFinite)) {
    const centre = [feature.x, feature.y];
    return { centre, points: [centre] };
  }
  if (feature.t === 'l') {
    const points = cleanPoints(feature.pts);
    if (points.length > 1) return { centre: lineCentre(points), points };
  }
  const shells = splitPolygonRings(feature.rings);
  if (!shells.length) throw new Error(`Invalid OSM geometry ${ref(feature.t, feature.id)}`);
  const parts = shells.map(rings => ({ ...polygonMetrics(rings), points: rings[0] }));
  const area = parts.reduce((sum, part) => sum + part.area, 0);
  const centre = [0, 1].map(axis => parts.reduce((sum, part) => sum + part.centroid[axis] * part.area, 0) / area);
  return { centre, points: parts.flatMap(part => part.points), shells };
}

function primaryControl(site, feature, { centre, points, shells }) {
  let anchor = centre;
  // Centro gap plans use the arithmetic mean of the outer vertices as
  // local zero. Retain the area centroid and report the offset separately.
  if (shells && site.method === 'outerMean') {
    const ring = feature.rings[0];
    anchor = [0, 1].map(i => ring.reduce((sum, p) => sum + p[i], 0) / ring.length);
  }
  if (shells && site.method === 'strip') anchor = stripAnchor(feature.rings, midpoint(bounds(points)));
  if (shells && site.method === 'clearance') anchor = clearanceAnchor(feature);
  if (shells && site.method === 'triangle') anchor = triangleAnchor(feature.rings, centre);
  if (!anchor?.every(Number.isFinite)) throw new Error(`${site.id}: no interior anchor for ${site.refs[0]}`);
  const [offsetE, offsetN] = anchor.map((value, i) => centimetres(value - centre[i]));
  const control = [site.id, site.zone, ...centre.map(centimetres)];
  if (offsetE || offsetN) control.push(offsetE, offsetN);
  return { control, centre, anchor, osmAxis: longAxis(points) };
}

export async function collectSurveyControls(sites, featuresDirectory) {
  const buckets = new Map(), selected = new Map();
  for (const site of sites) {
    if (selected.has(site.id) || !site.refs.length) throw new Error(`Invalid OSM survey site ${site.id}`);
    const requested = new Map(site.refs.map(key => [key, undefined]));
    selected.set(site.id, requested);
    // The survey seed narrows the search only. Coordinates come from exact OSM IDs.
    const [lat, lon] = site.seed;
    const [e, n] = project(site.zone, lon, lat);
    const [x0, y0] = l2CellOf(e - site.radius, n - site.radius);
    const [x1, y1] = l2CellOf(e + site.radius, n + site.radius);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const cell = `${site.zone}/${x}_${y}`;
      if (!buckets.has(cell)) buckets.set(cell, new Map());
      const bucket = buckets.get(cell);
      for (const key of requested.keys()) {
        if (!bucket.has(key)) bucket.set(key, []);
        bucket.get(key).push(requested);
      }
    }
  }
  for (const [cell, pending] of buckets) {
    for (const [key, requests] of pending) {
      if (requests.every(request => request.get(key))) pending.delete(key);
    }
    if (!pending.size) continue;
    for await (const feature of readRecords(join(featuresDirectory, cell + '.ndjson.gz'), true, true)) {
      const key = ref(feature.t, feature.id);
      if (!pending.has(key)) continue;
      for (const request of pending.get(key)) request.set(key, feature);
      pending.delete(key);
      if (!pending.size) break;
    }
  }
  return sites.map(site => {
    const requested = selected.get(site.id);
    for (const [key, feature] of requested) {
      if (!feature) throw new Error(`${site.id}: missing OSM ${key} in ${featuresDirectory}`);
    }
    const parts = [...requested.values()].map(feature => ({ feature, plan: geometry(feature) }));
    const buildingCells = new Map();
    for (const { feature, plan } of parts) {
      if (feature.t !== 'b') continue;
      const cells = plan.shells.map(([outer]) =>
        [site.zone, ...ownerOfBuilding({ box: bounds(outer) }, 2)].join('/'));
      buildingCells.set(feature.id, [...new Set(cells)]);
    }
    return {
      site, ...primaryControl(site, parts[0].feature, parts[0].plan),
      ensembleAxis: longAxis(parts.flatMap(({ plan }) => plan.points)), buildingCells,
    };
  });
}
