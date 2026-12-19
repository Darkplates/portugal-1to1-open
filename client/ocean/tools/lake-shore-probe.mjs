import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { buildTerrain, terrainSampler } from '../../ground/terrain.js';
import { drawdownShore, isInlandLake } from '../../ground/inland-shore.js';
import { drawdownWeight } from '../../ground/drawdown-material.js';
import { contains, ringBounds } from '../../ground/water-footprint.js';
import { AREA, LC } from '../../../shared/enums.js';
import { project, tileOf, zoneForLonLat } from '../../../shared/geo.js';
import { decodeTile } from '../../../shared/tilecodec.js';

const sites = {
  corvo: [-31.107, 39.702, 900],
  'sete-cidades': [-25.79, 37.86, 700],
  fogo: [-25.47, 37.765, 500],
  alqueva: [-7.455, 38.24, 700],
  pinhao: [-7.546, 41.19, 600],
};
const bake = new URL('../../../data/tiles-v10/', import.meta.url);
const baseline = '49e3ad7';
const landcoverNames = Object.fromEntries(Object.entries(LC).map(([name, value]) => [value, name]));
const developed = new Set([LC.RESIDENTIAL, LC.ROAD_SURFACE, LC.INDUSTRIAL]);

async function baselineFunctions() {
  const flag = '?lakeShoreBaseline';
  const hooks = registerHooks({
    load(url, context, next) {
      if (!url.endsWith(flag)) return next(url, context);
      const file = 'client/ground/' + new URL(url).pathname.split('/').at(-1);
      const source = execFileSync('git', ['show', `${baseline}:${file}`]);
      return { format: 'module', source, shortCircuit: true };
    },
  });
  try {
    const [shore, material] = await Promise.all([
      import('../../ground/inland-shore.js?lakeShoreBaseline'),
      import('../../ground/drawdown-material.js?lakeShoreBaseline'),
    ]);
    return [shore.drawdownShore, material.drawdownWeight];
  } finally { hooks.deregister(); }
}

function mappedShoreLength(tile) {
  let length = 0;
  for (const area of tile.areas.filter(isInlandLake)) for (const ring of area.rings) {
    for (let b = 0, a = ring.length - 2; b < ring.length; a = b, b += 2) {
      const x = ring[a], y = ring[a + 1], e = ring[b], n = ring[b + 1];
      if ((x === e && (x === 0 || x === tile.size)) || (y === n && (y === 0 || y === tile.size))) continue;
      length += Math.hypot(e - x, n - y);
    }
  }
  return length;
}

function audit(tile, step, outlines, sample, shore, profile, totals) {
  if (!shore && !outlines.length) return;
  const out = new Float32Array(3);
  const { size, landcover: { n, cls } } = tile;
  const cellArea = step ** 2;
  for (let y = step / 2; y < size; y += step) for (let x = step / 2; x < size; x += step) {
    const elevation = sample(x, y);
    const inside = outlines.some(shape => contains(shape, x, y));
    if (inside && elevation > Math.fround(145.7) && elevation < 152) totals.eligible += cellArea;
    if (!shore?.(x, y, out, 0)) continue;
    const mask = out[0];
    const height = Math.abs(out[2]) / mask;
    const freeboard = elevation - out[1] / mask;
    const weight = mask * profile(freeboard, height);
    if (freeboard >= 0) totals.weightedDry += weight * cellArea;
    if (weight <= 0.5) continue;
    totals.area += cellArea;
    if (inside) {
      totals.inside += cellArea;
      if (elevation > 152) totals.insideAboveFullSupply += cellArea;
      if (freeboard <= 0) totals.insideSubmerged += cellArea;
    }
    const cover = cls[Math.floor(y * n / size) * n + Math.floor(x * n / size)];
    totals.landcover[landcoverNames[cover]] = (totals.landcover[landcoverNames[cover]] ?? 0) + cellArea;
    if (developed.has(cover)) totals.developed += cellArea;
  }
}

function compareSite([lon, lat, radius], variants) {
  const zone = zoneForLonLat(lon, lat);
  const [e, n] = project(zone, lon, lat);
  const [west, south] = tileOf(0, e - radius, n - radius);
  const [east, north] = tileOf(0, e + radius, n + radius);
  const steps = [4, 2];
  const results = variants.map(() => steps.map(step =>
    ({ step, area: 0, inside: 0, insideAboveFullSupply: 0, insideSubmerged: 0, eligible: 0,
      developed: 0, weightedDry: 0, landcover: {} })));
  let tiles = 0, shoreLength = 0, payloads = 0;
  for (let ty = south; ty <= north; ty++) for (let tx = west; tx <= east; tx++) {
    const path = new URL(`${zone}/0/${tx}/${ty}.bin.gz`, bake);
    if (!existsSync(path)) continue;
    const tile = decodeTile(gunzipSync(readFileSync(path)));
    const outlines = tile.areas.filter(area => area.cls === AREA.WATER && area.id === -8988700)
      .map(area => ({ ...ringBounds(area.rings), rings: area.rings }));
    const sample = terrainSampler(tile);
    shoreLength += mappedShoreLength(tile);
    tiles++;
    if (buildTerrain(tile).meshes[0].attrs.aGroundShore) payloads++;
    for (const [i, [makeShore, profile]] of variants.entries()) {
      const shore = makeShore(tile, tile.size, 4);
      for (const [j, step] of steps.entries()) audit(tile, step, outlines, sample, shore, profile, results[i][j]);
    }
  }
  for (const variant of results) for (const row of variant) {
    row.outside = row.area - row.inside;
    row.weightedDry = Math.round(row.weightedDry);
    row.meanWidth = shoreLength ? +(row.weightedDry / shoreLength).toFixed(2) : null;
  }
  return { tiles, shoreLength: Math.round(shoreLength), payloads, before: results[0], after: results[1] };
}

if (!existsSync(new URL('manifest.json', bake))) {
  console.log('SKIP: tiles-v10 are absent');
} else {
  const variants = [await baselineFunctions(), [drawdownShore, drawdownWeight]];
  const results = Object.fromEntries(Object.entries(sites).map(([name, site]) => [name, compareSite(site, variants)]));
  console.log(JSON.stringify(results, null, 2));
  for (const name of ['corvo', 'sete-cidades', 'fogo']) {
    const site = results[name];
    assert.ok(site.before.every(row => row.area > 0) && site.after.every(row => row.area === 0));
    assert.equal(site.payloads, 0, name);
  }
  for (const [i, after] of results.alqueva.after.entries()) {
    assert.ok(after.outside <= 0.10 * after.area, 'Alqueva reaches outside full supply');
    const before = results.alqueva.before[i];
    assert.ok(after.inside >= 0.80 * before.inside, 'Alqueva loses its exposed schist');
  }
  for (const [i, after] of results.pinhao.after.entries()) {
    assert.equal(after.developed, 0, 'Pinhão soils a developed cell');
    assert.ok(after.area <= 0.20 * results.pinhao.before[i].area, 'Pinhão drawdown is too wide');
  }
}
