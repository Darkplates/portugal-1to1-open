import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { RF, ROAD } from '../../shared/enums.js';
import { addParkedCars } from '../../client/props/parking.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { bridgeStation } from '../../client/landmarks/bridge-decks.js';
import routes from '../../client/life/routes.generated.js';
import { decodePath } from '../../client/life/transit.js';
import { bridgeViews, inspectBridges, scheduledTrainView } from './bridge-traffic-client.mjs';

const tolerance = .3;

test('Parking admits a residential road and excludes the same road flagged as a bridge', () => {
  const road = { cls: ROAD.RESIDENTIAL, id: 33, width: 7, pts: [32, 256, 480, 256], z: [70, 70] };
  const count = flags => {
    let cars = 0;
    addParkedCars({ zone: 0, x: 0, y: 0, roads: [{ ...road, flags }] }, 512, () => { cars++; return true; });
    return cars;
  };
  assert.ok(count(0) > 0);
  assert.equal(count(RF.BRIDGE), 0);
});

test('Both Alfa-Sul paths enter the existing tunnel mask at the Almada rail join', () => {
  const { axis, range: [, end], blend } = bridgeTrafficProfile(0, 22281159);
  for (const route of routes.find(r => r.id === 'Alfa-Sul').paths) {
    const { points, hidden } = decodePath(route);
    const mask = [];
    for (let i = 0; i < hidden.length; i++) {
      const s = bridgeStation(axis, points[3 * i], points[3 * i + 1]);
      if (s > end && s < end + blend) mask.push(hidden[i]);
    }
    assert.ok(mask.length > 10);
    assert.ok(mask.every(Boolean));
  }
});

test('Bridge traffic meshes meet the current deck at the original camera poses and on both travel directions',
  { skip: !existsSync('data/tiles-v10/places.json') }, async t => {
    const audits = await inspectBridges([...bridgeViews, scheduledTrainView]);
    const byBridge = Map.groupBy(audits, r => r.bridge);
    assert.equal(byBridge.size, 5);
    for (const [bridge, views] of byBridge) {
      const deck = views.flatMap(v => v.witnesses).filter(r => r.key.includes('/deck/'));
      for (const direction of [-1, 1]) for (const role of ['car', 'bus'])
        assert.ok(deck.some(r => r.role === role && r.key.endsWith('/' + direction)), [bridge, role, direction].join('/'));
      if (bridge === 'ponte-dom-luis-i') for (const kind of ['upperWalker', 'lowerWalker']) for (const direction of [-1, 1])
        assert.ok(deck.some(r => r.key === [kind, 'deck', direction].join('/')), [kind, direction].join('/'));
    }
    for (const { view, bridge, rows, witnesses, railway, parked, tramsUnder } of audits) {
      for (const r of rows) assert.ok(Math.abs(r.residual) <= tolerance, JSON.stringify({ view, ...r }));
      for (const r of witnesses) {
        assert.ok(!r.missing, JSON.stringify({ view, ...r }));
        if (r.key.includes('/deck/')) assert.equal(r.supported, r.wheels, JSON.stringify({ view, ...r }));
        if (r.supported) assert.ok(Number.isFinite(r.residual) && Math.abs(r.residual) <= tolerance,
          JSON.stringify({ view, ...r }));
      }
      for (const r of railway) {
        assert.equal(r.supported, 4, JSON.stringify({ view, ...r }));
        assert.ok(Number.isFinite(r.residual) && r.residual <= tolerance && r.centre.maximum <= tolerance,
          JSON.stringify({ view, ...r }));
      }
      for (const r of parked) assert.equal(r.permitted, true, JSON.stringify({ view, ...r }));
      for (const r of tramsUnder) assert.ok(Math.abs(r.contact - r.routeDatum) <= tolerance,
        JSON.stringify({ view, ...r }));
      t.diagnostic(`${view}: ${rows.length} scheduled contacts, ${witnesses.length} road and foot witnesses, ${railway.length} rail witnesses`);
    }
    for (const [bridge, parts] of [
      ['ponte-dom-luis-i', ['nearJoin', 'deck', 'farJoin']],
      ['ponte-25-de-abril', ['nearJoin', 'deck']],
    ]) {
      const rail = byBridge.get(bridge).flatMap(v => v.railway);
      for (const part of parts) for (const direction of [0, 1])
        assert.ok(rail.some(r => r.part === part && r.direction === direction), [bridge, part, direction].join('/'));
    }
    const alfa = audits.find(r => r.view === scheduledTrainView.name).rows.filter(r => r.role === 'Alfa-Sul');
    assert.ok(alfa.length >= 5);
    assert.ok(alfa.every(r => Math.abs(r.h - 73.16) <= tolerance));
    const approaches = audits.flatMap(r => r.witnesses);
    for (const [sources, minimum] of [[[683823411, 438739985], 1], [[31572903], 3], [[98835848], 2]]) {
      for (const role of ['car', 'bus']) for (const direction of [-1, 1]) {
        const samples = approaches.filter(r => r.role === role && sources.includes(r.source) && r.supported === r.wheels &&
          r.key.split('/')[2] === String(direction));
        assert.ok(new Set(samples.map(r => r.key)).size >= minimum,
          `Missing ${role} contacts for approach ${sources.join('/')} in direction ${direction}`);
      }
    }
    for (const [bridge, pairs] of [
      ['ponte-vasco-da-gama', ['405372511/344085224', '1330620356/405372510', '29104538/405372511', '405372510/344085225']],
      ['ponte-do-infante', ['95119706/49982592', '173072164/173072135', '49982592/14327274', '173072170/173072164']],
    ]) {
      const links = byBridge.get(bridge).flatMap(v => Object.entries(v.connections));
      for (const pair of pairs) assert.ok(links.some(([key, r]) => key.startsWith(pair + '/') &&
        r.connected === r.nodes && r.maxRoadGap <= tolerance), [bridge, pair].join('/'));
    }
    assert.ok(audits.flatMap(r => r.tramsUnder).some(r => r.id === '15E' && r.contact < 11));
  });
