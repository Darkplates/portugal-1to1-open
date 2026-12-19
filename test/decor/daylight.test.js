import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from '../../client/decor/build.js';
import { fitDecor } from '../../client/decor/placement.js';
import { makeDemoTile } from '../../client/decor/demo.js';
import { closeup, shutterParts } from '../../client/decor/closeup.js';
import { shutterShare } from '../../client/decor/plugin.js';

test('Lisbon civil Sundays and darkness increase the deterministic shutter share', () => {
  const saturday = new Date('2026-06-20T22:59Z'), sunday = new Date('2026-06-20T23:01Z');
  assert.deepEqual([saturday, sunday].flatMap(d => [shutterShare(d, 0), shutterShare(d, 1)]), [8,39,28,59]);
  const data = fitDecor(build(makeDemoTile('baixa').tile).data);
  for (const p of data.near.filter(p => p.kind === 'front')) {
    if (p.shutter === undefined) continue;
    assert.ok(!['pharmacy', 'atm', 'post', 'cafe'].includes(p.shop));
    const slats = shutterParts(p);
    assert.ok(slats.length > 10 && slats.every(s => s[0] === 'box' && s.slice(1).every(Number.isFinite)));
  }
});

test('three glass panels share the lamp batch and preserve the night window tint', () => {
  const item = fitDecor(build(makeDemoTile('baixa').tile).data).near.find(p => p.shop === 'cafe');
  const displays = new Set();
  for (const shop of ['shop', 'pastry', 'grocery', 'pharmacy']) {
    const { parts, panes } = closeup({ ...item, shop });
    assert.deepEqual([...panes.values()], [1,1,2]);
    for (const [i, tag] of panes) {
      assert.equal(parts[i][0], 'lamp');
      assert.equal(parts[i][8], tag === 2 ? 0x334749 : shop === 'pharmacy' ? 0x80a59c : 0xb18a61);
    }
    displays.add(JSON.stringify(parts.map(p => p.slice(4,7))));
  }
  assert.equal(displays.size, 4);
});

test('plain and striped canvas touches its wall, clears the ceiling and folds at a live balcony', () => {
  const data = build(makeDemoTile('baixa').tile).data;
  const snapshot = structuredClone(data.batches);
  const fitted = fitDecor(data);
  const awnings = fitted.near.filter(p => p.kind === 'awning');
  assert.equal(new Set(awnings.map(p => p.plain)).size, 2);
  for (const item of awnings) {
    const [b,i] = item.refs[0], batch = fitted.batches[b], m = batch.matrices, k = i*16;
    const { anchor: a, top, ceiling } = item;
    const depth = (m[k+12]-a.x)*Math.sin(a.yaw)+(m[k+14]+a.y)*Math.cos(a.yaw);
    assert.ok(depth + .17 - Math.hypot(m[k+8],m[k+10])/2 < 0);
    assert.ok(top+.1 <= ceiling);
    const colours = new Set(item.refs.map(([,j]) => batch.colors.slice(j*3,j*3+3).join()));
    assert.equal(colours.size, item.plain ? 1 : 2);
    const v = [a.x, a.h+top, -a.y];
    const mesh = { userData: { meshKey: 'bld.detail' }, geometry: {
      attributes: { position: { array: [...v, v[0]+.1,v[1],v[2], v[0],v[1],v[2]+.1] } },
      index: { array: [0,1,2] },
    } };
    const blocked = fitDecor(data, undefined, undefined, [mesh]);
    assert.ok(!blocked.near.some(p => p.kind === 'awning' && p.anchor === a));
    assert.deepEqual(blocked.counts, fitted.counts);
  }
  assert.deepEqual(data.batches, snapshot);
});
