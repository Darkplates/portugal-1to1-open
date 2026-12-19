import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { gunzipSync } from 'node:zlib';
import { fixture } from '../osm/fixture.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { project } from '../../shared/geo.js';
import { indexSites, tileSites, turbine, model, lod, rotorAngle } from '../../client/energy/turbines.js';
import { createFleet } from '../../client/energy/plugin.js';
import data from '../../client/energy/wind-turbines.json' with { type: 'json' };

test('PBF worker retains wind tags and resolves way and relation outlines', t => {
  const tags = { power: 'plant', 'plant:source': 'wind' };
  const path = 'test/energy/fixture-' + process.pid + '.pbf';
  writeFileSync(path, fixture([{ nodes: [
    { id: 1, lat: 40, lon: -8, tags: { power: 'generator', 'generator:source': 'wind',
      'generator:output': '2 MW', manufacturer: 'Example', height: '90', 'rotor:diameter': '80' } },
    { id: 2, lat: 41, lon: -8, tags: { power: 'generator', 'generator:source': 'solar' } },
    { id: 3, lat: 40, lon: -7 },
  ] }, { ways: [{ id: 4, refs: [1,2,3,1], tags }],
    relations: [{ id: 5, tags, members: [{ id: 4, role: 'outer' }] }] }]), { flag: 'wx' });
  t.after(() => unlinkSync(path));
  const module = './pipeline/osm/wind-turbines.mjs';
  const output = execFileSync(process.execPath, ['--import', module, '-e', `
    Promise.all([import('./pipeline/osm/wind-turbines.mjs'), import('./pipeline/osm/pbf.js')])
      .then(([{collectWind}, {readPbf}]) => collectWind(pass => readPbf(process.argv[1], {pass,threads:1})))
      .then(data => console.log(JSON.stringify(data)))`, path]);
  const { turbines, plants } = JSON.parse(output);
  assert.deepEqual(turbines, [{ id: 1, lat: 40, lon: -8, 'generator:output': '2 MW',
    manufacturer: 'Example', height: '90', 'rotor:diameter': '80' }]);
  assert.equal(plants.length, 2);
  for (const p of plants) assert.deepEqual(p.parts[0].coordinates, [[-8,40],[-8,41],[-7,40],[-8,40]]);
});

const rows = data.turbines;
const [e,n] = project(0, -8.183235762867625, 40.56324690894153);
const sites = rows.map(turbine);
const local = sites.filter(s => !s.zone && Math.hypot(s.e-e,s.n-n) < 26000);
test('national coverage, deterministic phase, speed, clearance and height clamps', () => {
  assert.ok(rows.length >= 1500 && rows.length <= 4000 && local.length > 50);
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  assert.equal(turbine({...rows[0], 'height:hub':'175 m'}).hub, 140);
  assert.equal(turbine({...rows[0], 'height:hub':'20'}).hub, 40);
  for (const [i,s] of sites.entries()) {
    assert.ok(Number.isFinite(s.e+s.n) && s.radius > 0 && s.radius < s.hub);
    assert.ok(s.rpm >= 10 && s.rpm <= 16);
    assert.equal(rotorAngle(s, 42), rotorAngle(turbine(rows[i]), 42));
    assert.ok(Math.abs(rotorAngle(s,60)-s.phase-s.rpm*2*Math.PI) < 1e-10);
  }
});

test('three decreasing mesh budgets and 25 km coverage', () => {
  assert.deepEqual([0,1499,1500,6500,25000,26001].map(lod), [0,0,1,2,2,-1]);
  const counts = [0,1,2].map(level => {
    const { positions, parts } = model(level);
    assert.equal(positions.length, parts.length*3);
    assert.ok(positions.every(Number.isFinite) && parts.includes(3) && parts.includes(4));
    return parts.length;
  });
  assert.ok(counts[0] > counts[1] && counts[1] > counts[2]);
});

test('terrain triangle under the base on a real Caramulo tile', t => {
  const s = local.find(s => Math.hypot(s.e-e,s.n-n)<1500);
  const x = Math.floor(s.e/512), y = Math.floor(s.n/512);
  const path = 'data/tiles-v10/0/0/' + x + '/' + y + '.bin.gz';
  if (!existsSync(path)) return t.skip('No local v10 tile');
  const tile = decodeTile(gunzipSync(readFileSync(path)));
  const found = tileSites(indexSites(rows), tile).find(p => p.e === s.e && p.n === s.n);
  assert.ok(found.base > 0);
  const u = (s.e-tile.originX)/4, v = (s.n-tile.originY)/4;
  const i = Math.floor(u)+129*Math.floor(v);
  const h = tile.terrain.heights;
  const a = u%1, b = v%1;
  const expected = a+b <= 1 ? h[i]*(1-a-b)+h[i+1]*a+h[i+129]*b :
    h[i+130]*(a+b-1)+h[i+1]*(1-b)+h[i+129]*(1-a);
  assert.ok(Math.abs(expected-found.base)<1e-6);
  t.diagnostic(path + ' base ' + found.base);
});

class Attribute {
  constructor(array,itemSize) { Object.assign(this,{array,itemSize}); }
  setXYZW(i,...v) { this.array.set(v,i*4); }
  setXYZ(i,...v) { this.array.set(v,i*3); }
  clearUpdateRanges() {}
  addUpdateRange() {}
}
class Geometry {
  attributes = {};
  setAttribute(name,a) { this.attributes[name] = a; }
  dispose() {}
}
const THREE = { BufferAttribute: Attribute, InstancedBufferAttribute: Attribute,
  InstancedBufferGeometry: Geometry, ShaderMaterial: class { dispose() {} },
  Mesh: class { constructor(geometry) { this.geometry = geometry; } } };

test('visible tile lifecycle, rebasing and CPU update distribution', t => {
  const meshes = new Set();
  const ctx = { THREE, scene: { add: m => meshes.add(m), remove: m => meshes.delete(m) },
    player: { e,n,zone:0 }, origin: {e,n} };
  const fleet = createFleet(ctx, rows);
  const size = 32768, keys = new Set();
  for (const s of local) {
    const x = Math.floor(s.e/size), y = Math.floor(s.n/size), key = x+'/'+y;
    if (keys.has(key)) continue;
    keys.add(key);
    fleet.add(key, {zone:0,level:3,x,y,size,originX:x*size,originY:y*size,
      terrain:{ n:2,heights:[42,42,42,42] }});
  }
  fleet.update(ctx);
  const counts = [...meshes].map(m => m.geometry.instanceCount);
  assert.equal(counts.reduce((a,b)=>a+b),local.length);
  const attr = [...meshes][0].geometry.attributes.site.array;
  assert.equal(attr[1],42);
  const before = attr[0];
  const elapsed = [];
  for (let i=0; i<1101; i++) {
    ctx.origin.e = e + (i%2 ? 0 : 2048);
    const start = performance.now();
    fleet.update(ctx);
    if (i>=101) elapsed.push(performance.now()-start);
  }
  assert.ok(Math.abs(attr[0]-before+2048)<0.001);
  t.diagnostic('instances ' + counts + ', CPU forced rebase p95 ms ' + elapsed.sort((a,b)=>a-b)[949]);
  for (const key of keys) fleet.remove(key);
  fleet.update(ctx);
  assert.ok([...meshes].every(m => !m.visible));
  fleet.dispose();
  assert.equal(meshes.size,0);
});

test('W356 housing is deterministic and stays clear of the rotor sweep',()=>{
  assert.equal(rows.length,2984);
  for(const level of [0,1,2]){
    const mesh=model(level);
    assert.deepEqual(mesh,model(level));
    assert.ok(mesh.parts.length/3<350);
    assert.equal(mesh.parts.includes(5),level===0);
    mesh.parts.forEach((p,i)=>{
      if(p===3)assert.ok(mesh.positions[3*i+2]>=4.5);
      if(p===5)assert.ok(mesh.positions[3*i+2]<4.5);
    });
  }
});

test('Round 2 swept blade tapers continuously beyond the chord maximum',()=>{
  const {parts,positions}=model(0);
  const chord=new Map();
  for(let i=0;i<parts.length;i++){
    if(parts[i]!==3)continue;
    const x=positions[i*3], y=positions[i*3+1];
    if(y<8)continue;
    if(!chord.has(y))chord.set(y,[]);
    chord.get(y).push(x);
  }
  const widths=[...chord].sort(([a],[b])=>a-b).map(([,xs])=>Math.max(...xs)-Math.min(...xs));
  assert.equal(widths.length,4);
  assert.ok(widths.every((w,i)=>w>0 && (!i || w<widths[i-1])));
  assert.ok(widths.at(-1)<.25);
});

test('Round 4 rotor has three equally spaced tips within the specified radius at every LOD',()=>{
  for(const level of [0,1,2]){
    const {parts,positions}=model(level);
    const angles=new Set();
    parts.forEach((p,i)=>{
      if(p!==3)return;
      const x=positions[i*3],y=positions[i*3+1],r=Math.hypot(x,y);
      assert.ok(r<=45.00001);
      if(r>44)angles.add(Math.round(Math.atan2(-x,y)*3/(2*Math.PI)));
    });
    assert.deepEqual([...angles].sort((a,b)=>a-b).map(v=>v||0),[-1,0,1]);
  }
});
