import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from '../bake.mjs';
import { buildBuildings } from '../../client/buildings/build.js';
import { cleanRing, signedArea } from '../../client/buildings/polygon.js';
import { regionalFacadeRows, ROW_GRANITE_CASING, ROW_MARBLE_CASING } from '../../client/buildings/regional-row-finishes.js';
import { southernTowns } from '../../client/buildings/southern-towns.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { ARCH, BF, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { building } from './fixture.js';
import { round24Cameras } from './round24-scene.mjs';
import { assertSouthernWhitewash } from './round30-proof.mjs';
import { cameraTiles, measureBuildingCell, readTile, round25Builds, round25Cameras } from './round25-scene.mjs';

const options = { quality:'high', detail:1, infillPlan:[] };
const hasTiles = existsSync('data/tiles-v10/manifest.json');
const snapshot = process.env.W340_ROUND24;

test('archived historic street meshes retain their draw batches and triangle budget', () => {
  const { cameras } = JSON.parse(readFileSync(new URL('./r25/geometry.json', import.meta.url)));
  assert.equal(cameras.length, round25Cameras.length);
  for (const { name, cells, medium = {} } of cameras) {
    assert.ok(Object.keys(cells).length > 0, name);
    for (const { R24, R25 } of [...Object.values(cells), ...Object.values(medium)]) {
      assert.deepEqual(R25.draws, R24.draws, name);
      assert.ok(R25.triangles <= R24.triangles * 1.10, name);
    }
  }
});

function core(lon,lat,records) {
  const [e,n] = project(0,lon,lat);
  return { zone:0, x:0, y:0, level:0, size:512, originX:e-256, originY:n-256,
    buildings:records, terrain:{ n:2, heights:new Float32Array(4) }, roads:[], points:[] };
}

test('ordinary Olhão hips can become recessed roof terraces with mapped and measured roofs protected', () => {
  const town = { municipalityCode:'0810', municipality:'Olhão', freguesia:'Olhão' };
  const house = building({ style:STYLE.ALGARVE, archetype:ARCH.TERRACED_HOUSE, flags:BF.HEIGHT_ESTIMATED,
    caop:town, roofShape:ROOF.HIPPED, roofDirection:-1, roofHeight:2.1, levels:2, height:8.1,
    material:MAT.AUTO, roofColor:-1, ring:Float32Array.of(200,200,215,200,215,212,200,212) });
  const tile = core(-7.8424,37.0253,[house]);
  const ring = cleanRing(house.ring), area = signedArea(ring);
  const context = southernTowns(tile,options,1);
  const district = context.find(house,ring,area,0,0,0);
  assert.equal(context.shape(district,house,house.roofShape,area),ROOF.FLAT);
  for (const change of [{ flags:0 }, { roofDirection:40 }, { roofColor:0x9e7856 },
    { tags:{ 'roof:shape':'hipped' } }, { tags:{ 'roof:height':'2.1' } }, { tags:{ 'roof:material':'tiles' } }]) {
    const mapped = { ...house, ...change };
    assert.equal(context.shape(district,mapped,mapped.roofShape,area),ROOF.HIPPED);
  }
  const { draws } = measureBuildingCell(buildBuildings,tile,[]);
  assert.ok(draws.includes('bld.roof.flat'));
  assert.ok(!draws.includes('bld.roof.tile'));
  const earlier = buildBuildings(tile,{...options,olhaoRoofscape:false});
  assert.ok(earlier.some(mesh => mesh.key === 'bld.roof.tile'));
});

test('local marble and granite treatments are stable under input permutation and preserve explicit finishes', () => {
  function fixture(style, code, lon, lat, dressing, bit) {
    const records = Array.from({length:34},(_,i) => {
      const x = 138+i%17*8, y = 220+(i>=17?17:0);
      return building({ id:i+1, seed:45875*i, style, archetype:ARCH.TERRACED_HOUSE, level:0, flags:0,
        levels:2, height:6.7, roofShape:ROOF.HIPPED, roofHeight:1.55,
        material:MAT.AUTO, facadeColor:i === 16 ? 0x997546 : -1,
        caop:{ municipalityCode:code }, ring:Float32Array.of(x,y,x+7.97,y,x+7.97,y+9,x,y+9) });
    });
    const tile = core(lon,lat,records);
    const choices = values => [...regionalFacadeRows(tile,values,options).lookup.values()]
      .map(row => [row.b.id,row.dressing,row.choice]);
    const forward = choices(records);
    assert.ok(forward.every(([,rule]) => rule === dressing));
    assert.deepEqual(choices([...records].reverse()),forward);
    const actual = buildBuildings(tile,options).find(mesh => mesh.key === 'bld.facade');
    assert.ok(actual.attrs.aAppearance.array.some((value,i) => i % 4 === 3 && value & bit));
    const mapped = buildBuildings({...tile,buildings:[records[16]]},options).find(mesh => mesh.key === 'bld.facade');
    assert.ok(!mapped.attrs.aAppearance.array.some((value,i) => i % 4 === 3 && value & bit));
  }
  fixture(STYLE.ALENTEJO_WHITE,'0714',-7.4188,38.7794,'marble',ROW_MARBLE_CASING);
  fixture(STYLE.MINHO_GRANITE,'1301',-8.0770,41.2691,'graniteCasing',ROW_GRANITE_CASING);
});

test('neutral lime draws keep blue or ochre on Alentejo historic and commercial fronts', () => {
  for (const [lon,lat,code,flag] of [
    [-7.1630,38.8812,'1207',BF.HISTORIC],
    [-7.5985,37.9447,'0213',BF.HAS_SHOPS],
  ]) {
    const records = Array.from({length:60},(_,i) => {
      const x = 70+i%20*9, y = 110+Math.floor(i/20)*15;
      return building({ id:i+1, seed:93413*i, style:STYLE.ALENTEJO_WHITE, archetype:ARCH.TERRACED_HOUSE,
        flags:0, levels:2, height:6.7, material:MAT.AUTO, facadeColor:-1, caop:{ municipalityCode:code },
        ring:Float32Array.of(x,y,x+8,y,x+8,y+7,x,y+7) });
    });
    const tile = core(lon,lat,records);
    const defaultRows = regionalFacadeRows(tile,records,options).lookup;
    const marked = records.map(b => ({ ...b, flags:flag }));
    const markedRows = regionalFacadeRows(tile,marked,options).lookup;
    const neutral = [...defaultRows.values()].filter(row => row.choice.trim === 3);
    assert.ok(neutral.length >= 5,code);
    for (const row of neutral) assert.ok([4,5].includes(markedRows.get(row.b.ring).choice.trim),code);
  }
});

test('all twelve cameras sit above decoded terrain and outside opaque building volumes', {skip:!hasTiles}, () => {
  const world = createWorld(readTile);
  assert.equal(round25Cameras.length,12);
  assert.equal(new Set(round25Cameras.map(p => p.street)).size,12);
  for (const pose of round25Cameras) {
    assert.equal(pose.eye,undefined,pose.name);
    const [e,n] = project(0,pose.lon,pose.lat);
    const { tiles } = cameraTiles(pose);
    const tile = tiles.find(t => e >= t.originX && e < t.originX+t.size && n >= t.originY && n < t.originY+t.size);
    const height = pose.h-terrainSampler(tile)(e-tile.originX,n-tile.originY);
    assert.ok(height >= 1.7 && height <= 15,`${pose.name}: ${height} m`);
    assert.ok(!world.blocked(0,e,n,pose.h,0,0,0,null,true),pose.name);
  }
});

test('new historic street cells keep draw batches and the triangle cap and retain the eight R24 controls', {
  skip:!snapshot || !hasTiles,
}, async () => {
  const { R24, R25 } = await round25Builds(snapshot);
  for (const pose of [...round25Cameras,...round24Cameras]) {
    const { tiles, cell } = cameraTiles(pose);
    const tile = tiles.find(t => `0/${t.x}/${t.y}` === cell);
    const neighbours = tiles.filter(other => other !== tile);
    if (round24Cameras.includes(pose)) {
      const converted=assertSouthernWhitewash(R25(tile,{...options,neighbours}), R24(tile,{...options,neighbours}), pose.name);
      assert.equal(converted>0,['porta-nova-faro','tavira-street'].includes(pose.name),pose.name);
      continue;
    }
    const before = measureBuildingCell(R24,tile,neighbours,{features:true});
    const after = measureBuildingCell(R25,tile,neighbours,{features:true});
    assert.deepEqual(after.draws,before.draws,pose.name);
    assert.ok(after.triangles <= before.triangles * 1.10,pose.name);
    if (pose.name === 'olhao-street') {
      assert.ok(after.features.mirantes.length > before.features.mirantes.length,pose.name);
      assert.ok(after.features.upperMirantes.length > before.features.upperMirantes.length,pose.name);
      const mediumBefore = measureBuildingCell(R24,tile,neighbours,{quality:'medium'});
      const mediumAfter = measureBuildingCell(R25,tile,neighbours,{quality:'medium'});
      assert.deepEqual(mediumAfter.draws,mediumBefore.draws,pose.name);
      assert.ok(mediumAfter.triangles <= mediumBefore.triangles * 1.10,pose.name);
      const far = {...options, quality:'low', detail:0, neighbours};
      assert.deepEqual(R25(tile,far),R24(tile,far),pose.name);
    }
    if (pose.name === 'vila-vicosa-street') assert.ok(after.features.marble.length > 10,pose.name);
    if (pose.name === 'amarante-street') assert.ok(after.features.granite.length > 0,pose.name);
  }
});
