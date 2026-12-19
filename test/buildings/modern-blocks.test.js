import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { ARCH, BF, MAT, RF, ROAD, ROOF, STYLE } from '../../shared/enums.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { modernGrid, modernDetailShader } from '../../client/buildings/modern-blocks.js';
import { cameraTiles } from '../../client/buildings/tools/modern-audit.mjs';
import { nightBayCount } from '../../client/buildings/night-windows.js';
import { building } from './fixture.js';

function block(overrides = {}) {
  return building({ archetype: ARCH.MODERN_APARTMENT, style: STYLE.LISBOA_MODERN,
    levels: 5, groundZ: 0, baseZ: 0, height: 15, roofShape: ROOF.FLAT, roofHeight: 0,
    flags: BF.HAS_SHOPS, ...overrides });
}
function build(b = block(), opts = {}) {
  return buildBuildings({ level: 0, zone: 0, x: 0, y: 0, originX: 0, originY: 0, size: 512,
    buildings: [b] }, { detail: 1, quality: 'high', infillPlan: [], ...opts });
}
const detail = meshes => meshes.find(m => m.key === 'bld.detail');

test('street codes distinguish the facing wall, side garages, actual shops and grade-separated roads', () => {
  function street(cls, flags = 0, shops = false, year = 1987) {
    const b = block({ flags: shops ? BF.HAS_SHOPS : 0, tags: { start_date: String(year) } });
    const roads = [{ cls, flags, width: 7, pts: Float32Array.of(-5,-8,24,-8) }];
    const output = buildBuildings({ level: 0, zone: 0, buildings: [b], roads, size: 512 },
      { quality: 'high', detail: 1, infillPlan: [] });
    const words = output[0].attrs.aFinish.array;
    return { codes: [...words.filter((_,i) => i%4 === 0)].map(w => (w>>4)-4), mesh: detail(output) };
  }
  const main = street(ROAD.SECONDARY);
  assert.deepEqual(main.codes, [4,3,3,3]);
  assert.ok(main.mesh.positions.some((p,i) => i%3 === 2 && Math.abs(p-1.04) < 1e-5));
  assert.deepEqual(street(ROAD.RESIDENTIAL).codes, [5,3,3,3]);
  assert.deepEqual(street(ROAD.RESIDENTIAL,0,true).codes, [3,3,3,3]);
  for (const flags of [RF.TUNNEL, RF.BRIDGE]) assert.deepEqual(street(ROAD.PRIMARY,flags).codes,[3,3,3,3]);
  assert.equal(street(ROAD.PRIMARY,0,false,1963).codes[0], 1);
  assert.equal(street(ROAD.PRIMARY,0,false,2012).codes[0], 7);
});

test('distant rooftop pieces meet the lowered deck and stay within the footprint', () => {
  for (const seed of [0,64,128,192]) {
    const output = build(block({ seed }), { detailCenter: [400,5] });
    const m = detail(output), flat = output.find(part => part.key === 'bld.roof.flat');
    const minY = mesh => Math.min(...mesh.positions.filter((_,i) => i%3 === 1));
    // The 800 m stream now also holds projecting floor slabs below the roof.
    const roof = Array.from({length:m.positions.length/3}, (_,i) => m.positions.slice(3*i,3*i+3))
      .filter(([,y]) => y >= 14);
    assert.equal(Math.min(...roof.map(([,y]) => y)), minY(flat));
    assert.ok(Math.max(...roof.map(([,y]) => y)) >= minY(flat)+3.15);
    assert.ok(roof.every(([x,,z]) => x>0 && x<16 && z<0 && z> -10));
    assert.ok(m.indices.length / 3 <= 10+38+4*10);
    assert.ok(m.positions.some((p,i) => i%3 === 2 && Math.abs(p-1.02)<1e-5));
    for (let i=0; i<m.indices.length; i+=3) {
      const vertices = m.indices.slice(i,i+3);
      assert.equal(new Set(vertices).size, 3);
    }
  }
  const pitched = detail(build(block({ roofShape: ROOF.HIPPED, roofHeight: 2 }), { detailCenter: [400,5] }));
  assert.ok(pitched.positions.every((p,i) => i%3 !== 1 || p < 15));
});

test('modern equipment and balcony runs are repeatable and stay in the shared detail batch', () => {
  const shells = build();
  assert.deepEqual(shells, build());
  const m = detail(shells);
  assert.ok(m.positions.every(Number.isFinite));
  assert.ok(m.positions.some((v,i) => i % 3 === 1 && v > 16));
  assert.ok(m.positions.some((v,i) => i % 3 === 2 && v > .9));
  assert.ok(m.attrs.aRoofFinish.array.every(v => v === 36864 + 60));
  assert.ok(m.uvs.every((v,i) => i % 2 ? v === -5 : v === 8 || v === 8200));
  // W340 R2 stores the generation and road class in the high nibble.
  const high = structuredClone(shells.filter(x => x !== m));
  const finish = high[0].attrs.aFinish.array;
  assert.ok(finish.every(v => v >= 64));
  finish.set(finish.map(v => v & 15));
  const low = build(block(), { quality: 'low' });
  assert.deepEqual(high[0], low[0]);
  assert.equal(high[1].indices.length, low[1].indices.length);
  assert.ok(high[1].positions.some(v => Math.abs(v-.42)<1e-5));
  assert.notDeepEqual(m.positions, detail(build(block({ seed: 345 }))).positions);
});

test('street fittings end at 250 m and the common rooftop assembly remains to 800 m', () => {
  assert.ok(detail(build(block(), { detailCenter: [258,5] })));
  const roof = detail(build(block(), { detailCenter: [258.01,5] }));
  assert.ok(roof.uvs.every((v,i) => v === (i % 2 ? -5 : 8200)));
  assert.deepEqual(detail(build(block(), { detailCenter: [808,5] })), roof);
  assert.equal(detail(build(block(), { detailCenter: [808.01,5] })), undefined);
  assert.equal(detail(build(block(), { detail: 0 })), undefined);
  const shader = { vertexShader: '#include <project_vertex>' };
  modernDetailShader(shader);
  assert.match(shader.vertexShader, /rooftop \? 640000\.0 : 62500\.0/);
});

test('historic shells stay unchanged while generic modern profiles extend to regional cities', () => {
  for (const style of [STYLE.PORTO_HISTORIC, STYLE.LISBOA_BAIXA_CHIADO, STYLE.ALENTEJO_WHITE, STYLE.AZORES]) {
    assert.equal(detail(build(block({ style }))), undefined);
  }
  for (const style of [STYLE.PORTO_MODERN, STYLE.MINHO_GRANITE, STYLE.MADEIRA]) {
    assert.equal(detail(build(block({ style, flags: BF.HISTORIC }))), undefined);
    assert.equal(detail(build(block({ style }), { modernPolish: false })), undefined);
  }
  for (const override of [{ levels: 3 }, { flags: BF.HISTORIC }, { flags: BF.PART },
    { archetype: ARCH.POMBALINE_BLOCK }]) assert.equal(detail(build(block(override))), undefined);
});

test('modern sills use the emitted night grid and leave room centres open', () => {
  const meshes = build(), m = detail(meshes);
  const attrs = meshes.find(x => x.key === 'bld.facade').attrs;
  const bay = 16 / nightBayCount(16, attrs.aBayW.array[0]);
  const first = attrs.aGroundFloorH.array[0], floor = attrs.aFloorH.array[0];
  const sill = first + (.55 - .51 / 2) * floor;
  const points = Array.from({ length: m.positions.length / 3 }, (_, i) => m.positions.slice(3*i, 3*i+3));
  const left = Math.floor(16/bay*.5-.001)*bay;
  assert.ok(points.some(([x,y,z]) => x > left && x < left+bay && Math.abs(y-sill) < 1e-5 && Math.abs(z-.22) < 1e-5));
  const far = build(block(), { detail: 0 }).find(x => x.key === 'bld.facade.far');
  assert.equal(far.attrs.aBldLightGrid.array[1], 16 / bay);
  const glass = block({ archetype: ARCH.CONTEMPORARY, material: MAT.GLASS });
  const office = build(glass);
  const pitch = office.find(x => x.key === 'bld.glass').attrs.aFloorH.array[0];
  assert.deepEqual(modernGrid({ material: MAT.GLASS, floor: pitch }, 16),
    { bay: 1.52, floor: pitch, first: pitch, glass: true });
  assert.ok(detail(office).positions.some((v,i) => i % 3 === 1 && Math.abs(v - pitch + .13) < 1e-5));
});

test('v10 High camera tiles and dense Lisbon remain within fifteen percent', {
  skip: !existsSync('data/tiles-v10/manifest.json') && 'v10 tiles unavailable',
}, () => {
  for (const { tile, camera } of [...cameraTiles(), ...cameraTiles(true)]) {
    // Measure the apartment stream separately from utility canopies in the same batch.
    let extra = 0;
    const spans = [];
    const modernFlat = b => b.roofShape === ROOF.FLAT && b.levels >= 4 &&
      [ARCH.MODERN_APARTMENT, ARCH.TOWER, ARCH.CONTEMPORARY].includes(b.archetype);
    const meshes = buildBuildings(tile, { detail: 1, quality: 'high', onGeometry(b,key,start,end) {
      if (modernFlat(b) && (key === 'bld.detail' || key === 'bld.roof.tile'))
        spans.push({b,key,start,end});
      if (key === 'bld.detail' && [ARCH.MODERN_APARTMENT, ARCH.TOWER, ARCH.CONTEMPORARY].includes(b.archetype))
        extra += end-start;
    } });
    if (/^(lisbon-olivais-south|porto-boavista-west|amadora-residential|braga-santo-adriao|faro-north|funchal-hospital)$/.test(camera.name)) {
      // Count distinct blocks with raised plant, excluding unrelated stacks.
      const cores = new Set();
      for (const {b,key,start,end} of spans) {
        const mesh = meshes.find(m => m.key === key);
        for (let i=start;i<end;i++) {
          const v = mesh.indices[i];
          if (key === 'bld.roof.tile' && mesh.attrs.aRoofDetail.array[v] < 128) continue;
          if (mesh.uvs[v*2] > 4096 && mesh.positions[v*3+1] > b.groundZ+b.height+1)
            cores.add(b.id);
        }
      }
      const count = tile.buildings.filter(modernFlat).length;
      assert.ok(count && cores.size >= count*.65, camera.name+' needs more rooftop silhouettes');
    }
    // On four-material tiles the reserved high bit identifies fittings
    // merged into the existing untextured pitched-roof stack path.
    let merged = 0;
    for (const m of meshes) if (m.attrs?.aRoofDetail) {
      for (const i of m.indices) if (m.attrs.aRoofDetail.array[i] >= 128) merged++;
    }
    extra += merged;
    const total = (detail(meshes)?.indices.length ?? 0) + merged;
    assert.ok(meshes.length <= 4, camera.name);
    const base = meshes.reduce((n,m) => n + m.indices.length, 0) - total;
    assert.ok(total <= base * .15, camera.name);
    if (/boavista|braga|funchal/.test(camera.name)) assert.ok(extra > 0, camera.name);
    if (/telheiras|olivais|amadora/.test(camera.name)) assert.ok(extra > 0);
  }
});
