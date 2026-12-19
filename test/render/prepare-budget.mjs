import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { buildBuildings } from '../../client/buildings/build.js';
import * as ground from '../../client/ground/build.js';
import * as landmarks from '../../client/landmarks/models.js';
import { buildProps } from '../../client/props/build.js';
import { createProgramCompiler } from '../../client/render/programs.js';
import { buildTilePayload } from '../../client/workers/tile-worker.js';
import { project, tileOf } from '../../shared/geo.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { HEADLESS_THREE } from '../landmarks/headless-three.js';

const tiles = new URL('../../data/tiles-v10/', import.meta.url);
if (!existsSync(new URL('manifest.json', tiles))) {
  console.log('SKIP: v10 national bake unavailable');
  process.exit(0);
}

const ref = process.argv[2] ?? 'ae94f48';
const source = execFileSync('git', ['show', ref + ':client/render/programs.js'], { encoding: 'utf8' });
const baselineUrl = new URL('../../client/render/programs.js?baseline', import.meta.url).href;
const hook = registerHooks({
  load(url, context, next) {
    return url === baselineUrl ? { format: 'module', source, shortCircuit: true } : next(url, context);
  },
});
let baseline;
try { ({ createProgramCompiler: baseline } = await import(baselineUrl)); }
finally { hook.deregister(); }
const candidate = createProgramCompiler;

class Node {
  constructor(options) { Object.assign(this, { children: [], visible: true }, options); }
  add(child) { this.children.push(child); }
  addEventListener(type, listener) { this[type] = listener; }
  traverseVisible(visit) {
    if (!this.visible) return;
    visit(this);
    for (const child of this.children) child.traverseVisible(visit);
  }
}

class Material extends HEADLESS_THREE.MeshStandardMaterial {
  type = 'MeshStandardMaterial';
  version = 0;
  visible = true;
  onBeforeCompile() {}
  customProgramCacheKey() { return this.name; }
  clone() { return Object.assign(new Material({}), this); }
}

const THREE = {
  ...HEADLESS_THREE, MeshStandardMaterial: Material,
  Scene: class extends Node { isScene = true; },
  WebGLRenderTarget: class { dispose() {} },
  DataTexture: class {
    image = { height: 128 };
    isTexture = true;
    dispose() {}
  },
};

function copy(object) {
  const children = object.children.map(copy);
  const node = new Node({ children, visible: object.visible, isLOD: object.isLOD,
    isMesh: object.isMesh, isInstancedMesh: object.isInstancedMesh, instanceColor: object.instanceColor,
    geometry: object.geometry, material: object.material });
  if (object.isLOD) node.levels = object.levels.map(level => ({
    object: children[object.children.indexOf(level.object)],
  }));
  return node;
}

async function tileScene(lat, lon, landmark, distance) {
  const [x, y] = tileOf(0, ...project(0, lon, lat)), key = `0/0/${x}/${y}`;
  const bytes = readFileSync(new URL(`${key}.bin.gz`, tiles));
  const tile = decodeTile(gunzipSync(bytes));
  await ground.prepareWaterfront(tile);
  const payload = await buildTilePayload({ zone: 0, level: 0, x, y, key, time: 12, quality: 'high' },
    tile, { ground, buildings: { buildBuildings }, props: { buildProps } });
  const root = new Node({ visible: false }), materials = new Map();
  for (const obj of [...payload.meshes, ...payload.instances]) {
    const name = obj.key ?? obj.model;
    if (!materials.has(name)) materials.set(name, new Material({ name }));
    const isInstancedMesh = Boolean(obj.model);
    root.add(new Node({ isMesh: true, isInstancedMesh, material: materials.get(name),
      geometry: { attributes: {}, morphAttributes: {} },
      instanceColor: isInstancedMesh ? obj.colors : null }));
  }
  if (landmark) {
    const lod = landmarks.createLandmark(landmark, { THREE, landmarkDistance: distance, settings: { quality: 'high' } });
    landmarks.prepareLandmarkLevels?.(lod);
    const active = lod.levels.findLast(level => distance >= level.distance);
    for (const level of lod.levels) level.object.visible = level === active;
    lod.traverse(obj => {
      if (obj.geometry) obj.geometry.morphAttributes ??= {};
    });
    root.add(copy(lod));
  }
  return root;
}

function compiler(make) {
  const renderer = {
    extensions: { has: () => true }, clippingPlanes: [], shadowMap: {},
    state: { buffers: { depth: { getReversed: () => false } } },
    compileAsync() {},
  };
  const service = make({ THREE, renderer, scene: new THREE.Scene(), camera: {}, services: {} },
    { schedule() {} });
  return { service, pass: service.pass(null, {}, true) };
}

function sample(make, scene, count) {
  const roots = Array.from({ length: count }, () => copy(scene));
  const { service, pass } = compiler(make);
  const start = performance.now();
  for (const root of roots) service.prepare(root, pass);
  const us = (performance.now() - start) * 1000 / count;
  const programs = service.pending;
  service.close();
  return { us, programs };
}

const sites = [
  ['Baixa', await tileScene(38.7098, -9.1446)],
  ['Ribeira', await tileScene(41.1398, -8.613)],
  ['Pena (Far)', await tileScene(38.78768682, -9.39047681, 'palacio-da-pena', 1069)],
  ['Pena (Near)', await tileScene(38.78768682, -9.39047681, 'palacio-da-pena', 291)],
];
const quantile = (values, q) => values.toSorted((a, b) => a - b)[Math.floor(values.length * q)];
for (const [site, scene] of sites) {
  for (let i = 0; i < 10; i++) for (const make of [baseline, candidate]) sample(make, scene, 80);
  const trials = [];
  for (let i = 0; i < 31; i++) {
    const pair = [];
    for (const side of i % 2 ? [1, 0] : [0, 1]) pair[side] = sample([baseline, candidate][side], scene, 120);
    trials.push(pair);
  }
  const [first, second] = [0, 1].map(side => [0.5, 0.95].map(q => quantile(trials.map(pair => pair[side].us), q)));
  const ratio = quantile(trials.map(([a, b]) => b.us / a.us), 0.5);
  const keys = [baseline, candidate].map(make => sample(make, scene, 1).programs);
  console.log(site, { baselineUs: first, candidateUs: second, ratio, programKeys: keys });
}
