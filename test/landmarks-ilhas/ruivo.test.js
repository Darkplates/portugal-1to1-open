import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { sampleTerrain } from '../../client/engine/collision.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { project } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { partsFor } from '../landmarks/elevations.mjs';
import { ctx, frame, hit } from './w289-fixture.mjs';

const entry = LANDMARKS.find(row => row.id === 'pico-ruivo');
const file = new URL('../../data/tiles-v10/1/0/-27/-20.bin.gz', import.meta.url);

test('Ruivo supplies its basalt summit only to the standalone gallery', () => {
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    for (const landmarkPreview of [false, true]) {
      const root = createLandmark(entry.id, { ...ctx, settings: { quality, landmarkPreview } });
      try {
        const surfaces = root.children.filter(child => child.userData.terrainSurface);
        assert.equal(surfaces.length, landmarkPreview ? 1 : 0, quality);
        assert.ok(root.children.some(child => child.isInstancedMesh), 'keep the summit furniture');
      } finally {
        disposeLandmark(root);
      }
    }
  }
});

test('W347 north view clears the Ruivo model along the former ribbon', {
  skip: !existsSync(file) && 'Requires the v10 Ruivo L0 tile',
}, () => {
  const tile = decodeTile(gunzipSync(readFileSync(file)));
  const poses = new URL('../../tools/qa/cameras/sea-of-clouds-w347.json', import.meta.url);
  const pose = JSON.parse(readFileSync(poses, 'utf8')).find(row => row.name === 'w347-ruivo-north');
  const { e, n, local } = frame(entry);
  const groundZ = sampleTerrain(tile.terrain, tile.size, e - tile.originX, n - tile.originY);
  const [x, z] = local(...project(entry.zone, pose.lon, pose.lat));
  const from = [x, pose.h - groundZ, z];
  // Pixels in the left 960 x 540 half of the W347 comparison, 67 degree vertical FOV.
  const scale = Math.tan(67 * Math.PI / 360) / 270;
  const c = Math.cos(pose.pitch), s = Math.sin(pose.pitch);
  const root = createLandmark(entry.id, { ...ctx, e, n, groundZ });
  try {
    const triangles = partsFor(root).flatMap(part => part.triangles);
    assert.ok(triangles.length);
    for (const [u, v] of [[80, 269], [160, 262], [240, 262], [320, 262], [400, 271]]) {
      const right = (u - 480) * scale, up = (270 - v) * scale;
      const ahead = c - up * s;
      const [dx, dz] = local(e + right, n + ahead);
      const to = [x + 50 * dx, from[1] + 50 * (s + up * c), z + 50 * dz];
      assert.ok(!triangles.some(triangle => hit(from, to, triangle) < Infinity), `pixel ${u},${v}`);
    }
  } finally {
    disposeLandmark(root);
  }
});
