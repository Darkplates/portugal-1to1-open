import test from 'node:test';
import assert from 'node:assert/strict';
import { Mesh } from '../../client/props/mesh.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { linearRGB } from '../../client/props/catalog.js';
import { buildProps } from '../../client/props/build.js';
import { streetSites } from '../../client/props/street-sites.js';
import { poles, cafes, toilets } from '../../client/props/service-data.js';
import { emptyTile } from '../../shared/tilecodec.js';
import { LC, PT, ROAD } from '../../shared/enums.js';

// Orthographic samples of the actual opaque triangles in viewer coordinates.
// Select the nearest front-facing surface, so even an obstructing pole fails.
function sample(mesh, side, u, y) {
  const x = side*u, p = mesh.positions;
  let best = -Infinity, rgb;
  for (let i=0; i<p.length; i+=9) {
    if (side*mesh.normals[i+2] <= 0) continue;
    const dx = x-p[i], dy = y-p[i+1];
    const a = p[i+3]-p[i], b = p[i+4]-p[i+1], c = p[i+6]-p[i], d = p[i+7]-p[i+1];
    const det = a*d-b*c;
    if (!det) continue;
    const s = (dx*d-dy*c)/det, t = (dy*a-dx*b)/det;
    if (s < 0 || t < 0 || s+t > 1) continue;
    const z = side*((1-s-t)*p[i+2]+s*p[i+5]+t*p[i+8]);
    if (z > best) { best = z; rgb = mesh.colors.slice(i,i+3); }
  }
  return rgb;
}

test('each street-facing R or D has its stem on the left on both sides, including the two reported signs', () => {
  for (const [key,label,index,ink,bg] of [
    ['plate-pio','RUA PIO XII',0,0x163976,0xfff9e9],
    ['plate-aliados','AV. DOS ALIADOS',4,0xfff9e9,0x134177],
    ['plate-ferreiros','RUA DOS FERREIROS',0,0x163976,0xfff9e9],
    ['plate-keil','RUA ALFREDO KEIL',0,0xf6f5e8,0x124881],
    ['wall-augusta','RUA AUGUSTA',0,0x12428a,0xfffdf3],
    ['wall-almada','RUA DO ALMADA',0,0x323331,0xcac1aa],
  ]) {
    const mesh = new Mesh();
    FURNITURE[key](mesh,false);
    const wide = key.startsWith('wall-') || key === 'plate-keil';
    const width = wide ? .73 : .74, pitch = wide ? 6 : 4;
    const unit = width/(label.length*pitch-1);
    const y = wide ? (key === 'plate-keil' ? 1.65 : .15)+.052 : 1.702;
    for (const side of key.startsWith('wall-') ? [-1] : [-1,1]) {
      for (let i=0; i<pitch-1; i++) {
        const u = -width/2+(index*pitch+i+.5)*unit;
        assert.deepEqual(sample(mesh,side,u,y),linearRGB(i === pitch-2 ? bg : ink),key+' '+side+' '+i);
      }
    }
  }
});

test('mapped stops retain one transform each and explicit no-shelter nodes get a pole', () => {
  for (const [x,y,key] of [[-171,-207,'bus-shelter'],[-79,321,'bus-stcp'],[-50,117,'bus-regional']]) {
    const t = emptyTile(0,0,x,y);
    t.points = [1,...[...poles].slice(0,1)].map((id,i)=>({kind:PT.BUS_STOP,id,x:60+i*6,y:75,z:0,dir:30}));
    const build = detail => buildProps(t,{detail,yards:false}).instances.filter(b=>b.model.startsWith('bus-'));
    const a = build(1), b = build(0);
    assert.deepEqual(a,build(1));
    assert.deepEqual(a.map(v=>v.model).sort(),[key,'bus-pole'].sort());
    for (const item of a) {
      assert.equal(item.matrices.length,16);
      assert.deepEqual(item.matrices,b.find(v=>v.model===item.model+'@far').matrices);
    }
  }
});

test('only surveyed food and public toilet IDs qualify, with a clear frontage and level ground', () => {
  const tile = emptyTile(0,0,0,0);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads = [{id:1,cls:ROAD.RESIDENTIAL,width:6,pts:[0,100,460,100],z:[0,0]}];
  tile.buildings = [{id:2,height:13,groundZ:0,baseZ:0,ring:[50,110,110,110,110,130,50,130]}];
  tile.points = [{id:[...cafes][0],kind:PT.POI_FOOD,x:80,y:112,z:0},
    {id:[...toilets][0],kind:PT.POI_OTHER,x:180,y:111,z:0}];
  const a = streetSites(tile);
  assert.deepEqual(a.map(v=>v.model),['terrace-set','public-wc']);
  assert.deepEqual(a,streetSites(tile));
  assert.deepEqual(streetSites({...tile,points:tile.points.map(p=>({...p,id:42}))}),[]);
  assert.equal(streetSites({...tile,buildings:[]}).length,1);
  tile.landcover.cls.fill(LC.WATER);
  assert.deepEqual(streetSites(tile),[]);
});

test('colonnade lamp keeps its lit glazing within the street mesh budget', () => {
  for (const far of [false,true]) {
    const m = new Mesh();
    FURNITURE['lamp-colonnade'](m,far);
    assert.ok(m.positions.length/9 <= (far?200:500));
    assert.ok(m.paint.some(Boolean));
  }
});

test('pillar hydrants use local mapped coordinates only, clear of the carriageway and lamps', () => {
  const tile = emptyTile(0,0,-171,-207);
  tile.landcover.cls.fill(LC.BUILTUP);
  tile.roads = [{id:1,cls:ROAD.RESIDENTIAL,width:6,pts:[370,300,410,300],z:[0,0]}];
  const a = streetSites(tile);
  assert.deepEqual(a.map(s=>[s.model,s.x,s.y]),[['hydrant',385.29,304.66]]);
  assert.deepEqual(a,streetSites(tile));
  assert.deepEqual(streetSites(tile,[{x:385.4,y:304.5}]),[]);
  assert.deepEqual(streetSites({...tile,mock:true}),[]);
  tile.roads[0].width = 10;
  assert.deepEqual(streetSites(tile),[]);
});
