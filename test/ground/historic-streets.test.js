import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { gunzipSync } from 'node:zlib';
import { buildRoads } from '../../client/ground/build.js';
import { ROAD_DATA_SCALE } from '../../client/ground/buffers.js';
import { HISTORIC_SETT, historicStreetArea, historicStreetParts } from '../../client/ground/historic-streets.js';
import { groundPaintLayers } from '../../client/ground/texture.js';
import { ROAD, RF, SURF } from '../../shared/enums.js';
import { decodeTile, emptyTile } from '../../shared/tilecodec.js';

function v10(x, y) {
  const file = new URL(`../../data/tiles-v10/0/0/${x}/${y}.bin.gz`, import.meta.url);
  return existsSync(file) && decodeTile(gunzipSync(readFileSync(file)));
}

function meshModes(mesh) {
  const packed = mesh.attrs.aGroundPacked?.array;
  const data = packed ?? mesh.attrs.aGround.array;
  return Array.from(data.filter((_, i) => i % 4 === 2), value => value / (packed ? ROAD_DATA_SCALE[2] : 1));
}

test('v10 Monsaraz uses unmarked schist around the walls and EN 256 keeps asphalt and lane paint', t => {
  const south = v10(128, -266), north = v10(128, -265), approach = v10(125, -273);
  if (!south || !north || !approach) return t.skip('The v10 Monsaraz and EN 256 tiles are unavailable');
  for (const tile of [south, north]) {
    const road = tile.roads.find(road => road.id === 113524079); // Rua Direita
    const meshes = buildRoads({ ...tile, roads: [road] });
    const sett = meshes.find(mesh => mesh.key === 'gnd.sett');
    assert.ok(sett);
    assert.ok(meshModes(sett).every(mode => mode === HISTORIC_SETT.SCHIST_GUTTER));
    assert.ok(!meshes.some(mesh => mesh.key === 'gnd.asphalt'));
  }
  const lanes = south.roads.filter(road => [387271593, 387271595, 723139155].includes(road.id));
  assert.equal(lanes.length, 3);
  assert.ok(lanes.every(road => road.surface === SURF.ASPHALT));
  const localTile = { ...south, roads: lanes };
  const localMeshes = buildRoads(localTile);
  assert.ok(localMeshes.some(mesh => mesh.key === 'gnd.sett' &&
    meshModes(mesh).every(mode => mode === HISTORIC_SETT.SCHIST)));
  assert.ok(!localMeshes.some(mesh => mesh.key === 'gnd.asphalt'));
  assert.ok(groundPaintLayers(localTile).some(layer => layer.quads && layer.color === '#786e67'));
  assert.ok(!groundPaintLayers(localTile).some(layer => layer.quads && layer.color === '#555456'));
  for (const [tile, id] of [[south, 113524074], [approach, 1094517725]]) { // EM 514, EN 256
    const road = tile.roads.find(road => road.id === id);
    assert.equal(road.surface, SURF.ASPHALT);
    const asphalt = buildRoads({ ...tile, roads: [road] }).find(mesh => mesh.key === 'gnd.asphalt');
    assert.ok(asphalt && meshModes(asphalt).every(mode => mode >= 2));
  }
});

test('Óbidos restricts limestone and its slab gutter to the streets inside the circuit', t => {
  const tile = v10(-173, -66);
  if (!tile) return t.skip('The v10 Óbidos tile is unavailable');
  const inside = tile.roads.find(road => road.id === 252863981); // Rua Direita
  const outside = tile.roads.find(road => road.id === 64836010); // Rua da Calçada
  const meshes = buildRoads({ ...tile, roads: [inside] });
  assert.ok(meshes.some(mesh => mesh.key === 'gnd.sett' && meshModes(mesh).every(mode => mode === HISTORIC_SETT.LIMESTONE_GUTTER)));
  assert.ok(!meshes.some(mesh => mesh.key === 'gnd.asphalt' || mesh.key === 'gnd.calcada'));
  assert.equal(historicStreetParts(tile, historicStreetArea(tile), outside), undefined);
  assert.ok(buildRoads({ ...tile, roads: [outside] }).some(mesh => mesh.key === 'gnd.calcada'));
});

test('Castelo Rodrigo uses granite setts on formerly asphalt streets and preserves the EM 605', t => {
  const tile = v10(192, 263);
  if (!tile) return t.skip('The v10 Castelo Rodrigo tile is unavailable');
  const roads = tile.roads.filter(road => [379591780, 379593630].includes(road.id));
  assert.equal(roads.length, 2);
  assert.ok(roads.every(road => road.surface === SURF.ASPHALT));
  const meshes = buildRoads({ ...tile, roads });
  assert.ok(meshes.some(mesh => mesh.key === 'gnd.sett' && meshModes(mesh).every(mode => mode === HISTORIC_SETT.GRANITE)));
  assert.ok(!meshes.some(mesh => mesh.key === 'gnd.asphalt'));
  const approach = tile.roads.find(road => road.id === 807263208);
  assert.ok(buildRoads({ ...tile, roads: [approach] }).some(mesh => mesh.key === 'gnd.asphalt'));
});

test('a road that crosses a core has continuous positions and heights at both material changes', () => {
  const tile = emptyTile(0, 0, 51, 121);
  const area = historicStreetArea(tile);
  assert.equal(area.name, 'Piódão');
  const road = {
    cls: ROAD.RESIDENTIAL, surface: SURF.ASPHALT, width: 4, lanes: 2,
    pts: [10, area.y - tile.originY, 450, area.y - tile.originY], z: [0, 10],
  };
  for (const input of [road, { ...road, pts: [road.pts[2], road.pts[3], road.pts[0], road.pts[1]], z: [10, 0] }]) {
    const [before, inside, after] = historicStreetParts(tile, area, input);
    assert.deepEqual([before.surface, inside.surface, after.surface], [SURF.ASPHALT, SURF.SETT, SURF.ASPHALT]);
    assert.deepEqual(before.pts.slice(-2), inside.pts.slice(0, 2));
    assert.deepEqual(inside.pts.slice(-2), after.pts.slice(0, 2));
    assert.equal(before.z.at(-1), inside.z[0]);
    assert.equal(inside.z.at(-1), after.z[0]);
    assert.ok(Math.abs(Math.abs(inside.pts[2] - inside.pts[0]) - 210) < 1e-8);
  }
  for (const protectedRoad of [{ flags: RF.BRIDGE }, { flags: RF.TUNNEL }, { layer: 1 }, { cls: ROAD.TERTIARY }]) {
    assert.equal(historicStreetParts(tile, area, { ...road, ...protectedRoad }), undefined);
  }
});

test('a Monsaraz gate splits the same decoded access way into sett and exterior asphalt', t => {
  const tile = v10(128, -266);
  if (!tile) return t.skip('The v10 Monsaraz tile is unavailable');
  const road = tile.roads.find(road => road.id === 186129336);
  const [stone, asphalt] = historicStreetParts(tile, historicStreetArea(tile), road);
  assert.equal(stone.surface, SURF.SETT);
  assert.equal(asphalt.surface, SURF.ASPHALT);
  assert.deepEqual(stone.pts.slice(-2), asphalt.pts.slice(0, 2));
  assert.equal(stone.z.at(-1), asphalt.z[0]);
  const oneRoad = { ...tile, roads: [road] };
  assert.ok(buildRoads(oneRoad).some(mesh => mesh.key === 'gnd.asphalt'));
  const colours = groundPaintLayers(oneRoad).filter(layer => layer.quads).map(layer => layer.color);
  assert.ok(colours.includes('#786e67') && colours.includes('#555456'));
});

test('sett and paving-stone road tags never enter the lane-marking material, including on main roads', () => {
  const tile = emptyTile(0, 0, 31, 31);
  for (const cls of [ROAD.PRIMARY, ROAD.TERTIARY, ROAD.RESIDENTIAL]) {
    for (const [surface, key] of [[SURF.SETT, 'gnd.sett'], [SURF.CALCADA, 'gnd.calcada'], [SURF.ASPHALT, 'gnd.asphalt']]) {
      // The baker maps sett and cobblestone to SETT, paving_stones to CALCADA.
      tile.roads = [{ cls, surface, lanes: 3, width: 6, pts: [10, 10, 30, 10], z: [0, 0] }];
      const meshes = buildRoads(tile), carriageway = meshes.find(mesh => mesh.key === key);
      assert.ok(carriageway);
      if (surface === SURF.ASPHALT) assert.ok(meshModes(carriageway).every(mode => mode === 3));
      else assert.ok(!meshes.some(mesh => mesh.key === 'gnd.asphalt'));
    }
  }
});
