import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { building } from './fixture.js';

test('glass retail walls carry the compact mixed-cladding subtype without a new batch', () => {
  const retail = building({ archetype: ARCH.RETAIL_BOX, style: STYLE.MADEIRA, material: MAT.GLASS,
    levels: 8, height: 44, roofShape: ROOF.FLAT, roofHeight: 0 });
  const office = { ...retail, archetype: ARCH.CONTEMPORARY };
  const opaque = { ...retail, material: MAT.CONCRETE };
  const build = (record, detail) => buildBuildings({ buildings: [record] }, { detail, infillPlan: [] });

  const farRetail = build(retail, 0).find(mesh => mesh.key === 'bld.facade.far');
  const farOffice = build(office, 0).find(mesh => mesh.key === 'bld.facade.far');
  const farOpaque = build(opaque, 0).find(mesh => mesh.key === 'bld.facade.far');
  const widths = mesh => mesh.attrs.aBldLightMetres.array.filter((_, i) => i % 3 === 2);
  assert.ok(widths(farRetail).every(width => width < 0));
  assert.deepEqual(widths(farRetail).map(Math.abs), widths(farOffice));
  assert.deepEqual(widths(farRetail).map(Math.abs), widths(farOpaque));
  assert.deepEqual(farRetail.indices, farOffice.indices);
  assert.deepEqual(farRetail.positions, farOffice.positions);
  assert.deepEqual(build(retail, 1).map(mesh => mesh.key).sort(), ['bld.glass', 'bld.roof.flat']);
});
