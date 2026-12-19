import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { AREA, LC, TILE_SIZE } from '../../shared/enums.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { createCoastAtlas } from '../../client/ocean/atlas.js';
import { build, FIELD, lowerSeaFloor, seatLegacyMarineWater, SHELTERED, TIDAL } from '../../client/ocean/build.js';
import { enclosedOpticalDepth, opticalDepth, seaTransmission } from '../../client/ocean/depth.js';
import { tidalWaterAt } from '../../client/ocean/water-optics.js';
import { buildTerrain, buildWater } from '../../client/ground/build.js';

class Texture {
  addLayerUpdate() {}
  dispose() {}
}
const atlasTypes = { DataTexture: Texture, DataArrayTexture: Texture, Vector2: class { set() {} } };
const root = new URL('../../data/tiles-v10/', import.meta.url);
const tilePath = (x, y) => new URL(`0/0/${x}/${y}.bin.gz`, root);
const decode = (x, y) => decodeTile(gunzipSync(readFileSync(tilePath(x, y))));

// Probe the two rendered terrain facets at a 4 m cell centre.
function terrainAtCellCentre(positions, i, j) {
  const southeast = 3 * (j * 129 + i + 1) + 1;
  const northwest = 3 * ((j + 1) * 129 + i) + 1;
  return (positions[southeast] + positions[northwest]) * 0.5;
}

for (const [name, x, y, id] of [
  ['Mondego mouth', -120, 104, -4016948],
  ['Mira mouth', -112, -422, -17744552],
  ['Guadiana mouth', 125, -531, -12502400],
  ['Guadiana lower reach', 124, -529, 592055657],
]) {
  test(`v10 ${name} retains the baseline Ground water classification`, {
    skip: !existsSync(tilePath(x, y)) && 'The v10 river fixture is unavailable',
  }, () => {
    const tile = decode(x, y);
    assert.ok(tile.areas.some(area => area.cls === AREA.WATER && area.id === id));
    const { data } = build(tile);
    const classified = data.cells?.some((value, i) => i % 4 === 0 && (value === TIDAL || value === SHELTERED));
    assert.ok(!classified, 'the baseline has zero classified Ocean cells');
    const water = buildWater(tile).find(mesh => mesh.key === 'gnd.water');
    assert.ok(water?.indices.length);
    assert.equal(seatLegacyMarineWater(water.positions, water.attrs.aWater), water.positions);
  });
}

for (const { name, x, y, probes, profile } of [
  { name: 'Belém foreground slab', x: -185, y: -211, probes: [[-94248, -107850], [-94248, -107858]], profile: 'tidal' },
  { name: 'Pedrouços aerial slab', x: -186, y: -211, probes: [[-94802, -107806], [-94802, -107814]], profile: 'tidal' },
  { name: 'Olivais quay shelf', x: -164, y: -195, probes: [[-83526, -99630], [-83526, -99638]], profile: 'shelter' },
]) {
  test(`v10 ${name} has one opaque marine surface with no raised bed`, {
    skip: !existsSync(tilePath(x, y)) && 'The v10 coastal fixture is unavailable',
  }, () => {
    const tile = decode(x, y);
    const { data } = build(tile);
    const { positions } = buildTerrain(tile).meshes.find(mesh => mesh.key === 'gnd.terrain');
    const lowered = lowerSeaFloor(positions, data, tile.size);
    const atlas = createCoastAtlas(atlasTypes);
    atlas.set(`0/0/${x}/${y}`, { ...tile, plugins: { ocean: data } });
    atlas.update(0, tile.originX, tile.originY);
    const bed = [], depth = [];
    for (const [e, n] of probes) {
      const field = atlas.sample(e, n, false);
      assert.equal(field.wet, true);
      assert.equal(field[profile], 1);
      const [i, j] = field.local.map(value => Math.floor(value / 4));
      bed.push(terrainAtCellCentre(lowered, i, j));
      const coast = atlas.sampleSurface(e, n);
      depth.push(enclosedOpticalDepth(opticalDepth(coast.shore, coast.slope, coast.beach),
        coast.enclosure, tidalWaterAt(0, e, n).weight));
    }
    atlas.dispose();
    assert.ok(bed.every(h => h <= -1), bed.join(', '));
    assert.ok(depth.every(d => Math.max(...seaTransmission(d)) < 0.01), depth.join(', '));
    // At 24 m effective depth, a 0.25 m difference moves the most
    // transmissive channel by less than 0.05 percentage points.
    assert.ok(Math.abs(depth[1] - depth[0]) <= 0.25, depth.join(', '));
  });
}

test('Portinho sand shallows keep the exposed-coast pigment transmission', {
  skip: !existsSync(tilePath(-145, -258)) && 'The v10 Arrábida tile is unavailable',
}, () => {
  const tile = decode(-145, -258);
  const { data } = build(tile);
  const atlas = createCoastAtlas(atlasTypes);
  atlas.set('0/0/-145/-258', { ...tile, plugins: { ocean: data } });
  atlas.update(0, tile.originX, tile.originY);
  let samples = 0;
  for (let j = 0; j < 128; j += 2) for (let i = 0; i < 128; i += 2) {
    const e = tile.originX + (i + 0.5) * 4, n = tile.originY + (j + 0.5) * 4;
    if (!atlas.sample(e, n, false).wet) continue;
    const { shore, slope, beach, enclosure } = atlas.sampleSurface(e, n);
    if (shore < 0 || beach < 0.5 || shore > 32) continue;
    const depth = opticalDepth(shore, slope, beach);
    const after = seaTransmission(enclosedOpticalDepth(depth, enclosure, tidalWaterAt(0, e, n).weight));
    assert.deepEqual(after, seaTransmission(depth));
    samples++;
  }
  atlas.dispose();
  assert.ok(samples > 20, `only ${samples} exposed sand samples`);
});

test('a harbour entrance keeps bed extinction where signed tidal and shelter profiles cancel', () => {
  const atlas = createCoastAtlas(atlasTypes);
  for (const [x, cls] of [[-1, TIDAL], [0, SHELTERED]]) {
    const ocean = { kind: FIELD, n: 1, cells: Uint8Array.of(cls, 11, 15, 0), marine: true };
    atlas.set(`0/0/${x}/0`, { zone: 0, level: 0, x, y: 0, plugins: { ocean } });
  }
  atlas.update(0, 0, 256);
  const coast = atlas.sampleSurface(-4, 256);
  atlas.dispose();
  assert.equal(coast.profile, 0);
  assert.equal(coast.enclosure, 1);
  const depth = opticalDepth(coast.shore, coast.slope, coast.beach);
  assert.ok(depth < 1);
  assert.ok(Math.max(...seaTransmission(enclosedOpticalDepth(depth, coast.enclosure, 0))) < 0.01);
});

test('the v10 Culatra shallows retain their baseline optical gradient', {
  skip: !existsSync(tilePath(51, -580)) || !existsSync(tilePath(51, -581)) ? 'The v10 Culatra tiles are unavailable' : false,
}, () => {
  // Water-plane intercepts from the Culatra low camera, paired against b07b753.
  const probes = [
    [26357.574158777214, -296993.53903410607, 1.5700639022736647],
    [26335.565984064655, -296941.0906742891, 1.3804347964755255],
    [26361.687610957215, -296878.3744736122, 0.053513513502696126],
    [26365.658767193596, -296885.35642536834, 0.159698822079312],
    [26369.42684536077, -296904.61198015366, 0.426004806825457],
  ];
  const atlas = createCoastAtlas(atlasTypes);
  for (const y of [-581, -580]) {
    const tile = decode(51, y);
    atlas.set(`0/0/51/${y}`, { ...tile, plugins: { ocean: build(tile).data } });
  }
  atlas.update(0, 26360, -296935);
  for (const [e, n, referenceDepth] of probes) {
    const field = atlas.sample(e, n, false);
    assert.equal(field.tidal, 1);
    assert.ok(!field.slab);
    const { shore, slope, beach, enclosure } = atlas.sampleSurface(e, n);
    const depth = enclosedOpticalDepth(opticalDepth(shore, slope, beach), enclosure, tidalWaterAt(0, e, n).weight);
    const target = seaTransmission(referenceDepth);
    // Two millionths in linear transmission is well under one RGB8 code value.
    for (const [i, channel] of seaTransmission(depth).entries()) assert.ok(Math.abs(channel - target[i]) < 2e-6);
  }
  atlas.dispose();
});

test('a lagoon raster cut flags its raised wet rim without clipping the shallow bed', () => {
  const n = 128, x = 51, y = -580, size = TILE_SIZE[0];
  const tile = {
    zone: 0, level: 0, x, y, size, originX: x * size, originY: y * size,
    landcover: { n, cls: Uint8Array.from({ length: n * n }, (_, i) => i % n >= 30 ? LC.WATER : LC.SAND) },
    terrain: { n: n + 1, heights: new Float32Array((n + 1) ** 2).fill(2.3) },
  };
  const { data } = build(tile);
  assert.equal(data.clearLagoon, true);
  const atlas = createCoastAtlas(atlasTypes);
  atlas.set(`0/0/${x}/${y}`, { ...tile, plugins: { ocean: data } });
  atlas.update(0, tile.originX, tile.originY);
  const sample = i => atlas.sample(tile.originX + i * 4 + 2, tile.originY + 258, false);
  assert.equal(sample(29).wet, false);
  assert.equal(sample(30).slab, true);
  assert.equal(sample(31).slab, false);
  const lowered = lowerSeaFloor(new Float32Array([124, 2.3, -256]), data, size);
  assert.ok(lowered[1] > -1 && lowered[1] < 0);
  atlas.dispose();
});

test('only elevated, mapped marine polygons in the shared Ground batch cede their legacy plane', () => {
  const ring = Float32Array.of(0, 0, 10, 0, 10, 10, 0, 10);
  const tile = { zone: 0, level: 0, size: 512, originX: 0, originY: 0, areas: [
    { id: -17739670, cls: AREA.WATER, z: 3.2, rings: [ring] }, // Sado
    { id: -17744685, cls: AREA.WATER, z: 0.6, rings: [ring] }, // ordinary lagoon
    { id: 1, cls: AREA.WATER, z: 4.5, rings: [ring] }, // unrelated pond
  ] };
  const mesh = buildWater(tile).find(mesh => mesh.key === 'gnd.water');
  const seated = seatLegacyMarineWater(mesh.positions, mesh.attrs.aWater);
  const elevations = positions => [...positions].filter((_, i) => i % 3 === 1).map(z => Math.round(z * 10) / 10);
  assert.deepEqual([...new Set(elevations(mesh.positions))], [3.2, 0.6, 4.5]);
  assert.deepEqual([...new Set(elevations(seated))], [0, 0.6, 4.5]);
});
