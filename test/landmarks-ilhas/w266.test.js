import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { replacementId } from '../../client/landmarks/ilhas/registry.js';
import { layouts as sites } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { adapter as THREE, meshStats, partsFor } from '../landmarks/elevations.mjs';
import { heightOn } from './evidence.mjs';
import { cameraEvidence } from './w266-evidence.mjs';

const churchId = 'misericordia-de-angra';
const hallId = 'camara-de-angra';
const tileDirectory = new URL('../../data/tiles-v10/', import.meta.url);
const noTiles = !existsSync(tileDirectory) && 'tiles-v10 is absent';

function wallCoordinates(a, b) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const dx = (b[0] - a[0]) / length, dz = (b[1] - a[1]) / length;
  const position = ([x, y, z]) => {
    const rx = x - a[0], rz = z - a[1];
    return [rx * dx + rz * dz, rz * dx - rx * dz, y];
  };
  return { length, position };
}

function verifyOpenings(parts, outline, minimumY, maximumY, count) {
  const plaster = parts.find(part => part.name === 'Misericordia wall: white').triangles;
  const basalt = parts.find(part => part.name === 'Misericordia wall: basalt').triangles;
  const panes = parts.find(part => part.name === 'Misericordia wall: dark').triangles;
  let total = 0;
  for (const [i, a] of outline.entries()) {
    const { length, position } = wallCoordinates(a, outline[(i + 1) % outline.length]);
    assert.ok(length > 6);
    const atDepth = (triangles, depth) => triangles.map(triangle => triangle.map(position))
      .filter(triangle => triangle.every(([u, d]) => Math.abs(d - depth) < .001 && u > -.001 && u < length + .001));
    const white = [{ triangles: atDepth(plaster, 0) }];
    const stone = [{ triangles: atDepth(basalt, 0) }];
    const windows = atDepth(panes, -.26).filter(triangle =>
      triangle.every(([, , y]) => y >= minimumY && y <= maximumY));
    assert.ok(windows.length >= 2, `Blank ${length.toFixed(2)} m wall at edge ${i}`);
    total += windows.length / 2;
    for (const triangle of windows) {
      const u = triangle.reduce((sum, point) => sum + point[0], 0) / 3;
      const y = triangle.reduce((sum, point) => sum + point[2], 0) / 3;
      const sill = Math.min(...triangle.map(point => point[2]));
      assert.equal(heightOn(white, u, y), -Infinity, 'Glazing must not sit behind plaster');
      assert.ok(Math.abs(heightOn(stone, u, sill - .08)) < .001, 'Basalt sill is on the wall plane');
    }
  }
  assert.equal(total, count);
}

test('Misericordia cuts basalt-framed openings into all nave and belfry elevations at every preset', () => {
  const ring = layouts[churchId].parts[0].rings[0];
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const model = createLandmark(churchId, { THREE, settings: { quality } });
    try {
      const parts = partsFor(model);
      verifyOpenings(parts, ring, 3, 11, 32);
      const [a,b]=ring.slice(1,3),w=Math.hypot(b[0]-a[0],b[1]-a[1]);
      const c=(b[0]-a[0])/w, s=(b[1]-a[1])/w;
      for (const x of [-5.96,5.96]) {
        const corners=[[-3.08,.18],[3.08,.18],[3.08,6.34],[-3.08,6.34]].map(([u,d])=>[
          a[0]+c*(x+u+w/2)+s*d,a[1]+s*(x+u+w/2)-c*d
        ]);
        verifyOpenings(parts, corners, 13, 16, 4);
      }
      const { triangles, draws } = meshStats(model.levels[0].object);
      assert.ok(triangles <= 3500 && draws <= 12, `${quality}: ${triangles} triangles in ${draws} draws`);
      assert.deepEqual(parts.find(part => part.name === 'Misericordia wall: white').color, [233, 241, 240]);
      assert.ok(parts.some(part => part.material.endsWith('.trim') && part.color.join() === '106,153,182'));
    } finally {
      disposeLandmark(model);
    }
  }
});

test('The Paços place all their doors and windows on the surveyed Praça Velha elevation', () => {
  const ring = sites[hallId].parts[0].rings[0];
  const { length, position } = wallCoordinates(ring.at(-1), ring[0]);
  const model = createLandmark(hallId, { THREE, settings: { quality: 'high' } });
  try {
    // The seven pairs are cut into plaster now and share a single glass buffer.
    const glass = partsFor(model).filter(p=>p.material.endsWith('.dark'))
      .flatMap(p=>p.triangles.map(triangle=>triangle.map(position)));
    const windows = new Set();
    for(const tri of glass) {
      if(!tri.every(([u,d])=>u>0 && u<length && d<-.17 && d>-.35)) continue;
      const column=Math.floor(7*tri[0][0]/length);
      windows.add(column+':'+(tri[0][2]>6?'upper':'lower'));
    }
    assert.equal(windows.size,14);
    const { triangles, draws } = meshStats(model.levels[0].object);
    assert.ok(triangles <= 2000 && draws <= 11, `${triangles} triangles in ${draws} draws`);
  } finally {
    disposeLandmark(model);
  }
});

test('V10 supplies all three Angra claims; marked eye poses clear the ground and frame the intended geometry',
  { skip: noTiles }, async () => {
    const readTile = tileReader();
    for (const id of [churchId, hallId, 'se-de-angra']) {
      const entry = LANDMARKS.find(entry => entry.id === id);
      const tile = await readTile(entry.zone, ...project(entry.zone, entry.lon, entry.lat));
      const building = tile.buildings.find(building => building.id === entry.osmIds[0]);
      assert.equal(replacementId(building.id), id);
      assert.equal(building.landmark, id);
      assert.ok(building.flags & BF.LANDMARK);
    }
    const rows = await cameraEvidence(readTile);
    assert.deepEqual(rows.map(row => row.onSquare), [true, true, false]);
    assert.deepEqual(rows.map(row => row.visible), [1, 2, 6]);
    assert.equal(rows[2].panes,4,'Four original panes plus two upper bell openings');
    for (const { camera, surface, clearance } of rows) {
      assert.ok(camera.h - surface >= 1.7);
      assert.ok(clearance >= 3);
    }
  });
