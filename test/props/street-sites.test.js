import test from 'node:test';
import assert from 'node:assert/strict';
import { AREA, LC, PT, ROAD, RF } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { streetSites } from '../../client/props/street-sites.js';
import { buildProps } from '../../client/props/build.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { STREET_MODELS } from '../../client/props/catalog.js';
import { Mesh } from '../../client/props/mesh.js';

const road = { cls: ROAD.RESIDENTIAL, id: 8, pts: [12, 100, 400, 100], z: [0,0], width: 6, flags: 0 };
function fixture() {
  const tile = emptyTile(0,0,-12,-12);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads = [road];
  tile.points = [
    { id: 44, kind: PT.RECYCLING, x: 45, y: 107, z: 0, dir: -1 },
    { id: 4252064697, kind: PT.POI_OTHER, x: 62, y: 107, z: 0, dir: -1 },
    { id: 14015745551, kind: PT.POI_OTHER, x: 87, y: 107, z: 0, dir: -1 },
    { id: 59, kind: PT.BENCH, x: 130, y: 107, z: 0, dir: -1 },
  ];
  return tile;
}

test('recycling is one mapped triple and does not displace benches, lamps or parked cars', () => {
  const tile = fixture();
  const batches = t => buildProps(t, {quality:'high'}).instances;
  const withSites = batches(tile);
  const old = batches({...tile, points:tile.points.slice(3)});
  assert.deepEqual(withSites.filter(b => !STREET_MODELS.includes(b.model)), old);
  assert.equal(withSites.length, old.length + 2);
  assert.deepEqual(withSites, batches(tile));
  assert.deepEqual(streetSites(tile).map(s => s.model), ['ecoponto','parking-meter']);
  assert.equal(withSites.find(b => b.model === 'ecoponto').matrices.length, 16);
  assert.deepEqual(streetSites({...tile,points:tile.points.toReversed()}), streetSites(tile));
});

test('rejects unknown POIs, shop collection points, obstructed, wet and steep sites', () => {
  const tile = fixture();
  const [p] = tile.points;
  for (const patch of [{name:'Supermarket'}, {x:NaN}, {x:.15}, {y:103}, {z:4}, {kind:PT.POI_OTHER}]) {
    assert.deepEqual(streetSites({...tile,points:[{...p,...patch}]}), []);
  }
  tile.points = [p];
  assert.deepEqual(streetSites(tile,[{x:45,y:108}]), []);
  const ring = [43,105,47,105,47,109,43,109];
  assert.deepEqual(streetSites({...tile,areas:[{cls:AREA.WATER,rings:[ring]}]}), []);
  assert.deepEqual(streetSites({...tile,buildings:[{ring,baseZ:0,groundZ:0,height:5}]}), []);
  for (let i=0; i<tile.terrain.heights.length; i++) tile.terrain.heights[i] = i%129 - 11.25;
  assert.deepEqual(streetSites(tile), []);
});

test('C1 faces out of a named one-way service exit only at a connected junction', () => {
  const tile = fixture();
  const access = { id:45, cls:ROAD.SERVICE, name:'Test Lane', flags:RF.ONEWAY,
    pts:[230,50,230,100], z:[0,0], width:4 };
  const signs = r => streetSites({...tile, roads:[road,r]}).filter(s => s.model === 'no-entry');
  const [sign] = signs(access);
  assert.ok(sign.x < 230 && sign.y < 97 && Math.cos(sign.yaw) === 1);
  assert.deepEqual(signs({...access,flags:0}), []);
  assert.deepEqual(signs({...access,pts:[230,50,230,94]}), []);
});

test('a freestanding plate needs an exact street name and no nearby facade', () => {
  const tile = fixture();
  tile.roads = [{...road,name:'Rua Pio XII'}];
  assert.equal(streetSites(tile).filter(s => s.model.startsWith('plate-')).length, 1);
  tile.buildings = [12,400].map((x,id) => ({id,baseZ:0,groundZ:0,height:5,
    ring:[x-3,110,x+3,110,x+3,118,x-3,118]}));
  assert.ok(!streetSites(tile).some(s => s.model.startsWith('plate-')));
});

test('street variants stay deterministic and keep both historic light centres aligned', t => {
  for (const name of [...STREET_MODELS,'lamp-ornate','lamp-porto','viewpoint']) {
    const counts = [];
    for (const far of [false,true]) {
      const a = new Mesh(), b = new Mesh();
      FURNITURE[name](a,far);
      FURNITURE[name](b,far);
      assert.deepEqual(a,b);
      counts.push(a.positions.length / 9);
      if (name.startsWith('lamp')) {
        const glass = a.paint.flatMap((v,i) => v ? [a.positions[i*3+1]] : []);
        assert.ok(Math.abs((Math.min(...glass)+Math.max(...glass))/2 - 3.5) < .02);
      }
    }
    t.diagnostic(name + ' ' + counts.join('/'));
    assert.ok(counts[0] <= 500 && counts[1] < counts[0]);
  }
});
