import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { l2CellOf, project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { clamp } from './spatial.js';
import { openTerrainStore } from './terrain-store.js';
import { collectWaterfront } from './waterfront.js';
import { indexWaterfront } from './waterfront-profiles.js';

const controls = [
  { name: 'Cubo', zone: 0, lat: 41.1407, lon: -8.6130, id: -3688750, northBank: true },
  { name: 'Cais de Gaia', zone: 0, lat: 41.137672, lon: -8.615031, id: -3688750, northBank: false },
  { name: 'Ribeira das Naus', zone: 0, lat: 38.705392, lon: -9.141203, id: 678710655 },
  { name: 'Cais do Sodre', zone: 0, lat: 38.705232, lon: -9.142498, id: 678710655 },
  { name: 'Funchal marina', zone: 1, lat: 32.646084, lon: -16.910048, id: 605003211 },
  { name: 'Rossio, Aveiro', zone: 0, lat: 40.641303, lon: -8.655937, id: 299011612, northBank: true },
].map(site => {
  const [x, y] = project(site.zone, site.lon, site.lat);
  return { ...site, x, y, cell: l2CellOf(x, y) };
});

const { values } = parseArgs({ options: {
  features: { type: 'string', default: 'data/features-v3' },
  raw: { type: 'string', default: 'data/terrain-v2' },
  before: { type: 'string', default: 'data/terrain-v3' },
  after: { type: 'string', default: 'pipeline/dem/.wave7-check/terrain' },
  'before-tiles': { type: 'string', multiple: true, default: ['data/tiles-v4'] },
  'after-tiles': { type: 'string', multiple: true, default: [] },
  out: { type: 'string' },
} });

function openTiles(roots) {
  const cache = new Map();
  return (zone, x, y) => {
    const [tx, ty] = tileOf(0, x, y);
    const key = `${zone}/0/${tx}/${ty}.bin.gz`;
    if (!cache.has(key)) {
      let tile;
      for (const root of roots) {
        try {
          tile = decodeTile(gunzipSync(readFileSync(join(root, key))));
          break;
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      cache.set(key, tile);
    }
    const tile = cache.get(key);
    if (!tile) return undefined;
    const { heights, n } = tile.terrain;
    const step = tile.size / (n - 1);
    const east = (x - tile.originX) / step, north = (y - tile.originY) / step;
    const i = Math.floor(east), j = Math.floor(north);
    const u = east - i, v = north - j, k = j * n + i;
    const southRow = heights[k] * (1 - u) + heights[k + 1] * u;
    const northRow = heights[k + n] * (1 - u) + heights[k + n + 1] * u;
    return southRow * (1 - v) + northRow * v;
  };
}

function loadEdition(dir, tiles) {
  const { profiles } = JSON.parse(readFileSync(join(dir, 'waterfront.json'), 'utf8'));
  return { store: openTerrainStore(dir), index: indexWaterfront(profiles), l0: openTiles(tiles) };
}

function distanceTo(piece, x, y) {
  const dx = x - piece.x, dy = y - piece.y;
  const along = clamp(dx * piece.ux + dy * piece.uy, 0, piece.span);
  return Math.hypot(dx - along * piece.ux, dy - along * piece.uy);
}

const raw = openTerrainStore(values.raw);
const before = loadEdition(values.before, values['before-tiles']);
const after = loadEdition(values.after, values['after-tiles']);
const { shore } = await collectWaterfront(values.features, (zone, x, y) =>
  controls.some(site => site.zone === zone && Math.abs(x - site.cell[0]) <= 1 && Math.abs(y - site.cell[1]) <= 1));

const round = value => value === undefined ? null : Number(value.toFixed(3));
function profileAt(edition, { zone, id, coastal }, x, y) {
  const candidates = edition.index.near(zone, x, y)
    .filter(piece => coastal || piece.waterId === id)
    .map(piece => ({ piece, distance: distanceTo(piece, x, y) }))
    .sort((a, b) => a.distance - b.distance);
  const nearest = candidates[0];
  if (!nearest) return null;
  const { piece: { x: startE, y: startN, span, width, wetWidth, height, level, waterId }, distance } = nearest;
  return { distance: round(distance), startE, startN, span, width, wetWidth, height, level, waterId };
}

function heights(edition, zone, x, y) {
  const open = edition.store.sample(zone, x, y, 'open');
  return { open: round(open), dsm: round(edition.store.sample(zone, x, y)),
    profiledOpen: round(edition.store.sampleWaterfront(zone, x, y, open)), l0: round(edition.l0(zone, x, y)) };
}

function sample(zone, x, y, offset) {
  return { offset, x: round(x), y: round(y), mask: raw.sampleWater(zone, x, y),
    raw: { open: round(raw.sample(zone, x, y, 'open')), dsm: round(raw.sample(zone, x, y)) },
    before: heights(before, zone, x, y), after: heights(after, zone, x, y) };
}

function section(piece) {
  const { zone, mx, my, ux, uy } = piece;
  const [lon, lat] = unproject(zone, mx, my);
  return { id: piece.id, x: round(mx), y: round(my), lon, lat, span: round(piece.span),
    before: profileAt(before, piece, mx, my), after: profileAt(after, piece, mx, my),
    samples: [-16, -12, -4, -0.01, 0.01, 4, 12, 24, 48].map(d =>
      sample(zone, mx - uy * d, my + ux * d, d)) };
}

const cubo = controls[0];
const portoShore = shore.filter(piece => piece.zone === 0 && piece.id === cubo.id && piece.ux > 0 &&
  piece.mx >= project(0, -8.61456, 41.14006)[0] && piece.mx <= project(0, -8.60963, 41.14058)[0] &&
  Math.abs(piece.my - cubo.y) < 80).sort((a, b) => b.mx - a.mx);
const output = {
  cuboSouth: Array.from({ length: 33 }, (_, i) => 8 - i * 4)
    .map(d => sample(cubo.zone, cubo.x, cubo.y + d, d)),
  portoQuay: portoShore.map(section),
  sites: controls.map(site => {
    const edge = shore.filter(piece => piece.zone === site.zone && piece.id === site.id &&
        (site.northBank === undefined || (piece.ux > 0) === site.northBank))
      .sort((a, b) => distanceTo(a, site.x, site.y) - distanceTo(b, site.x, site.y))[0];
    if (!edge) throw new Error(`Missing mapped shoreline for ${site.name}`);
    return { name: site.name, zone: site.zone, cell: site.cell, ...section(edge) };
  }),
};
const dump = JSON.stringify(output, null, 2) + '\n';
if (values.out) writeFileSync(values.out, dump);
else process.stdout.write(dump);
