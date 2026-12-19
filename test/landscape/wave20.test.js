import assert from 'node:assert/strict';
import test from 'node:test';
import { LC, ZONE } from '../../shared/enums.js';
import { buildTerrain } from '../../client/ground/terrain.js';
import { buildCliffPatch } from '../../client/landscape/cliffs.js';
import { hasVolcanicTerrainFinish, VOLCANIC_DETAIL_SCALES, VOLCANIC_SLOPE } from '../../client/landscape/cliff-lithology.js';
import { readCliffTiles } from '../../client/landscape/lithology-audit.mjs';
import { triangleNormal, unitNormal } from '../../client/landscape/rock-geometry.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { volcanicCoverMask } from '../../client/landscape/volcanic-cover.js';
import { coverAt, groundNormals, interpolatedUp, marineScars, upAtGrade, volcanicWeights } from './volcanic-reference.js';

function density(weights, direction, frequency) {
  // RMS Jacobian of the three decorrelated, weighted planar textures.
  return frequency * Math.sqrt(weights.reduce((sum, weight, axis) =>
    sum + weight ** 2 * (1 - direction[axis] ** 2), 0));
}

test('Calheta L0 and L1 cover steep terrain across landcover and survey bounds', async t => {
  for (const level of [0, 1]) {
    const tiles = readCliffTiles(8, 32.69492, -17.12487, level);
    if (!tiles.length) return t.skip(`The v8 Calheta L${level} fixture tiles are unavailable`);
    let steep = 0, uncovered = 0, cultivated = 0, shoulders = 0, uncut = 0, basalt = 0, partial = 0;
    let stretch = 1, horizontalStretch = 1;
    for (const tile of tiles) {
      const payload = await buildTilePayload({ ...tile, quality: 'high' }, tile, { ground: { buildTerrain } });
      assert.ok(hasVolcanicTerrainFinish(payload));
      const source = payload.meshes.find(mesh => mesh.key === 'gnd.terrain');
      const patch = buildCliffPatch(source, payload);
      const ground = patch?.ground ?? source, { positions, indices } = ground;
      const normals = groundNormals(ground);
      const mask = volcanicCoverMask(tile.landcover, tile);
      const faceTriangles = (patch?.faces ?? []).reduce((count, face) => count + face.positions.length / 9, 0);
      const added = indices.length / 3 + faceTriangles - source.indices.length / 3;
      assert.ok(added >= 0 && added < 3200);
      if (!patch) uncut++;
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
        const normal = unitNormal(...triangleNormal(positions, a, positions, b, positions, c));
        const up = Math.abs(normal[1]);
        const height = Math.min(positions[a + 1], positions[b + 1], positions[c + 1]);
        if (up < 0.00001 || height < VOLCANIC_SLOPE.dry) continue;
        const x = (positions[a] + positions[b] + positions[c]) / 3;
        const y = -(positions[a + 2] + positions[b + 2] + positions[c + 2]) / 3;
        const { n, cls } = tile.landcover;
        const cover = cls[Math.floor(y * n / tile.size) * n + Math.floor(x * n / tile.size)];
        const mix = coverAt(mask, tile, x, y);
        const normalUp = interpolatedUp(normals, a, b, c);
        const weights = volcanicWeights(normalUp, height, up, mix, { marine: true, scars: marineScars(tile, x, y, height) });
        // W142's full-coverage region starts at a 0.70 face grade.
        if (up > upAtGrade(0.70) || mix[2] > 0.5) {
          if (weights.total > 0 && weights.total < 1) shoulders++;
          continue;
        }
        steep++;
        if (weights.total === 0) uncovered++;
        if (weights.total < 0.95) partial++;
        if (weights.basalt >= 0.5) basalt++;
        if (cover === LC.FARMLAND || cover === LC.ORCHARD) cultivated++;
        const [nx, ny, nz] = normal, run = Math.hypot(nx, nz);
        const crossSlope = [-nz / run, 0, nx / run];
        const fallLine = [nx * ny / run, -run, nz * ny / run];
        const projection = normal.map(value => value ** 2);
        for (const frequency of VOLCANIC_DETAIL_SCALES) {
          const along = density(projection, fallLine, frequency), across = density(projection, crossSlope, frequency);
          stretch = Math.max(stretch, along / across, across / along);
        }
        horizontalStretch = Math.max(horizontalStretch, 1 / up);
      }
    }
    assert.ok(steep > 100 && shoulders > 100 && uncut > 0);
    t.diagnostic(`L${level}: ${steep} steep faces, ${uncovered} uncovered, ${partial} below 95% finish, ${basalt} mostly basalt, ${cultivated} cultivated faces, ` +
      `${shoulders} soft shoulders; maximum density ratio ${stretch.toFixed(3)} (horizontal projection ${horizontalStretch.toFixed(3)})`);
    assert.equal(uncovered, 0);
    if (level === 0) assert.ok(cultivated > 100);
    assert.ok(stretch <= 2 && horizontalStretch > 2);
  }
});

test('volcanic coverage feathers exposed slopes and leaves flat treads, skirts, and the tidal floor alone', () => {
  const coverage = (grade, height = 150) => volcanicWeights(upAtGrade(grade), height, upAtGrade(grade), [0, 0, 0]);
  assert.equal(coverage(0.2).total, 0);
  const weights = [0.87, 0.99, 1.11].map(grade => coverage(grade).basalt);
  assert.ok(0 < weights[0] && weights[0] < weights[1] && weights[1] < weights[2] && weights[2] < 1);
  assert.equal(coverage(1.2).basalt, 1);
  assert.equal(coverage(1.2, VOLCANIC_SLOPE.toe).total, 0);
  assert.equal(volcanicWeights(0, 150, 0, [0, 0, 0]).total, 0);
  for (const zone of [ZONE.MAINLAND, ZONE.MADEIRA, ZONE.AZORES_W, ZONE.AZORES_C, ZONE.AZORES_E]) {
    const tile = { zone, level: 0, originX: -512, originY: 0 };
    assert.equal(hasVolcanicTerrainFinish(tile), zone !== ZONE.MAINLAND);
    assert.equal(hasVolcanicTerrainFinish({ ...tile, sea: true }), false);
    assert.equal(hasVolcanicTerrainFinish({ ...tile, level: 3 }), false);
  }
});
