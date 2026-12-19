import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from '../bake.mjs';
import { ARCH, MAT, ROOF, STYLE } from '../../shared/enums.js';
import { project } from '../../shared/geo.js';
import { decodeRegionalRow, regionalFacadeRows, regionalRowPalettes, ROW_KIND } from '../../client/buildings/regional-row-finishes.js';
import { renderSettlementBuildings } from '../../client/buildings/settlement-vernacular.js';
import { building } from './fixture.js';
import { cameraCell } from './round22-scene.mjs';
import { assertFlatGeometry, renderedFacades, round23Cameras } from './round23-scene.mjs';

const options = { detail: 1, quality: 'high' };
const transmontano = STYLE.TRAS_OS_MONTES;

function frontageTile(changes = {}) {
  const [e,n] = project(0,-6.7519,41.8031);
  const buildings = [];
  for (let i=0; i<80; i++) {
    const x = 70 + 8*(i % 20), y = 110 + 18*Math.floor(i/20);
    // Alternate shallow tapers. Adjacency must be insensitive to whether
    // the long or short side is entered first.
    const gap = i % 2 ? .11 : .024;
    buildings.push(building({ id:i+1, style:transmontano, archetype:ARCH.TERRACED_HOUSE, levels:2,
      groundZ:666, baseZ:666, height:7.2, roofHeight:1.55, roofShape:ROOF.GABLED,
      ring:Float32Array.of(x,y,x+8-gap,y+.02,x+8-gap-.11,y+10,x+.16,y+11), ...changes }));
  }
  return { zone:0, x:0, y:0, level:0, size:512, originX:e-256, originY:n-256, buildings, roads:[], points:[] };
}

const packed = row => [row.choice.kind,row.choice.color,row.choice.trim];

test('one complete palette covers each of the ten historic-row regions', () => {
  assert.deepEqual(Object.keys(regionalRowPalettes),[
    'minho','douro','trasOsMontes','beiras','estremadura','lisboa','alentejo','algarve','madeira','azores',
  ]);
  for (const [region,{mix,masonry,colours,trim}] of Object.entries(regionalRowPalettes)) {
    assert.equal(mix.length,4,region);
    assert.equal(mix.reduce((sum,n) => sum+n,0),100,region);
    assert.ok(masonry.length && colours.length,region);
    assert.equal(trim.reduce((sum,[,weight]) => sum+weight,0),100,region);
  }
});

test('weighted choices and adjacency are stable under input permutation and neighbour availability', () => {
  const tile = frontageTile();
  const plan = regionalFacadeRows(tile,tile.buildings,options);
  const inspect = ({ lookup, adjacent }) => ({
    choices: [...lookup.values()].map(row => [row.b.id,packed(row)]),
    adjacent: adjacent.map(pair => pair.map(row => row.b.id)),
  });
  assert.equal(plan.adjacent.length,76);
  const repeats = plan.adjacent.filter(([a,b]) => packed(a).join() === packed(b).join()).length;
  assert.ok(repeats < plan.adjacent.length * .04, `${repeats} repeated decorated facades`);
  const permutation = [...tile.buildings].reverse();
  assert.deepEqual(inspect(regionalFacadeRows(tile,permutation,options)),inspect(plan));
  const near = { ...tile, x:1, originX:tile.originX+tile.size };
  const a = renderedFacades(tile, []), b = renderedFacades(tile, [near]);
  assert.deepEqual(a.paints,b.paints);
  assert.deepEqual(a.paints,renderedFacades({...tile,buildings:permutation},[]).paints);
  assertFlatGeometry(renderedFacades(tile,[],undefined,{historicRowFinishes:false}).meshes,a.meshes,'row');
});

test('tagged stone, paint and ceramic retain their mapped finish and high uplands omit inferred tiles', () => {
  const tile = frontageTile({ groundZ:950, baseZ:950 });
  Object.assign(tile.buildings[0],{ material:MAT.GRANITE, tags:{'building:material':'granite'} });
  Object.assign(tile.buildings[1],{ material:MAT.PLASTER, facadeColor:0xe6b34b, tags:{'building:colour':'#e6b34b'} });
  Object.assign(tile.buildings[2],{ material:MAT.AZULEJO, tags:{'building:material':'azulejo'} });
  const before = renderedFacades(tile,[],undefined,{historicRowFinishes:false});
  const { paints, meshes } = renderedFacades(tile,[]);
  for (const id of [1,2]) assert.deepEqual(paints.get(id),before.paints.get(id));
  assert.equal(paints.get(3)?.kind,ROW_KIND.azulejo);
  assert.ok(!paints.get(3)?.marked);
  assert.ok([...paints.entries()].every(([id,value]) => id === 3 || value.kind !== ROW_KIND.azulejo));
  const wall = meshes.find(mesh=>mesh.key==='bld.facade');
  assert.ok(wall.attrs.aAppearance.array.some((word,i) => i % 4 === 3 && decodeRegionalRow(word)));
});

const hasTiles = existsSync('data/tiles-v10/manifest.json');
test('the aggregate Minho mix meets the four finish ranges while retaining established paint', { skip:!hasTiles }, () => {
  const places = new Set(['braga-street','guimaraes-outskirts-street','guimaraes-oliveira-street','viana-do-castelo-street',
    'barcelos-street','fafe-campo-da-feira','pacos-de-ferreira-street','penafiel-street']);
  const mix = [0,0,0,0];
  for (const camera of round23Cameras.filter(c => places.has(c.name))) {
    const {tile,neighbours} = cameraCell(camera);
    const plan = regionalFacadeRows(tile,renderSettlementBuildings(tile,neighbours),options);
    const { paints } = renderedFacades(tile,neighbours);
    for (const row of plan.lookup.values()) {
      const paint = paints.get(row.b.id);
      if (row.region === 'minho' && paint) mix[paint.kind]++;
    }
  }
  const total = mix.reduce((sum,n) => sum+n,0);
  assert.ok(total >= 800, `eligible owners ${total}`);
  for (const [kind,min,max] of [[ROW_KIND.stone,15,25],[ROW_KIND.white,20,30],
    [ROW_KIND.plaster,35,45],[ROW_KIND.azulejo,10,15]]) {
    const share = Math.round(100*mix[kind]/total);
    assert.ok(share>=min && share<=max,`Minho finish ${kind}: ${share}%, mix ${mix.join('/')}`);
  }
});

test('the Douro palette covers ordinary Porto fronts and keeps their painted party-wall geometry', { skip:!hasTiles }, () => {
  const {tile,neighbours} = cameraCell({lon:-8.618268220877619,lat:41.15277865417718});
  const before = renderedFacades(tile,neighbours,undefined,{historicRowFinishes:false});
  const after = renderedFacades(tile,neighbours);
  assertFlatGeometry(before.meshes,after.meshes,'Cedofeita');
  const a = before.meshes.find(m=>m.key==='bld.facade').attrs.aAppearance.array;
  const b = after.meshes.find(m=>m.key==='bld.facade').attrs.aAppearance.array;
  let fronts = 0;
  for (let i=3;i<b.length;i+=4) {
    if (!(b[i] & 8) || !decodeRegionalRow(b[i],b[i-1])) continue;
    assert.equal(b[i],a[i]);
    fronts++;
  }
  assert.ok(fronts>100,'the shared mix reaches existing Porto street facades');
});

test('rendered historic-row choices meet the two Trás-os-Montes targets and restore Beja barras', { skip:!hasTiles }, () => {
  const needed = ['braganca-street','miranda-do-douro-street','beja-street','montalegre-street','babe-stair'];
  for (const camera of round23Cameras.filter(c => needed.includes(c.name))) {
    const {tile,neighbours} = cameraCell(camera);
    const before = renderedFacades(tile,neighbours,undefined,{historicRowFinishes:false});
    const after = renderedFacades(tile,neighbours);
    assertFlatGeometry(before.meshes,after.meshes,camera.name);
    assert.deepEqual(before.stairs,after.stairs,camera.name);
    const sample = [...after.paints.values()].filter(p => p.marked);
    const count = kind => sample.filter(p=>p.kind===kind).length;
    if (camera.name==='braganca-street' || camera.name==='miranda-do-douro-street') {
      assert.ok(sample.length>=80,camera.name);
      assert.ok(count(ROW_KIND.stone)<=sample.length/3,camera.name);
      assert.ok(count(ROW_KIND.white)+count(ROW_KIND.plaster)>sample.length*.55,camera.name);
      assert.ok(count(ROW_KIND.azulejo)>0 && count(ROW_KIND.azulejo)<sample.length*.15,camera.name);
      assert.equal(after.stairs.length,0,camera.name);
    } else if (camera.name==='beja-street') {
      assert.ok(sample.filter(p=>p.trim===4).length>sample.length*.16);
      assert.ok(sample.filter(p=>p.trim===5).length>sample.length*.09);
      assert.ok(count(ROW_KIND.white)>sample.length*.72);
    } else if (camera.name==='montalegre-street') assert.equal(count(ROW_KIND.azulejo),0);
    else assert.equal(sample.length,0);
  }
});
