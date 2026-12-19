import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { test } from '../bake.mjs';
import { crossingRevision, crossingViews, inspectCrossings, scheduledRailViews } from './crossings-client.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { inspectWaiting, views as stopViews } from './waiting-client.mjs';
import { project } from '../../shared/geo.js';

const skip = !existsSync('data/tiles-v10/places.json');
const contactLimit = .3;
const ids = ['Alfa-Norte', 'CP-Porto-Aveiro'];
const edgarGroundGaps = [-128.77, -74.13, -50.53];

test('Round 17 verifies actual road and rail contact on the 18 original bridge views', { skip }, async t => {
  assert.equal(crossingViews.length, 18);
  const audits = await inspectCrossings([...crossingViews, ...scheduledRailViews]);
  for (const pose of scheduledRailViews) assert.ok(audits.find(r => r.view === pose.name).natural
    .some(r => r.id.startsWith(pose.service + '/')), pose.name);
  const bridges = Map.groupBy(audits, r => r.bridge);
  assert.equal(bridges.size, 9);
  for (const [bridge, views] of bridges) {
    if (bridge === 'ponte-sao-joao' || bridge === 'ponte-maria-pia') continue;
    const staged = views.flatMap(v => v.staged ?? []);
    assert.ok(staged.length > 0 && views.every(v => v.staged.length > 0), bridge);
    for (const direction of [-1, 1]) for (const role of ['car', 'bus'])
      assert.ok(staged.some(s => s.part === 'deck' && s.direction === direction && s.role === role), [bridge, role, direction].join('/'));
    for (const view of views) {
      assert.equal(view.parked, 0);
      for (const witness of [...view.staged, ...view.natural]) {
        assert.ok(!witness.missing && witness.wheels.length >= 2, JSON.stringify(witness));
        for (const { h, floor, authored, lateral } of witness.wheels) {
          if (floor === undefined && witness.source === 278457026 && witness.part === 'deck' &&
              edgarGroundGaps.some(s => Math.abs(witness.station - s) < .15) &&
              lateral <= 4 && Math.abs(h - authored) <= contactLimit) {
            t.diagnostic(`Ground pavement gap at Edgar Cardoso, station ${witness.station.toFixed(2)}, lateral distance ${lateral.toFixed(2)} m`);
            continue;
          }
          assert.ok(Number.isFinite(floor) && Math.abs(h - floor) <= contactLimit,
            JSON.stringify({ view: view.view, source: witness.source, station: witness.station, h, floor, authored }));
        }
      }
      t.diagnostic(`${view.view}: ${view.natural.length} live vehicles; ${view.staged.length} car and bus samples`);
    }
  }
  for (const [bridge, sources] of [
    ['ponte-do-freixo', [390157767, 839842700]], ['ponte-internacional-do-guadiana', [15235584]],
  ]) {
    const staged = bridges.get(bridge).flatMap(v => v.staged);
    for (const source of sources) for (const role of ['car', 'bus']) {
      assert.ok(staged.some(r => r.source === source && r.part !== 'deck' && r.role === role), [bridge, source, role].join('/'));
    }
  }
  const railway = bridges.get('ponte-sao-joao').flatMap(v => v.rail);
  assert.equal(railway.length, 64);
  const wheels = railway.flatMap(w => w.wheels);
  assert.equal(wheels.length, 256);
  assert.equal(wheels.filter(w => Number.isFinite(w.expected)).length, 256);
  assert.equal(wheels.filter(w => Number.isFinite(w.floor)).length, 256);
  for (const id of ids) for (const direction of [0, 1]) {
    const witnesses = railway.filter(r => r.id === id && r.direction === direction);
    assert.ok(witnesses.some(r => r.part === 'nearJoin') && witnesses.some(r => r.part === 'farJoin'), [id, direction].join('/'));
    assert.ok(witnesses.some(r => r.part === 'deck' && r.first < -550));
    assert.ok(witnesses.some(r => r.part === 'deck' && r.last > 550));
    const physical = witnesses.flatMap(r => r.wheels).filter(w => Number.isFinite(w.floor));
    assert.ok(physical.length >= 32, `Missing mounted railheads for ${id} direction ${direction}`);
    for (const r of witnesses) {
      assert.ok(r.maxCentre <= contactLimit && r.wheels.length === 4, JSON.stringify(r));
      for (const w of r.wheels) {
        if (w.expected !== undefined) assert.ok(Math.abs(w.h - w.expected) <= contactLimit, JSON.stringify({ id, direction, ...w }));
        if (w.floor !== undefined) assert.ok(Math.abs(w.h - w.floor) <= contactLimit, JSON.stringify({ id, direction, ...w }));
      }
    }
    t.diagnostic(`${id} direction ${direction}: ${witnesses.length} carriage samples`);
  }
  assert.equal(bridges.get('ponte-maria-pia').flatMap(v => v.rail).length, 0);
});

test('The Conceição Velha group clusters beside the mounted pole and keeps varied props after far LOD and culling',
  { skip }, async () => {
    const view = stopViews.find(v => v.name === 'bus-lisbon'), source = 12858913167;
    const closestStop = result => result.groups.find(g => g.source === source);
    await withBundle(true, async base => {
      const probe = await makeClientProbe(base);
      await probe(view, false, ({ life, tiles }) => {
        const near = inspectWaiting(life, view, tiles), group = closestStop(near);
        assert.equal(group.count, 5);
        assert.ok(group.pole && Math.max(...group.poleDistances) <= 2.7);
        assert.ok(group.poleDistances.reduce((sum, d) => sum + d, 0) / group.count < 2.3);
        assert.ok(near.passengerTriangles <= 3332);
        const hidden = life.civic.candidates.find(p => p.waiting?.source === source && p.submitted).pos;
        const { camera, origin } = life.ctx;
        const originalCamera = camera.position.toArray(), originalVisibility = life.isVisible;
        const [x, , z] = origin.local(hidden.e, hidden.n, hidden.h);
        const [dx, dz] = [camera.position.x - x, camera.position.z - z];
        const distance = Math.hypot(dx, dz);
        const refreshFrustum = () => {
          camera.updateMatrixWorld();
          life.projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
          life.frustum.setFromProjectionMatrix(life.projection);
        };
        try {
          camera.position.set(x + 55 * dx / distance, camera.position.y, z + 55 * dz / distance);
          refreshFrustum();
          life.isVisible = (p, r) => Math.hypot(p.e - hidden.e, p.n - hidden.n) >= .04 && originalVisibility(p, r);
          life.updateModels(0);
          const far = inspectWaiting(life, view, tiles, 85), seen = closestStop(far);
          assert.equal(seen.count, 4);
          assert.equal(seen.far, 4);
          assert.ok(seen.props.filter(p => p === 4).length <= 1);
        } finally {
          camera.position.set(...originalCamera);
          refreshFrustum();
          life.isVisible = originalVisibility;
        }
      });
    }, { baseRevision: crossingRevision, transitSurfaces: true, landscape: true }); // props/faro-street.js imports landscape (W357 tiers2)
  });

test('Life loads Lisbon waiting figures and scheduled rail without the newer optional bridge profiles',
  { skip }, async () => {
    await withBundle(true, async base => {
      const adapter = new URL('client/landmarks/bridge-line-profile.js', base);
      const file = readFileSync(adapter, 'utf8');
      const entry = 'export function bridgeTrafficProfile(zone, wayId) {';
      assert.ok(file.includes(entry));
      writeFileSync(adapter, file.replace(entry, entry + '\n  if ([14262188, 278457026].includes(wayId)) return undefined;'));
      const probe = await makeClientProbe(base);
      const rail = scheduledRailViews[0], [e, n] = project(0, rail.lon, rail.lat);
      const expected = Date.parse(rail.date + 'T00:00:00Z') / 1000 + rail.time * 3600;
      const { collectTransit } = await import(new URL('client/life/transit.js', base));
      const view = stopViews.find(v => v.name === 'bus-lisbon');
      await probe(view, false, ({ life }) => {
        assert.ok(life.civic.candidates.some(p => p.waiting?.kind === 'bus' && p.submitted));
        const services = life.landTransit.filter(s => s.id === rail.service);
        assert.ok(collectTransit(services, expected, { zone: 0, e, n }, 440).length > 0);
      });
    }, { baseRevision: crossingRevision });
  });
