import assert from 'node:assert/strict';
import test from 'node:test';
import { AREA, LC, ZONE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { COVER } from '../../client/landscape/biomes.js';
import { build, MODEL, STRIDE } from '../../client/landscape/build.js';
import { coastalLithology, coastalRockPigment, CLIFF_ROCK, volcanicBeddingWeight } from '../../client/landscape/cliff-lithology.js';
import { coverCell, coverEdgeDonor, createCoverEdges } from '../../client/landscape/cover-filter.js';
import { createLandscapeMaterial, landscapeTerrainUniforms } from '../../client/landscape/materials.js';
import { clusterMontadoCanopies, montadoDensity, montadoDensityWindow, montadoHasRoom, visitMontado } from '../../client/landscape/montado.js';

test('coarse cover retains native classes and leaves row metadata on matched cells', () => {
  const tile = emptyTile(ZONE.MAINLAND, 2, 4, 5);
  tile.landcover.cls.fill(LC.GRASS);
  tile.landcover.cls.set([LC.FOREST_CONIFER, LC.ROCK, LC.FARMLAND, LC.SAND]);
  const data = build(tile).data, out = new Uint8Array(4);
  assert.equal(data.side, 32);
  assert.equal(data.nativeCover.pixels.length, 128 ** 2);
  for (const [x, lc, kind] of [[0, LC.FOREST_CONIFER, COVER.PINE], [1, LC.ROCK, COVER.ROCK],
    [2, LC.FARMLAND, COVER.NONE], [3, LC.SAND, COVER.DUNE], [4, LC.GRASS, COVER.GRASS]]) {
    coverCell(data, x, 0, out, 0);
    assert.deepEqual([...out.subarray(0, 2)], [lc, kind]);
  }
});

class DataTexture {
  constructor(pixels, width, height) { Object.assign(this, { pixels, width, height }); }
  dispose() { this.disposed = true; }
}
const THREE = { DataTexture, NearestFilter: 1003 };

test('coarse textures pack resolved native texels after the square metadata and before donor edges', () => {
  const terrain = createLandscapeMaterial({ THREE });
  const classes = [LC.GRASS, LC.FOREST_CONIFER, LC.SCRUB, LC.SAND];
  for (const level of [1, 2]) {
    const tile = emptyTile(ZONE.MAINLAND, level, 4, 5);
    for (let i = 0; i < tile.landcover.cls.length; i++) {
      tile.landcover.cls[i] = classes[(i + Math.floor(i / 128)) % classes.length];
    }
    tile.landcover.cls[1] = 255; // Unknown class keeps its byte and has no fallback kind.
    const data = build(tile).data;
    for (let i = 0; i < data.mask.length; i += 4) {
      data.mask[i + 2] = (i / 4) % 256;
      data.mask[i + 3] = 225;
    }
    const originalMetadata = data.mask.slice();
    const originalNative = data.nativeCover.pixels.slice();
    const state = landscapeTerrainUniforms();
    const material = { isMeshStandardMaterial: true, terrainEffects: { landscape: state }, customProgramCacheKey: () => 'terrain' };
    const release = terrain.apply(material, data);
    const { pixels, width, height, minFilter, magFilter } = state.lsMask.value;
    assert.equal(width, data.side);
    assert.equal(state.lsCoverRowShift.value, Math.log2(width));
    assert.equal(height, data.side + data.nativeCover.pixels.length / width);
    assert.equal(minFilter, THREE.NearestFilter);
    assert.equal(magFilter, THREE.NearestFilter);
    assert.deepEqual(pixels.subarray(0, data.mask.length), originalMetadata);
    assert.deepEqual(data.mask, originalMetadata);
    assert.deepEqual(data.nativeCover.pixels, originalNative);
    assert.equal(state.lsNativeKind, undefined);
    const { side } = data.nativeCover;
    const expected = new Uint8Array(4 * side * side);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) coverCell(data, x, y, expected, 4 * (y * side + x));
    }
    assert.deepEqual(pixels.subarray(data.mask.length), expected);
    const edges = Uint8Array.from({ length: 4 * data.nativeCover.side * 4 }, (_, i) => i % 251);
    terrain.setCoverEdges(material, edges, new Float32Array(16));
    const edgeTexture = state.lsMask.value;
    assert.equal(state.lsCoverEdgeRow.value, height);
    assert.deepEqual(edgeTexture.pixels.subarray(0, pixels.length), pixels);
    assert.deepEqual(edgeTexture.pixels.subarray(pixels.length), edges);
    edges.reverse();
    terrain.setCoverEdges(material, edges, new Float32Array(16));
    assert.equal(state.lsMask.value, edgeTexture);
    assert.deepEqual(edgeTexture.pixels.subarray(pixels.length), edges);
    release();
    assert.ok(edgeTexture.disposed);
    assert.equal(state.lsMask.value, null);
  }
  terrain.dispose();
});

test('mixed LOD edges use the shared texture and clear the donor on hide', () => {
  const tile = (level, x, y, lc) => {
    const tile = emptyTile(ZONE.MAINLAND, level, x, y);
    tile.landcover.cls.fill(lc);
    return tile;
  };
  const coarse = tile(1, -2, -1, LC.GRASS);
  for (let j = 0; j < 128; j++) coarse.landcover.cls[j * 128 + 127] = j < 56 ? LC.SCRUB : LC.GRASS;
  const donor = build(coarse).data;
  const fine = build(tile(0, -4, -2, LC.ROCK)).data;
  const peer = build(tile(1, -1, -1, LC.ROCK)).data;
  assert.ok(coverEdgeDonor(fine, donor, 0));
  assert.ok(coverEdgeDonor(peer, donor, 0));
  assert.ok(!coverEdgeDonor(donor, peer, 2));
  const terrain = createLandscapeMaterial({ THREE });
  const state = landscapeTerrainUniforms();
  const material = { isMeshStandardMaterial: true, terrainEffects: { landscape: state }, customProgramCacheKey: () => 'terrain' };
  const release = terrain.apply(material, fine);
  const original = state.lsMask.value;
  const system = createCoverEdges(terrain);
  const removeFine = system.add('fine', fine, [material]);
  system.update();
  assert.equal(state.lsCoverEdgeRow.value, 0);
  assert.equal(state.lsMask.value, original);
  const removeDonor = system.add('coarse', donor, ['coarse']);
  system.update();
  const texture = state.lsMask.value, edges = state.lsCoverEdge.value;
  const edgeRow = state.lsCoverEdgeRow.value, offset = 4 * texture.width * edgeRow;
  assert.ok(original.disposed);
  assert.equal(edgeRow, fine.side);
  assert.deepEqual(texture.pixels.subarray(0, offset), fine.mask);
  assert.equal(edges[0], 64);
  assert.equal(edges[1], 1 / 16);
  assert.ok(Math.abs(edges[2] - 5.6) < 1e-6);
  assert.equal(texture.pixels[offset + 4 * 55 + 1], COVER.SCRUB);
  assert.equal(texture.pixels[offset + 4 * 56 + 1], COVER.GRASS);
  removeDonor();
  system.update();
  assert.equal(state.lsCoverEdgeRow.value, 0);
  assert.equal(edges[2], 0);
  assert.equal(state.lsMask.value, texture);
  removeFine();
  release();
  assert.ok(texture.disposed);
  assert.equal(state.lsMask.value, null);
  terrain.dispose();
});

test('Roca shares its grey palette with cliff meshes and inland cone slopes cannot gain beds', () => {
  const rock = coastalLithology(ZONE.MAINLAND, -9.499, 38.781);
  assert.equal(rock, CLIFF_ROCK.GRANITE);
  const [red, , blue] = coastalRockPigment(rock);
  assert.ok(red - blue < 0.06);
  for (const [up, height, shore] of [[0.35, 1850, 1], [0.35, 60, 0], [0.99, 60, 1]]) {
    assert.equal(volcanicBeddingWeight(up, height, shore), 0);
  }
  assert.ok(volcanicBeddingWeight(0.35, 150, 0.9) >= 0.89);
});

test('montado proposals are seamless on signed tile boundaries and thin mapped arable land', () => {
  function placements(west, south, size) {
    const stems = [], density = montadoDensityWindow(west, south, size);
    visitMontado(0, west, south, size, (e, n, seed, roll) => {
      assert.equal(density(e, n), montadoDensity(e, n));
      if (roll < density(e, n) * 0.514 && montadoHasRoom(0, e, n, seed)) stems.push(`${e}/${n}`);
    });
    return stems;
  }
  const whole = placements(-512, -512, 1024);
  const split = [[-512, -512], [0, -512], [-512, 0], [0, 0]].flatMap(([e, n]) => placements(e, n, 512));
  assert.equal(new Set(split).size, split.length);
  assert.deepEqual(split.sort(), whole.sort());
  const tile = emptyTile(ZONE.MAINLAND, 0, 21, -240);
  tile.terrain.heights.fill(230);
  tile.landcover.cls.fill(LC.CORK_OAK);
  const tally = () => build(tile).data.groups.filter(group => group.model === MODEL.OAK).reduce(
    (count, { values }) => count + values.length / STRIDE, 0);
  const before = tally();
  tile.areas.push({ id: 4018, cls: AREA.FARMLAND, rings: [Float32Array.of(0, 0, 512, 0, 512, 512, 0, 512)] });
  assert.ok(before > 300 && tally() < before * 0.28);
});

test('coarse canopy clustering preserves buffer count, source class and terrain contact', () => {
  const tile = emptyTile(ZONE.MAINLAND, 1, 5, -60);
  tile.landcover.cls.fill(LC.CORK_OAK);
  tile.landcover.cls.fill(LC.WATER, 128 * 64);
  const data = build(tile).data;
  const sample = (x, y) => 100 + x * 0.04 + y * 0.07;
  const matrices = new Float32Array(2_000 * 16);
  for (let i = 0; i < matrices.length; i += 16) {
    const x = (i / 16 % 50 + 0.5) * 40, y = (Math.floor(i / 800) + 0.5) * 25;
    matrices[i] = matrices[i + 5] = matrices[i + 10] = matrices[i + 15] = 1;
    matrices.set([x, sample(x, y), -y], i + 12);
  }
  const moved = clusterMontadoCanopies(matrices, data, sample);
  assert.notDeepEqual(moved, matrices);
  assert.deepEqual(moved, clusterMontadoCanopies(matrices, data, sample));
  assert.equal(moved.length, matrices.length);
  for (let i = 0; i < moved.length; i += 16) {
    const [x, h, z] = moved.subarray(i + 12, i + 15);
    assert.deepEqual(moved.subarray(i, i + 12), matrices.subarray(i, i + 12));
    assert.ok(x >= 0 && x < 2048 && z <= 0 && z > -1024);
    assert.ok(Math.abs(h - sample(x, -z)) < 0.0001);
  }
});
