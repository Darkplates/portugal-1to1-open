import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { tileOf } from '../../shared/geo.js';
import { samplePath } from '../../client/life/graph.js';
import { decodePath } from '../../client/life/transit.js';
import routes from '../../client/life/routes.generated.js';
import { clientReader } from './w354-r10-client.mjs';
import report from './rail-bridge-r24-results.json' with { type: 'json' };

onlyWithBake('the published corridors activate only with all their real Ground witness tiles', async t => {
  const contracts = report.cases.flatMap(row => row.lifeContract ? [row.lifeContract] : []);
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier === './rail-corridors-data.js' && context.parentURL?.endsWith('/rail-corridors.js?r24-contract')) {
        return { url: 'data:text/javascript,' + encodeURIComponent('export const railCorridors = ' + JSON.stringify(contracts)),
          shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  let MountedRailCorridors;
  try {
    ({ MountedRailCorridors } = await import('../../client/life/rail-corridors.js?r24-contract'));
  } finally { hook.deregister(); }
  const read = clientReader();
  for (const contract of contracts) {
    const mounted = new MountedRailCorridors(), tiles = new Map();
    for (const [e, n] of contract.witnesses) {
      const [x, y] = tileOf(0, e, n), key = `0/0/${x}/${y}`;
      if (!tiles.has(key)) tiles.set(key, await read(x, y));
    }
    for (const [key, payload] of tiles) mounted.add(key, payload);
    for (const running of contract.running) {
      const route = routes.find(row => row.id === running.route);
      const dir = running.direction, path = decodePath(route.paths[dir]);
      const middle = running.heads[Math.floor(running.heads.length / 2)][0];
      const at = samplePath(path, middle, {});
      mounted.fit(route.id, { path, dir }, middle, 5, at);
      assert.equal(at.railCorridor, contract.id, `missing active profile for ${contract.id}, direction ${dir}`);
      assert.ok(Number.isFinite(at.h));
    }
    for (const [key, payload] of tiles) {
      mounted.remove(key);
      assert.ok(![...mounted.active.values()].flat().some(row => row.id === contract.id));
      mounted.add(key, payload);
      assert.ok([...mounted.active.values()].flat().some(row => row.id === contract.id));
    }
    t.diagnostic(`${contract.id}: ${tiles.size} Ground tiles, ${contract.witnesses.length} paired rail witnesses, both directions active`);
  }
  assert.equal(contracts.length, 6);
});
