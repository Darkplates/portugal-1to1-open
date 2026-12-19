import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, BF, PT, ROAD, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/decor/build.js';
import { makeDemoTile, rectangle } from '../../client/decor/demo.js';
import { shopKind, shopPointAttr } from '../../client/decor/poi.js';
import { closeup } from '../../client/decor/closeup.js';
import { PRESETS } from '../../client/decor/batches.js';
import { sorted } from '../../client/decor/sites.js';

test('disjoint outer rings and clipped roads with shared IDs have a stable order', () => {
  for (const key of ['ring', 'pts']) {
    const parts = [12, 4, 8].map(x => ({ id: -7, [key]: Float32Array.of(0, 0, x, 0, x, 10) }));
    assert.deepEqual(sorted(parts), sorted([...parts].reverse()));
  }
});

function street() {
  const tile = emptyTile(0, 0, -2, 1);
  tile.terrain.heights.fill(19);
  const building = { seed: 7, archetype: ARCH.MODERN_APARTMENT, style: STYLE.DEFAULT,
    groundZ: 19, baseZ: 19, height: 13, levels: 4, roofHeight: 0 };
  tile.buildings.push({ ...building, id: 1, ring: rectangle(60, 100, 12, 12) },
    { ...building, id: 2, ring: rectangle(72, 100, 14, 12), flags: BF.HAS_SHOPS });
  tile.roads.push({ id: 3, cls: ROAD.RESIDENTIAL, width: 5, name: 'Rua Nova',
    pts: Float32Array.of(45, 93, 110, 93), z: Float32Array.of(19, 19) });
  return tile;
}

test('a point belongs to its own facade and a domestic entrance stays clear', () => {
  const tile = street();
  for (const [i, x] of [72.1, 73, 78, 82, 83, 84].entries())
    tile.points.push({ id: 11+i, x, y: 102, z: 19, kind: PT.POI_SHOP, name: '', tags: { shop: 'butcher' } });
  const data = build(tile).data;
  const fronts = data.placements.filter(p => p.kind === 'front');
  assert.ok(fronts.length >= 2 && fronts.length < tile.points.length);
  assert.ok(fronts.every(p => p.hostId === 2 && !p.labelCount && p.width >= 2.32));
  assert.ok(!data.labels.some(l => l.theme === 'painted'));
  assert.ok(fronts.reduce((sum, p) => sum+p.width, 0) <= 14-1.27);
  for (const [i, p] of fronts.entries()) for (const q of fronts.slice(i+1))
    assert.ok(Math.abs(p.anchor.x-q.anchor.x) >= (p.width+q.width)/2);
  tile.buildings[1].archetype = ARCH.CHURCH;
  assert.ok(!build(tile).data?.counts.butcher);
});

test('tags select distinct unbranded shop fittings and an inset door', () => {
  const models = new Set();
  for (const [tags, kind] of [[{ amenity: 'pharmacy' }, 'pharmacy'], [{ amenity: 'cafe' }, 'cafe'],
    [{ shop: 'bakery' }, 'pastry'], [{ shop: 'minimarket' }, 'grocery'],
    [{ shop: 'butcher' }, 'butcher'], [{ shop: 'hairdresser' }, 'barber']]) {
    const tile = street();
    const point = { id: 8, x: 78, y: 102, z: 19, kind: PT.POI_SHOP, name: 'Santa Rosa', tags };
    tile.points.push(point);
    assert.equal(shopKind(point), kind);
    const data = build(tile).data;
    const front = data.placements.find(p => p.kind === 'front');
    assert.equal(front.shop, kind);
    assert.equal(front.labelCount, 1);
    const sign = data.labels[front.labelStart];
    assert.ok(['painted','villagePaint','villageEnamel'].includes(sign.theme));
    assert.deepEqual([sign.title, sign.subtitle], ['Santa Rosa', '']);
    const { parts, panes } = closeup(front, data.batches);
    const [window, , door] = [...panes.keys()].map(i => parts[i]);
    assert.ok(door[2] > window[2] && door[4] >= .8 && door[4] <= 1.01);
    models.add(JSON.stringify(parts));
  }
  assert.equal(models.size, 6);
  assert.equal(shopPointAttr(PT.POI_SHOP, { shop: 'hairdresser' }), 0);
  assert.equal(shopKind({ kind: PT.POI_SHOP, name: 'Barbearia do Largo' }), 'barber');
});

test('window dressing is seeded, bounded and respects known building age', () => {
  const { tile } = makeDemoTile('alfama');
  for (const [quality, budget] of Object.entries(PRESETS)) {
    const data = build(tile, { quality }).data;
    assert.ok(data.triangles <= budget.triangles && data.draws <= 20);
    assert.deepEqual(build({ ...tile, points: [...tile.points].reverse() }, { quality }).data, data);
  }
  const { counts } = build(tile).data;
  assert.ok(counts.curtain && counts.flowerPot && counts.laundry && counts.estendal);
  for (const b of tile.buildings) {
    b.archetype = ARCH.MODERN_APARTMENT;
    b.tags = { start_date: '1962' };
  }
  assert.ok(!build(tile).data.counts.airConditioner);
  for (const b of tile.buildings) b.tags.start_date = '1982';
  assert.ok(build(tile).data.counts.airConditioner);
});
