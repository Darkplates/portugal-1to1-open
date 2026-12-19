import assert from 'node:assert/strict';
import test from 'node:test';
import { onlyWithBake } from '../bake.mjs';
import { unproject } from '../../shared/geo.js';
import { CLIFF_ROCK } from '../../client/landscape/cliff-lithology.js';
import { dolomitePlanes, cliffDepth, shelfFraction } from '../../client/landscape/cliff-relief.js';
import { hitHeadland, loadHeadland, renderMeshes } from './headland-audit.mjs';
import prior from '../../tools/qa/cameras/polish-w356-r14.json' with {type:'json'};
import shots from '../../tools/qa/cameras/polish-w356-r15.json' with {type:'json'};

test('W356 round 15 compares identical absolute camera poses', () => {
  assert.equal(shots.length,22);
  assert.deepEqual(shots,prior.map(c=>({...c,name:c.name.replace('r14','r15')})));
});

test('W356 southwestern fracture planes have steep returns, broad faces and a resistant upper lip', () => {
  for (const [e,n] of [[-72757,-296258],[-76775,-293312]]) {
    let previous, returns=0, flat=0, lips=0, ledges=0;
    for (let x=e;x<e+400;x++) {
      const depth=dolomitePlanes(x,n,20,30);
      if (Math.abs(depth-previous)>1) returns++;
      if (depth===previous) flat++;
      if (depth<dolomitePlanes(x,n,11,30)-1) lips++;
      previous=depth;
      const offset=f=>cliffDepth(CLIFF_ROCK.LIMESTONE,x,n,-2.8,30,f,false);
      assert.equal(offset(0),0);
      assert.equal(offset(1),0);
      const bed=i=>offset(shelfFraction(i,5,-2.8,30,x,n));
      if (bed(2)-bed(3)>1) ledges++;
      for (const count of [2,3,4,5,6,12]) {
        for(let i=1;i<count;i++){
          const f=shelfFraction(i,count,-2.8,30,x,n);
          assert.ok(Math.abs(offset(f))<6);
          assert.equal(offset(f),offset(f));
        }
      }
    }
    assert.ok(returns>12 && flat>50 && lips>60 && ledges>40);
  }
});

onlyWithBake('W356 Odeceixe offshore overlay clears the water and leaves the dry beach intact', async () => {
  const view=shots.find(c=>c.name.endsWith('odeceixe'));
  const input=await loadHeadland(view,1);
  const hits=hitHeadland(input,[[550,582],[573,558],[688,642],[683,646],[418,287],[428,290],[800,535]]);
  const beach=hits.pop();
  assert.equal(beach.key,'gnd.sand');
  assert.ok(Math.abs(beach.h-.62)<1e-4);
  for(const hit of hits) assert.equal(hit.key,'sea');
});

onlyWithBake('W356 tidal blocks intersect the foot at both capes inside the L0 budget',async () => {
  for (const [e,n] of [[-72757,-296258],[-76775,-293312]]) {
    const [lon,lat]=unproject(0,e,n);
    const input=await loadHeadland({lon,lat},0);
    const entry=[...input.tiles.values()][0];
    const meshes=renderMeshes(entry);
    const rocks=meshes.filter(m=>m.rock!==undefined);
    const face=rocks.find(m=>m.rock===CLIFF_ROCK.LIMESTONE);
    const added=(meshes[0].indices.length-entry.mesh.indices.length)/3+
      rocks.reduce((sum,m)=>sum+m.positions.length/9,0);
    assert.ok(added<=3198);
    const p=face.positions.slice(-216);
    for(let i=0;i<216;i+=72) {
      assert.ok(p[i+1]>.6 && p[i+10]<0);
      for(let j=18;j<72;j+=18) assert.deepEqual(p.slice(i,i+3),p.slice(i+j,i+j+3));
    }
  }
});
