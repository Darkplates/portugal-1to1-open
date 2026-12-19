import test from 'node:test';
import assert from 'node:assert/strict';
import { AREA, LC, PT, ROAD, STYLE } from '../../shared/enums.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { buildProps } from '../../client/props/build.js';
import { streetSites } from '../../client/props/street-sites.js';

function fixture() {
  const tile = emptyTile(0,0,-171,-207);
  tile.mock = true; // Synthetic Lisbon geometry, without external OSM anchors.
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads = [{ id:47, name:'Rua da Palma', cls:ROAD.RESIDENTIAL, width:6, pts:[12,100,430,100], z:[0,0] }];
  tile.buildings = [{ id:41, style:STYLE.LISBOA_BAIXA_CHIADO, height:12, baseZ:0, groundZ:0,
    address:{street:'Rua da Palma'}, ring:[150,106,180,106,180,120,150,120] }];
  return tile;
}
const point = (id,kind,x,y=105) => ({id,kind,x,y,z:0,dir:-1,attr:0});
const walls = t => streetSites(t).filter(p => p.model.startsWith('wall-'));

test('wall names need an address and a facing road, with an attached corner and no duplicate street-end plaque', () => {
  const t = fixture();
  const [p] = walls(t);
  assert.equal(p.model,'wall-palma');
  assert.equal(p.y,106);
  assert.ok(Math.abs(p.x-151.08)<1e-6);
  assert.ok(Math.cos(p.yaw)<-.99);
  assert.ok(p.z>2.5 && p.z<3);
  assert.deepEqual(walls(t),[p]);
  for (const change of [{address:undefined},{address:{street:'Rua da Prata'}},{height:3},
    {minHeight:4},{landmark:'test'},{style:STYLE.PORTO_HISTORIC}]) {
    assert.deepEqual(walls({...t,buildings:[{...t.buildings[0],...change}]}),[]);
  }
  t.roads[0].pts = [151,100,179,100];
  assert.deepEqual(walls(t),[]);
});

test('Porto and Coimbra use their corresponding stone inscriptions', () => {
  for (const [style,name,model] of [[STYLE.PORTO_HISTORIC,'Rua do Almada','wall-almada'],
    [STYLE.COIMBRA,'Rua da Moeda','wall-moeda']]) {
    const t = fixture();
    t.buildings[0].style = style;
    t.buildings[0].address.street = t.roads[0].name = name;
    assert.equal(walls(t)[0].model,model);
  }
});

test('mapped water and paid parking survive clearance while bicycle parking is not a rental', () => {
  const t = fixture();
  t.buildings = [];
  t.points = [point(1504407904,PT.POI_OTHER,50),point(4245654899,PT.POI_OTHER,70),
    point(14015745551,PT.POI_OTHER,90)];
  assert.deepEqual(streetSites(t).map(p=>p.model),['drinking-fountain','parking-meter']);
  t.points[0].name = 'Chafariz';
  assert.equal(streetSites(t).length,1);
  t.points[0].name = '';
  t.points.push(point(53,PT.FOUNTAIN,54));
  assert.equal(streetSites(t).length,1);
  t.points = [point(1504407904,PT.FOUNTAIN,50)];
  assert.deepEqual(streetSites(t),[]);
});

test('tree surrounds are anchored to mapped trees only, with slope, count and clearance limits', () => {
  const t = fixture();
  t.buildings = [];
  t.points = [point(1,PT.TREE,30),point(2,PT.TREE,45,107)];
  t.landcover.cls[Math.floor(107/4)*128+Math.floor(45/4)] = LC.PLAZA;
  assert.deepEqual(streetSites(t).map(p=>[p.model,p.x,p.y]),[['tree-grate',30,105],['tree-grate',45,107]]);
  assert.equal(streetSites({...t,points:t.points.slice(1)})[0].model,'tree-planter');
  assert.equal(streetSites(t,[],1).length,1);
  assert.deepEqual(streetSites(t,[{x:30,y:105},{x:45,y:107}]),[]);
  t.points = Array.from({length:20},(_,i)=>point(i,PT.TREE,40+i*6));
  assert.equal(streetSites(t).length,8);
  t.terrain.heights.fill(2);
  assert.deepEqual(streetSites(t),[]);
});

test('Lisbon garden bench and city post replace individual points without moving nearby props', () => {
  const t = fixture();
  t.points = [point(22,PT.BENCH,51),point(23,PT.BENCH,75),point(24,PT.BOLLARD,85)];
  t.areas = [{id:1,cls:AREA.GARDEN,rings:[[48,102,57,102,57,110,48,110]]}];
  const a = buildProps(t,{yards:false});
  assert.deepEqual(a,buildProps(t,{yards:false}));
  for (const [name,x] of [['bench-garden',51],['bench',75],['lisbon-post',85]]) {
    const batch = a.instances.find(b=>b.model===name);
    assert.equal(batch.matrices.length,16);
    assert.equal(batch.matrices[12],x);
  }
});
