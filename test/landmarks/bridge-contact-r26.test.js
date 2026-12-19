import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { project } from '../../shared/geo.js';
import { bridgeTrafficProfile } from '../../client/landmarks/bridge-line-profile.js';
import { AROUCA_CONTACT } from '../../client/landmarks/bridge-contact-surveys.js';
import { bridgeDeckHeight, bridgeGradeProfile, bridgeStation } from '../../client/landmarks/bridge-decks.js';
import { fitDamSurface, DAM_SITES } from '../../client/landmarks/norte/dam-sites.js';
import { build as buildNorte } from '../../client/landmarks/norte/build.js';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { aroucaDeckPoint } from '../../client/landmarks/norte/w286-structures.js';
import { profiledBridgeRoad } from '../../client/ground/bridge-roads.js';
import { measureBridgeMeshes } from '../ground/bridge-contact-mesh.mjs';
import { readBridgeTile } from '../ground/bridge-contact-screen.mjs';
import { mountedContacts, selectedScreen } from './bridge-contact-r26.mjs';

const bake = 'data/tiles-v10';
const requireBake = { skip: !existsSync(bake + '/manifest.json') && 'The v10 bake is unavailable' };
const eiffelRoad = 37614814;
const eiffelRail = 421326648;
const application = new Set([34509032, 447493944, 813680468, 127631419, eiffelRoad,
  eiffelRail, 171894084, 183404427, 1346335316]);
let screen;
function scan() {
  return screen ??= selectedScreen();
}

test('surveyed grade covers both banks and the mounted physical contact across every available model tier', requireBake, () => {
  for (const row of scan().rows) {
    if (!application.has(row.id)) continue;
    if (row.id !== 813680468) assert.ok(bridgeTrafficProfile(0, row.id), String(row.id));
    assert.ok(row.step.m < .002, JSON.stringify(row.step));
    assert.ok(row.spike.m < .005 || row.id === 813680468 && row.spike.vertical / row.spike.span < .21,
      JSON.stringify(row.spike));
    for (const tier of [0, 1, 2]) {
      const { center, full, cost } = mountedContacts(row, tier);
      assert.ok(center.probes > 20 && center.missing === 0 && center.max < .025,
        JSON.stringify({ id: row.id, tier, center }));
      // Eiffel's L0 pavement on Ground carries the shoulder outside
      // the metal slab. The mechanical rails run on the separate floor.
      if (row.id !== eiffelRoad) assert.ok(full.missing === 0 && full.max < .025,
        JSON.stringify({ id: row.id, tier, full }));
      assert.ok(cost.draws <= 7 && cost.triangles < 10000);
    }
  }
});

test('the Ground running surface covers the Eiffel lanes, track heads and road bridge in Regua', requireBake, () => {
  const parts = scan().rows.filter(({ id }) => [eiffelRoad, eiffelRail, 1346335316].includes(id));
  for (const { id, mesh } of measureBridgeMeshes({ rows: parts }, bake).rows) {
    assert.ok(mesh.tested >= 270 && mesh.unsupported === 0 && mesh.max.m < .06, JSON.stringify({ id, mesh }));
  }
});

test('the recalibrated Regua and Amarante decks carry every surveyed contact',
  requireBake, () => {
    for (const [id, probes, triangles, draws] of [[150016241, 60, 552, 7], [93750325, 228, 4860, 2]]) {
      const row = scan().rows.find(way => way.id === id);
      assert.deepEqual(bridgeTrafficProfile(0, id).bridge.ids, [id]);
      const { full, cost } = mountedContacts(row);
      assert.equal(full.probes, probes);
      assert.equal(full.missing, 0);
      assert.ok(full.max < .01, JSON.stringify(full));
      assert.ok(cost.triangles <= triangles);
      assert.equal(cost.draws, draws);
    }
  });

test('authored joins share the same heights at the original v10 nodes without allowing approach ownership', requireBake, () => {
  const joins = [
    ['0/167/319', 34509032, 1427393177], ['0/-58/304', 1426102939, 1426102937],
    ['0/-58/304', 1426102937, 1426102936], ['0/64/320', 127631419, 1424661539],
    ['0/-17/430', 183404427, 141790606], ['0/-17/430', 183404427, 183404426],
    ['0/83/-551', 171894084, 171894073], ['0/83/-551', 171894084, 171894077],
    ['0/57/322', 46986280, 31567550], ['0/57/322', 46986280, 826459178],
    ['0/-112/439', 421326648, 225287839], ['0/-112/440', 421326648, 421326645],
  ];
  for (const [key, a, b] of joins) {
    const tile = readBridgeTile(bake, key);
    const roads = tile.roads.filter(road => road.id === a || road.id === b);
    const before = roads.map(road => [...road.z]);
    const resolved = roads.map(source => profiledBridgeRoad(tile, source));
    const common = [];
    for (const left of resolved.filter(row => row.road.id === a)) {
      for (const right of resolved.filter(row => row.road.id === b)) {
        const { pts, z } = left.road, other = right.road;
        for (let i = 0; i < z.length; i++) for (let j = 0; j < other.z.length; j++) {
          if (pts[2 * i] === other.pts[2 * j] && pts[2 * i + 1] === other.pts[2 * j + 1]) {
            common.push(Math.abs(z[i] - other.z[j]));
          }
        }
      }
    }
    assert.ok(common.length && Math.max(...common) < .002, JSON.stringify({ a, b, common }));
    for (const source of roads) {
      if (!bridgeTrafficProfile(0, source.id).bridge) {
        assert.ok(profiledBridgeRoad(tile, source).parts.every(part => !part.owner), String(source.id));
      }
      assert.equal(profiledBridgeRoad(tile, { ...source, id: -20 }), undefined);
    }
    assert.deepEqual(roads.map(road => [...road.z]), before);
  }
});

test('the steepest surveyed approach corrections improve their existing v10 grades', requireBake, () => {
  for (const [id, key, ceiling] of [
    [25410767, '0/-59/305', .33], [31567548, '0/57/322', .23],
    [183404426, '0/-17/430', .28], [31567550, '0/57/322', .13], [826459178, '0/57/322', .09],
  ]) {
    const tile = readBridgeTile(bake, key);
    const raw = tile.roads.find(road => road.id === id);
    const { parts } = profiledBridgeRoad(tile, raw);
    const maxSlope = roads => Math.max(...roads.flatMap(({ pts, z }) => Array.from(z, (height, i) => {
      if (!i) return 0;
      const length = Math.hypot(pts[2 * i] - pts[2 * i - 2], pts[2 * i + 1] - pts[2 * i - 1]);
      return length > .03 ? Math.abs(height - z[i - 1]) / length : 0;
    })));
    const grade = maxSlope(parts.filter(part => part.graded).map(part => part.road));
    assert.ok(grade < ceiling && grade < maxSlope([raw]), JSON.stringify({ id, grade }));
  }
});

test('regional crest fitting stays within the ground lift and Arouca collision agrees with the surveyed sag',
  requireBake, t => {
    const arouca = W286_PLANS['ponte-516-arouca'];
    for (let i = 0; i < AROUCA_CONTACT.length; i++) {
      const [x, h] = AROUCA_CONTACT[i], [wantX, localY] = aroucaDeckPoint(arouca, i / 127);
      assert.ok(Math.abs(x - wantX) < 1e-9 && Math.abs(h - (arouca.groundM + localY)) < 1e-9);
    }
    assert.deepEqual(bridgeGradeProfile('ponte-516-arouca'), AROUCA_CONTACT);
    assert.equal(bridgeTrafficProfile(0, 813680468), undefined);
    const [e, n] = project(0, arouca.lon, arouca.lat), angle = arouca.rotationDeg * Math.PI / 180;
    const axis = { e, n, de: Math.cos(angle), dn: -Math.sin(angle) };
    let maximum = 0;
    for (const key of scan().rows.find(row => row.id === 813680468).tiles) {
      const tile = readBridgeTile(bake, key);
      const source = tile.roads.find(road => road.id === 813680468);
      const decks = buildNorte(tile).data.decks.filter(deck => deck.pts[0] === source.pts[0] &&
        deck.pts[1] === source.pts[1] && Math.abs(deck.pts.at(-2) - source.pts.at(-2)) < .02 &&
        Math.abs(deck.pts.at(-1) - source.pts.at(-1)) < .02);
      assert.ok(decks.length > 0);
      for (const { pts, z, drive } of decks) {
        assert.equal(drive, false);
        for (let i = 1; i < z.length; i++) {
          const x = tile.originX + (pts[2 * i - 2] + pts[2 * i]) * .5;
          const y = tile.originY + (pts[2 * i - 1] + pts[2 * i + 1]) * .5;
          const height = bridgeDeckHeight(AROUCA_CONTACT, bridgeStation(axis, x, y));
          maximum = Math.max(maximum, Math.abs(height - (z[i - 1] + z[i]) * .5));
        }
      }
    }
    assert.ok(maximum < .012, String(maximum));
    t.diagnostic('Arouca collision interpolation agrees with the grating to ' + maximum.toFixed(5) + ' m');

    for (const row of scan().rows.filter(way => DAM_SITES[way.landmark])) {
      const site = DAM_SITES[row.landmark];
      for (const key of row.tiles) {
        const tile = readBridgeTile(bake, key);
        for (const source of tile.roads.filter(road => road.id === row.id)) {
          for (const part of profiledBridgeRoad(tile, source).parts.filter(part => part.owner)) {
            const { pts, z } = part.road;
            const vertices = Float32Array.from(z.flatMap((h, i) => [pts[2 * i], h + .05, -pts[2 * i + 1]]));
            const fitted = fitDamSurface(site, tile, vertices, 'road');
            // The regional live-surface hook removes the 5 cm procedural
            // lift at the centre, where the model covers the suppressed road.
            for (let i = 1; i < fitted.length; i += 3) {
              assert.ok(Math.abs(fitted[i] - site.crest) <= .05001);
            }
          }
        }
      }
    }
  });
