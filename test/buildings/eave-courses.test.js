import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import { minhoEdges } from '../../client/buildings/minho.js';
import { cleanRing } from '../../client/buildings/polygon.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { LC, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { MINHO_TOWN_CENTRES } from '../../shared/style-data.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { building } from './fixture.js';
import { baselineBuilder } from './town-centre-audit.mjs';
import { triangleHit } from './wave21-audit.mjs';
// Geometry pinned here predates the High and Ultra perimeter roofs.
globalThis.PORTUGAL_PERIMETER_ROOFS = 0;

const epsilon = .0002;
const near = (a, b) => Math.abs(a - b) <= epsilon;
const triangleArea = ([a, b, c]) => Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2])) / 2;
const points = (mesh, i) => Array.from(mesh.indices.subarray(i, i + 3),
  index => mesh.positions.subarray(index * 3, index * 3 + 3));

function downwardAreas(mesh) {
  const areas = new Map();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    if (mesh.normals[mesh.indices[i] * 3 + 1] !== -1) continue;
    const tri = points(mesh, i);
    const h = Math.round(tri[0][1] * 100);
    areas.set(h, (areas.get(h) ?? 0) + triangleArea(tri));
  }
  return areas;
}

test('Minho courses, plain clay, double clay and historic cornices cap the full footprint', () => {
  const centre = MINHO_TOWN_CENTRES.find(row => row.name === 'Guimarães');
  const ring = Float32Array.of(10, 10, 26, 10, 26, 20, 10, 20);
  const tiles = [
    { style: STYLE.MINHO_GRANITE, roofShape: ROOF.HIPPED, originX: centre.e - 18, originY: centre.n - 15,
      key: 'bld.roof.tile', expected: [[2979, .27 * 52], [2990, .38 * 52]] },
    { style: STYLE.DEFAULT, roofShape: ROOF.HIPPED, key: 'bld.detail',
      expected: [[2976, .17 * 52], [2980, .16 * 52], [2988, .24 * 52]] },
    { style: STYLE.ALENTEJO_WHITE, roofShape: ROOF.GABLED, key: 'bld.detail',
      expected: [[2976, .17 * 52], [2988, .24 * 32]] },
  ];
  for (const { key, expected, originX = 0, originY = 0, ...finish } of tiles) {
    const tile = { zone: 0, level: 0, size: 512, originX, originY,
      landcover: { n: 1, cls: Uint8Array.of(LC.BUILTUP) },
      buildings: [building({ ring, material: MAT.PLASTER, ...finish })] };
    const mesh = buildBuildings(tile, { detail: 2, quality: 'high', infillPlan: [] }).find(mesh => mesh.key === key);
    assert.ok(mesh);
    const areas = downwardAreas(mesh);
    for (const [height, area] of expected) {
      assert.ok(Math.abs((areas.get(height) ?? 0) / area - 1) < .01, JSON.stringify({ finish, height, area, actual: [...areas] }));
    }
  }
});

function traced(build, tile, opts) {
  const ranges = new Map();
  const meshes = build(tile, { ...opts, onGeometry(b, key, start, end) {
    let house = ranges.get(b.ring);
    if (!house) ranges.set(b.ring, house = { building: b, ranges: [] });
    house.ranges.push({ key, start, end });
  } });
  return { ranges, meshes: new Map(meshes.map(mesh => [mesh.key, mesh])) };
}

function span(edge, p) {
  const dx = p[0] - edge.a[0], dy = -p[2] - edge.a[1];
  return { along: dx * edge.ux + dy * edge.uy, depth: dx * edge.uy - dy * edge.ux, h: p[1] };
}

function fasciaHeights(before, range, edge, lip) {
  const heights = new Set();
  for (let i = range.start; i < range.end; i += 3) {
    const tri = points(before, i).map(p => span(edge, p));
    if (!tri.every(p => near(p.depth, lip))) continue;
    const length = tri.map(p => p.along);
    if (!near(Math.min(...length), 0) || !near(Math.max(...length), edge.len)) continue;
    const bottom = Math.min(...tri.map(p => p.h)), top = Math.max(...tri.map(p => p.h));
    if (near(top - bottom, .11)) heights.add(bottom);
  }
  return heights;
}

function soffitArea(mesh, range, edge, height, inset, lip) {
  let area = 0;
  for (let i = range.start; i < range.end; i += 3) {
    if (mesh.normals[mesh.indices[i] * 3 + 1] !== -1) continue;
    const tri = points(mesh, i);
    if (tri.map(p => span(edge, p)).every(p => near(p.h, height) &&
      p.along >= -epsilon && p.along <= edge.len + epsilon && p.depth >= inset - epsilon && p.depth <= lip + epsilon)) {
      area += triangleArea(tri);
    }
  }
  return area;
}

function intersects(trace, ranges, eye, direction) {
  return ranges.some(({ key, start, end }) => {
    const mesh = trace.meshes.get(key);
    const { indices, positions } = mesh;
    for (let i = start; i < end; i += 3) {
      if (triangleHit(positions, indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3, eye, direction)) return true;
    }
    return false;
  });
}

const paths = [-27, -28].flatMap(x => [384, 385].map(y => `data/tiles-v10/0/0/${x}/${y}.bin.gz`));

test('v10 Guimarães colours and front-sided eaves at street height', {
  skip: !paths.every(path => existsSync(path)) && 'missing v10 Guimarães L0 tiles',
}, async t => {
  const { buildBuildings: baseline } = await baselineBuilder('c858a44');
  const tiles = paths.map(path => decodeTile(gunzipSync(readFileSync(path))));
  for (const tile of tiles) {
    const neighbours = tiles.filter(other => other !== tile);
    const opts = { detail: 1, quality: 'high', neighbours, infillPlan: [] };
    const after = traced(buildBuildings, tile, opts);
    const yellowRecords = [...after.ranges.values()].filter(row => row.building.facadeColor === 0xffff00);
    for (const detail of [1, 2]) {
      const current = detail === 1 ? after : traced(buildBuildings, tile, { ...opts, detail });
      for (const { building: record, ranges } of current.ranges.values()) {
        if (record.facadeColor !== 0xffff00) continue;
        const row = ranges.find(range => range.key === 'bld.facade');
        assert.ok(row, String(record.id));
        const mesh = current.meshes.get(row.key);
        for (let i = row.start; i < row.end; i++) {
          const sample = mesh.attrs.aColor.array.subarray(mesh.indices[i] * 3, mesh.indices[i] * 3 + 3);
          const srgb = Array.from(sample, byte => {
            const v = byte / 255;
            return v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055;
          });
          assert.ok(Math.min(...srgb) >= .5 * Math.max(...srgb), String(record.id));
        }
      }
    }
    if (tile.x !== -27) continue;
    const before = traced(baseline, tile, opts), key = 'bld.roof.tile';
    const oldRoof = before.meshes.get(key), newRoof = after.meshes.get(key);
    const indices = trace => [...trace.meshes.values()].reduce((sum, mesh) => sum + mesh.indices.length, 0);
    assert.ok(indices(after) / indices(before) <= 1.08);
    const sample = terrainSampler(tile);
    let courses = 0, rays = 0, leaksBefore = 0, leaksAfter = 0;
    for (const [ring, { building: record, ranges }] of before.ranges) {
      if (record.style !== STYLE.MINHO_GRANITE) continue;
      const oldRange = ranges.find(range => range.key === key);
      if (!oldRange) continue;
      const newHouse = after.ranges.get(ring);
      const newRange = newHouse.ranges.find(range => range.key === key);
      for (const edge of minhoEdges(cleanRing(ring))) {
        if (edge.len < 2.4) continue;
        for (const [inset, lip, targets] of [[-.03, .35, [.27, .32]], [-.035, .235, [.06, .18]]]) {
          for (const h of fasciaHeights(oldRoof, oldRange, edge, lip)) {
            const expected = edge.len * (lip - inset);
            assert.ok(Math.abs(soffitArea(newRoof, newRange, edge, h, inset, lip) / expected - 1) < .01);
            courses++;
            const { a, ux, uy } = edge;
            for (const along of [.16, .33, .50, .67, .84]) for (const distance of [.5, 1, 2, 4]) {
              const x = a[0] + ux * edge.len * along, y = a[1] + uy * edge.len * along;
              const eyeX = x + uy * distance, eyeY = y - ux * distance;
              const eye = [eyeX, sample(eyeX, eyeY) + 1.7, -eyeY];
              if (!Number.isFinite(eye[1]) || eye[1] >= h) continue;
              for (const depth of targets) {
                const ray = [x + uy * depth - eye[0], h - eye[1], -(y - ux * depth) - eye[2]];
                if (!intersects(before, ranges, eye, ray)) leaksBefore++;
                if (!intersects(after, newHouse.ranges, eye, ray)) leaksAfter++;
                rays++;
              }
            }
          }
        }
      }
    }
    t.diagnostic(JSON.stringify({ tile: [tile.x, tile.y], yellowRecords: yellowRecords.length, courses, rays,
      leaksBefore, leaksAfter, baselineTriangles: oldRoof.indices.length / 3, closedTriangles: newRoof.indices.length / 3 }));
    assert.ok(courses > 0 && rays > 0 && leaksBefore > 0);
    assert.equal(leaksAfter, 0);
  }
});
