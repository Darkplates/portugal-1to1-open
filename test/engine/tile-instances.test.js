import assert from 'node:assert/strict';
import test from 'node:test';
import { createTileAdapter } from '../../client/engine/render.js';
import { propsOnlyTile, tileAdapterContext } from './tile-adapter-fixture.mjs';

const matrix = x => new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]);
const batch = (model, x, color) => ({ model, matrices: matrix(x), ...(color && { colors: Float32Array.from(color) }) });
const origin = { e: 100, n: 200 };

for (const stage of [false, true]) {
  test(`prop meshes coalesce when an extension is ${stage ? 'staged' : 'mounted directly'}`, async () => {
    const adapter = await createTileAdapter(tileAdapterContext(), true);
    const base = propsOnlyTile({ key: '0/0/0/0', level: 0, size: 512, originX: 0, originY: 0,
      instances: [batch('olive', 10)] });
    const extension = propsOnlyTile({ ...base.payload, instances: [batch('olive', 50), batch('olive', 30, [1, 0, 0]),
      batch('fig', 70)] });
    try {
      adapter.mount(base, origin);
      adapter.show(base, true);
      const baseOlive = base.node.children[0];
      if (stage) await adapter.stage(extension, origin, true);
      const [stagedOlive, stagedTint, stagedFig] = extension.node?.children ?? [];

      adapter.extend(base, extension.payload, stage ? extension : undefined);
      const { children } = base.node;
      assert.equal(children.length, 3);
      assert.equal(base.staticProps.length, 3);
      assert.equal(base.payload.instances.length, 3);
      const olive = children.find(mesh => mesh.userData.meshKey === 'prop.olive' && !mesh.instanceColor);
      assert.deepEqual(olive.instanceMatrix.array, new Float32Array([...matrix(50), ...matrix(10)]));
      assert.equal(olive.count, 2);
      assert.ok(olive.boundingBox.min.x < 10 && olive.boundingBox.max.x > 50);
      assert.deepEqual(children.find(mesh => mesh.instanceColor).instanceColor.array, new Float32Array([1, 0, 0]));
      assert.equal(olive.matrixWorld.x, -100);
      assert.equal(adapter.visibleTiles().has(base), true);
      assert.equal(baseOlive.disposals, 1);
      if (stage) {
        assert.equal(stagedOlive.disposals, 1);
        assert.ok(children.includes(stagedTint) && children.includes(stagedFig));
        assert.equal(extension.node.children.length, 0);
      }
      adapter.updatePropDetail({ position: { x: 700, z: 0 } }, origin, 'high');
      assert.equal(olive.castShadow, false);
      adapter.dispose(base);
      assert.ok(children.every(mesh => mesh.disposals === 1));
      assert.equal(baseOlive.disposals, 1);
    } finally { adapter.close(); }
  });
}
