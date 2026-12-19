import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { project, tileOf, unproject } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildAreas } from '../../client/ground/areas.js';
import { buildRoads } from '../../client/ground/roads.js';
import { sampleTerrain } from '../../client/engine/collision.js';
import { createLandmark, getLandmarkParts, LANDMARKS } from '../../client/landmarks/centro/index.js';
import { tomarPavingMipmaps } from '../../client/landmarks/centro/wave4-sites.js';
import { bindLandmarkPaving, clipPavingSurface, setPavingGeometry } from '../../client/landmarks/paving-surface.js';
import { srgbToLinear } from '../../client/landmarks/stone-texture.js';
import { buildProps } from '../../client/props/build.js';
import { createPavingLightSampler, PAVING_LIGHTS_CHANGED } from '../../client/render/night-lighting.js';
import { mergeTileMeshes } from '../../client/workers/merge.js';
import { HEADLESS_THREE } from './headless-three.js';
import { collectPavementPixels, pavingHeightSample } from './tomar-paving-browser.mjs';

const id = 'praca-da-republica-tomar';
const site = LANDMARKS.find(record => record.id === id);
const part = getLandmarkParts(id)[0];
const [e, n] = project(0, site.lon, site.lat);
const [tx, ty] = tileOf(0, e, n);
const yaw = -site.rotationDeg * Math.PI / 180;
const c = Math.cos(yaw), s = Math.sin(yaw);

function probeSurface(positions, indices, object) {
  const cells = new Map(), step = 4;
  for (let i = 0; i < (indices?.length ?? positions.length / 3); i += 3) {
    const [a, b, c] = [0, 1, 2].map(j => indices?.[i + j] ?? i + j);
    const points = [a, b, c].map(j => [...positions.slice(3 * j, 3 * j + 3)]);
    const face = { a, b, c };
    const x = points.map(p => p[0]), z = points.map(p => p[2]);
    for (let row = Math.floor(Math.min(...z) / step); row <= Math.floor(Math.max(...z) / step); row++) {
      for (let col = Math.floor(Math.min(...x) / step); col <= Math.floor(Math.max(...x) / step); col++) {
        const key = `${col}/${row}`;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push({ points, face });
      }
    }
  }
  return (x, z, hits) => {
    let height = -Infinity;
    for (const { points: [[ax, ay, az], [bx, by, bz], [cx, cy, cz]], face }
      of cells.get(`${Math.floor(x / step)}/${Math.floor(z / step)}`) ?? []) {
      const dx = x - ax, dz = z - az;
      const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
      if (Math.abs(det) < 1e-8) continue;
      const b = (dx * (cz - az) - dz * (cx - ax)) / det;
      const c = ((bx - ax) * dz - (bz - az) * dx) / det;
      if (b >= -1e-6 && c >= -1e-6 && b + c <= 1 + 1e-6) {
        const y = ay + b * (by - ay) + c * (cy - ay);
        height = Math.max(height, y);
        if (hits && det < 0) {
          const weights = object.geometry.attributes.aPavingPool;
          const pool = weights ? (1 - b - c) * weights.getX(face.a) + b * weights.getX(face.b) + c * weights.getX(face.c) : 0;
          hits.push({ point: { y }, face, object, pool });
        }
      }
    }
    return height;
  };
}

function groundDraw(edges, pool) {
  const attributes = edges ? { aPavingEdges: new HEADLESS_THREE.Float32BufferAttribute(edges, 2) } : {};
  if (pool) attributes.aPavingPool = pool;
  return { geometry: { attributes } };
}

test('browser height sampling excludes plaza faces covered by paving ribbons', () => {
  const face = { a: 0, b: 1, c: 2 };
  const hit = (y, edges) => ({ point: { y }, object: groundDraw(edges), face });
  const plaza = hit(56.55, [0, 0, 0, 0, 0, 0]);
  const ribbon = hit(56.74, [0, 0, 0, 0, 0, 0.5]);
  const otherArea = hit(56.80);
  const covered = pavingHeightSample(56.565, [ribbon, plaza]);
  assert.equal(covered.source, plaza);
  assert.equal(covered.covered, true);
  assert.ok(covered.rawOffset < -0.05);
  assert.equal(pavingHeightSample(56.565, [ribbon]), undefined);
  assert.equal(pavingHeightSample(56.80, [ribbon, plaza]).covered, false);
  const exposed = pavingHeightSample(56.565, [otherArea, ribbon, plaza]);
  assert.equal(exposed.source, otherArea);
  assert.equal(exposed.covered, false);
  assert.ok(exposed.rawOffset < -0.05);
});

test('browser luma sampling covers a thin calçada strip across the view midline', () => {
  const width = 1280, height = 720;
  const patch = { distance: 19.8 };
  const adjacent = { distance: 20, point: { near: true } };
  const distant = { distance: 51, point: { near: false } };
  const nearby = { containsPoint: point => point.near };
  const { square, surrounding } = collectPavementPixels(width, height, nearby, (x, y) => {
    if (x < 384) return { patch, tile: adjacent };
    if (x < 512 && y >= 352 && y < 364) return { tile: adjacent };
    return { tile: distant };
  });
  assert.ok(square.length >= 100);
  assert.equal(surrounding.length, 384);
  assert.equal(surrounding[0], 4 * (352 * width + 385));
  assert.equal(surrounding.at(-1), 4 * (362 * width + 511));
  assert.equal(new Set([...square, ...surrounding]).size, square.length + surrounding.length);
});

function insideRing(x, z, ring) {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length];
    if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) inside = !inside;
  }
  return inside;
}

test('Tomar pigments form a repeating matte checker with a linear-light mean at 1 px', () => {
  const mips = tomarPavingMipmaps(), base = mips[0];
  const at = (u, v) => base.data[4 * (Math.floor(u * base.width) + Math.floor(v * base.height) * base.width)];
  assert.ok(at(0.25, 0.25) > 160 && at(0.75, 0.75) > 160);
  assert.ok(at(0.25, 0.75) < 120 && at(0.75, 0.25) < 120);
  const mean = base.data.reduce((sum, v, i) => sum + (i % 4 === 0 ? srgbToLinear(v) : 0), 0) / base.width ** 2;
  assert.ok(Math.abs(srgbToLinear(mips.at(-1).data[0]) - mean) < 0.0025);
  const THREE = {
    ...HEADLESS_THREE,
    DataTexture: class {
      constructor(data, width, height) { this.image = { data, width, height }; }
      dispose() {}
    },
  };
  const plaza = createLandmark(id, { THREE });
  const skins = plaza.children.filter(mesh => mesh.name === 'Tomar paving');
  assert.equal(skins.length, 1);
  const { material } = skins[0];
  assert.equal(material.roughness, 0.98);
  assert.equal(material.metalness, 0);
  assert.equal(material.emissiveIntensity, 0.035);
  assert.equal(material.userData.streetSurface, true);
  assert.ok(material.map);
  assert.equal(new Set(plaza.children.map(mesh => mesh.material)).size, 4);
  const otherMeshes = plaza.children.filter(mesh => mesh !== skins[0]);
  assert.ok(otherMeshes.every(mesh => !mesh.material.userData?.streetSurface && mesh.material !== material));
  const dark = otherMeshes.find(mesh => mesh.material.name === 'landmark.dark').material;
  assert.equal(dark.color.value, 0x241e1a);
  assert.equal(dark.map, null);
});

test('paving clipping keeps its source slope and excludes ribbons and mask holes', () => {
  const plane = (x, z) => 5 + x * 0.2 - z * 0.3;
  const vertices = [[-2, -2], [-2, 6], [6, -2], [6, 6]].flatMap(([x, z]) => [x, plane(x, z), z]);
  const indices = [0, 1, 2, 2, 1, 3];
  const local = (x, y, z) => [x, y, z];
  const outer = [[0, 0], [4, 0], [4, 4], [0, 4]];
  const hole = [[1, 1], [1, 3], [3, 3], [3, 1]];
  const ribbon = { positions: vertices.map((v, i) => i % 3 === 1 ? v + 1 : v), indices, local, edges: new Float32Array(8).fill(1) };
  const pool = (x, z) => (5 + x + z) / 20;
  const pavingPool = { getX: j => pool(vertices[3 * j], vertices[3 * j + 2]) };
  const weights = [];
  const mesh = clipPavingSurface([outer, hole], [{ positions: vertices, indices, local, pavingPool }, ribbon], 0.015, weights);
  const sample = probeSurface(mesh);
  assert.ok(Math.abs(sample(0.5, 0.8) - plane(0.5, 0.8) - 0.015) < 1e-8);
  assert.equal(sample(2, 2), -Infinity);
  assert.equal(sample(-0.2, 0.2), -Infinity);
  assert.equal(weights.length, mesh.length / 3);
  for (let i = 0; i < weights.length; i++) assert.ok(Math.abs(weights[i] - pool(mesh[3 * i], mesh[3 * i + 2])) < 1e-8);
});

test('Tomar attaches across an L0 seam and refreshes after a tile is hidden or replaced', () => {
  class Node extends HEADLESS_THREE.Group {
    events = new Map();
    addEventListener(type, cb) {
      if (!this.events.has(type)) this.events.set(type, new Set());
      this.events.get(type).add(cb);
    }
    removeEventListener(type, cb) { this.events.get(type)?.delete(cb); }
    emit(type, child) { for (const cb of this.events.get(type) ?? []) cb({ child }); }
    add(child) { super.add(child); child.emit('added'); this.emit('childadded', child); }
    remove(child) {
      this.children.splice(this.children.indexOf(child), 1);
      child.parent = null;
      child.emit('removed');
      this.emit('childremoved', child);
    }
  }
  const scene = new Node(), root = new Node(), mesh = new Node();
  const anchor = new Node(), south = new Node();
  anchor.userData = { tileKey: '0/0/-48/-14', tileLevel: 0 };
  south.userData = { tileKey: '0/0/-48/-15', tileLevel: 0 };
  root.position.set(12, 0, -0.5);
  const attachPaving = (tile, z, y) => {
    const draw = new Node();
    draw.userData.meshKey = 'gnd.calcada';
    draw.geometry = { attributes: { position: { array: [10, y, z - 2, 10, y, z,
      14, y, z - 2, 14, y, z - 2, 10, y, z, 14, y, z] } } };
    tile.add(draw);
    return draw;
  };
  const main = attachPaving(anchor, 0, 3);
  const first = attachPaving(south, -510, 5);
  mesh.geometry = new HEADLESS_THREE.BufferGeometry();
  const mapUV = (x, z) => [x, z];
  const checkNormalBuffer = () => {
    const { normal, position, aPavingPool } = mesh.geometry.attributes;
    assert.equal(normal.count, position.count);
    assert.equal(aPavingPool.count, position.count);
    return normal.count;
  };
  setPavingGeometry(HEADLESS_THREE, mesh.geometry, [], mapUV);
  assert.equal(checkNormalBuffer(), 0);
  bindLandmarkPaving(HEADLESS_THREE, root, mesh, [[[-1, -1], [1, -1], [1, 1], [-1, 1]]], mapUV);
  anchor.add(root);
  scene.add(anchor);
  const anchorVertexCount = checkNormalBuffer();
  const sample = () => probeSurface(mesh.geometry.attributes.position.array);
  assert.ok(Math.abs(sample()(0, 0) - 3.015) < 1e-6);
  assert.equal(sample()(0, 0.8), -Infinity);
  const weights = () => mesh.geometry.attributes.aPavingPool.array;
  assert.ok(weights().every(weight => weight === 0));
  main.geometry.attributes.aPavingPool = { getX: () => 0.75 };
  scene.emit(PAVING_LIGHTS_CHANGED, anchor);
  assert.ok(weights().every(weight => weight === 0.75));
  scene.add(south);
  assert.ok(checkNormalBuffer() > anchorVertexCount);
  assert.ok(Math.abs(sample()(0, 0.8) - 5.015) < 1e-6);
  assert.ok(Math.abs(sample()(0, 0) - 3.015) < 1e-6);
  first.geometry.attributes.aPavingPool = { getX: () => 0.25 };
  scene.emit(PAVING_LIGHTS_CHANGED, south);
  assert.deepEqual([...new Set(weights())].sort(), [0.25, 0.75]);
  scene.remove(anchor);
  assert.equal(scene.events.get('childadded').size, 0);
  assert.equal(scene.events.get(PAVING_LIGHTS_CHANGED).size, 0);
  scene.remove(south);
  south.remove(first);
  attachPaving(south, -510, 6);
  scene.add(south);
  scene.add(anchor);
  assert.ok(Math.abs(sample()(0, 0.8) - 6.015) < 1e-6);
  scene.remove(south);
  assert.equal(checkNormalBuffer(), anchorVertexCount);
  assert.equal(sample()(0, 0.8), -Infinity);
  assert.ok(weights().every(weight => weight === 0.75));
});

const tileFiles = version => [ty, ty - 1].map(y =>
  new URL(`../../data/tiles-v${version}/0/0/${tx}/${y}.bin.gz`, import.meta.url));

for (const version of [5, 6, 7, 8]) {
  const files = tileFiles(version);
  test(`Tomar checker stays over both tile fragments in the v${version} bake`,
    { skip: files.every(existsSync) ? false : 'Tomar L0 tiles unavailable' }, t => {
      const tiles = files.map(file => decodeTile(gunzipSync(readFileSync(file))));
      const [anchor] = tiles;
      const base = sampleTerrain(anchor.terrain, anchor.size, e - anchor.originX, n - anchor.originY);
      const surfaces = tiles.map(tile => {
        const mesh = buildAreas(tile).find(mesh => mesh.key === 'gnd.calcada');
        const dx = tile.originX - e, dz = n - tile.originY;
        const local = (x, h, z) => [(x + dx) * c - (z + dz) * s, h - base, (x + dx) * s + (z + dz) * c];
        return { positions: mesh.positions, indices: mesh.indices, local };
      });
      const baked = surfaces.map(({ positions, indices, local }) => {
        const mapped = [];
        for (let i = 0; i < positions.length; i += 3) mapped.push(...local(positions[i], positions[i + 1], positions[i + 2]));
        return probeSurface(mapped, indices);
      });
      const replacement = clipPavingSurface(part.rings, surfaces);
      const cover = probeSurface(replacement);
      let nProbes = 0, nSouth = 0, min = Infinity, max = -Infinity, unmapped = 0;
      for (let z = -31.63; z < 31.7; z += 0.2) for (let x = -23.43; x < 23.45; x += 0.2) {
        if (!insideRing(x, z, part.rings[0])) continue;
        const source = Math.max(...baked.map(sample => sample(x, z)));
        if (!Number.isFinite(source)) {
          unmapped++;
          continue;
        }
        const clearance = cover(x, z) - source;
        assert.ok(clearance >= 0.0149 && clearance <= 0.0151, `clearance at ${x},${z}: ${clearance}`);
        min = Math.min(min, clearance);
        max = Math.max(max, clearance);
        nProbes++;
        if (Number.isFinite(baked[1](x, z))) nSouth++;
      }
      assert.ok(nProbes > 68_000 && nSouth > 650);
      // The registry rounds ring offsets to centimetres, as does each tile.
      assert.ok(unmapped < 16, `${unmapped} probes outside the live pavement`);
      t.diagnostic(`${nProbes} probes (${nSouth} across seam), ${replacement.length / 9} triangles, clearance ${min.toFixed(5)}–${max.toFixed(5)} m, ${unmapped} outside baked ring`);
    });
}

const v8 = tileFiles(8);
test('browser height sampling resolves the streamed v8 plaza and sidewalk overlaps',
  { skip: v8.every(existsSync) ? false : 'Tomar L0 tiles unavailable' }, t => {
    const tiles = v8.map(file => decodeTile(gunzipSync(readFileSync(file))));
    const [anchor] = tiles;
    const base = sampleTerrain(anchor.terrain, anchor.size, e - anchor.originX, n - anchor.originY);
    const opts = { level: 0, detail: 1, quality: 'high' };
    const surfaces = tiles.flatMap(tile => {
      const dx = tile.originX - e, dz = n - tile.originY;
      const local = (x, y, z) => [(x + dx) * c - (z + dz) * s, y - base, (x + dx) * s + (z + dz) * c];
      const meshes = [...buildRoads(tile, opts), ...buildAreas(tile, opts)].filter(mesh => mesh.key === 'gnd.calcada');
      const sample = createPavingLightSampler(buildProps(tile, opts).instances);
      return mergeTileMeshes(meshes).map(({ positions, indices, attrs }) => {
        const values = !attrs?.aStreetPools && sample(positions);
        const pavingPool = values ? { getX: i => values[i] / 255 } : undefined;
        return { positions, indices, local, pavingPool, edges: attrs?.aPavingEdges?.array };
      });
    });
    const ground = surfaces.map(({ positions, indices, local, edges, pavingPool }) => {
      const mapped = [];
      for (let i = 0; i < positions.length; i += 3) mapped.push(...local(positions[i], positions[i + 1], positions[i + 2]));
      return probeSurface(mapped, indices, groundDraw(edges, pavingPool));
    });
    const poolWeights = [];
    const paving = new Float32Array(clipPavingSurface(part.rings, surfaces, 0.015, poolWeights));
    const offsets = [], unfiltered = [], outliers = [];
    let covered = 0, lit = 0, poolError = 0, peak = 0;
    for (let i = 0; i < paving.length; i += 63) {
      const x = (paving[i] + paving[i + 3] + paving[i + 6]) / 3;
      const y = (paving[i + 1] + paving[i + 4] + paving[i + 7]) / 3;
      const z = (paving[i + 2] + paving[i + 5] + paving[i + 8]) / 3;
      const hits = [];
      for (const probe of ground) probe(x, z, hits);
      hits.sort((a, b) => b.point.y - a.point.y);
      const sample = pavingHeightSample(y, hits);
      assert.ok(sample, `missing source calçada under face ${i / 9}`);
      // Separate overlapping plaza faces by the lift from their own plane.
      const source = hits.find(hit => Math.abs(y - hit.point.y - 0.015) < 1e-4 && pavingHeightSample(y, [hit]));
      assert.ok(source, `missing clipping source under face ${i / 9}`);
      const j = i / 3;
      const weight = (poolWeights[j] + poolWeights[j + 1] + poolWeights[j + 2]) / 3;
      poolError = Math.max(poolError, Math.abs(weight - source.pool));
      if (weight > 0) lit++;
      peak = Math.max(peak, weight);
      unfiltered.push(sample.rawOffset);
      if (sample.covered) covered++;
      else {
        offsets.push(sample.rawOffset);
        assert.ok(Math.abs(sample.rawOffset) <= 0.05, `clearance at ${x},${z}: ${sample.rawOffset}`);
      }
      if (sample.rawOffset < -0.05) {
        const offset = y - sample.source.point.y;
        assert.ok(sample.covered);
        assert.equal(hits.filter(hit => pavingHeightSample(y, [hit])).length, 1);
        assert.ok(Math.abs(offset - 0.015) < 0.0001, `source clearance at ${x},${z}: ${offset}`);
        const [lon, lat] = unproject(0, e + x * c + z * s, n + x * s - z * c);
        outliers.push(`face ${i / 9} at ${lat.toFixed(7)}, ${lon.toFixed(7)}: ${sample.rawOffset.toFixed(5)} → ${offset.toFixed(5)} m`);
      }
    }
    assert.ok(offsets.length >= 100);
    assert.ok(lit > 0 && peak > 0.5, `${lit} lit samples with peak ${peak}`);
    assert.ok(poolError < 1e-5, `paving weight differs from ground by ${poolError}`);
    t.diagnostic(`${lit} lit of ${offsets.length + covered} samples, peak weight ${peak.toFixed(5)}, largest pool error ${poolError.toExponential(3)}`);
    t.diagnostic(`${offsets.length} checked, ${covered} covered, raw min ${Math.min(...unfiltered).toFixed(5)} m, checked range ${Math.min(...offsets).toFixed(5)}–${Math.max(...offsets).toFixed(5)} m`);
    for (const sample of outliers) t.diagnostic(sample);
  });
