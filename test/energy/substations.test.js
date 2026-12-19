import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {decodeTile} from '../../shared/tilecodec.js';
import {sampleTerrain} from '../../client/engine/collision.js';
import substations from '../../client/energy/substations.js';
import {build,prepare} from '../../client/infrastructure/build.js';

test('Substation pads are unique, separated and contained by the host L0 tile',()=>{
  const seen=new Set(),centres=[];
  for(const [key,rows] of Object.entries(substations)){
    const [zone,i,j]=key.split('/').map(Number);
    for(const [x,y,h,a,id] of rows){
      assert.ok(Number.isFinite(x+y+h+a)&&Number.isSafeInteger(id)&&!seen.has(id));
      seen.add(id);
      assert.ok(Math.abs(x-i*512-256)<=232&&Math.abs(y-j*512-256)<=232);
      assert.ok(centres.every(([z,e,n])=>z!==zone||Math.hypot(x-e,y-n)>=42));
      centres.push([zone,x,y]);
    }
  }
  assert.equal(seen.size,227);
});

test('All surveyed gravel pads meet local v10 terrain and stream once',async t=>{
  if(!existsSync('data/tiles-v10/0'))return t.skip('Requires local national v10');
  for(const [key,rows] of Object.entries(substations)){
    const [zone,i,j]=key.split('/');
    const path='data/tiles-v10/'+zone+'/0/'+i+'/'+j+'.bin.gz';
    const tile=decodeTile(gunzipSync(readFileSync(path)));
    await prepare(tile);
    const actual=build(tile).data.filter(r=>r[0]==='substation');
    assert.deepEqual(actual,rows.map(([x,y,h,a])=>['substation',x,y,h,a,1,1,1,0]));
    for(const [x,y,h,a,id] of rows){
      const c=Math.cos(a),s=Math.sin(a);
      for(let u=-16;u<=16;u+=2)for(let v=-11;v<=11;v++){
        const d=h-sampleTerrain(tile.terrain,tile.size,x-tile.originX+c*u-s*v,y-tile.originY+s*u+c*v);
        assert.ok(d>0&&d<1.6,id+' pad clearance '+d);
      }
    }
  }
});
