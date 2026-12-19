import assert from 'node:assert/strict';
import test from 'node:test';
import { buildProps, buildYardProps } from '../../client/props/build.js';
import { instanceBatchKey, mergeTileInstances } from '../../client/workers/merge.js';
import { buildTilePayload, listenForTiles } from '../../client/workers/tile-worker.js';
import { yardFixture } from '../props/yard-fixtures.mjs';
import { scopedWorker } from './urban-cache-fixture.mjs';

const controls = [['Glória do Ribatejo', 48, 9], ['Ervedosa do Douro', 26, 9], ['Santarém', 1, 0]];
const byModel = batches => new Map(batches.map(batch => [instanceBatchKey(batch), batch]));
const isHorta = batch => batch.model.startsWith('horta-');
const count = batches => batches.reduce((total, batch) => total + batch.matrices.length / 16, 0);

for (const [site, trees, plots] of controls) {
  test(`${site}: the real worker transfers the expected yards once, in both L0 paths`, async t => {
    const edition = Number(process.env.PT_YARD_TILE_EDITION ?? 8);
    const fixture = yardFixture(site, edition);
    if (!fixture) return t.skip(`v${edition} yard control tile is unavailable`);
    const { tile, opts } = fixture;
    const source = new Map([tile, ...opts.neighbours].map(owner => [`0/0/${owner.x}/${owner.y}`, owner]));
    const worker = scopedWorker(listenForTiles, ({ key }) => structuredClone(source.get(key) ?? null));
    const request = { zone: 0, level: 0, x: tile.x, y: tile.y, key: `0/0/${tile.x}/${tile.y}`,
      quality: 'high', time: 16, pluginIds: [], profile: true };

    const full = await worker.run(request);
    const base = await worker.run({ ...request, baseOnly: true });
    const extension = await worker.run({ ...request, extension: true });
    for (const reply of [full, base, extension]) assert.equal(reply.type, 'tile', reply.message);

    const expectedYards = mergeTileInstances(buildYardProps(tile, opts).instances);
    assert.equal(count(expectedYards.filter(batch => !isHorta(batch))), trees);
    if (edition === 8) assert.equal(count(expectedYards.filter(isHorta)), plots);
    assert.deepEqual(base.payload.instances, expectedYards);
    assert.deepEqual(extension.payload.instances, mergeTileInstances(buildProps(tile, { ...opts, yards: false }).instances));
    const combined = mergeTileInstances([...extension.payload.instances, ...base.payload.instances]);
    assert.deepEqual(byModel(full.payload.instances), byModel(combined));
    assert.ok(!extension.payload.instances.some(isHorta));
    assert.ok(base.payload.instances.filter(isHorta).length <= 2);
    for (const { model, matrices } of combined) {
      const positions = new Set();
      for (let i = 12; i < matrices.length; i += 16) {
        const position = `${matrices[i]},${matrices[i + 1]},${matrices[i + 2]}`;
        assert.ok(!positions.has(position), `${model} has two instances at ${position}`);
        positions.add(position);
      }
    }
    assert.deepEqual(full.payload.colliders, base.payload.colliders);
    assert.equal(extension.payload.colliders, undefined);
    for (const phase of ['build.infill', 'build.urbanPlanRuns', 'build.infillShared', 'prepare.infill']) {
      assert.equal(extension.profile.timings[phase], undefined, phase);
    }
  });
}

test('Glória horta builds reuse the injected owner plan and the extension performs no planning', async t => {
  const fixture = yardFixture('Glória do Ribatejo');
  if (!fixture) return t.skip('v8 yard control tile is unavailable');
  const { tile, opts } = fixture;
  const request = { zone: tile.zone, level: 0, x: tile.x, y: tile.y, neighbours: opts.neighbours,
    quality: 'high', pluginIds: [], time: 11 };
  const modules = { buildings: { buildBuildings() { return []; } }, props: { buildProps, buildYardProps } };
  let runs = 0;
  const plan = () => { runs++; return opts.infillPlan; };
  const build = flags => buildTilePayload({ ...request, ...flags }, tile, modules,
    undefined, undefined, undefined, plan);
  const full = await build({});
  assert.equal(runs, 1);
  const base = await build({ baseOnly: true });
  assert.equal(runs, 2);
  const extension = await build({ extension: true });
  assert.equal(runs, 2);
  assert.equal(count(full.instances.filter(isHorta)), 9);
  assert.deepEqual(full.instances.filter(isHorta), base.instances.filter(isHorta));
  assert.ok(!extension.instances.some(isHorta));
});
