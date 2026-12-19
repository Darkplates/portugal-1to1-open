import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { addSeaStack, marinhaSurface } from '../../client/landscape/marinha.js';
import { cliffAppearance, CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { coastalFeatures } from '../../client/landscape/coastal-survey.js';
import { headlandSurface } from '../../client/landscape/headlands.js';
import { unproject } from '../../shared/geo.js';
import { hitHeadland, loadHeadland } from './headland-audit.mjs';
import { withArchivedRevision } from '../shared/paired-timing.mjs';

const sites = [['Berlenga', -232, -54], ['Marinha', -49, -560], ['Peniche', -214, -65]];
const hasTiles = sites.every(([, x, y]) => existsSync(new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url)));

test('coastal cliff patches preserve high ground beyond a surveyed beach perimeter', {
  skip: !hasTiles && 'v10 coastal fixtures are unavailable',
}, async t => {
  await withArchivedRevision('30220f4', 'pt-w290-cliffs-', async root => {
    const { buildCliffPatch: previousPatch } = await import(new URL('client/landscape/cliffs.js', root));
    for (const [name, x, y] of sites) {
      const [lon, lat] = unproject(0, 512 * x + 256, 512 * y + 256);
      const pose = name === 'Berlenga' ? { lat: 39.41499, lon: -9.50703, h: 18.01, yaw: 4, pitch: -0.03 } : { lat, lon };
      const scene = await loadHeadland(pose, 0);
      const { tile, mesh, shards } = scene.tiles.get(`${x}/${y}`);
      const surface = headlandSurface(tile, shards) ?? null;
      const before = previousPatch(mesh, tile, 'high', undefined, shards, surface);
      const after = buildCliffPatch(mesh, tile, 'high', undefined, shards, surface);
      assert.ok(before?.faces.length && after?.faces.length, name);
      if (name !== 'Berlenga') {
        // W326 changes only the detached stack tail. Verify each revision's
        // tail independently before comparing every remaining byte.
        if (name === 'Marinha') {
          const previous = await import(new URL('client/landscape/marinha.js', root));
          const appearance = (x,y,z,uv,rgb) => cliffAppearance(CLIFF_ROCK.CALCARENITE, x,y,z,uv,rgb);
          for (const [patch,append] of [[before, previous.addSeaStack], [after, addSeaStack]]) {
            const tail = { positions: [], uv: [], colors: [], normals: [] };
            for (const stack of marinhaSurface(tile).stacks) {
              append(stack, tile, 'high', tail.positions, tail.uv, tail.colors, appearance, tail.normals);
            }
            for (const [key, values] of Object.entries(tail)) {
              const buffer = patch.face[key];
              assert.ok(values.length > 0 && values.length < buffer.length);
              assert.deepEqual(buffer.subarray(-values.length), Float32Array.from(values));
              patch.face[key] = buffer.subarray(0, -values.length);
            }
          }
        }
        assert.deepEqual(after, before, name);
        t.diagnostic(`${name}: cliff and ground patch buffers identical`);
        continue;
      }
      const sample = 3 * (107 * 129 + 116) + 1;
      const { beachAt } = coastalFeatures(tile, shards);
      const beforePoints = before.ground.positions, afterPoints = after.ground.positions;
      const inside = [], changes = [];
      for (let i = 0; i < 129 ** 2 * 3; i += 3) {
        const e = tile.originX + afterPoints[i], n = tile.originY - afterPoints[i + 2];
        if (beachAt(e, n, 0)) inside.push(i + 1);
        if (afterPoints[i + 1] !== beforePoints[i + 1]) changes.push(i + 1);
      }
      assert.ok(beforePoints[sample] < 1);
      assert.ok(Math.abs(afterPoints[sample] - mesh.positions[sample]) < 0.1);
      assert.equal(inside.length, 80);
      assert.ok(inside.every(i => beforePoints[i] === afterPoints[i]));
      assert.equal(changes.length, 15);
      const hits = hitHeadland(scene, [[640, 610], [580, 610], [700, 610], [640, 560], [640, 650]]);
      assert.ok(hits.every(hit => hit.key === 'gnd.terrain' && hit.h > 16.2 && hit.h < 16.4 && hit.grade < 0.10));
      t.diagnostic(`Berlenga: ${beforePoints[sample].toFixed(2)} → ${afterPoints[sample].toFixed(2)} m, ${inside.length} surveyed beach samples preserved; foreground ray heights ${hits.map(hit => hit.h.toFixed(2)).join(', ')} m`);
    }
  });
});
