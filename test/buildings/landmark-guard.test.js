import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { ARCH, BF } from '../../shared/enums.js';
import { tileReader } from '../../tools/qa/pose/world.mjs';
import { listenForTiles } from '../../client/workers/tile-worker.js';
import { inputs, inspect } from './landmark-guard.mjs';

test('national replacements retain clear footprints, bounded heights and complete worker cells', {
  skip:!existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
}, async t=>{
  const read=tileReader('data/tiles-v10');
  let dispatch,reply;
  listenForTiles({
    addEventListener(_,fn){ dispatch=fn; },
    postMessage(data,transfer){ reply=structuredClone(data,{transfer}); },
  },async ({zone,x,y})=>read(zone,x,y));
  const checked=new Set();
  for await (const input of inputs()) {
    const {tile,id,hits,prepared}=input;
    const cell=tile.x+'/'+tile.y;
    await t.test(id+' '+cell,async ()=>{
      const result=inspect(input);
      assert.ok(hits.some(b=>b.flags&BF.LANDMARK));
      for (const b of hits) if (b.flags&BF.LANDMARK) assert.ok(!result.owners.has(b.id));
      // The adjacent church intersects the outer relation in the source.
      assert.deepEqual(result.intrusions.map(id=>[id,hits.find(b=>b.id===id)?.archetype]),
        id==='torre-dos-clerigos' ? [[-19135485,ARCH.CHURCH]] : []);
      assert.deepEqual(result.bad,[]);
      assert.ok(result.owners.size > 0);
      const {zone,x,y,key,level,landmarkIds,quality,baseOnly}=prepared;
      reply=undefined;
      await dispatch({data:{id,type:'load',request:{zone,x,y,key,level,landmarkIds,quality,baseOnly,
        pluginIds:['landscape']}}});
      assert.equal(reply?.type,'tile',reply?.message);
      const keys=reply.payload.meshes.map(m=>m.key);
      assert.ok(keys.includes('gnd.terrain') && keys.includes('bld.facade'));
      assert.ok(!keys.includes('fallback.buildings'));
      checked.add(cell);
    });
  }
  assert.deepEqual(checked,new Set(['-151/-573','-79/320','-117/-2','-116/-2','-201/-211']));
});
