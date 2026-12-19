import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { sampleTerrain } from '../../engine/collision.js';
import { bounds, normalizeRings, pointInPolygon, polygonMetrics } from '../../../pipeline/bake/geometry.js';
import { readRecords } from '../../../pipeline/bake/inputs.js';
import { project, tileOf, unproject } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';
import { longAxis } from '../audit/geometry.mjs';
import { entries } from './survey-registry.js';

const lagoon = 'caldeiras-da-lagoa-das-furnas';
const biscoitos = 'piscinas-naturais-dos-biscoitos';
const bay = 'baia-de-machico';
const chapel = 'capela-dos-milagres-machico';
const fort = 'forte-de-nossa-senhora-do-amparo';
const palace = 'monte-palace';
const tea = 'fabrica-de-cha-gorreana';

// Primary reference first. Coordinates only locate the extract buckets.
const definitions = {
  [lagoon]: [4, [37.769, -25.331], 'Caldeiras da Lagoa das Furnas', 3.3, {
    field: 'a/306797261', walk: 'l/306797265', lake: 'a/26794074',
  }],
  [biscoitos]: [3, [38.803, -27.257], 'Piscinas Naturais dos Biscoitos', 3.5, {
    precinct: 'a/639755658', water: 'a/-14508771', shore: 'l/1089640564',
    eastDeck: 'a/639755659', southDeck: 'a/639755660', westDeck: 'a/639755661',
    walkway: 'l/639755653', westSteps: 'l/639755655', eastSteps: 'l/639755650', centreSteps: 'l/1424343364',
  }],
  [bay]: [1, [32.719, -16.763], 'Baía de Machico', 3.4, {
    beach: 'a/134135402', groyne: 'a/168325971', breakwater: 'a/168325953',
  }],
  [chapel]: [1, [32.719, -16.7645], 'Capela dos Milagres', 9.6, { chapel: 'b/491718842' }],
  [fort]: [1, [32.717, -16.765], 'Forte de Nossa Senhora do Amparo', 6.6, { fort: 'b/165213323' }],
  [palace]: [1, [32.674, -16.9025], 'Monte Palace', 18, {
    palace: 'b/133733714', lake: 'a/238249537', garden: 'a/-7119240',
    cascade: 'p/2469336971', bridge: 'l/239129460', northBridge: 'l/239129470',
    eastBridge: 'l/239129441', eastPond: 'a/239129491',
    panelWest: 'p/12211948236', panelEast: 'p/12211965233',
  }],
  [tea]: [4, [37.818, -25.402], 'Fábrica de Chá Gorreana', 8.5, {
    factory: 'b/175015438', westField: 'a/175015442', smallField: 'a/228056654',
    eastField: 'a/228056656', factoryPoi: 'p/598955794',
  }],
};

const isEstablished = id => id === palace || id === tea;
const ref = feature => `${feature.t}/${feature.id}`;
export const surveySites = Object.entries(definitions).filter(([id]) => !isEstablished(id))
  .map(([id, [zone, seed, , , refs]]) =>
    ({ id, region: 'ilhas', zone, seed, radius: 600, method: 'centroid', refs: Object.values(refs) }));

export function tileReader(directory = 'data/tiles-v10') {
  const cache = new Map();
  return async (zone, e, n) => {
    const key = `${zone}/0/${tileOf(0, e, n).join('/')}`;
    if (!cache.has(key)) cache.set(key, readFile(`${directory}/${key}.bin.gz`)
      .then(bytes => decodeTile(gunzipSync(bytes))));
    return cache.get(key);
  };
}

const round = value => +value.toFixed(3) || 0;
const asKey = (zone, bx, by) => `${zone}/${bx}_${by}`;
const trace = f => f.rings?.[0] ?? f.pts ?? [[f.x, f.y]];
const centre = f => f.rings ? polygonMetrics(normalizeRings(f.rings)).centroid : trace(f)[0];

async function groundGrid(sample, rings, step) {
  const b = bounds(rings.flat());
  const x = step * Math.floor((b.minX - 1) / step), z = step * Math.floor((b.minY - 1) / step);
  const w = Math.ceil((b.maxX + 1 - x) / step) + 1;
  const h = Math.ceil((b.maxY + 1 - z) / step) + 1;
  const values = await Promise.all(Array.from({ length: w * h }, (_, i) =>
    sample(x + i % w * step, z + Math.floor(i / w) * step)));
  return { x, z, step, w, h, values: values.map(y => Math.round(y * 100) || 0) };
}

const lagoonVents = [
  [6006, 24238, 'vent'], [6012, 24247, 'dry'], [6013, 24280, 'vent'],
  [6025, 24288, 'large'], [6039, 24260, 'vent'], [6053, 24264, 'vent'], [6062, 24279, 'dry'],
];
const cookingHoles = [
  [6035, 24242], [6037, 24243], [6039, 24244], [6041, 24246], [6043, 24247],
  [6033, 24245], [6035, 24246], [6037, 24248], [6039, 24249], [6041, 24250],
  [6032, 24248], [6034, 24250], [6036, 24251], [6038, 24252],
];

export async function collectW248Survey({ featuresDir = 'data/features-v4', tilesDir } = {}) {
  const tileAt = tileReader(tilesDir);
  const buckets = new Map(), wanted = new Map(), located = new Map();
  for (const [zone, [lat, lon], , , refs] of Object.values(definitions)) {
    const [e, n] = project(zone, lon, lat);
    for (const featureRef of Object.values(refs)) wanted.set(zone + ':' + featureRef, undefined);
    const [x0, y0] = tileOf(2, e - 600, n - 600), [x1, y1] = tileOf(2, e + 600, n + 600);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) buckets.set(asKey(zone, x, y), zone);
  }
  for (const [key, zone] of buckets) {
    for await (const f of readRecords(`${featuresDir}/${key}.ndjson.gz`, true, true)) {
      const featureKey = zone + ':' + ref(f);
      if (wanted.has(featureKey)) located.set(featureKey, f);
    }
  }
  const registry = [], layouts = {};
  for (const [id, [zone, , name, heightM, refs]] of Object.entries(definitions)) {
    const features = Object.fromEntries(Object.entries(refs).map(([role, key]) => {
      const f = located.get(zone + ':' + key);
      if (!f) throw new Error(`${id}: missing ${key}`);
      return [role, f];
    }));
    const primary = Object.values(features)[0], axis = longAxis(trace(primary));
    const old = entries.find(entry => entry.id === id);
    const [e, n] = old ? project(zone, old.lon, old.lat) : centre(primary);
    const [lon, lat] = old ? [old.lon, old.lat] : unproject(zone, e, n);
    // Keep an eastward local x axis and use the exact surveyed line or building bearing.
    const rotationDeg = old?.rotationDeg ?? round(axis.bearing - 90);
    const a = rotationDeg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const local = ([x, y]) => [round(c * (x - e) - s * (y - n)), round(-s * (x - e) - c * (y - n))];
    const ground = async (x, y) => {
      const tile = await tileAt(zone, x, y);
      return sampleTerrain(tile.terrain, tile.size, x - tile.originX, y - tile.originY);
    };
    const sea = id === biscoitos || id === bay;
    const groundM = sea ? 0 : round(await ground(e, n));
    const sample = async (x, z) => round(await ground(e + c * x - s * z, n - s * x - c * z) - groundM);
    const at = async p => [...local(p), round(await ground(...p) - groundM)];
    const parts = {};
    for (const [role, f] of Object.entries(features)) {
      const part = { id: f.id, type: f.t };
      if (f.rings) {
        part.rings = normalizeRings(f.rings).map(ring => ring.map(local));
        if (f.t === 'b') {
          const vertices = await Promise.all(trace(f).map(at));
          part.foot = round(Math.min(...vertices.map(p => p[2])) - .35);
        }
      } else if (f.pts) {
        part.line = await Promise.all(f.pts.map(at));
        const road = (await tileAt(zone, ...f.pts[0])).roads.find(row => row.id === f.id);
        if (role.toLowerCase().includes('bridge') && road && f.pts.length === road.z.length) {
          part.line.forEach((point, i) => { point[2] = round(road.z[i] - groundM); });
        }
      } else {
        part.at = await at([f.x, f.y]);
      }
      parts[role] = part;
    }
    if (id === lagoon) {
      for (const [x, y] of [...lagoonVents, ...cookingHoles]) {
        if (!pointInPolygon(features.field.rings, x, y)) throw new Error('Furnas detail outside its mapped field');
      }
      parts.vents = await Promise.all(lagoonVents.map(async ([x, y, role]) => [...await at([x, y]), role]));
      parts.holes = await Promise.all(cookingHoles.map(at));
      parts.grid = await groundGrid(sample, parts.field.rings, 3);
    }
    if (id === biscoitos) {
      parts.grids = {};
      for (const role of ['westDeck', 'southDeck', 'eastDeck']) {
        parts.grids[role] = await groundGrid(sample, parts[role].rings, 2);
      }
      const coast = parts.shore.line;
      const westTip = coast.findIndex(([x, z]) => Math.hypot(x - local([64508.94, 17293.08])[0],
        z - local([64508.94, 17293.08])[1]) < .02);
      if (westTip < 0) throw new Error('Biscoitos coast control changed');
      parts.rockEdges = [coast.slice(3, 11), coast.slice(14, 29), coast.slice(westTip - 2, westTip + 5)];
      parts.pools = [
        [[64523, 17251], [64537, 17254], [64560, 17248], [64569, 17244], [64568, 17255],
          [64554, 17264], [64541, 17264], [64535, 17267], [64520, 17262]],
        [[64488, 17252], [64496, 17254], [64504, 17262], [64507, 17267], [64514, 17272],
          [64511, 17284], [64503, 17281], [64497, 17277], [64494, 17268], [64482, 17260]],
      ].map(points => points.map(local));
      parts.ladders = await Promise.all([[64519.89, 17248.91], [64537.67, 17252.67], [64508.17, 17264.92]].map(at));
    }
    if (id === bay) {
      parts.grids = {};
      for (const role of ['beach', 'groyne', 'breakwater']) {
        parts.grids[role] = await groundGrid(sample, parts[role].rings, role === 'beach' ? 3 : 5);
      }
    }
    if (id === palace) {
      const area = (await tileAt(zone, ...centre(features.lake))).areas.find(row => row.id === features.lake.id);
      if (!area) throw new Error('Monte Palace lake missing from tiles');
      parts.lake.level = round(area.z - groundM);
    }
    if (id === tea) {
      parts.grid = await groundGrid(sample, ['westField', 'smallField', 'eastField']
        .flatMap(role => parts[role].rings), 8);
    }
    layouts[id] = { groundM, axis: round(axis.bearing), parts };
    if (old) continue;
    const b = bounds(parts[Object.keys(parts)[0]].rings[0]);
    const osmIds = primary.t === 'b' ? [primary.id] : [];
    registry.push({ id, name, zone, lon: +lon.toFixed(9), lat: +lat.toFixed(9), rotationDeg,
      groundM, heightM, widthM: round(b.maxX - b.minX), depthM: round(b.maxY - b.minY),
      radius: Math.ceil(Math.max(...trace(primary).map(([x, y]) => Math.hypot(x - e, y - n)))),
      heightRef: sea ? 'sea' : 'ground', mode: osmIds.length ? 'replace' : 'structure',
      osmIds, match: { names: [name] }, sourceRefs: Object.values(features).map(f => [f.t, f.id]),
      ...(osmIds.length && { rebakeCells: [`${zone}/${tileOf(2, ...centre(primary)).join('/')}`] }),
    });
  }
  return { registry, layouts };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const { registry, layouts } = await collectW248Survey();
  const header = '// OSM outlines and baked v10 height controls. Generated by w248-survey.mjs.\n';
  await writeFile(new URL('./w248-registry.js', import.meta.url),
    header + 'export const entries = [\n' + registry.map(row => '  ' + JSON.stringify(row)).join(',\n') + '\n];\n');
  await writeFile(new URL('./w248-layouts.js', import.meta.url),
    header + 'export const layouts = {\n' + Object.entries(layouts).map(([id, { groundM, axis, parts }]) =>
      `  ${JSON.stringify(id)}: { groundM: ${groundM}, axis: ${axis}, parts: {\n` +
      Object.entries(parts).map(([role, part]) => '    ' + role + ': ' + JSON.stringify(part)).join(',\n') +
      '\n  } }').join(',\n') + '\n};\n');
}
