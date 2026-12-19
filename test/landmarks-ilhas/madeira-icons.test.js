import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import test from 'node:test';
import { indexLandmarks } from '../../client/engine/landmarks.js';
import { createLandmark, disposeLandmark, LANDMARKS } from '../../client/landmarks/ilhas/index.js';
import { harbour, runway, RUNWAY_WAY, runwayCoordinates, runwayPoint } from
  '../../client/landmarks/ilhas/madeira-survey.js';
import { insideRing } from '../../client/landmarks/ilhas/mesh.js';
import { layouts } from '../../client/landmarks/ilhas/survey-layouts.js';
import { zoneFrame } from '../../client/landmarks/ilhas/w221-survey.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';
import { heightOn } from './evidence.mjs';

const ids = ['aeroporto-da-madeira-pista', 'baia-de-camara-de-lobos', 'mercado-dos-lavradores'];
const entryFor = id => LANDMARKS.find(entry => entry.id === id);
const ctx = { THREE, settings: { quality: 'high' } };
const featurePath = name => new URL(`../../data/features-v4/1/${name}.ndjson.gz`, import.meta.url);
const records = name => gunzipSync(readFileSync(featurePath(name))).toString().trim().split('\n').map(line => JSON.parse(line));

test('Madeira airport fits the mapped runway and instantiates a regular 180-column structure', {
  skip: !existsSync(featurePath('0_-2')) && 'Madeira airport v4 bucket is absent',
}, t => {
  const [id] = ids;
  const way = records('0_-2').find(row => row.t === 'l' && row.id === RUNWAY_WAY);
  assert.equal(way.tags.bridge, 'yes');
  const axisError = Math.max(...way.pts.map(point => Math.abs(runwayCoordinates(...point)[1])));
  assert.ok(axisError < .12);
  const end = records('0_-2').find(row => row.t === 'l' && row.id === 1425301605);
  assert.ok(Math.abs(runway.length - runwayCoordinates(...end.pts[0])[0]) < .01);
  assert.ok(Math.hypot(...zoneFrame(entryFor(id))([0, 0]).map((v, i) => v - runwayPoint(runway.station, 0)[i])) < .01);
  const model = createLandmark(id, ctx, 0);
  try {
    let columns;
    model.traverse(mesh => { if (mesh.isInstancedMesh && mesh.count === 180) columns = mesh; });
    assert.ok(columns);
    for (let row = 0; row < 30; row++) for (let col = 0; col < 6; col++) {
      const m = (row * 6 + col) * 16;
      const matrix = columns.instanceMatrix.array;
      assert.ok(Math.abs(matrix[m + 12] - (runway.firstRow + row * 32 - runway.station)) < .001);
      assert.equal(matrix[m + 14], runway.firstColumn + col * 32);
    }
    const parts = partsFor(model, false);
    const deck = parts.filter(p => p.material === 'landmarks-ilhas.asphalt');
    assert.ok(Math.abs(heightOn(deck, 0, 0) - runway.altitude - .045) < .001);
    assert.ok(parts.some(p => p.name === 'runway: haunched transverse beams'));
    t.diagnostic(`Mapped way ${runway.wayLength.toFixed(2)} m, ${axisError.toFixed(3)} m axis error, full deck ${runway.length.toFixed(2)} × ${runway.right - runway.left} m`);
  } finally { disposeLandmark(model); }
});

test('Câmara de Lobos keeps the mapped bay and its waterfront, with boats on the slipway and the Churchill terrace', {
  skip: !existsSync(featurePath('-3_-3')) && 'Câmara de Lobos v4 bucket is absent',
}, t => {
  const id = ids[1], all = records('-3_-3');
  const bay = all.find(row => row.t === 'p' && row.id === 13721351765);
  const city = all.find(row => row.t === 'p' && row.id === 1832777805);
  assert.deepEqual(harbour.anchor, [bay.x, bay.y]);
  assert.equal(city.tags.place, 'city');
  assert.ok(all.some(row => row.id === 670481363 && row.tags.natural === 'coastline'));
  const retained = all.filter(row => row.t === 'b' && row.rings[0].some(([e, n]) =>
    e > -16550 && e < -16335 && n > -22505 && n < -22365));
  assert.ok(retained.length >= 12);
  assert.equal(entryFor(id).osmIds.length, 0);
  for (const id of [1116563563, 1116563564]) {
    const pier = all.find(row => row.id === id);
    assert.ok(harbour.ramp.every(([e, n]) => pier.pts.some(([x, y]) => Math.hypot(e - x, n - y) < 18)));
  }
  const model = createLandmark(id, ctx, 0);
  try {
    const parts = partsFor(model, false);
    const local = ([x, z]) => [x - bay.x, bay.y - z];
    const ramp = parts.filter(p => p.name === 'harbour: slipway');
    const terrace = parts.filter(p => p.name === 'harbour: Churchill terrace');
    const boats = parts.filter(p => p.name.startsWith('harbour: xavelha'));
    assert.equal(ramp.length, 1);
    assert.equal(terrace.length, 1);
    const [e, n] = harbour.terrace.reduce(([u, v], [x, y]) => [u + x / 4, v + y / 4], [0, 0]);
    assert.ok(Math.abs(heightOn(terrace, ...local([e, n])) - harbour.lookoutHeight) < .001);
    assert.ok(heightOn(ramp, ...local([-16425, -22395])) > .3);
    assert.ok(boats.map(boat => boat.material).includes('landmarks-ilhas.red'));
    assert.ok(boats.map(boat => boat.material).includes('landmarks-ilhas.blue'));
    t.diagnostic(`${retained.length} mapped waterfront buildings remain with the normal building renderer`);
  } finally { disposeLandmark(model); }
});

test('Mercado keeps the exact OSM perimeter, has an open courtyard and a covered fish hall', {
  skip: !existsSync(featurePath('-2_-3')) && 'Funchal v4 bucket is absent',
}, t => {
  const id = ids[2], entry = entryFor(id);
  const source = records('-2_-3').find(row => row.t === 'b' && row.id === -1756819);
  const [part] = layouts[id].parts;
  const toZone = zoneFrame(entry);
  const errors = [];
  for (const point of part.rings.flat()) {
    const [e, n] = toZone(point);
    errors.push(Math.min(...source.rings.flat().map(([x, y]) => Math.hypot(x - e, y - n))));
  }
  assert.ok(Math.max(...errors) < .015);
  const model = createLandmark(id, ctx, 0);
  try {
    const parts = partsFor(model, false), [outer, hole] = part.rings;
    const roof = parts.find(p => p.material === 'landmarks-ilhas.white' && !p.instance &&
      p.points.length > 50 && p.points.every(point => Math.abs(point[1] - 8.55) < 1e-5));
    assert.ok(roof);
    let samples = 0;
    for (let x = -30.75; x < 22.8; x += 1) for (let z = -36.77; z < 49.2; z += 1) {
      assert.equal(Number.isFinite(heightOn([roof], x, z)), insideRing(x, z, outer) && !insideRing(x, z, hole));
      samples++;
    }
    assert.ok(Math.abs(heightOn(parts, -1.3, 8) - .36) < .02);
    assert.ok(heightOn(parts, -3, -19.2) > 10);
    const panels = parts.filter(p => p.material === 'landmarks-ilhas.trim');
    assert.equal(panels.length, 2);
    assert.ok(panels.every(p => p.points.every(point => point[2] > 37)));
    t.diagnostic(`${samples} OSM/roof samples; maximum source vertex error ${Math.max(...errors).toFixed(4)} m`);
  } finally { disposeLandmark(model); }
});

for (const id of ids) test(id + ' has three mounted LODs with decreasing triangle counts', t => {
  const { entries, byTile } = indexLandmarks([{ LANDMARKS, createLandmark }]);
  assert.ok(entries.has(id));
  if (id === 'baia-de-camara-de-lobos') {
    assert.ok(byTile.get('1/0/-33/-44')?.some(entry => entry.id === id));
    assert.ok(!byTile.get('1/0/-33/-45')?.some(entry => entry.id === id));
  }
  const root = createLandmark(id, ctx);
  try {
    assert.equal(root.levels.length, 3);
    const counts = root.levels.map(({ object }) => {
      let triangles = 0, draws = 0;
      object.traverse(mesh => {
        if (!mesh.isMesh) return;
        triangles += (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3 * (mesh.count ?? 1);
        draws++;
      });
      return { triangles, draws };
    });
    assert.ok(counts[0].triangles <= 35_000 && counts[0].draws <= 28);
    assert.ok(counts.every(({ triangles, draws }) => triangles > 0 && draws > 0));
    assert.ok(counts[0].triangles > counts[1].triangles && counts[1].triangles > counts[2].triangles);
    t.diagnostic(counts.map(({ triangles, draws }) => `${triangles} triangles in ${draws} draws`).join(' / '));
  } finally { disposeLandmark(root); }
});
