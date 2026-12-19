import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { bakeReader, test } from './bake.mjs';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildRoads, ROAD_LIFT } from '../../client/ground/roads.js';
import { BRIDGE_PLACEMENTS, bridgeDeckHeight, bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';
import { CARMONA_PATH } from '../../client/landmarks/bridge-crossing-surveys.js';
import { tagus } from '../../client/landmarks/bridge-spans.js';
import { marechalCarmona } from '../../client/landmarks/carmona.js';
import { ModelBuilder } from '../../client/landmarks/geometry.js';
import { makeMaterials } from '../../client/landmarks/materials.js';
import { disposeLandmark } from '../../client/landmarks/models.js';
import { createWorld } from '../../tools/qa/pose/world.mjs';
import { makeCoastalReader } from '../ground/coastal-visibility.mjs';
import { adapter, bounds3, partsFor } from './elevations.mjs';

const carmona = 'ponte-marechal-carmona', salgueiro = 'ponte-salgueiro-maia';
const height = x => bridgeDeckHeight(CARMONA_PATH, x);
const offsets = CARMONA_PATH.map(([x, , z]) => [x, z]);
const centre = x => bridgeDeckHeight(offsets, x);
const world = createWorld(bakeReader());

function axes(id) {
  const [lat, lon, angle] = BRIDGE_PLACEMENTS[id];
  const [e, n] = project(0, lon, lat);
  const c = Math.cos(angle * Math.PI / 180), s = Math.sin(angle * Math.PI / 180);
  return { e, n,
    world: (x, z) => [e + x*c - z*s, n - x*s - z*c],
    local: (east, north) => [(east-e)*c - (north-n)*s, -(east-e)*s - (north-n)*c],
  };
}

function modelParts(build, palette, detail) {
  const g = new ModelBuilder(adapter, makeMaterials(adapter, palette), build.name);
  build(g, detail);
  const object = g.finish();
  try { return partsFor(object); }
  finally { disposeLandmark(object); }
}

test('Carmona closes the full EN10 span with one opaque dark deck and no bright coplanar top', () => {
  for (const tier of [0, 1, 2]) {
    const parts = modelParts(marechalCarmona,
      ['concrete', 'iron', 'weatheredLimestone', 'bridgePavement'], tier);
    const tops = parts.flatMap(part => part.triangles
      .filter(triangle => triangle.every(([x, y]) => Math.abs(y-height(x)) < .001))
      .map(triangle => ({ triangle, material: part.material, color: part.color })));
    assert.equal(tops.length, (CARMONA_PATH.length - 1) * 2);
    for (const { triangle, material, color } of tops) {
      assert.equal(material, 'landmark.bridgePavement');
      assert.ok(Math.max(...color) < 100);
      for (const [x, , z] of triangle) assert.ok(Math.abs(Math.abs(z-centre(x)) - 5.1) < .001);
      const [[a,,b],[u,,v],[p,,q]]=triangle;
      assert.ok((v-b)*(p-a) - (u-a)*(q-b) > 0, 'upward-facing pavement');
    }
    for (const part of parts) for (const triangle of part.triangles) {
      const heights=triangle.map(([x,y])=>y-height(x));
      if (Math.max(...heights)<=.12) continue;
      assert.equal(part.material,'landmark.iron','no extra concrete or pavement above the deck');
      if (Math.max(...heights)-Math.min(...heights)>.2) continue;
      const [[a,,b],[x,,z],[u,,v]]=triangle.map(([x,y,z])=>[x,y,z-centre(x)]);
      const width=Math.max(b,z,v)-Math.min(b,z,v);
      const length=Math.max(a,x,u)-Math.min(a,x,u);
      assert.ok(width<1.2 || length<1.2,'an above-deck horizontal plate must be a steel member');
    }
    assert.ok(parts.every(part => part.points.every(([x,,z]) =>
      Math.abs(z-centre(x)) < (part.material==='landmark.concrete' ? 6.1 : 5.5))),
    'no part spreads out beyond the slab, pier caps or steelwork');
  }
});

function trianglesIn(mesh, projectPoint, visit) {
  const { positions, indices } = mesh;
  const count = indices?.length ?? positions.length / 3;
  const points = [];
  function point(i) {
    return points[i] ??= projectPoint(positions[i*3], positions[i*3+1], positions[i*3+2]);
  }
  for (let i=0; i<count; i+=3) visit(
    point(indices?.[i] ?? i), point(indices?.[i+1] ?? i+1), point(indices?.[i+2] ?? i+2));
}

function surfaceAt([x,z], [a,b,h], [c,d,j], [u,v,k]) {
  const dx=c-a, dz=d-b, ex=u-a, ez=v-b;
  const det=dx*ez-dz*ex;
  if (Math.abs(det)<.00001) return;
  const s=((x-a)*ez-(z-b)*ex)/det, t=(dx*(z-b)-dz*(x-a))/det;
  if (s>=-1e-6 && t>=-1e-6 && s+t<=1+1e-6) return h+s*(j-h)+t*(k-h);
}

test('the v10 wet corridor has no unmasked plane over the Tagus at any tile level', async t => {
  const read = makeCoastalReader(), frame = axes(carmona), mask = bridgeForLandmark(carmona).attribute;
  for (const level of [0, 1, 2]) {
    const tiles = new Map(), asphalt = new Set(), wetStations = new Set();
    for (let x=CARMONA_PATH[0][0]; x<=CARMONA_PATH.at(-1)[0]; x+=4) {
      for (const width of [-24,-16,-8,-3.5,0,3.5,8,16,24]) {
        const z=centre(x)+width, at=frame.world(x,z);
        const field=world.ground(0,...at);
        // The coarse water class also covers parts of the dry raised banks.
        if (!field.water || field.h>.3) continue;
        wetStations.add(x);
        const key=tileOf(level,...at).join('/');
        if (!tiles.has(key)) tiles.set(key,[]);
        tiles.get(key).push([x,z]);
      }
    }
    for (const [key, samples] of tiles) {
      const { payload, meshes, raw } = await read(...key.split('/').map(Number),level);
      // The coastal reader requests base-only parent tiles. Include the same
      // native approach road buffers that the mounted parent tiles use.
      const buffers = level && raw ? [...meshes,...buildRoads(raw)] : meshes;
      const position = (x,h,z) => [...frame.local(payload.originX+x,payload.originY-z),h];
      for (const mesh of buffers) {
        if (mesh.attrs?.[mask]) continue;
        trianglesIn(mesh,position,(a,b,c) => {
          if (Math.max(a[2],b[2],c[2]) < .4) return;
          const lo=Math.min(a[0],b[0],c[0]), hi=Math.max(a[0],b[0],c[0]);
          for (const sample of samples) {
            const [x,z]=sample;
            if (x<lo || x>hi) continue;
            const y=surfaceAt(sample,a,b,c);
            if (!(y>.4)) continue;
            if (mesh.key==='gnd.water' && y<1.2) continue;
            // Parent DEM interpolation reaches into the L0 shoreline class.
            if (mesh.key==='gnd.terrain' && y<1.8) continue;
            if (mesh.key==='gnd.platform' && x>330 && y<1.3) continue;
            assert.equal(mesh.key,'gnd.asphalt',key+' at '+[x,z,y]);
            assert.ok(Math.abs(z-centre(x)) < 4.1);
            assert.ok(Math.abs(y-height(x)-ROAD_LIFT)<.02);
            asphalt.add(sample);
          }
        });
      }
    }
    assert.ok(wetStations.size>=115);
    assert.ok(level===0 ? asphalt.size>=260 : asphalt.size===0);
    t.diagnostic('v10 L'+level+': '+wetStations.size+' wet stations, '+asphalt.size+' pavement samples');
  }
});

function firstProceduralPiers(frame, level) {
  const cells=new Set();
  for (const sign of [-1,1]) for (const x of [352,382,407]) for (const z of [-6.5,6.5])
    cells.add(tileOf(level,...frame.world(sign*x,z)).join('/'));
  const stations=[[],[],[],[]];
  for (const cell of cells) {
    const tile=decodeTile(gunzipSync(readFileSync('data/tiles-v10/0/'+level+'/'+cell+'.bin.gz')));
    const point=(x,h,z)=>[...frame.local(tile.x*tile.size+x,tile.y*tile.size-z),h];
    for (const mesh of buildRoads(tile)) {
      if (mesh.key!=='gnd.kerb' || mesh.attrs?.[bridgeForLandmark(salgueiro).attribute]) continue;
      trianglesIn(mesh,point,(...triangle) => {
        const axis=k=>triangle.map(p=>p[k]), span=k=>Math.max(...axis(k))-Math.min(...axis(k));
        if (span(0)>6 || span(1)>6 || span(2)<1.5) return;
        const x=axis(0).reduce((a,b)=>a+b)/3, z=axis(1).reduce((a,b)=>a+b)/3;
        const station=Math.abs(x);
        if (station>=352 && station<=407 && Math.abs(z)>2.1 && Math.abs(z)<11)
          stations[2*Number(x>0)+Number(z>0)].push(station);
      });
    }
  }
  return stations.map(rows => Math.min(...rows));
}

test('Salgueiro Maia supports both approaches to the first retained v10 piers in every tier', t => {
  const frame=axes(salgueiro);
  for (const tier of [0,1,2]) {
    const groundPiers=firstProceduralPiers(frame,tier);
    assert.ok(groundPiers.every(x=>x>374 && x<385), groundPiers.join(', '));
    const masonry=modelParts(tagus,['concrete','cable'],tier)
      .filter(part=>part.material==='landmark.concrete').map(part=>bounds3([part]));
    function shaftAt(x,z) {
      return masonry.find(p=>Math.abs((p.minX+p.maxX)/2-x)<.002 && p.minY<z && p.maxY>z &&
        p.top-p.bottom>2 && p.bottom<world.ground(0,...frame.world(x,z)).h);
    }
    for (const [side,sign] of [-1,1].entries()) {
      const backspans=[201,243,283.5];
      for (const x of backspans) assert.ok(shaftAt(sign*x,0),'shared pier at '+sign*x);
      assert.ok(!masonry.some(p=>Math.max(Math.abs(p.minX),Math.abs(p.maxX))<198 &&
        Math.min(Math.abs(p.minX),Math.abs(p.maxX))>135 && p.bottom<2 && p.top>13),'open stayed span');
      for (const [lane,z] of [-5.5,6.45].entries()) {
        const access=[325.5,352];
        for (const station of access) {
          const x=sign*station, shaft=shaftAt(x,z);
          assert.ok(shaft, 'seated access shaft at '+[x,z]);
          assert.ok(masonry.some(p=>Math.abs((p.minX+p.maxX)/2-x)<.002 &&
            p.minY<z && p.maxY>z && Math.abs(p.bottom-shaft.top)<.002 && p.top>16-Number(sign>0)*.05),
            'cap carries the local soffit at '+[x,z]);
        }
        const stations=[...backspans,...access,groundPiers[2*side+lane]];
        assert.ok(stations.slice(1).every((x,i)=>x-stations[i]<=42));
      }
    }
    t.diagnostic('v10 L'+tier+' retained supports at '+groundPiers.map(x=>x.toFixed(2)).join(', ')+' m');
  }
});

