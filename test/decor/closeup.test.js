import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { makeDemoTile } from '../../client/decor/demo.js';
import { build } from '../../client/decor/build.js';
import { fitDecor } from '../../client/decor/placement.js';
import { closeup } from '../../client/decor/closeup.js';

// Rebased to quality-budgets policy and approved greenery (W355 tiers3)
for (const [scene, digest] of Object.entries({
  baixa: '98dab60d870005cc6903048fe321b13081630fb0355589e7a21ed5e3297fdb2f',
  alfama: 'ebe84e3973f0865467cfdd0ab383d75230c4e8258be58b0d2ead3e3ff049a77b',
})) test(scene + ' pins round nine transforms, colours, source-only signs and counts', () => {
  const { tile } = makeDemoTile(scene);
  const d = build(tile).data;
  assert.equal(createHash('sha256').update(JSON.stringify([d.batches, d.labels, d.counts])).digest('hex'), digest);
  assert.deepEqual(build(tile).data, d);
  const fitted = fitDecor(d);
  const keys = new Set(fitted.batches.map(b => b.season + ':' + b.model));
  for (const item of fitted.near) {
    const detail = closeup(item, fitted.batches);
    assert.deepEqual(detail, closeup(item, fitted.batches));
    for (const [model, ...args] of detail.parts) {
      assert.ok(args.every(Number.isFinite));
      assert.ok(args.slice(3, 6).every(n => n > 0));
      keys.add(':' + model);
    }
    if (item.shop === 'pharmacy') {
      assert.equal(detail.parts.filter(p => p[0] === 'lamp' && p[8] === 0x33e875).length, 2);
    }
  }
  assert.ok(keys.size <= fitted.batches.length + 2);
  assert.equal(fitted.near.filter(p => p.kind === 'terrace').length, fitted.terraces.length);
  const blocked = fitDecor(d, undefined, () => false);
  assert.ok(blocked.near.every(p => p.kind === 'front' || p.kind === 'awning'));
  for (const item of blocked.near) for (const [batch, i] of item.refs)
    assert.ok(i * 16 < blocked.batches[batch].matrices.length);
});

test('both kiosk roofs and wide-pavement screens use existing primitives', () => {
  const { near } = fitDecor(build(makeDemoTile('baixa').tile).data);
  const kiosk = near.find(p => p.kind === 'kiosk');
  assert.equal(closeup({ ...kiosk, modern: true }).hidden.length, 1);
  assert.equal(closeup({ ...kiosk, modern: false }).hidden.length, 0);
  const terrace = near.find(p => p.kind === 'terrace');
  assert.ok(closeup({ ...terrace, screen: true }).parts.length > closeup({ ...terrace, screen: false }).parts.length);
});
