import assert from 'node:assert/strict';
import test from 'node:test';
import { build } from '../../client/decor/build.js';
import { ARCH, PT, ROAD, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';

test('Baixa mapped retail and dining get signs, sunward canvas and central terrace tables', () => {
  const tile = emptyTile(0, 0, -171, -207);
  tile.terrain.heights.fill(19);
  tile.buildings.push({ id: 5, seed: 5, archetype: ARCH.POMBALINE_BLOCK, style: STYLE.LISBOA_BAIXA_CHIADO,
    groundZ: 19, baseZ: 19, height: 15, levels: 4, ring: Float32Array.of(95, 105, 121, 105, 121, 115, 95, 115) });
  tile.roads.push({ id: 9, cls: ROAD.PEDESTRIAN, width: 8, name: 'Rua Augusta',
    pts: Float32Array.of(88, 100, 130, 100), z: Float32Array.of(19, 19) });
  tile.points.push(
    { id: 20, kind: PT.POI_FOOD, name: 'Restaurante das Flores', tags:{ outdoor_seating:'yes' }, x: 103, y: 108, z: 19 },
    { id: 21, kind: PT.POI_SHOP, name: 'Livraria Augusta', x: 114, y: 108, z: 19 },
  );
  const { data } = build(tile, { quality: 'high' });
  assert.ok(data.labels.some(label => label.title === 'Livraria Augusta'));
  assert.ok(data.labels.some(label => label.title === 'Restaurante das Flores'));
  assert.ok(data.counts.awning >= 1);
  assert.ok(data.counts.terrace >= 2);
  const parasols = data.batches.find(batch => batch.model === 'cone' && !batch.season).matrices;
  assert.ok(Array.from(parasols).filter((_, i) => i % 16 === 14).every(z => Math.abs(z + 100) < .1));
});
