import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BF } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { tileReader } from '../../client/landmarks/ilhas/w248-survey.mjs';
import { collect } from '../../client/landmarks/ilhas/w346-survey.mjs';
import { entries, layouts } from '../../client/landmarks/ilhas/w346-sites.js';
import { heritageSites } from '../../client/landmarks/ilhas/w346-heritage.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { build } from '../../client/landmarks/ilhas/build.js';
import plugin from '../../client/landmarks/ilhas/plugin.js';
import { THREE } from './three-fixture.mjs';

const available = existsSync('data/tiles-v10');

test('W346 traces, names and anchor grades reproduce from the local sources', {
  skip: !available || !existsSync('data/features-v4'),
}, async () => {
  assert.deepEqual(await collect(),{entries,layouts});
  assert.equal(layouts['savoy-palace'].parts.main.rings.length,7);
  assert.equal(layouts['pestana-casino-park'].parts.main.rings.length,2);
  assert.equal(layouts['pacos-do-concelho-de-velas'].parts.main.rings.length,2);
  assert.equal(layouts['museu-carlos-machado-santo-andre'].parts.main.rings.length,2);
  assert.deepEqual(entries.map(row=>row.osmIds[0]),[168383586,125959125,204781910,599882151,947765267,1210648929,
    631321388,301461397,109864278,139704023,759776156,202522478,
    -16112429,-20431565,382269485,306109107,305842786,473307771,
    173132262,144416749,110372621,-9569605,330922272,170049034,
    -16377275,204815280,126109776,138471556,166692338,73694789]);
});

test('Each W346 addition replaces only the matching encoded building', {skip:!available}, async () => {
  const read = tileReader(), ctx = {THREE,services:{},settings:{quality:'high'}};
  plugin.init(ctx);
  try {
    for (const {id,zone,lon,lat,groundM,osmIds:[osm]} of entries) {
      const [e,n] = project(zone,lon,lat);
      const tile = await read(zone,e,n);
      const key = [zone,0,tile.x,tile.y].join('/');
      assert.equal(tile.buildings.filter(row=>row.id===osm).length,1,id);
      const root = createLandmark(id,{...ctx,e,n,zone,groundZ:groundM});
      const group = new THREE.Group();
      group.add(root);
      try {
        assert.equal(root.visible,false);
        for (const [claimed,name] of [[false,''],[true,'wrong'],[true,id],[false,id]]) {
          const buildings = tile.buildings.map(b=>b.id!==osm ? b : {...b,landmark:name,
            flags:claimed ? b.flags|BF.LANDMARK : b.flags&~BF.LANDMARK});
          const data = build({...tile,buildings}).data;
          plugin.onTileAdded(key,group,{plugins:{[plugin.id]:data}});
          assert.equal(root.visible,claimed && name===id,id);
        }
      } finally {
        plugin.onTileRemoved(key);
        disposeLandmark(root);
      }
    }
  } finally { plugin.dispose(); }
});

// A single owner can contain more than one replacement. Exercise the
// decoded state and a complete set of claims without changing the tile.
test('Third island audit ranks 7–12 activate together on five owners', {skip:!available}, async t=>{
  const read=tileReader(), owners=new Map();
  const sites=entries.filter(site=>heritageSites[site.id]);
  assert.equal(sites.length,6);
  for(const entry of sites) {
    const {id,zone,lon,lat,osmIds:[osm],heightM}=entry;
    assert.deepEqual(LANDMARKS.filter(site=>site.osmIds?.includes(osm)).map(site=>site.id),[id]);
    const [e,n]=project(zone,lon,lat), tile=await read(zone,e,n);
    const key=[zone,0,tile.x,tile.y].join('/');
    const rows=tile.buildings.filter(row=>row.id===osm);
    assert.equal(rows.length,1,id);
    const [row]=rows;
    assert.equal(Math.round(row.height*100),Math.round(heightM*100),id);
    const encoded=Boolean(row.flags&BF.LANDMARK);
    assert.equal(row.landmark || '',encoded ? id : '',id);
    if(!owners.has(key)) owners.set(key,{tile,sites:new Map()});
    owners.get(key).sites.set(osm,{entry,e,n,encoded});
  }
  assert.equal(owners.size,5);
  assert.equal(owners.get('4/0/-47/41').sites.size,2);
  const ctx={THREE,services:{},settings:{quality:'high'}};
  plugin.init(ctx);
  try {
    for(const [key,{tile,sites}] of owners) {
      const group=new THREE.Group(), roots=[];
      try {
        for(const {entry,e,n,encoded} of sites.values()) {
          const root=createLandmark(entry.id,{...ctx,e,n,zone:entry.zone,groundZ:entry.groundM});
          roots.push({root,encoded});
          group.add(root);
          assert.equal(root.levels.length,3,entry.id);
          t.diagnostic([key,entry.id,encoded?'encoded':'pending'].join(' '));
        }
        const buildings=tile.buildings.map(row=>sites.has(row.id)
          ? {...row,landmark:sites.get(row.id).entry.id,flags:row.flags|BF.LANDMARK} : row);
        for(const source of [tile,{...tile,buildings}]) {
          const {data}=build(source);
          plugin.onTileAdded(key,group,{plugins:{[plugin.id]:data}});
          for(const {root,encoded} of roots)
            assert.equal(root.visible,source===tile ? encoded : true,root.userData.landmark);
        }
      } finally {
        plugin.onTileRemoved(key);
        for(const {root} of roots) disposeLandmark(root);
      }
    }
  } finally { plugin.dispose(); }
});
