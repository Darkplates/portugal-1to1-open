import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { tileOf } from '../../shared/geo.js';
import { buildAreas, buildRoads, buildTerrain } from '../../client/ground/build.js';
import { prepareCliffMount } from '../../client/landscape/cliff-job.js';
import { coastalShards } from '../../client/landscape/coastal-survey.js';
import { plans } from '../../client/landmarks/sul/w287-plans.js';
import { rochaId, rochaPlateau, rochaRock } from '../../client/landmarks/sul/w287-rocha.js';
import { frame, readTile, surfaceHeight } from './w263-cameras.mjs';

const plan = plans[rochaId];

function crossSection(rock, y, z) {
  const { positions, indices } = rock;
  const xs = [];
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = indices.slice(i, i + 3).map(index => 3 * index);
    const [by, bz] = [positions[b + 1] - positions[a + 1], positions[b + 2] - positions[a + 2]];
    const [cy, cz] = [positions[c + 1] - positions[a + 1], positions[c + 2] - positions[a + 2]];
    const det = by * cz - bz * cy;
    if (Math.abs(det) < 1e-8) continue;
    const dy = y - positions[a + 1], dz = z - positions[a + 2];
    const u = (dy * cz - dz * cy) / det, v = (by * dz - bz * dy) / det;
    if (u < -1e-7 || v < -1e-7 || u + v > 1 + 1e-7) continue;
    xs.push(positions[a] + u * (positions[b] - positions[a]) + v * (positions[c] - positions[a]));
  }
  return xs.sort((a, b) => a - b);
}

test('W300 keeps the W287 survey, claims and chapel datum', () => {
  assert.equal(createHash('sha256').update(JSON.stringify(plan)).digest('hex'),
    '09e182900d176797388e9035414a8c63d103ba6e508a71ec9e3c0e9a468d9917');
  assert.equal(rochaPlateau, 26);
});

test('W300 the surveyed spur tapers, the unpaved crest rolls and both flanks are undercut', t => {
  for (const tier of [0, 1, 2]) {
    const rock = rochaRock(plan.parts, tier);
    const crest = [];
    for (let z = -60; z <= 42; z++) {
      for (let x = -13; x <= 14; x++) {
        if (Math.abs(x) <= 5 && Math.abs(z) <= 14) continue;
        const height = rock.ground(x, z);
        if (height !== undefined) crest.push(height);
      }
    }
    const range = Math.max(...crest) - Math.min(...crest);
    assert.ok(range >= 2 && Math.max(...crest) <= 26, `Crest relief ${range} m, tier ${tier}`);

    const width = (y, z) => {
      const xs = crossSection(rock, y, z);
      assert.ok(xs.length >= 2);
      return xs.at(-1) - xs[0];
    };
    const toe = width(.2, .5), tip = width(.2, 60);
    assert.ok(toe > 20 && tip < toe * .38, `Toe width ${toe} → ${tip} m`);
    const mappedTip = plan.parts.coast.rings[0].reduce((a, b) => a[1] > b[1] ? a : b);
    const tipPoint = rock.outline.reduce((a, b) => a[1] > b[1] ? a : b);
    assert.ok(Math.hypot(tipPoint[0] - mappedTip[0], tipPoint[1] - mappedTip[1]) < 1e-7);

    const westCave = crossSection(rock, 2.9, -8)[0] - crossSection(rock, 8, -8)[0];
    const eastCave = crossSection(rock, 8, -14).at(-1) - crossSection(rock, 2.9, -14).at(-1);
    const tipCave = crossSection(rock, 8, 42).at(-1) - crossSection(rock, 2.9, 42).at(-1);
    assert.ok(westCave > 1.8 && eastCave > 1.8 && tipCave > 1.2,
      `Recess depths ${westCave}, ${eastCave}, ${tipCave} m`);
    t.diagnostic(`Tier ${tier}: crest relief ${range.toFixed(2)} m, toe ${toe.toFixed(2)} → ${tip.toFixed(2)} m, ` +
      `recess depths ${[westCave, eastCave, tipCave].map(x => x.toFixed(2)).join(', ')} m`);
  }
});

test('W300 the beach tunnel recess admits rays at both mouths, with a solid roof above', () => {
  for (const tier of [0, 1, 2]) {
    const rock = rochaRock(plan.parts, tier);
    const centre = [-34.5, -81];
    for (const [bank, z] of centre.entries()) {
      const side = bank === 0 ? 0 : -1;
      const cliff = crossSection(rock, 2.05, z + 2.5), open = crossSection(rock, 2.05, z);
      const overhead = crossSection(rock, 4.5, z);
      assert.ok(cliff.length >= 2 && overhead.length >= 2);
      const recess = (open.at(side) - overhead.at(side)) * (bank === 0 ? 1 : -1);
      assert.ok(recess > .35, `Visible tunnel depth, tier ${tier}, bank ${bank}: ${recess}`);
    }
  }
});

test('W300 neither tunnel mouth is buried in the decoded v10 coastal surfaces', t => {
  if (!readTile(0, -44, -558)) return t.skip('tiles-v10 absent');
  const opts = { detail: 2, quality: 'high' }, tiles = new Map();
  function heightAt(x, z) {
    const [e, n] = frame(rochaId, x, z), address = tileOf(0, e, n);
    const key = address.join('/');
    if (!tiles.has(key)) {
      const tile = readTile(0, ...address);
      assert.ok(tile, `Missing portal tile ${key}`);
      const terrain = buildTerrain(tile, opts).meshes.filter(mesh => mesh.key === 'gnd.terrain');
      const overlays = [...buildRoads(tile, opts), ...buildAreas(tile, opts)].filter(mesh =>
        !/water|mark|lane/.test(mesh.key));
      const prepared = prepareCliffMount({ tile, terrain, overlays, quality: opts.quality }, coastalShards(tile));
      const surfaces = [...terrain.flatMap((mesh, i) => {
        const patch = prepared.patches[i];
        return patch ? [patch.ground, ...patch.faces] : [mesh];
      }), ...overlays.map((mesh, i) => ({ ...mesh, ...prepared.overlays?.[i] }))];
      tiles.set(key, { tile, surfaces });
    }
    const { tile, surfaces } = tiles.get(key);
    return Math.max(...surfaces.map(mesh => surfaceHeight(mesh, e - tile.originX, tile.originY - n)));
  }
  for (const [name, z, from, to] of [['west', -34.5, -26, -9], ['east', -81, 3.8, 21]]) {
    let highest = -Infinity;
    for (let x = from; x <= to; x += .5) {
      for (const lateral of [-.7, 0, .7]) highest = Math.max(highest, heightAt(x, z + lateral));
    }
    assert.ok(Number.isFinite(highest) && highest < 1.17, `${name} foreshore climbs to ${highest} m ASL`);
    t.diagnostic(`${name} fly pose: uppermost decoded coastal surface along the approach ${highest.toFixed(2)} m ASL`);
  }
});

test('W300 rock colours retain ochre bedding, pale shoulders and two detached stacks', t => {
  const rock = rochaRock(plan.parts, 0);
  const ratios = [];
  const dryTones = [], shoulderTones = [];
  for (let k = 0; k < rock.headlandVertexCount; k++) {
    const [x, y, z] = rock.positions.slice(k * 3, k * 3 + 3);
    if (Math.abs(x) < 5 || Math.abs(z) > 25) continue;
    const [r, g, b] = rock.colors.slice(k * 3, k * 3 + 3);
    if (y > 5 && y < 22) {
      assert.ok(r > g && g > b);
      ratios.push(g / r);
      dryTones.push(b);
    }
    if (y > 24 && Math.abs(z) < 13) shoulderTones.push(b);
  }
  assert.ok(ratios.some(v => v < .66) && ratios.some(v => v > .75 && v < .85) && ratios.some(v => v > .87));
  const mean = values => values.reduce((a, b) => a + b, 0) / values.length;
  assert.ok(mean(shoulderTones) > mean(dryTones) * 1.15);
  const stack = rock.positions.slice(rock.headlandVertexCount * 3);
  assert.ok(stack.length > 0);
  const z = stack.filter((_, i) => i % 3 === 2);
  assert.ok(Math.min(...z) > 64 && Math.max(...z) > 73);
  assert.deepEqual(crossSection(rock, 1.2, 70.7), [], 'Water gap separates the stacks');
  t.diagnostic(`Ochre bed G/R ${Math.min(...ratios).toFixed(2)}–${Math.max(...ratios).toFixed(2)} in ${ratios.length} samples`);
});
