import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { estimateLevels, floorHeights } from '../../shared/archetypes.js';
import { QUARTER_OFFICE_LIMIT, quarterOffice, quarterOffices, quarterOfficesEnabled } from '../../client/buildings/quarter-offices.js';

const office = (extra = {}) => ({
  id: 7, ring: [0, 0, 18, 0, 18, 11, 0, 11], height: 16.4, levels: 5, flags: 0, seed: 0x1234abcd,
  archetype: ARCH.CONTEMPORARY, style: STYLE.LISBOA_BAIXA_CHIADO, material: MAT.AUTO, roofShape: ROOF.FLAT, ...extra,
});

test('an office mapped in a historic quarter is built as a block of that quarter with a hipped roof', () => {
  const source = office();
  const old = quarterOffice(source);
  assert.equal(old.archetype, ARCH.POMBALINE_BLOCK);
  assert.equal(old.sourceArchetype, ARCH.CONTEMPORARY);
  assert.equal(old.roofShape, ROOF.HIPPED);
  assert.ok(old.roofHeight >= .45 && old.roofHeight <= 3.4);
  // The mapped height stays the eave: the ridge rises above it.
  assert.equal(old.height - old.roofHeight, source.height);
  assert.equal(old.ring, source.ring);
  assert.equal(source.archetype, ARCH.CONTEMPORARY, 'the tile record is not mutated');
  for (const style of [STYLE.LISBOA_ALFAMA_MOURARIA, STYLE.LISBOA_BAIRRO_ALTO, STYLE.PORTO_HISTORIC,
    STYLE.EVORA_HISTORIC, STYLE.SINTRA_ROMANTIC]) {
    assert.equal(quarterOffice(office({ style })).archetype, ARCH.HISTORIC_TOWNHOUSE);
  }
  // A mapped roof shape is evidence and stays.
  const gabled = quarterOffice(office({ roofShape: ROOF.GABLED, roofHeight: 2 }));
  assert.equal(gabled.roofShape, ROOF.GABLED);
  assert.equal(gabled.height, 16.4);
});

test('modern quarters, real towers and mapped modern evidence keep their contemporary blocks', () => {
  for (const extra of [
    { style: STYLE.LISBOA_AVENIDAS }, { style: STYLE.LISBOA_MODERN }, { style: STYLE.PORTO_MODERN }, { style: STYLE.DEFAULT },
    { archetype: ARCH.TOWER }, { archetype: ARCH.MODERN_APARTMENT }, { archetype: ARCH.POMBALINE_BLOCK },
    { material: MAT.GLASS }, { material: MAT.CONCRETE }, { material: MAT.METAL },
    { levels: QUARTER_OFFICE_LIMIT.levels + 1 }, { height: QUARTER_OFFICE_LIMIT.height + 1 },
    { tags: { start_date: '1972' } }, { flags: BF.PART }, { flags: BF.LANDMARK }, { landmark: true },
    { minHeight: 3 }, { facadeArchetype: ARCH.TERRACED_HOUSE }, { userData: { synthetic: true } },
  ]) assert.equal(quarterOffice(office(extra)), undefined, JSON.stringify(extra));
  assert.equal(quarterOffice(office({ tags: { start_date: '1780' } })).archetype, ARCH.POMBALINE_BLOCK);
});

test('a tile list is resolved once and left alone when it holds no quarter office', () => {
  const high = { quality: 'high' };
  const plain = [office({ style: STYLE.LISBOA_MODERN }), office({ archetype: ARCH.POMBALINE_BLOCK })];
  assert.equal(quarterOffices(plain, high), plain);
  const mixed = [office(), plain[0]];
  const resolved = quarterOffices(mixed, high);
  assert.notEqual(resolved, mixed);
  assert.equal(resolved[0].archetype, ARCH.POMBALINE_BLOCK);
  assert.equal(resolved[1], plain[0]);
  assert.equal(quarterOffices(mixed, high), resolved, 'cached per list');
  assert.equal(quarterOffices(mixed, { quality: 'ultra' }), resolved);
  assert.equal(quarterOffices(undefined, high), undefined);
});

test('Low, Medium and callers without a tier keep the mapped list, and the switches turn the rich tiers off', () => {
  const mixed = [office(), office({ style: STYLE.LISBOA_MODERN })];
  for (const opts of [undefined, {}, { quality: 'low' }, { quality: 'medium' }, { quality: 'high', quarterOffices: false }]) {
    assert.equal(quarterOfficesEnabled(opts), false, JSON.stringify(opts));
    assert.equal(quarterOffices(mixed, opts), mixed, JSON.stringify(opts));
  }
  assert.equal(quarterOfficesEnabled({ quality: 'high' }), true);
  assert.equal(quarterOfficesEnabled({ quality: 'ultra' }), true);
  globalThis.PORTUGAL_QUARTER_OFFICES = 0;
  try {
    assert.equal(quarterOfficesEnabled({ quality: 'high' }), false);
    assert.equal(quarterOffices(mixed, { quality: 'ultra' }), mixed);
  } finally { delete globalThis.PORTUGAL_QUARTER_OFFICES; }
});

test('a shop mapped as retail in a historic quarter is an old block with the storeys of its quarter', () => {
  const retail = (extra = {}) => office({ archetype: ARCH.RETAIL_BOX, levels: 5, height: 27.5, ...extra });
  const clearance = floorHeights(ARCH.RETAIL_BOX, STYLE.LISBOA_BAIXA_CHIADO).floor;
  assert.equal(clearance, 5.5);
  const floors = floorHeights(ARCH.POMBALINE_BLOCK, STYLE.LISBOA_BAIXA_CHIADO, 18 * 11, 0x1234abcd);

  // Floors counted on the map, height from the bake's store clearance.
  const block = quarterOffice(retail());
  assert.equal(block.archetype, ARCH.POMBALINE_BLOCK);
  assert.equal(block.sourceArchetype, ARCH.RETAIL_BOX);
  assert.equal(block.levels, 5);
  assert.equal(block.flags & BF.HAS_SHOPS, BF.HAS_SHOPS, 'the shop stays on the ground floor');
  assert.equal(block.roofShape, ROOF.HIPPED);
  const eave = block.height - block.roofHeight;
  assert.ok(Math.abs(eave - (floors.ground + 4 * floors.floor)) < 1e-9);
  assert.ok(eave < 27.5 - 5, `eave ${eave}`);

  // A mapped height is evidence and stays the eave.
  const surveyed = quarterOffice(retail({ height: 15 }));
  assert.equal(surveyed.levels, 5);
  assert.ok(Math.abs(surveyed.height - surveyed.roofHeight - 15) < 1e-9);

  // Nothing mapped: the bake guessed one store floor. The block has the storeys of its neighbours.
  const guessed = quarterOffice(retail({ levels: 1, height: 5.5, flags: BF.HEIGHT_ESTIMATED }));
  assert.equal(guessed.levels, estimateLevels(ARCH.POMBALINE_BLOCK, STYLE.LISBOA_BAIXA_CHIADO, 18 * 11, 0x1234abcd));
  assert.ok(guessed.levels >= 3 && guessed.height - guessed.roofHeight > 10);
  // A large unmapped footprint is more likely a market or a store hall.
  const side = Math.sqrt(QUARTER_OFFICE_LIMIT.guessedArea) + 1;
  assert.equal(quarterOffice(retail({ levels: 1, height: 5.5, flags: BF.HEIGHT_ESTIMATED, ring: [0, 0, side, 0, side, side, 0, side] })), undefined);

  // The height limit applies to the block as built, not to the store clearance of the bake.
  const six = quarterOffice(retail({ levels: 6, height: 33 }));
  assert.equal(six.archetype, ARCH.POMBALINE_BLOCK);
  assert.ok(six.height <= QUARTER_OFFICE_LIMIT.height);
  assert.equal(quarterOffice(retail({ levels: 9, height: 49.5 })), undefined);

  // A mapped roof stays, and the storeys below it are still re-pitched.
  const gabled = quarterOffice(retail({ style: STYLE.PORTO_HISTORIC, levels: 4, height: 23.3, roofShape: ROOF.GABLED, roofHeight: 1.3 }));
  assert.equal(gabled.archetype, ARCH.HISTORIC_TOWNHOUSE);
  assert.equal(gabled.roofShape, ROOF.GABLED);
  assert.equal(gabled.roofHeight, 1.3);
  assert.ok(gabled.height < 23.3 - 4, `height ${gabled.height}`);

  for (const extra of [{ style: STYLE.LISBOA_MODERN }, { style: STYLE.DEFAULT }, { material: MAT.METAL }, { flags: BF.LANDMARK },
    { tags: { start_date: '1988' } }]) assert.equal(quarterOffice(retail(extra)), undefined, JSON.stringify(extra));
  assert.equal(retail().archetype, ARCH.RETAIL_BOX);
});
