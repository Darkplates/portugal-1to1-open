import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { tileOf } from '../../shared/geo.js';
import { TILE_SIZE } from '../../shared/enums.js';
import { VASCO_VIADUCT, bridgeLightPlan } from '../../client/landmarks/bridge-light-plans.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { ROAD_LIFT } from '../../client/ground/roads.js';
import { roadWidth } from '../../client/ground/styles.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';

const v10 = 'data/tiles-v10';
const motorway = 405372510;
const { axis, range, blend } = bridgeTrafficProfile(0, motorway);
const { e, n, de, dn } = axis;
const size = TILE_SIZE[0];
const world = (x, z) => [e + x * de + z * dn, n + x * dn - z * de];
const local = (x, y) => [de * (x - e) + dn * (y - n), dn * (x - e) - de * (y - n)];
const mix = (a, b, t) => a + (b - a) * t;
const round = value => Math.round(value * 1000) / 1000;

function rampSegments(dir) {
  const cells = new Set(), read = tileReader(v10);
  const start = dir < 0 ? range[0] - blend : range[1];
  const end = dir < 0 ? range[0] : range[1] + blend;
  for (let x = start; x <= end; x += 25) {
    const i = VASCO_VIADUCT.findIndex(([station]) => station >= x);
    const [a, , b] = VASCO_VIADUCT[i - 1], [c, , d] = VASCO_VIADUCT[i];
    const offset = mix(b, d, (x - a) / (c - a));
    for (const z of [-34, 0, 34]) cells.add(tileOf(0, ...world(x, offset + z)).join('/'));
  }
  const result = [];
  for (const cell of cells) {
    const [x, y] = cell.split('/').map(Number);
    const tile = read(0, x, y);
    for (const source of tile?.roads ?? []) {
      if (bridgeTrafficProfile(0, source.id)?.axis !== axis) continue;
      const { road } = profiledBridgeRoad(tile, source);
      const halfWidth = roadWidth(road, 'road') / 2;
      for (let i = 1; i < road.z.length; i++) {
        const [a, u] = local(x * size + road.pts[2 * i - 2], y * size + road.pts[2 * i - 1]);
        const [b, v] = local(x * size + road.pts[2 * i], y * size + road.pts[2 * i + 1]);
        if (Math.abs(b - a) < 1e-4) continue;
        result.push({ a, b, u, v, low: road.z[i - 1], high: road.z[i], halfWidth, way: road.id });
      }
    }
  }
  return result;
}

/**
 * Generate static lamp samples because the distant lamp batch can be visible
 * before its L0 road tiles load. Regenerate after a relevant road profile edit.
 */
export function vascoRampSamples() {
  const west = rampSegments(-1), east = rampSegments(1);
  const lamps = bridgeLightPlan('ponte-vasco-da-gama').filter(lamp => lamp.kind === 'deck');
  const samples = [];
  for (const [index, { x }] of lamps.entries()) {
    if (x >= range[0] && x <= range[1] || x <= range[0] - blend || x >= range[1] + blend) continue;
    const side = index % 2 ? 1 : -1;
    const hits = (x < 0 ? west : east)
      .filter(({ a, b }) => x >= Math.min(a, b) && x <= Math.max(a, b))
      .map(({ a, b, u, v, low, high, halfWidth, way }) => {
        const t = (x - a) / (b - a);
        const z = mix(u, v, t), h = mix(low, high, t) + ROAD_LIFT;
        const shoulder = z + side * (halfWidth - .35) * Math.hypot(1, (v - u) / (b - a));
        return { z, h, shoulder, way };
      });
    assert.ok(new Set(hits.map(hit => hit.way)).size >= 2, 'Two carriageways at station ' + x);
    hits.sort((a, b) => side * (b.z - a.z));
    const { h, shoulder, way } = hits[0];
    samples.push({ index, x, surface: round(h), z: round(shoulder), way });
  }
  return samples;
}

if (import.meta.main) {
  const rows = vascoRampSamples().map(({ index, surface, z }) => `  [${index}, ${surface}, ${z}],`);
  if (process.argv[2] === '--write') {
    const file = new URL('../../client/landmarks/vasco-ramp-lamps.js', import.meta.url);
    writeFileSync(file, ['// Generated from the two v10 carriageways by test/landmarks/vasco-ramp-samples.mjs.',
      '// Rows are [deck light index, Ground surface height, bridge-local z], in metres.',
      '// The outside ramp lamps retain their surveyed positions in bridge-light-plans.js.',
      'export const VASCO_RAMP_LAMPS = [', ...rows, '];', ''].join('\n'));
  } else console.log(rows.join('\n'));
}
