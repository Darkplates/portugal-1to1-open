import assert from 'node:assert/strict';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { tileOf } from '../../shared/geo.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { railheadPair } from '../../client/life/rail-corridors.js';
import { railBridgeProfiles } from '../../client/ground/rail-bridge-grades-data.js';
import { clientReader } from './w354-r10-client.mjs';
import { railwayCases, surveyCorridor } from './rail-bridge-r24-survey.mjs';

function mountedGround() {
  const load = clientReader(), cache = new Map();
  return async (e, n) => {
    const [x, y] = tileOf(0, e, n), key = `${x}/${y}`;
    if (!cache.has(key)) {
      const tile = await load(x, y);
      const meshOnly = { ...tile, terrain: undefined };
      const select = (...keys) => mesh => keys.includes(mesh.key) ? [0, mesh.indices.length] : undefined;
      const steel = laneSurface(tile, null, select('gnd.rail'), Infinity);
      const surface = laneSurface(meshOnly, null, select('gnd.terrain', 'gnd.water', 'gnd.asphalt',
        'gnd.calcada', 'gnd.sett', 'gnd.kerb', 'gnd.dirt'));
      const terrain = laneSurface(meshOnly, null, select('gnd.terrain'), Infinity);
      const water = laneSurface(meshOnly, null, select('gnd.water'), Infinity);
      const asphalt = laneSurface(meshOnly, null, select('gnd.asphalt'));
      cache.set(key, { steel, surface, terrain, water, asphalt });
    }
    return cache.get(key);
  };
}

for (const id of [493318801, 88507572, 88540343, 88507534, 88508986, 98935720]) {
  onlyWithBake(`rail bridge ${id} meets its rail and swept-body contract in the worker mesh`, async t => {
    const ground = mountedGround(), gauge = id === 493318801 ? 1 : 1.668;
    const profiles = railBridgeProfiles.filter(row => row.corridor === id && !row.sharedRoad &&
      ![123020859, 559724243, 99511377, 1490384254].includes(row.id));
    let railError = 0, bodyMargin = Infinity, bodyWitness, peak = 0, roadGap = 0, count = 0;
    const source = railwayCases.find(p => p.id === id);
    for (const { points, id: way } of profiles) for (let i = 1; i < points.length; i++) {
      const [x, y, h] = points[i - 1], [ex, ny, nh] = points[i];
      const de = ex - x, dn = ny - y, length = Math.hypot(de, dn);
      if (length < 0.05) continue;
      const e = (x + ex) / 2, n = (y + ny) / 2, head = (h + nh) / 2 + 0.175;
      const bankDistance = Math.min(...source.terminals.map(p => Math.hypot(e - p.east, n - p.north)));
      const mount = await ground(e, n);
      const pair = railheadPair(mount.steel ?? (() => undefined), e, n, de, dn, head, gauge);
      for (const [j, observed] of pair.entries()) {
        assert.ok(Number.isFinite(observed), `missing head at ${e}, ${n}`);
        railError = Math.max(railError, Math.abs(observed - head));
        assert.ok(Math.abs(observed - head) < 0.028, `head at ${e}, ${n}: ${observed}, expected ${head}`);
        const side = (j ? 1 : -1) * gauge / 2;
        const px = e - side * dn / length, py = n + side * de / length;
        const reader = await ground(px, py);
        const floor = Math.max(reader.terrain?.(px, py, head) ?? -Infinity, reader.water?.(px, py, head) ?? -Infinity);
        assert.ok(floor <= observed + 0.02, `buried steel on ${way} at ${px}, ${py}: ${floor} above ${observed}`);
      }
      for (const side of [-1.5, 0, 1.5]) {
        const px = e - side * dn / length, py = n + side * de / length;
        const reader = await ground(px, py);
        const top = reader.surface(px, py, -Infinity);
        const margin = head + 0.53 - top;
        if (margin < bodyMargin) {
          bodyMargin = margin;
          bodyWitness = [px, py, head, top];
        }
        assert.ok(head + 0.53 > top, `body obstruction at ${px}, ${py}: ${top} above head ${head}`);
        if (way === 493318801 && bankDistance > 3) {
          const asphalt = reader.asphalt?.(px, py, -Infinity);
          roadGap = Math.max(roadGap, Math.abs(head - asphalt - 0.025));
        }
      }
      if (way === id) {
        const below = Math.max(mount.terrain?.(e, n, head) ?? -Infinity, mount.water?.(e, n, head) ?? -Infinity);
        assert.ok(Number.isFinite(below));
        peak = Math.max(peak, head - 0.175 - below);
      }
      count += 2;
    }
    if (id === 493318801) assert.ok(roadGap < 0.035, `shared road/head separation error of ${roadGap} m`);
    const required = new Map([[88507534, 4.12], [98935720, 4.12], [493318801, 4.12]]).get(id);
    if (required) assert.ok(peak >= required);
    assert.ok(count > 120);
    t.diagnostic(JSON.stringify({ id, count, railError, bodyMargin, bodyWitness, roadGap, peak }));
  });
}

onlyWithBake('the two shoulder witnesses clear the lower carriage rectangle at all thirteen stations', async t => {
  const ground = mountedGround();
  for (const [id, near, old] of [[88507572, 150883.081, -0.140], [88540343, 77592.2, -0.186]]) {
    const row = railwayCases.find(p => p.id === id);
    const axis = surveyCorridor(row);
    const photo = axis.sample(near);
    let margin = Infinity;
    for (let i = -6; i <= 6; i++) {
      const q = axis.sample(near + i * 1.65);
      const mount = await ground(q.e, q.n);
      const expected = q.track.h + 0.175, gauge = 1.668;
      const heads = railheadPair(mount.steel, q.e, q.n, q.de, q.dn, expected, gauge);
      assert.ok(heads.every(Number.isFinite));
      for (const across of [-1.5, 0, 1.5]) {
        const e = photo.e + i * 1.65 * photo.de - across * photo.dn;
        const n = photo.n + i * 1.65 * photo.dn + across * photo.de;
        const probe = await ground(e, n);
        const height = Math.min(...heads) + 0.53;
        margin = Math.min(margin, height - probe.surface(e, n, -Infinity));
      }
    }
    assert.ok(margin > 0.06, `${id} lower carriage margin ${margin}`);
    t.diagnostic(JSON.stringify({ id, lifeBeforeM: old, rectangleAfterM: margin }));
  }
});

onlyWithBake('the Vouga running heads stay continuous at both deck mouths and the south road fork', async () => {
  const ground = mountedGround(), axis = surveyCorridor(railwayCases.find(p => p.id === 493318801));
  for (const [station, datum] of [[axis.lo, 20.105], [axis.hi, 18.695], [axis.lo - 34.8, 21.3]]) {
    let previous;
    for (const offset of [-0.5, -0.25, -0.12, -0.03, 0.03, 0.12, 0.25, 0.5]) {
      const q = axis.sample(station + offset), mount = await ground(q.e, q.n);
      const pair = railheadPair(mount.steel, q.e, q.n, q.de, q.dn, datum, 1);
      assert.ok(pair.every(Number.isFinite), `missing head ${station} + ${offset}`);
      if (previous) for (let i = 0; i < 2; i++) {
        assert.ok(Math.abs(pair[i] - previous[i]) < 0.035, `step at ${station} + ${offset}`);
      }
      previous = pair;
    }
  }
});
