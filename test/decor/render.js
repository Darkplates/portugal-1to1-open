import { existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAzulejoLibrary, PATTERNS } from '../../client/decor/azulejo.js';
import { TRIANGLES } from '../../client/decor/batches.js';
import { build } from '../../client/decor/build.js';
import { makeDemoTile } from '../../client/decor/demo.js';
import { createModels } from '../../client/decor/models.js';
import { createDecorPlugin, seasonForDate } from '../../client/decor/plugin.js';
import { dimDisplay } from '../../client/decor/trading.js';
import { closeup } from '../../client/decor/closeup.js';
import { terraceRegression } from './terrace-regression.mjs';
import { createTextAtlas, patchTextMaterial } from '../../client/decor/text.js';
import { STYLE } from '../../shared/enums.js';

class Attribute {
  constructor(array, itemSize) {
    this.array = Float32Array.from(array); this.itemSize = itemSize; this.count = array.length / itemSize;
  }
  getX(i) { return this.array[i * this.itemSize]; }
  getY(i) { return this.array[i * this.itemSize + 1]; }
  setY(i, n) { this.array[i * this.itemSize + 1] = n; }
  setZ(i, n) { this.array[i * this.itemSize + 2] = n; }
}

class Geometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(indices) { this.index = new Attribute(indices, 1); }
  computeVertexNormals() { this.normalized = true; }
  dispose() { this.disposed = (this.disposed ?? 0) + 1; }
}

function stock(triangles) {
  return class extends Geometry {
    constructor() {
      super();
      this.setIndex(new Uint32Array(triangles * 3));
    }
  };
}

class Plane extends Geometry {
  constructor(_w, _h, divisions = 1) {
    super();
    const points = [];
    for (const y of [.5, -.5]) for (let i = 0; i <= divisions; i++) points.push(i / divisions - .5, y, 0);
    this.setAttribute('position', new Attribute(points, 3));
    this.setIndex(new Uint32Array(divisions * 6));
  }
}

class Vec {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}

class Object3D {
  children = [];
  position = new Vec();
  scale = new Vec(1, 1, 1);
  rotation = new Vec();
  updateMatrix() { this.matrix = [this.position.x, this.position.y, this.position.z]; }
  add(mesh) { this.children.push(mesh); mesh.parent = this; }
  removeFromParent() { this.parent.children.splice(this.parent.children.indexOf(this), 1); }
  getWorldPosition(out) { return out.set(this.position.x, this.position.y, this.position.z); }
}

class InstancedMesh extends Object3D {
  constructor(geometry, material, count) {
    super();
    this.geometry = geometry; this.material = material; this.count = count;
    this.instanceMatrix = { array: new Float32Array(count * 16) };
  }
  setColorAt(i, color) {
    this.instanceColor ??= { array: new Float32Array(this.instanceMatrix.array.length/16*3) };
    this.instanceColor.array.set([color.r, color.g, color.b], i*3);
  }
  setMatrixAt(i, matrix) { this.instanceMatrix.array.set(matrix, i * 16); }
  dispose() { this.disposed = true; }
}

class Material {
  constructor(props) { Object.assign(this, props); }
  customProgramCacheKey() { return 'standard'; }
  dispose() { this.disposed = true; }
}

class CanvasTexture {
  constructor(image) { this.image = image; }
  dispose() { this.disposed = true; }
}

const fakeThree = {
  Vector3: Vec, Object3D, Color: class {
    setRGB(r, g, b) { this.r = r; this.g = g; this.b = b; }
  },
  BufferGeometry: Geometry, Float32BufferAttribute: Attribute, InstancedBufferAttribute: Attribute,
  BoxGeometry: stock(12), CylinderGeometry: stock(32), ConeGeometry: stock(16),
  IcosahedronGeometry: class extends Geometry { constructor() { super(); this.attributes.position = { count: 60 }; } },
  PlaneGeometry: Plane, InstancedMesh, MeshStandardMaterial: Material, CanvasTexture,
  SRGBColorSpace: 'srgb', DoubleSide: 2, LinearFilter: 1006,
};

function fakeCanvas(width, height) {
  const calls = [];
  const context = new Proxy({ measureText: text => ({ width: text.length * 8 }) }, {
    get(target, key) {
      return key in target ? target[key] : (...args) => { calls.push([key, ...args]); };
    },
  });
  return { width, height, calls, getContext: () => context };
}

test('Round 8 and 9 terrace instances at the three regression cameras',t=>
  terraceRegression(t,fakeThree,fakeCanvas));

test('all 36 original atlas patterns are labelled, deterministic and sample disjoint UV cells', () => {
  const library = createAzulejoLibrary(fakeThree, fakeCanvas);
  assert.equal(PATTERNS.length, 36);
  assert.equal(new Set(library.patterns.map(p => p.family)).size, 6);
  const { texture, patterns } = library;
  assert.equal(texture.colorSpace, 'srgb');
  assert.equal(texture.generateMipmaps, false);
  assert.equal(texture.image.width, 792);
  assert.ok(texture.image.calls.length > 2000);
  for (const pattern of patterns) {
    assert.equal(library.get(pattern.id), pattern);
    assert.ok(pattern.description.length > 24);
    const [x0, y0, x1, y1] = pattern.uv;
    assert.ok(x0 < x1 && y0 < y1 && x0 > 0 && y0 > 0 && x1 < 1 && y1 < 1);
    for (const other of patterns) {
      if (other === pattern) continue;
      const [u0, v0, u1, v1] = other.uv;
      assert.ok(x1 < u0 || x0 > u1 || y1 < v0 || y0 > v1);
    }
  }
  assert.equal(library.pick(STYLE.PORTO_HISTORIC, 245).family, 'porto-blue');
  assert.equal(library.pick(STYLE.AVEIRO_NOUVEAU, 245), library.pick(STYLE.AVEIRO_NOUVEAU, 245));
  const another = createAzulejoLibrary(fakeThree, fakeCanvas);
  assert.deepEqual(texture.image.calls, another.texture.image.calls);
  library.dispose();
  assert.ok(texture.disposed);
});

test('text atlas paints accented names, exposes each rect and composes standard shader patch', () => {
  const items = [
    { title: 'Rua de São Julião', subtitle: 'Santa Maria Maior', theme: 'lisbon', w: 1.4, height: .42 },
    { title: 'Café A Brasileira', subtitle: 'Café', theme: 'deco', w: 2.3, height: .42 },
    { title: '18A', theme: 'number', w: .21, height: .18 },
    { title: 'Opaque', theme: 'gilt', neutral: true, w: 3.1, height: .40 },
  ];
  const { texture, rects } = createTextAtlas(fakeThree, items, 192, fakeCanvas);
  const written = texture.image.calls.filter(call => call[0] === 'fillText').map(call => call[1]);
  assert.deepEqual(written, ['RUA DE SÃO JULIÃO', 'SANTA MARIA MAIOR', 'CAFÉ A BRASILEIRA', 'CAFÉ', '18A']);
  assert.equal(rects.length, 16);
  assert.ok(rects.every(n => n > 0 && n < 1));
  const material = new Material();
  material.onBeforeCompile = shader => { shader.fragmentShader += '\n// Existing hook'; };
  patchTextMaterial(material);
  const shader = { vertexShader: '#include <uv_pars_vertex>\nvoid main() {\n#include <uv_vertex>\n}', fragmentShader: 'void main() {}' };
  material.onBeforeCompile(shader);
  assert.match(shader.vertexShader, /attribute vec4 aDecorRect/);
  assert.match(shader.vertexShader, /#ifdef USE_MAP\s+vMapUv = mix\(aDecorRect.xy, aDecorRect.zw, vMapUv\)/);
  assert.match(shader.fragmentShader, /Existing hook/);
  assert.match(material.customProgramCacheKey(), /decor-text-v2/);
});

test('procedural geometry agrees with the triangle ledger and has finite attributes', () => {
  const models = createModels(fakeThree);
  for (const [key, mesh] of Object.entries(models)) {
    assert.equal((mesh.index?.count ?? mesh.attributes.position.count) / 3, TRIANGLES[key]);
    if (mesh.attributes.position?.array) assert.ok(mesh.attributes.position.array.every(Number.isFinite));
  }
  assert.equal(models.box, models.lamp);
  assert.ok(models.dish.normalized && models.fish.normalized);
  assert.ok(models.cloth.attributes.position.array.some((value, i) => i % 3 === 2 && value !== 0));
});

test('seasons use the Portuguese civil date across midnight and handle invalid dates', () => {
  assert.equal(seasonForDate(new Date('2026-05-31T23:30:00Z')), 'june');
  assert.equal(seasonForDate(new Date('2026-06-30T23:30:00Z')), '');
  assert.equal(seasonForDate(new Date('2026-12-01T00:01:00Z')), 'december');
  assert.equal(seasonForDate(new Date('bad')), '');
});

test('plugin toggles December batches live, culls far tiles and releases shared resources once', async () => {
  const registrations = new Map(), patched = [];
  const plugin = createDecorPlugin({ canvasFactory: fakeCanvas });
  const { tile, x, y, ground } = makeDemoTile('baixa');
  const group = new Object3D(), camera = new Object3D();
  group.position.set(-x, 0, y);
  camera.position.set(0, ground + 1.75, 0);
  const ctx = {
    camera, THREE: fakeThree, settings: { date: new Date('2026-06-12T12:00:00Z'), quality: 'high' },
    uniforms: { uNight: { value: 0 } }, services: {
      sky: { patchMaterial: material => patched.push(material) },
      materials: { register: (key, material) => {
        registrations.set(key, material);
        return () => registrations.delete(key);
      } },
    },
  };
  await plugin.init(ctx);
  const azulejo = ctx.services.azulejo;
  assert.equal(registrations.size, 4);
  assert.equal(patched.length, 4);
  const payload = { plugins: { decor: build(tile).data } };
  plugin.onTileAdded('test', group, payload);
  assert.equal(group.children.length, 0);
  plugin.update(0, ctx);
  assert.equal(group.children.length, payload.plugins.decor.draws);
  assert.equal(plugin.selftest().season, 'june');
  assert.equal(patched.length, 5);
  const text = group.children.find(object => object.name === 'decor.text');
  let visibleLights = group.children.filter(object => object.name === 'decor.lamp' && object.visible);
  assert.equal(visibleLights.length, 1);
  ctx.uniforms.uNight.value = 1;
  ctx.settings.date = new Date('2026-12-13T23:00:00Z');
  plugin.update(0, ctx);
  visibleLights = group.children.filter(object => object.name === 'decor.lamp' && object.visible);
  assert.equal(visibleLights.length, 2);
  assert.ok(Math.abs(visibleLights[1].material.emissiveIntensity - 1.6) < 1e-8);
  assert.equal(plugin.selftest().season, 'december');
  const lamp = visibleLights[0];
  const reds = lamp.instanceColor.array.slice(0, lamp.count*3).filter((_, i) => i%3 === 0);
  assert.ok(reds.every(Number.isFinite));
  assert.ok(reds.some(value => value > 4));
  assert.equal(reds.filter(value => value > 2 && value < 3).length,
    2 * reds.filter(value => value > 4).length);
  const shader = { vertexShader: '#include <color_vertex>',
    fragmentShader: '#include <color_fragment>\n#include <roughnessmap_fragment>\n#include <emissivemap_fragment>' };
  lamp.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader, /totalEmissiveRadiance \*= vColor.rgb/);
  assert.match(shader.vertexShader, /vColor.r -= 2.0/);
  assert.match(shader.vertexShader, /modelViewMatrix \* instanceMatrix/);
  assert.match(shader.vertexShader, /vColor.g -= 2.0 \* room/);
  assert.match(shader.vertexShader, /vColor.b -= 2.0 \* layoutId/);
  assert.match(shader.fragmentShader, /0.057,0.039,0.022\) \* spill \* uDecorNight/);
  assert.match(shader.fragmentShader, /range < 40.0/);
  assert.match(shader.fragmentShader, /smoothstep\(28.0,40.0,range\)/);
  assert.match(shader.fragmentShader, /decorRoom\(paneUV,shift/);
  assert.match(shader.fragmentShader, /reflect\(-viewDir, normal\)/);
  assert.match(shader.fragmentShader, /mix\(totalEmissiveRadiance, sheen, paneDay\)/);
  assert.equal(shader.uniforms.uDecorNight.value, 1);
  const boxes = group.children.find(object => object.name === 'decor.box');
  const closed = boxes.count;
  const nightLamps = lamp.count;
  const guards=()=>lamp.instanceColor.array.slice(0,lamp.count*3).filter((v,i)=>i%3===2 && v>=6).length;
  const beforeMidnight=guards();
  assert.ok(beforeMidnight>0);
  const signShader = { vertexShader: '#include <uv_pars_vertex>\n#include <uv_vertex>',
    fragmentShader: '#include <emissivemap_fragment>' };
  text.material.onBeforeCompile(signShader);
  assert.equal(signShader.uniforms.uFasciaNight.value, 1);
  assert.match(signShader.fragmentShader, /vFascia \* uFasciaNight/);
  assert.match(shader.fragmentShader, /0.052,0.044,0.032/);
  ctx.uniforms.uNight.value = 0;
  plugin.update(0, ctx);
  assert.ok(boxes.count < closed);
  assert.ok(lamp.count > nightLamps);
  const reopened = payload.plugins.decor.placements.filter(p => p.kind === 'front' &&
    p.shutter >= 28 && p.shutter < 59 &&
    Math.hypot(p.anchor.x-x,p.anchor.y-y,p.anchor.h-ground-1.75) <= 58);
  assert.equal(lamp.count-nightLamps, 2*reopened.length-reopened.filter(dimDisplay).length);
  assert.equal(signShader.uniforms.uFasciaNight.value, 0);
  assert.equal(shader.uniforms.uDecorNight.value, 0);
  ctx.uniforms.uNight.value = 1;
  plugin.update(0, ctx);
  assert.equal(boxes.count, closed);
  assert.equal(lamp.count, nightLamps);
  const services = payload.plugins.decor.placements.filter(p=>p.service &&
    Math.hypot(p.anchor.x-x,p.anchor.y-y,p.anchor.h-ground-1.75)<=58);
  assert.ok(services.some(p=>p.shop==='pharmacy'));
  ctx.settings.date = new Date('2026-12-13T00:01:00Z');
  plugin.update(0,ctx);
  const tables=payload.plugins.decor.placements.filter(p=>p.kind==='terrace' &&
    services.some(front=>front.pointId===p.pointId));
  assert.ok(tables.length);
  const tableLights=tables.reduce((n,t)=>n+1+Number(t.parasol),0);
  assert.equal(lamp.count, nightLamps-services.length-tableLights);
  assert.equal(guards(),beforeMidnight+2*services.length);
  const chairPositions=()=>tables.flatMap(t=>t.refs.slice(-14).map(([b,i])=>{
    const mesh=group.children[b];
    return Array.from(mesh.instanceMatrix.array.slice(i*16,i*16+16));
  }));
  const afterHours=chairPositions();
  ctx.settings.date = new Date('2026-12-13T23:00:00Z');
  plugin.update(0,ctx);
  assert.equal(lamp.count, nightLamps);
  assert.deepEqual(chairPositions(),afterHours);
  assert.equal(guards(),beforeMidnight);
  const baseLights = payload.plugins.decor.batches.find(b => b.model === 'lamp' && !b.season);
  const nearCount = lamp.count;
  assert.ok(nearCount > baseLights.matrices.length / 16);
  camera.position.x = 90;
  plugin.update(0, ctx);
  assert.equal(lamp.count, baseLights.matrices.length / 16);
  assert.ok(Math.abs(lamp.material.emissiveIntensity - 1.6) < 1e-8);
  camera.position.x = 0;
  plugin.update(0, ctx);
  assert.equal(lamp.count, nearCount);
  const solidGeometry = group.children.find(object => object.name === 'decor.box').geometry;
  camera.position.x = 1000;
  plugin.update(0, ctx);
  assert.equal(group.children.length, 0);
  assert.ok(text.geometry.disposed && text.material.map.disposed);
  assert.ok(!solidGeometry.disposed);
  camera.position.x = 0;
  plugin.update(0, ctx);
  assert.equal(group.children.length, payload.plugins.decor.draws);
  plugin.onTileRemoved('test');
  plugin.onTileRemoved('test');
  assert.equal(group.children.length, 0);
  plugin.dispose();
  assert.equal(registrations.size, 0);
  assert.equal(ctx.services.azulejo, undefined);
  assert.equal(solidGeometry.disposed, 1);
  assert.ok(azulejo.texture.disposed);
});

test('Foreground stock leaves before 40 m while the same glass instances remain',async()=>{
  const plugin=createDecorPlugin({canvasFactory:fakeCanvas});
  const group=new Object3D(),camera=new Object3D();
  const ctx={camera,THREE:fakeThree,settings:{quality:'high'},services:{}};
  await plugin.init(ctx);
  const front={kind:'front',shop:'shop',display:'books',pointId:15,anchor:{x:0,y:0,h:0,yaw:0},
    width:3.45,fasciaY:2.7,color:0x435648,refs:[]};
  const decor={draws:1,near:[front],labels:[],batches:[{model:'box',season:'',
    matrices:new Float32Array(16),colors:new Uint8Array(3)}]};
  plugin.onTileAdded('books',group,{zone:0,plugins:{decor}});
  const counts=[];
  for (const z of [4,40.1,5,45,4]) {
    camera.position.set(0,1.66,z);
    plugin.update(0,ctx);
    const glass=group.children.find(m=>m.name==='decor.lamp');
    assert.equal(glass.count,3);
    for (let i=0;i<3;i++) assert.equal(Math.floor(glass.instanceColor.array[3*i+1]/2),4);
    counts.push(group.children.find(m=>m.name==='decor.box').count);
  }
  const n=counts[0],stock=closeup(front).stock.size;
  assert.deepEqual(counts,[n,n-stock,n,n-stock,n]);
  plugin.onTileRemoved('books');
  plugin.dispose();
});

test('real Alfama tile mounts greenery in the visible instanced meshes at street level', { skip: !existsSync('data/tiles-v10') && 'The v10 bake is unavailable' }, async () => {
  const { readFileSync } = await import('node:fs');
  const { gunzipSync } = await import('node:zlib');
  const { project, tileOf, zoneForLonLat } = await import('../../shared/geo.js');
  const { decodeTile } = await import('../../shared/tilecodec.js');
  const { GREENERY_COLORS } = await import('../../client/decor/plantings.js');
  const { TILE_SIZE } = await import('../../shared/enums.js');
  const { makeSites } = await import('../../client/decor/sites.js');
  const lat = 38.7115, lon = -9.1300;
  const zone = zoneForLonLat(lon, lat);
  const [tx, ty] = tileOf(0, ...project(zone, lon, lat));
  const tile = decodeTile(gunzipSync(readFileSync(`data/tiles-v10/${zone}/0/${tx}/${ty}.bin.gz`)));
  // Rua de São Miguel at the camera coordinate, tile-local metres.
  const [wx, wy] = project(zone, lon, lat);
  const cx = wx - tx * TILE_SIZE[0], cy = wy - ty * TILE_SIZE[0];
  const eye = makeSites(tile).ground(cx, cy, 0) + 1.68;
  const plugin = createDecorPlugin({ canvasFactory: fakeCanvas });
  const group = new Object3D(), camera = new Object3D();
  group.position.set(-cx, 0, cy);
  camera.position.set(0, eye, 0);
  const ctx = { camera, THREE: fakeThree,
    settings: { date: new Date('2026-06-14T11:00:00Z'), quality: 'high' },
    uniforms: { uNight: { value: 0 } }, services: {} };
  await plugin.init(ctx);
  plugin.onTileAdded('alfama-q1', group, { zone, originX: tx * TILE_SIZE[0], originY: ty * TILE_SIZE[0],
    size: TILE_SIZE[0], plugins: { decor: build(tile, { quality: 'high' }).data } });
  plugin.update(0, ctx);
  const palette = new Set(GREENERY_COLORS);
  const rgbAt = (mesh, i) => Math.round(mesh.instanceColor.array[i * 3] * 255) << 16 |
    Math.round(mesh.instanceColor.array[i * 3 + 1] * 255) << 8 |
    Math.round(mesh.instanceColor.array[i * 3 + 2] * 255);
  let near = 0;
  for (const mesh of group.children) {
    if (!mesh.visible || !mesh.instanceColor || !mesh.instanceMatrix) continue;
    for (let i = 0; i < mesh.count; i++) {
      if (!palette.has(rgbAt(mesh, i))) continue;
      const x = mesh.instanceMatrix.array[i * 16 + 12];
      const h = mesh.instanceMatrix.array[i * 16 + 13];
      const z = mesh.instanceMatrix.array[i * 16 + 14];
      if (Math.hypot(x - cx, h - eye, z + cy) <= 25) near++;
    }
  }
  assert.ok(near >= 16, `expected at least four window boxes of visible planting instances near the camera, got ${near}`);
  plugin.dispose();
});
