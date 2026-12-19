import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AREA, LC, PT } from '../../shared/enums.js';
import { insidePolygon } from '../../client/decor/sites.js';
import { waterSites } from '../../client/decor/water-sites.js';
import { roadClearance } from '../../client/life/civic-sites.js';
import { platformRanges } from '../../client/life/gathering-runtime.js';
import { gatheringWays } from '../../client/life/gathering-ways.js';
import { laneSurface } from '../../client/life/lane-surface.js';
import { encodePng } from '../../tools/qa/png.mjs';
import { bakeReader } from '../bake.mjs';
import { makeClientProbe, withBundle } from './civic-client.mjs';
import { LINEAR_THREE } from './civic-matrix.mjs';
import cameras from '../../tools/qa/cameras/polish-w358-r14.json' with { type: 'json' };

export const views = cameras.filter(view => /^(bus|rail)-/.test(view.name));
export const revision = '701b4ee';
export const originalSanta = { ...views.find(v => v.name === 'rail-santa-apolonia'),
  lat: 38.713884893349466, lon: -9.122873753350973, h: 16.555258366625328,
  yaw: 2.641768426528557, pitch: -0.1913342319751766 };
const readTile = bakeReader();
const passenger = /^civic-passenger(?:-seated)?([0-4])(?:@far)?$/;
const stopFurniture = /^(?:bus-pole|bus-shelter|bus-regional|bus-stcp)(?:@|$)/;
const angle = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

function transferredTiles(payloads) {
  const tiles = new Map();
  for (const payload of payloads) {
    const col = payload.originX / 512, row = payload.originY / 512;
    const tile = readTile(payload.zone, col, row);
    const key = [payload.zone, col, row].join('/');
    const stopIds = new Set(tile.points.filter(p => p.kind === PT.BUS_STOP).map(p => p.id));
    const lifeData = payload.plugins.life;
    assert.ok(!(lifeData.squares ?? []).flatMap(p => p.groups).some(p => p.kind === 'transit' && stopIds.has(p.anchor)),
      'Legacy plaza waiting group ' + key);
    const driving = tile.areas.filter(a => a.cls === AREA.PARKING || a.cls === AREA.ROAD_AREA);
    tiles.set(key, { tile, payload, driving, water: waterSites(tile), car: roadClearance(tile.roads),
      floor: laneSurface({ ...payload, terrain: undefined }, null, platformRanges) });
  }
  return tiles;
}

function verifyPosition({ tile, driving, water, car, floor }, key, candidate, e, n, h, yaw, seated) {
  const x = e - tile.originX, y = n - tile.originY;
  const { kind, source } = candidate.waiting;
  const footX = x - (seated ? .38 * Math.sin(yaw) : 0), footY = y + (seated ? .38 * Math.cos(yaw) : 0);
  for (const [a, b] of [[x, y], [footX, footY]]) {
    const { n: side, cls } = tile.landcover;
    const cover = cls[Math.floor(b * side / tile.size) * side + Math.floor(a * side / tile.size)];
    assert.ok(![LC.SEA, LC.WATER].includes(cover) && !Number.isFinite(water.level(a, b)), 'Passenger in water');
    assert.ok(!car(a, b, .34, true) && !driving.some(p => insidePolygon(p.rings, a, b)), 'Passenger in a carriageway');
  }
  if (kind === 'bus') {
    const stop = tile.points.find(q => q.kind === PT.BUS_STOP && q.id === source);
    assert.ok(stop && Math.hypot(x - stop.x, y - stop.y) <= 4, 'Passenger outside stop catchment');
  } else {
    const polygon = gatheringWays[key]?.find(q => q[0] === source && q[1] === 'platform')?.[2];
    assert.ok(polygon && insidePolygon([polygon], x, y) && insidePolygon([polygon], footX, footY), 'Passenger outside platform');
    const deck = floor?.(tile.originX + footX, tile.originY + footY, -Infinity);
    assert.ok(Number.isFinite(deck) && Math.abs(h - deck) < (seated ? .29 : .18), 'Passenger above unverified platform surface');
  }
}

export function inspectWaiting(life, view, payloads, localRange = 16) {
  const { player, origin } = life.ctx, kind = view.name.split('-')[0];
  const rows = new Map(), tiles = transferredTiles(payloads);
  const candidates = life.civic.candidates.filter(p => p.waiting && p.submitted);
  const checkedMaterials = new Set();
  let passengerCalls = 0, passengerTriangles = 0;
  assert.ok(!life.simulation.squareGuests.some(p => p.kind === 'bus-approach'), 'Legacy bus pair stood still');
  for (const [model, batch] of life.models.batches) {
    const match = passenger.exec(model), { mesh } = batch;
    if (!mesh.count) continue;
    assert.ok(!/^civic-wait(?:@|$)/.test(model), 'Legacy waiting figure');
    if (!match) continue;
    assert.ok(mesh.visible && mesh.parent && mesh.count === batch.used, model);
    passengerCalls++;
    passengerTriangles += mesh.count * batch.triangles;
    if (!checkedMaterials.has(mesh.material)) {
      const shader = { uniforms: {}, vertexShader: '#include <common>\n#include <color_vertex>', fragmentShader: '#include <common>' };
      mesh.material.onBeforeCompile(shader);
      assert.match(shader.vertexShader, /mix\(vec3\(1\.0\), instanceColor\.xyz, lifeTint\)/);
      checkedMaterials.add(mesh.material);
    }
    const { color, lifeTint } = mesh.geometry.attributes;
    const vertex = lifeTint.array.findIndex(x => x === 1);
    assert.ok(vertex >= 0, 'Missing outfit tint mask');
    assert.deepEqual([...color.array.slice(vertex * 3, vertex * 3 + 3)], [1, 1, 1]);
    for (let i = 0; i < mesh.count; i++) {
      const m = mesh.instanceMatrix.array.subarray(i * 16, i * 16 + 16);
      const [e, n, h] = origin.absolute(m[12], m[13], m[14]);
      const tint = [...mesh.instanceColor.array.subarray(i * 3, i * 3 + 3)];
      const p = candidates.find(q => q.model === model && Math.hypot(q.pos.e - e, q.pos.n - n, q.pos.h - h) < .02);
      assert.ok(p, 'Untracked passenger ' + model);
      const written = new life.ctx.THREE.Color(p.top);
      assert.ok(tint.every((v, j) => Math.abs(v - [written.r, written.g, written.b][j]) < 1e-5), 'Unexpected instance tint');
      const yaw = Math.atan2(-m[2], m[0]), height = Math.hypot(m[4], m[5], m[6]), prop = Number(match[1]);
      const seated = model.includes('-seated');
      assert.ok(Math.abs(height - p.stature) < .001 && angle(yaw, p.yaw) < .001);
      if (!seated) assert.ok(angle(yaw, p.waiting.yaw) <= Math.PI / 4.5 + .002);
      const key = [player.zone, Math.floor(e / 512), Math.floor(n / 512)].join('/');
      verifyPosition(tiles.get(key), key, p, e, n, h, yaw, seated);
      if (!rows.has(p.waiting)) rows.set(p.waiting, []);
      rows.get(p.waiting).push({ e, n, h, height, yaw, tint: tint.map(v => v.toFixed(5)).join('/'), prop, seated,
        far: model.endsWith('@far') });
    }
  }
  assert.equal([...rows.values()].flat().length, candidates.length);
  for (const group of rows.values()) {
    assert.equal(new Set(group.map(p => p.tint + '/' + p.prop)).size, group.length, 'Duplicate rendered outfit and prop');
    assert.ok(group.filter(p => p.prop === 4).length <= Math.floor(group.length / 4));
    if (group.length <= 4) assert.ok(group.filter(p => p.prop === 2 || p.prop === 4).length <= 1);
    if (group.length > 1) {
      const standing = group.filter(p => !p.seated);
      if (standing.length > 1) assert.ok(standing.some(p => angle(p.yaw, standing[0].yaw) >= .12), 'Uniform facing');
      assert.ok(group.some(p => Math.abs(p.height - group[0].height) >= .012), 'Uniform height');
      for (const p of group) {
        const nearest = Math.min(...group.filter(q => q !== p).map(q => Math.hypot(p.e - q.e, p.n - q.n)));
        assert.ok(nearest >= .6 && nearest <= 2.5, 'Passenger outside loose spacing');
      }
    }
  }
  const local = [...rows].filter(([g, group]) => g.kind === kind &&
    group.some(p => Math.hypot(p.e - player.e, p.n - player.n) < localRange));
  const fixtures = [...tiles.values()].flatMap(({ tile, payload }) => payload.instances
    .filter(b => stopFurniture.test(b.model)).flatMap(b => {
      const result = [];
      for (let i = 0; i < b.matrices.length; i += 16) {
        const e = tile.originX + b.matrices[i + 12], n = tile.originY - b.matrices[i + 14];
        if (Math.hypot(e - player.e, n - player.n) < 20) result.push({ e, n, model: b.model });
      }
      return result;
    }));
  const seats = [...tiles.values()].flatMap(({ tile, payload }) => payload.instances.filter(b => b.model.startsWith('rail-seat'))
    .flatMap(b => {
      const distances = [];
      for (let i = 0; i < b.matrices.length; i += 16) {
        const d = Math.hypot(tile.originX + b.matrices[i + 12] - player.e,
          tile.originY - b.matrices[i + 14] - player.n);
        if (d < 80) distances.push(Math.round(d));
      }
      return distances;
    }));
  return {
    groups: local.map(([g, group]) => {
      const { payload, tile } = tiles.get([player.zone, Math.floor(group[0].e / 512), Math.floor(group[0].n / 512)].join('/'));
      const stop = kind === 'bus' ? tile.points.find(q => q.kind === PT.BUS_STOP && q.id === g.source) : undefined;
      const pole = stop && fixtures.find(f => f.model.startsWith('bus-pole') &&
        Math.hypot(f.e - payload.originX - stop.x, f.n - payload.originY - stop.y) < .75);
      return { source: g.source, count: group.length, seated: group.filter(p => p.seated).length, far: group.filter(p => p.far).length,
        fixture: kind === 'bus' ? Math.min(...fixtures.flatMap(f => group.map(p => Math.hypot(p.e - f.e, p.n - f.n)))) : undefined,
        pole: pole || undefined, poleDistances: pole && group.map(p => Math.hypot(p.e - pole.e, p.n - pole.n)),
        props: group.map(p => p.prop) };
    }),
    allGroups: rows.size,
    railPassengers: [...rows].filter(([g]) => g.kind === 'rail').reduce((n, [, group]) => n + group.length, 0),
    passengerCalls, passengerTriangles,
    publishedSeats: [...rows.values()].flat().filter(p => p.seated).length,
    seatDistances: seats.sort((a, b) => a - b),
    localPeople: local.map(([, group]) => group),
  };
}

export async function waitingProof(probe, view, raster = true, surfaces = true) {
  let observed;
  const result = await probe(view, raster, ({ life, tiles }) => { observed = inspectWaiting(life, view, tiles); });
  const hits = result.subjects?.filter(p => passenger.test(p.name) && p.d < 16) ?? [];
  if (!surfaces) assert.equal(observed.railPassengers, 0, 'Published railway passengers without Ground platforms');
  if (surfaces || view.name.startsWith('bus-')) {
    assert.ok(observed.groups.some(p => p.count >= 2), view.name + ' ' + JSON.stringify(observed));
    if (raster) assert.ok(observed.localPeople.some(group => group.filter(p => hits.some(hit =>
      hit.pixels > 150 && Math.hypot(p.e - hit.e, p.n - hit.n) < .02)).length >= 2),
    view.name + ' ' + JSON.stringify(hits));
  } else assert.equal(observed.groups.length, 0, view.name + ' lacks mounted platform paving');
  assert.ok(result.triangleClaim <= 10400);
  return { ...result, ...observed, hits };
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  const original = process.argv.includes('--original-santa');
  const selected = original ? [originalSanta] : views.filter(view => !names.length || names.includes(view.name));
  const surfaces = !process.argv.includes('--head-ground');
  await withBundle(true, async base => {
    const probe = await makeClientProbe(base, LINEAR_THREE, { railMarkings: true });
    const errors = [];
    for (const view of selected) {
      try {
        const r = await waitingProof(probe, view, !process.argv.includes('--no-raster'), surfaces);
        console.log(view.name, JSON.stringify(r.groups), 'seats=' + r.publishedSeats + '/' + r.seatDistances.join(','),
          r.passengerCalls + '/' + r.passengerTriangles,
          r.civicCalls + '/' + r.triangleClaim, r.hits.map(p => [p.name, p.d, p.pixels].join('/')).join(' '));
        if (original || !surfaces || !process.argv.includes('--png')) continue;
        const dir = new URL('r15/', import.meta.url);
        mkdirSync(dir, { recursive: true });
        writeFileSync(new URL(view.name + '.png', dir), encodePng({ width: 1280, height: 720, rgba: r.rgba }));
      } catch (error) {
        console.error(view.name, error.message);
        errors.push(error);
      }
    }
    if (errors.length) throw new AggregateError(errors, errors.length + ' scene checks failed');
  }, { baseRevision: revision, transitSurfaces: surfaces });
}
