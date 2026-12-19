import assert from 'node:assert/strict';
import { test } from 'node:test';
import { northernTownContext } from '../../client/buildings/northern-towns.js';
import { ARCH, BF, LC, MAT, STYLE } from '../../shared/enums.js';
import { project, tileOf } from '../../shared/geo.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { building } from './fixture.js';
import { auditSites, facadeRows, readTown, summarize } from './northern-town-audit.mjs';

test('decoded v10 Póvoa and Vila do Conde draw rendered and tiled townhouses at both LODs', t => {
  for (const [site, minCount] of [['povoa', 700], ['vila-do-conde', 350]]) {
    const town = readTown(auditSites[site]);
    if (!town.owners.length) return t.skip('v10 town tiles are unavailable');
    const near = facadeRows(town);
    const { domestic, wall, tiled } = summarize(near);
    assert.ok(domestic >= minCount);
    assert.ok(wall.GRANITE / domestic < .23, `${site}: ${wall.GRANITE} granite fronts`);
    assert.ok(tiled / domestic >= .25 && tiled / domestic <= .40, `${site}: ${tiled} tiled fronts`);
    const compact = facadeRows(town, undefined, 0);
    const parent = facadeRows(readTown(auditSites[site], 1), undefined, 0);
    let parentsChecked = 0;
    for (const [id, row] of near) {
      if (!row.domestic || !row.profile.startsWith('Minho historic')) continue;
      const tone = (.96 + .08 * (((row.record.seed >>> 8) & 65535) / 65536)) / 1.04;
      const expected = row.color.map(c => Math.round(c * tone));
      assert.deepEqual(compact.get(id).color, expected, `L0 compact paint on ${id}`);
      if (!parent.has(id)) continue;
      assert.deepEqual(parent.get(id).color, expected, `L1 paint on ${id}`);
      parentsChecked++;
    }
    assert.ok(parentsChecked > minCount * .75);
  }
});

test('decoded village and rural controls retain their original bare granite share', t => {
  for (const [site, minCount] of [['arcos-de-valdevez', 50], ['soajo', 200], ['lindoso', 90], ['sistelo', 90]]) {
    const town = readTown(auditSites[site]);
    if (!town.owners.length) return t.skip('v10 rural tiles are unavailable');
    const { domestic, wall, tiled, profiles } = summarize(facadeRows(town));
    assert.ok(domestic >= minCount);
    assert.deepEqual(wall, { GRANITE: domestic }, site);
    assert.deepEqual(profiles, { 'Minho granite house': domestic }, site);
    assert.equal(tiled, 0);
  }
});

test('town selection preserves mapped materials, dated modern houses, specialised buildings and explicit paint', () => {
  const [e, n] = project(0, -8.761, 41.38);
  const tile = emptyTile(0, 0, ...tileOf(0, e, n));
  const x = e - tile.originX, y = n - tile.originY;
  const ring = Float32Array.of(x, y, x + 12, y, x + 12, y + 8, x, y + 8);
  const options = { ring, style: STYLE.MINHO_GRANITE, archetype: ARCH.TERRACED_HOUSE, flags: 0 };
  const fixture = [
    { material: MAT.GRANITE }, { material: MAT.PLASTER }, { material: MAT.AZULEJO },
    { appearanceEra: '1960-1990' }, { tags: { start_date: '1973' } }, { archetype: ARCH.MODERN_APARTMENT },
    { archetype: ARCH.CHURCH }, { style: STYLE.PORTO_MODERN }, { style: STYLE.PORTO_HISTORIC },
    { flags: BF.PART }, { facadeColor: 0xe9bda4 }, { tags: { building: 'farm' } },
  ];
  tile.buildings = fixture.map((overrides, i) => building({ ...options, ...overrides, id: i + 1 }));
  const town = { owners: [tile], neighbours: [], inside: () => true };
  const rows = facadeRows(town);
  assert.equal(rows.get(1).material, MAT.GRANITE);
  assert.equal(rows.get(2).material, MAT.PLASTER);
  assert.equal(rows.get(2).tiled, false);
  assert.equal(rows.get(3).material, MAT.AZULEJO);
  assert.equal(rows.get(3).tiled, true);
  for (const id of [4, 5, 6, 7, 8, 9, 10, 12]) assert.ok(!rows.get(id).profile.startsWith('Minho historic'), id);
  assert.equal(rows.get(11).tiled, false);
});

test('unlabelled built-up fabric qualifies with dense street evidence, while an isolated farmyard does not', () => {
  const tile = emptyTile(0, 0, 0, 0);
  tile.landcover.cls.fill(LC.BUILTUP);
  const plot = (x, y) => Float32Array.of(x, y, x + 72, y, x + 72, y + 72, x, y + 72);
  const source = building({ style: STYLE.BEIRA_GRANITE,
    ring: Float32Array.of(240, 240, 260, 240, 260, 252, 240, 252) });
  tile.buildings.push(source);
  assert.equal(northernTownContext(tile)(source, [], 240), undefined);
  for (const x of [136, 216, 296]) for (const y of [136, 216, 296]) tile.buildings.push({ ring: plot(x, y) });
  for (let j = 0; j < tile.landcover.n; j++) for (const i of [52, 53, 72, 73]) {
    tile.landcover.cls[j * tile.landcover.n + i] = LC.ROAD_SURFACE;
  }
  assert.match(northernTownContext(tile)(source, [], 240).profile.label, /^Minho historic/);
});
