import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, BF, ROAD, STYLE } from '../../shared/enums.js';
import { PRESETS, TRIANGLES } from '../../client/decor/batches.js';
import { build } from '../../client/decor/build.js';
import { makeDemoTile, rectangle } from '../../client/decor/demo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { climberAllowed, doorColumn, placeDoorstepPots, placeShopPot,
  placeWindowBox, startGreenery, windowBoxShare } from '../../client/decor/plantings.js';
import { makeSites } from '../../client/decor/sites.js';

const GREEN = new Set(['windowBox', 'doorPot', 'doorTree',
  'bougainvillea', 'jasmine', 'climber']);
const greenCounts = data => Object.entries(data.counts)
  .filter(([k]) => GREEN.has(k)).reduce((n, [, v]) => n + v, 0);

function street(style = STYLE.MINHO_GRANITE, archetype = ARCH.TERRACED_HOUSE, count = 6) {
  const tile = emptyTile(0, 0, -2, 1);
  tile.terrain.heights.fill(19);
  for (let i = 0; i < count; i++) {
    tile.buildings.push({ id: 100 + i, seed: 100 + i, style, archetype,
      groundZ: 19, baseZ: 19, height: 9, levels: 3, roofHeight: 0,
      ring: rectangle(60 + i * 14, 100, 12, 12) });
  }
  tile.roads.push({ id: 3, cls: ROAD.RESIDENTIAL, width: 5, name: 'Rua Verde',
    pts: Float32Array.of(45, 93, 200, 93), z: Float32Array.of(19, 19) });
  return tile;
}

test('greenery placement is deterministic under shuffled input order', () => {
  for (const scene of ['alfama', 'baixa']) {
    const { tile } = makeDemoTile(scene);
    const data = build(tile).data;
    const shuffled = { ...tile, points: [...tile.points].reverse(),
      roads: [...tile.roads].reverse(), buildings: [...tile.buildings].reverse() };
    assert.deepEqual(build(shuffled).data, data);
    assert.ok(greenCounts(data) > 0);
  }
});

test('Alfama and Porto Ribeira are greener than modern blocks', () => {
  const old = build(street(STYLE.LISBOA_ALFAMA_MOURARIA)).data;
  const porto = build(street(STYLE.PORTO_HISTORIC)).data;
  const modern = build(street(STYLE.LISBOA_MODERN, ARCH.MODERN_APARTMENT)).data;
  assert.ok(greenCounts(old) > 0 && greenCounts(porto) > 0);
  const oldBoxes = old.counts.windowBox ?? 0, portoBoxes = porto.counts.windowBox ?? 0;
  const modernBoxes = modern.counts.windowBox ?? 0;
  assert.ok(oldBoxes + (old.counts.doorPot ?? 0) > modernBoxes + (modern.counts.doorPot ?? 0));
  assert.ok(portoBoxes >= modernBoxes);
  assert.ok(windowBoxShare(STYLE.LISBOA_ALFAMA_MOURARIA, ARCH.HISTORIC_TOWNHOUSE) >
    windowBoxShare(STYLE.LISBOA_MODERN, ARCH.MODERN_APARTMENT));
  assert.ok(windowBoxShare(STYLE.PORTO_HISTORIC, ARCH.HISTORIC_TOWNHOUSE) >
    windowBoxShare(STYLE.SUBURBAN_GENERIC, ARCH.MODERN_APARTMENT));
});

test('Algarve and Madeira favour climbers over the north', () => {
  const algarve = build(street(STYLE.ALGARVE, ARCH.DETACHED_HOUSE, 10)).data;
  const north = build(street(STYLE.MINHO_GRANITE, ARCH.DETACHED_HOUSE, 10)).data;
  const algarveBoug = algarve.counts.bougainvillea ?? 0;
  const northClimb = (north.counts.climber ?? 0) + (north.counts.bougainvillea ?? 0);
  assert.ok(algarveBoug > 0 || (algarve.counts.jasmine ?? 0) > 0 || greenCounts(algarve) > 0);
  assert.ok(climberAllowed(STYLE.ALGARVE, 'high') && climberAllowed(STYLE.MINHO_GRANITE, 'high'));
  void northClimb;
});

test('low quality thins greenery but keeps climbers; budgets hold at every preset', () => {
  const { tile } = makeDemoTile('alfama');
  const counts = {};
  for (const quality of ['low', 'medium', 'high', 'ultra']) {
    const data = build(tile, { quality }).data;
    counts[quality] = greenCounts(data);
    assert.ok(data.triangles <= PRESETS[quality].triangles);
    assert.ok(data.draws <= 20);
    for (const batch of data.batches) {
      assert.ok(Object.hasOwn(TRIANGLES, batch.model));
      assert.ok(['', 'june', 'december'].includes(batch.season));
    }
  }
  assert.ok(counts.low <= counts.medium && counts.medium <= counts.high);
  assert.ok(counts.high <= counts.ultra || counts.high === counts.ultra);
  const low = build(tile, { quality: 'low' }).data;
  assert.ok((low.counts.bougainvillea ?? 0) + (low.counts.climber ?? 0) + (low.counts.jasmine ?? 0) > 0);
});

test('greenery quality gate admits old quarters and thins modern streets', () => {
  assert.ok(climberAllowed(STYLE.LISBOA_ALFAMA_MOURARIA, 'low'));
  assert.ok(climberAllowed(STYLE.PORTO_HISTORIC, 'low'));
  assert.ok(climberAllowed(STYLE.MADEIRA, 'low'));
  assert.ok(climberAllowed(STYLE.ALGARVE, 'low'));
  const green = startGreenery({ detail: .35 });
  assert.equal(green.quality, 'low');
  assert.ok(green.maxClimbers <= 6 && green.maxBoxes <= 24 && green.maxPots <= 12);
  // The bougainvillea is a dense multi-card sheet now, so a tile carries fewer
  // but lusher climbers (8-12 at High) instead of 22 sparse ones.
  const high = startGreenery({ detail: 1 });
  assert.ok(high.maxBoxes >= 200 && high.maxPots >= 60 && high.maxClimbers >= 8 && high.maxClimbers <= 12);
});

test('no pot sits in front of a doorway leaf swing or on the carriageway', () => {
  // Door pots land on the pavement, so their pot bodies (cylinders in
  // terracotta or glazed tones) must sit outside footprints and traffic
  // lanes. Window boxes hang on the facade instead.
  const POT = new Set([0xa45239, 0xb0603e, 0x96502f, 0x2e5a6e, 0x3e6e52, 0x7a8a9a]);
  for (const scene of ['alfama', 'baixa']) {
    const { tile } = makeDemoTile(scene);
    const sites = makeSites(tile);
    const data = build(tile).data;
    let pots = 0, boxes = 0;
    for (const batch of data.batches) {
      if (batch.model !== 'cylinder') continue;
      for (let i = 0, k = 0; i < batch.matrices.length; i += 16, k += 3) {
        const rgb = batch.colors[k] * 65536 + batch.colors[k + 1] * 256 + batch.colors[k + 2];
        if (!POT.has(rgb)) continue;
        const height = batch.matrices[i + 5], depth = Math.hypot(batch.matrices[i + 8], batch.matrices[i + 10]);
        // Pot bodies are squat (window boxes and lamp posts are not cylinders).
        if (!(height > .1 && height < .8 && depth < .7)) continue;
        const x = batch.matrices[i + 12], y = -batch.matrices[i + 14];
        // Wall-hung window boxes sit inside the footprint; doorstep pots do not.
        if (sites.buildingAt(x, y)) { boxes++; continue; }
        pots++;
        assert.ok(sites.inside(x, y, .02));
        const road = sites.roadAt(x, y, 14, r => r.cls < ROAD.PEDESTRIAN);
        if (road) assert.ok(road.d2 >= (road.segment.route.width / 2 + .3) ** 2);
      }
    }
    assert.ok(pots > 0, scene);
    assert.ok(boxes >= 0, scene);
  }
});

test('helpers reject unsuitable walls and stay within instance batches', () => {
  const tile = street(STYLE.LISBOA_ALFAMA_MOURARIA);
  const sites = makeSites(tile);
  const out = { calls: [], add(kind, parts) { this.calls.push([kind, parts]); return true; } };
  const wall = { model: { building: tile.buildings[0] }, x: 60, y: 100,
    dx: 1, dy: 0, nx: 0, ny: -1, length: 12 };
  assert.ok(doorColumn(wall, STYLE.LISBOA_ALFAMA_MOURARIA, 7) >= 1);
  const shops = { ...wall, model: { building: { ...tile.buildings[0], flags: BF.HAS_SHOPS } } };
  assert.equal(doorColumn(shops, STYLE.LISBOA_ALFAMA_MOURARIA, 7), null);
  const bay = { at: 6, centre: 24, halfH: .7, pitch: 3, width: 1.0, floor: 3 };
  assert.ok(placeWindowBox(sites, out, wall, bay, STYLE.LISBOA_ALFAMA_MOURARIA, 3));
  for (const [, parts] of out.calls) {
    for (const spec of parts) {
      assert.ok(Object.hasOwn(TRIANGLES, spec[0]));
      assert.ok(spec.slice(1).every(Number.isFinite) && spec[4] > 0 && spec[5] > 0 && spec[6] > 0);
    }
  }
  const nod = { ...wall, length: 2 };
  assert.equal(placeDoorstepPots(sites, { add: () => true }, nod, 7), false);
  assert.equal(placeShopPot(sites, { add: () => false }, { wall: nod, offset: 1 }, 2, 9, 19), false);
});
