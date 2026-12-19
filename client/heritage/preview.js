import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { sampleTerrain } from '../engine/collision.js';
import { createMaterialRegistry, createUniforms } from '../engine/plugins.js';
import { localTimeToUtc, solarPosition } from '../engine/solar.js';
import { buildAreas, buildRoads, buildTerrain, buildWater } from '../ground/build.js';
import { createGroundMaterials } from '../ground/materials.js';
import { buildProps } from '../props/build.js';
import { createPropModels } from '../props/models.js';
import { build, MATERIAL } from './build.js';
import { demoTile } from './demo.js';
import { createHeritagePlugin } from './plugin.js';
import { selection, SITES } from './sites.js';

const params = new URLSearchParams(location.search);
const place = document.querySelector('#place'), quality = document.querySelector('#quality');
const level = document.querySelector('#level'), kit = document.querySelector('#kit');
const status = document.querySelector('#status');
for (const [i, site] of SITES.entries()) place.add(new Option(site.name, String(i)));
place.value = params.get('site') ?? (params.get('tiles') === '1' ? '0' : 'demo');
if (!place.value) place.value = 'demo';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
document.body.append(renderer.domElement);
const gl = renderer.getContext();
const shaderErrors = [];
renderer.debug.onShaderError = (context, program, vertex, fragment) => {
  shaderErrors.push([context.getProgramInfoLog(program), context.getShaderInfoLog(vertex),
    context.getShaderInfoLog(fragment)].filter(Boolean).join('\n'));
  console.error(shaderErrors.at(-1));
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xc5d5e0);
scene.fog = new THREE.FogExp2(0xc5d5e0, 0.00047);
const camera = new THREE.PerspectiveCamera(51, 1, 0.4, 5400);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.enableDamping = true;
scene.add(new THREE.HemisphereLight(0xfff8ea, 0xa99982, 2.05));
const sun = new THREE.DirectionalLight(0xffebce, 2.4);
scene.add(sun);
const ctx = { THREE, scene, camera, renderer, uniforms: createUniforms(THREE),
  settings: { quality: quality.value }, services: { materials: createMaterialRegistry() } };
const plugin = createHeritagePlugin();
plugin.init(ctx);
const baseMaterials = { ...createGroundMaterials(ctx), ...createBuildingMaterials(ctx) };
const prop = createPropModels(ctx).windmill;
let root, revision = 0, automatic = !params.has('selftest');
const activeKeys = [];

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

function mesh(group, data) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
  if (data.uvs) geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
  if (data.colors) geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3, true));
  for (const [key, attr] of Object.entries(data.attrs ?? {})) {
    geometry.setAttribute(key, new THREE.BufferAttribute(attr.array, attr.itemSize, attr.normalized));
  }
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  const material = baseMaterials[data.key] ?? ctx.services.materials.get(data.key);
  if (!material) throw new Error(`Missing material ${data.key}`);
  const object = new THREE.Mesh(geometry, material);
  object.userData.meshKey = data.key;
  group.add(object);
}

function addBase(group, tile, opts) {
  const terrain = buildTerrain(tile, opts);
  const meshes = [...terrain.meshes, ...buildRoads(tile, opts), ...buildAreas(tile, opts),
    ...buildWater(tile, opts), ...buildBuildings(tile, opts)];
  for (const item of meshes) mesh(group, item);
  if (!prop) return;
  for (const { model, matrices, colors } of buildProps(tile, opts).instances) {
    if (model !== 'windmill') continue;
    const object = new THREE.InstancedMesh(prop.geometry, prop.material, matrices.length / 16);
    object.instanceMatrix = new THREE.InstancedBufferAttribute(matrices, 16);
    if (colors) object.instanceColor = new THREE.InstancedBufferAttribute(colors, 3);
    object.userData.meshKey = 'prop.windmill';
    group.add(object);
  }
}

async function loadTile(zone, lod, x, y) {
  const response = await fetch(`/tiles/${zone}/${lod}/${x}/${y}.bin`);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Tile server returned HTTP ${response.status} for ${x}/${y}`);
  return decodeTile(await response.arrayBuffer());
}

function clearTiles() {
  for (const key of activeKeys.splice(0)) plugin.onTileRemoved(key);
  root?.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
    else object.geometry?.dispose();
  });
  root?.removeFromParent();
}

async function show(value, lod, preset, additions) {
  const token = ++revision;
  status.value = 'Loading tiles';
  const site = value === 'demo' ? null : SITES[Number(value)];
  const fixture = site ? null : demoTile();
  if (!site) lod = 0;
  const { zone, e, n, coordinates } = site ? selection(site, lod) : {
    zone: fixture.zone, e: fixture.originX + 218, n: fixture.originY + 245,
  };
  const tiles = site ? (await Promise.all(coordinates.map(([x, y]) => loadTile(zone, lod, x, y)))).filter(Boolean)
    : [fixture];
  if (token !== revision) return null;
  if (!tiles.length) throw new Error('No tile returned. Start the server with data/tiles-v2 and the preview tiles.');
  clearTiles();
  root = new THREE.Group();
  scene.add(root);
  const opts = { level: lod, detail: lod === 0 ? 1 : 0, quality: preset };
  const first = tiles[0];
  const height = sampleTerrain(first.terrain, first.size, e - first.originX, n - first.originY);
  let triangles = 0, gates = 0, draws = 0;
  const types = {};
  for (const tile of tiles) {
    const group = new THREE.Group();
    group.position.set(tile.originX - e, 0, n - tile.originY);
    root.add(group);
    addBase(group, tile, opts);
    if (!additions) continue;
    const { meshes = [], data } = build(tile, opts);
    if (!data) continue;
    for (const item of meshes) {
      mesh(group, item);
      triangles += item.indices.length / 3;
    }
    for (const [type, count] of Object.entries(data.counts)) types[type] = (types[type] ?? 0) + count;
    gates += data.gates;
    draws += meshes.length;
    const key = `${zone}/${lod}/${tile.x}/${tile.y}`;
    activeKeys.push(key);
    plugin.onTileAdded(key, group, { level: lod, plugins: { heritage: data } });
  }
  const view = site?.view ?? [39, 29, 46];
  const distance = lod === 1 ? 2.5 : 1;
  camera.position.set(view[0] * distance, height + view[1] * distance, view[2] * distance);
  orbit.target.set(0, height + (lod === 1 ? 14 : 4), 0);
  orbit.update();
  const instant = localTimeToUtc('2026-06-14', 14.5, zone);
  const light = solarPosition(site?.lat ?? 38.44, site?.lon ?? -7.38, instant).direction;
  sun.position.set(...light).multiplyScalar(180);
  ctx.uniforms.uSunDir.value.set(...light);
  status.value = `${tiles.length} × L${lod} · ${triangles.toLocaleString('en-GB')} heritage triangles · ${draws} batches · ${gates} gates`;
  return { triangles, draws, gates, types, tiles: tiles.length };
}

function draw(time) {
  ctx.uniforms.uTime.value = time;
  orbit.update();
  renderer.render(scene, camera);
}

function report(error) {
  status.value = error.message;
  console.error(error);
}

async function selftest() {
  const locations = params.get('tiles') === '1' ? ['demo', ...SITES.map((_, i) => String(i))] : ['demo'];
  const results = [];
  for (const key of locations) {
    await show(key, 0, 'high', false);
    draw(0);
    const before = { ...renderer.info.render };
    const after = await show(key, 0, 'high', true);
    draw(0);
    draw(5);
    if (!after.triangles || gl.getError() !== gl.NO_ERROR || shaderErrors.length || !plugin.selftest().ok) {
      throw new Error(`Preview failed for ${key}: ${shaderErrors.join('\n')}`);
    }
    const rotor = root.children.some(group => group.children.some(object => object.userData.meshKey === MATERIAL.rotor));
    if ((key === 'demo' || key === '3') && !rotor) throw new Error('Windmill rotor was not submitted');
    results.push({ place: key === 'demo' ? 'Synthetic village' : SITES[Number(key)].name, before,
      after: { ...renderer.info.render }, heritage: after });
  }
  await show(place.value, Number(level.value), quality.value, kit.checked);
  draw(0);
  console.info('SELFTEST OK', results);
  automatic = true;
}

for (const input of [place, quality, level, kit]) {
  input.addEventListener('change', () => show(place.value, Number(level.value), quality.value, kit.checked).catch(report));
}
renderer.setAnimationLoop(time => { if (automatic && root) draw(time / 1000); });
if (params.has('selftest')) selftest().catch(error => { console.error('SELFTEST FAILED'); report(error); });
else show(place.value, Number(level.value), quality.value, kit.checked).catch(report);
