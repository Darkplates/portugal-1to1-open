import test from 'node:test';
import assert from 'node:assert/strict';
import { ARCH, AREA, BF, LC, PLACE, PT, ROAD, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { build } from '../../client/decor/build.js';
import { rectangle } from '../../client/decor/demo.js';
import { closeup } from '../../client/decor/closeup.js';
import { fitDecor } from '../../client/decor/placement.js';
import { shutterClosed, shutterShare } from '../../client/decor/plugin.js';
import { roomType, roomVariants } from '../../client/decor/shop-glass.js';

test('Each shop type uses all three layouts across neighbouring windows regardless of input order',()=>{
  const fronts=[];
  for (const shop of ['pharmacy','bakery','convenience','books','clothes','coffee']) {
    const front=build(street({shop})).data.placements.find(p=>p.kind==='front');
    for (let i=0;i<3;i++) fronts.push({...front,pointId:fronts.length+1,anchor:{x:4*i,y:2}});
  }
  const variants=roomVariants(fronts);
  assert.deepEqual(variants,roomVariants([...fronts].reverse()));
  for (let i=0;i<fronts.length;i+=3)
    assert.deepEqual(fronts.slice(i,i+3).map(p=>variants.get(p.pointId)).sort(),[0,1,2]);
});

test('Window profiles follow the shop tag and reuse three instanced panes',()=>{
  for (const [i,shop] of ['pharmacy','bakery','convenience','books','clothes','coffee'].entries()) {
    const {data}=build(street({shop}));
    const front=fitDecor(data).near.find(p=>p.kind==='front');
    assert.equal(roomType(front),i+1);
    const {stock,parts,panes}=closeup(front);
    assert.deepEqual([...panes.values()],[1,1,2]);
    assert.ok(stock.size>0 && [...stock].every(i=>parts[i][0]==='box' && !panes.has(i)));
  }
});

function street(tags, style = STYLE.MINHO_GRANITE) {
  const tile = emptyTile(0,0,-15,-40);
  tile.terrain.heights.fill(70);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.points.push({ kind:PT.PLACE_LABEL, attr:PLACE.TOWN, id:2, x:100, y:94, z:70, name:'Vila' });
  tile.buildings.push({ id:1, flags:tags ? BF.HAS_SHOPS : 0, seed:1, style,
    archetype:ARCH.TERRACED_HOUSE, height:9, levels:2, baseZ:70, groundZ:70,
    ring:rectangle(80,100,14,10) });
  tile.roads.push({ id:3, name:'Largo', cls:ROAD.PEDESTRIAN, width:4,
    pts:Float32Array.of(71,94,120,94), z:Float32Array.of(70,70) });
  if (tags) {
    tile.points.push({ id:7, kind:tags.shop ? PT.POI_SHOP : PT.POI_FOOD,
      name:'Casa do Largo', x:87, y:102, z:70 });
    tile.decor = {poiTags:{7:tags}};
  } else tile.decor = {houseNumbers:{1:'16B'}};
  return tile;
}

test('pedestrian cafe fallback is one table and respects explicit seating exclusions', () => {
  for (const tags of [{amenity:'cafe'},{shop:'pastry'}]) {
    for (const outdoor_seating of [undefined,'no','rooftop','yes','sidewalk']) {
      const {data} = build(street({...tags,outdoor_seating}));
      const fallback = !outdoor_seating && tags.amenity==='cafe';
      assert.equal(!!data.counts.terrace,fallback || ['yes','sidewalk'].includes(outdoor_seating));
      if (fallback) assert.equal(data.counts.terrace,1);
    }
  }
});

test('the awning name fits the fabric, or stays on the wall under a low balcony', () => {
  const {data} = build(street({amenity:'cafe'},STYLE.ALGARVE));
  const canopy = data.placements.find(p=>p.kind==='awning');
  const original = data.labels.find(l=>l.title==='Casa do Largo');
  assert.ok(canopy.extend);
  const fitted = fitDecor(data).labels.find(l=>l.title===original.title);
  assert.equal(fitted.w,canopy.width*.6);
  assert.ok(fitted.height < .13);
  assert.ok(Math.abs(fitted.h-(canopy.anchor.h+canopy.top-.24))<1e-8);
  assert.ok(Math.abs(fitted.y-original.y)>.6);
  const folded = fitDecor({...data,placements:data.placements.map(p=>
    p===canopy ? {...p,extend:false} : p)}).labels.find(l=>l.title===original.title);
  assert.equal(folded.w,canopy.width*.6);
  assert.equal(folded.y,original.y);
  assert.equal(folded.h,original.h);
  assert.ok(original.w > fitted.w);
});

test('a square can be a node or plaza polygon, a plain footway is insufficient', () => {
  const tile = street({amenity:'restaurant'});
  tile.roads[0].cls = ROAD.FOOTWAY;
  assert.ok(!build(tile).data.counts.terrace);
  tile.points.push({kind:PT.PLACE_LABEL,attr:PLACE.SQUARE,id:33,x:87,y:95,z:70});
  assert.equal(build(tile).data.counts.terrace,1);
  tile.points.pop();
  tile.areas.push({cls:AREA.PLAZA,rings:[rectangle(80,90,16,10)]});
  assert.equal(build(tile).data.counts.terrace,1);
  tile.decor.poiTags[7].outdoor_seating='no';
  assert.ok(!build(tile).data.counts.terrace);
});

test('granite returns, threshold and produce crates fit behind the shutter', () => {
  for (const shop of ['butcher','convenience']) {
    const tile = street({shop});
    const data = build(tile).data;
    const item = fitDecor(data,()=>70.12).near.find(p=>p.kind==='front');
    assert.ok(item.reveal);
    assert.ok(Math.abs(item.rise-.12)<1e-6);
    const {parts,panes} = closeup(item);
    assert.deepEqual(parts,closeup(item).parts);
    const glass = parts[panes.keys().next().value];
    const stone = parts.find(p=>p[8]===0xaba498 && p[5]>1);
    const depth = glass[2]-stone[2]+(stone[6]-glass[6])/2;
    assert.ok(depth>=.10 && depth<=.15);
    const sill = parts.find(p=>p[6]===.306);
    assert.ok(sill[3]-sill[5]/2 < 70.12 && sill[3]+sill[5]/2 > 70.12);
    assert.equal(parts.length-closeup({...item,town:false}).parts.length,10);
    const date = new Date('2026-06-19T12:00Z');
    assert.ok(shutterClosed({...item,shutter:99},shutterShare(date,1),1));
    assert.ok(!shutterClosed({...item,shutter:99},shutterShare(date,0),0));
    const allDay = build(street({shop,opening_hours:'24/7'})).data.placements.find(p=>p.kind==='front');
    assert.ok(!shutterClosed(allDay,59,1));
  }
});

test('a numbered residential door gets a letter slot and a ring, commercial hosts do not', () => {
  const tile = street();
  const data = build(tile).data;
  const door = fitDecor(data).near.find(p=>p.kind==='doorway');
  assert.equal(data.labels[door.labelStart].title,'16B');
  const {parts} = closeup(door);
  assert.equal(parts.length,17);
  assert.ok(parts.every(([model,...v])=>model==='box' && v.every(Number.isFinite)));
  assert.deepEqual(build(tile).data,data);
  tile.buildings[0].flags = BF.HAS_SHOPS;
  assert.ok(!build(tile).data.placements?.some(p=>p.kind==='doorway'));
});
