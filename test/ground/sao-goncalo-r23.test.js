import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { tileOf } from '../../shared/geo.js';
import { SAO_GONCALO_DECK, saoGoncaloApproaches } from '../../client/ground/sao-goncalo-approaches.js';

// Exercise the integration promised by the restoration, using the same
// contact registry, landmark build and tile worker as the normal client.
const controls = new URL('../../client/landmarks/norte/bridge-contacts.js', import.meta.url).href;
registerHooks({ load(url, ctx, next) {
  const result = next(url, ctx);
  if (url !== controls) return result;
  const text = result.source.toString();
  const pattern = /(id: 'ponte-sao-goncalo', ways: \[150016241\],\s+span: \[-34\.397, 34\.392\], height: )\d+(?:\.\d+)?/;
  assert.match(text, pattern);
  return { ...result, source: text.replace(pattern, `$1${SAO_GONCALO_DECK}`) };
} });

const { profiledBridgeRoad } = await import('../../client/ground/bridge-roads.js');
const { activeLandmarkApproaches, landmarkApproaches } = await import('../../client/ground/bridge-approach-grades.js');
const { bridgeHit } = await import('./bridge-contact-cameras.mjs');
const { readBridgeTile, tilesForBridge } = await import('./bridge-contact-screen.mjs');
const { makeCorridorProbe } = await import('./bridge-r22-evidence.mjs');
const { bridgeGradeProfile } = await import('../../client/landmarks/bridge-decks.js');
const { mountedContacts, selectedScreen } = await import('../landmarks/bridge-contact-r26.mjs');

const root = 'data/tiles-v10';
const requireBake = { skip: !existsSync(`${root}/manifest.json`) && 'The v10 bake is unavailable' };

test('the raised banks stay inactive while the landmark registry has the lower deck', () => {
  const lower = activeLandmarkApproaches((_zone, id) => id === 150016241 ? { profile: [[-34, 68.30], [34, 68.30]] } : undefined);
  assert.ok(saoGoncaloApproaches.every(([id]) => !lower.has(id)));
});

test('São Gonçalo approaches use the restored deck level on both banks', requireBake, async t => {
  assert.deepEqual(bridgeGradeProfile('ponte-sao-goncalo').map(([, h]) => h), [72.22, 72.22]);
  const record = selectedScreen().rows.find(row => row.id === 150016241);
  const { full } = mountedContacts(record);
  assert.ok(full.probes >= 54 && full.missing === 0 && full.max < 0.025);
  const probe = makeCorridorProbe();
  let max = 0, contacts = 0;
  const bankGrades = { west: 0, east: 0 };
  for (const [id, points] of saoGoncaloApproaches) {
    assert.ok(landmarkApproaches.has(id));
    const raw = readBridgeTile(root, [...tilesForBridge(0, points)][0]).roads.find(road => road.id === id);
    const observation = await probe({ zone: 0, id, points, half: raw.width / 2 }, false, { dense: true,
      details: p => { if (p.ground > p.expected + 0.08 || p.pavement === undefined) t.diagnostic(`${id} ${JSON.stringify(p)}`); } });
    t.diagnostic(`${id} ${JSON.stringify(observation)}`);
    contacts += observation.rays - observation.missing;
    for (let i = 1; i < points.length; i++) {
      const [x, y, a] = points[i - 1], [ex, ny, b] = points[i];
      const slope = Math.abs(b - a) / Math.hypot(ex - x, ny - y);
      max = Math.max(max, slope);
      const bank = x < 4615 ? 'west' : 'east';
      bankGrades[bank] = Math.max(bankGrades[bank], slope);
    }
    assert.ok(observation.missing === 0 && observation.terrainAboveM <= 0.07, JSON.stringify({ id, observation }));
  }
  for (const [e, n, ids] of [[4587.62, 177755.21, [1241658640, 1276613691]], [4643.26, 177714.76, [150016239]]]) {
    const tile = readBridgeTile(root, `0/${tileOf(0, e, n).join('/')}`);
    for (const id of ids) assert.ok(Math.abs(bridgeHit(tile, id, e, n).h + 0.05 - SAO_GONCALO_DECK) < 0.01);
    const span = tile.roads.find(road => road.id === 150016241);
    const owned = profiledBridgeRoad(tile, span).ownershipParts.filter(part => part.owner);
    assert.ok(owned.length && owned.every(part => part.road.z.every(h => Math.abs(h + 0.05 - SAO_GONCALO_DECK) < 0.001)));
    const lowerPath = tile.roads.find(road => road.id === 337175232 || road.id === 337175225);
    assert.equal(profiledBridgeRoad(tile, lowerPath), undefined);
  }
  t.diagnostic(`${contacts} supported approach rays; west ${(bankGrades.west * 100).toFixed(2)}%, east ${(bankGrades.east * 100).toFixed(2)}%.`);
  assert.ok(max < 0.15 && contacts > 100);
});
