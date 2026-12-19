import * as THREE from 'three';
import { project, tileOf } from '../../shared/geo.js';
import { mulberry32 } from '../../shared/hash.js';
import { decodeTile } from '../../shared/tilecodec.js';
import { FloatingOrigin } from '../engine/origin.js';
import { localTimeToUtc } from '../engine/solar.js';
import { buildBuildings } from '../buildings/build.js';
import { createBuildingMaterials } from '../buildings/materials.js';
import { buildAreas, buildRoads, buildTerrain, buildWater, paintGroundTexture } from '../ground/build.js';
import { createGroundMaterials, createTerrainMaterial } from '../ground/materials.js';
import sky from './plugin.js';

const ZONE = 0;
const [e, n] = project(ZONE,-9.1440371,38.7154576);
const [castleE, castleN] = project(ZONE,-9.133473973,38.713901793);
const HEIGHT = 82;
const canvas = document.querySelector('#view');
const status = document.querySelector('#status');
const clock = document.querySelector('#time');
const hourLabel = document.querySelector('#hour');
const date = document.querySelector('#date');
const weather = document.querySelector('#weather');
const quality = document.querySelector('#quality');
const parameters = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1,1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.13;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
  throw new Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),gl.getShaderInfoLog(fragment)]
    .filter(Boolean).join('\n') || 'WebGL shader link failed');
};
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(63,1,0.2,110_000);
camera.position.set(0,HEIGHT,0);
camera.rotation.order = 'YXZ';
let yaw = Math.atan2(e-castleE,castleN-n), pitch = 0.02;
const origin = new FloatingOrigin(e,n);
const player = { zone: ZONE, e, n, h: HEIGHT-1.8, mode: 'walk' };
const ctx = {
  THREE, renderer, scene, camera, origin, player, events: new EventTarget(),
  uniforms: { uTime: { value: 0 } }, settings: { quality: 'high', date: new Date(), timeScale: 1 },
  world: { sampleGround: () => player.h }, services: {},
};

function resize() {
  const width = Math.max(1,canvas.clientWidth), height = Math.max(1,canvas.clientHeight);
  renderer.setSize(width,height,false);
  camera.aspect = width/height;
  camera.updateProjectionMatrix();
}

function setTime() {
  const minutes = Number(clock.value);
  hourLabel.value = `${String(Math.floor(minutes/60)).padStart(2,'0')}:${String(minutes%60).padStart(2,'0')}`;
  const utc = localTimeToUtc(date.value,minutes/60,'Europe/Lisbon');
  if (Number.isFinite(utc)) ctx.settings.date = new Date(utc);
}

function terrainHeight(x,z) {
  const slope = 46+31*Math.exp(-(((x+180)/340)**2 + (z/820)**2));
  const castle = 53*Math.exp(-(((x-920)/335)**2 + ((z-205)/360)**2));
  const thirdHill = 25*Math.exp(-(((x-1200)/470)**2 + ((z+720)/590)**2));
  const bank = 1-Math.min(1,Math.max(0,(z+0.29*x-960)/310));
  return -3+bank*(slope+castle+thirdHill-28*Math.exp(-(((x-420)/285)**2)));
}

function populateMock() {
  const palette = [0xe8c9a0,0xdfb798,0xd18c71,0xf7dfbf,0xcbbb9b,0xd9d3b9,0xeee7d7];
  const standard = parameters => ctx.services.sky.patchMaterial(new THREE.MeshStandardMaterial(parameters));
  const land = new THREE.PlaneGeometry(4800,4400,110,100).rotateX(-Math.PI/2).translate(1100,0,180);
  const position = land.getAttribute('position');
  for (let i=0; i<position.count; i++) position.setY(i,terrainHeight(position.getX(i),position.getZ(i)));
  land.computeVertexNormals();
  const ground = new THREE.Mesh(land,standard({ color:0x84775e,roughness:0.91 }));
  ground.receiveShadow = true;
  scene.add(ground);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(170_000,170_000).rotateX(-Math.PI/2),
    standard({ color:0x284856,roughness:0.23,metalness:0.15 }));
  sea.position.y = -0.5;
  scene.add(sea);
  const buildings = [];
  const random = mulberry32(12701);
  for (let x=35; x<2300; x+=46) {
    for (let z=-1150; z<1320; z+=39) {
      const east = x+(random()-0.5)*15, south = z+(random()-0.5)*13;
      const floor = terrainHeight(east,south);
      if (floor<5 || random()<0.16 || Math.hypot(east,south)<55) continue;
      buildings.push({ east, south, floor, w:16+15*random(), d:12+15*random(), h:7+14*random(),
        roof:1.6+2.6*random(), color:palette[Math.floor(random()*palette.length)] });
    }
  }
  const walls = new THREE.InstancedMesh(new THREE.BoxGeometry(1,1,1),
    standard({ roughness:0.87 }),buildings.length);
  const roofGeometry = new THREE.CylinderGeometry(0.37,Math.SQRT1_2,1,4,1).rotateY(Math.PI/4);
  const roofs = new THREE.InstancedMesh(roofGeometry,standard({ roughness:0.79 }),buildings.length);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  buildings.forEach(({ east, south, floor, w, d, h, roof, color: tint },i) => {
    transform.position.set(east,floor+h*0.5-1.5,south);
    transform.scale.set(w,h+3,d);
    transform.updateMatrix();
    walls.setMatrixAt(i,transform.matrix);
    walls.setColorAt(i,color.setHex(tint));
    transform.position.set(east,floor+h+roof*0.5,south);
    transform.scale.set(w*1.03,roof,d*1.03);
    transform.updateMatrix();
    roofs.setMatrixAt(i,transform.matrix);
    roofs.setColorAt(i,color.setHex(i%4 === 0 ? 0x844635 : 0xa4553d));
  });
  walls.castShadow = walls.receiveShadow = roofs.castShadow = roofs.receiveShadow = true;
  scene.add(walls,roofs);
  const plaza = new THREE.Mesh(new THREE.BoxGeometry(33,2.4,47),standard({ color:0xc9ae86,roughness:0.82 }));
  plaza.position.set(-5,HEIGHT-4.8,0);
  plaza.receiveShadow = true;
  scene.add(plaza);
}

function tileMesh(buffer, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(buffer.positions,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(buffer.normals,3));
  if (buffer.uvs) geometry.setAttribute('uv',new THREE.BufferAttribute(buffer.uvs,2));
  if (buffer.colors) geometry.setAttribute('color',new THREE.BufferAttribute(buffer.colors,3,true));
  for (const [name, attribute] of Object.entries(buffer.attrs ?? {})) {
    geometry.setAttribute(name,new THREE.BufferAttribute(attribute.array,attribute.itemSize));
  }
  geometry.setIndex(new THREE.BufferAttribute(buffer.indices,1));
  const object = new THREE.Mesh(geometry,material);
  object.castShadow = buffer.key.startsWith('bld.');
  object.receiveShadow = true;
  return object;
}

async function populateTiles() {
  const materials = {
    ...createBuildingMaterials(ctx),
    ...createGroundMaterials(ctx),
  };
  for (const item of Object.values(materials)) ctx.services.sky.patchMaterial(item);
  const [tileX,tileY] = tileOf(0,e,n);
  const tiles = new THREE.Group();
  const requests = [];
  for (let x=-2; x<=3; x++) {
    for (let y=-3; y<=2; y++) requests.push([tileX+x,tileY+y,x*x+y*y]);
  }
  const settled = await Promise.allSettled(requests.map(async ([x,y,distance]) => {
    const response = await fetch(`/tiles/0/0/${x}/${y}.bin`);
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Tile ${x}/${y} returned HTTP ${response.status}`);
    return { tile: decodeTile(await response.arrayBuffer()), distance };
  }));
  const near = settled.find(item => item.status === 'fulfilled' && item.value?.distance === 0);
  if (!near) return 0;
  const sample = buildTerrain(near.value.tile).heightAt;
  const ground = sample(e-near.value.tile.originX,n-near.value.tile.originY);
  // The documented flat bake contains no relief, so hold the viewpoint at terrace height.
  camera.position.y = ground > 10 ? ground+2.2 : HEIGHT;
  player.h = camera.position.y-1.8;
  let count = 0;
  for (const result of settled) {
    if (result.status !== 'fulfilled' || !result.value) continue;
    const { tile,distance } = result.value;
    const group = new THREE.Group();
    group.position.set(...origin.local(tile.originX,tile.originY));
    const terrain = buildTerrain(tile).meshes;
    const bitmap = typeof OffscreenCanvas === 'function' ? paintGroundTexture(tile,256) : null;
    const tileMaterial = bitmap ? ctx.services.sky.patchMaterial(createTerrainMaterial(ctx,bitmap)) : materials['gnd.terrain'];
    const meshes = [...terrain,...buildBuildings(tile,{ detail: distance<=5 ? 1 : 0 }),
      ...buildRoads(tile),...buildAreas(tile),...buildWater(tile)];
    for (const buffer of meshes) {
      const material = buffer.key === 'gnd.terrain' ? tileMaterial : materials[buffer.key];
      if (material) group.add(tileMesh(buffer,material));
    }
    tiles.add(group);
    count++;
  }
  scene.add(tiles);
  return count;
}

function bindControls() {
  let active;
  canvas.addEventListener('pointerdown',event => {
    active = event.pointerId;
    canvas.setPointerCapture(active);
  });
  canvas.addEventListener('pointermove',event => {
    if (event.pointerId !== active) return;
    yaw -= event.movementX*0.0038;
    pitch = THREE.MathUtils.clamp(pitch-event.movementY*0.0038,-1.45,1.45);
  });
  canvas.addEventListener('lostpointercapture',() => { active = undefined; });
  canvas.addEventListener('wheel',event => {
    event.preventDefault();
    camera.fov = THREE.MathUtils.clamp(camera.fov+Math.sign(event.deltaY)*3,34,90);
    camera.updateProjectionMatrix();
  },{ passive:false });
  clock.addEventListener('input',setTime);
  date.addEventListener('change',setTime);
  quality.addEventListener('change',() => { ctx.settings.quality = quality.value; });
  weather.addEventListener('change',() => {
    if (weather.value === 'auto') ctx.services.weather.setAuto();
    else ctx.services.weather.setPreset(weather.value,{ seconds:4 });
  });
  window.addEventListener('resize',resize);
}

function frame(dt) {
  camera.rotation.set(pitch,yaw,0);
  ctx.uniforms.uTime.value += dt;
  sky.update(dt,ctx);
  renderer.render(scene,camera);
}

async function selftest() {
  const gl = renderer.getContext();
  const pixel = new Uint8Array(4);
  const skyTest = [
    ['low','alentejo_heat',905,0.63],
    ['medium','fog_sintra',445,0.35],
    ['high','atlantic_front',1160,0.26],
    ['ultra','storm',95,0.57],
    ['high','clear_nortada',1290,0.47],
  ];
  for (const [name,preset,minutes,viewPitch] of skyTest) {
    quality.value = ctx.settings.quality = name;
    clock.value = minutes;
    setTime();
    weather.value = preset;
    ctx.services.weather.setPreset(preset,{ seconds:0 });
    pitch = viewPitch;
    await new Promise(resolve => requestAnimationFrame(resolve));
    frame(0.05);
    frame(0.05);
    gl.readPixels(Math.floor(gl.drawingBufferWidth*0.53),Math.floor(gl.drawingBufferHeight*0.83),1,1,
      gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    if (pixel[3] < 250 || pixel[0]+pixel[1]+pixel[2] === 0 || gl.getError() !== gl.NO_ERROR) {
      throw new Error(`Invalid WebGL output at ${name} / ${preset}: ${pixel}`);
    }
  }
  const stats = ctx.services.sky.getStats();
  if (stats.cloudFrames !== skyTest.length*2 || stats.atmospherePasses < 4 || stats.shadowPasses < 4 ||
      (stats.halfFloat && stats.environmentUpdates < 1)) throw new Error('Sky passes did not execute');
  console.info('SELFTEST OK',stats);
  status.textContent = 'SELFTEST OK';
}

resize();
setTime();
await sky.init(ctx);
ctx.services.weather.setPreset(weather.value,{ seconds:0 });
const hasTiles = parameters.get('tiles') === '1' ? await populateTiles() : 0;
if (!hasTiles) populateMock();
status.textContent = hasTiles ? `Baked Lisbon · ${hasTiles} tiles` :
  parameters.get('tiles') === '1' ? 'Tiles unavailable · showing procedural city' : 'Procedural city';
if (parameters.get('selftest') === '1') await selftest();
else {
  bindControls();
  let previous;
  renderer.setAnimationLoop(time => {
    const dt = previous === undefined ? 1/60 : Math.min(0.075,(time-previous)/1000);
    previous = time;
    try { frame(dt); }
    catch (error) {
      renderer.setAnimationLoop(null);
      status.textContent = error.message;
      console.error(error);
    }
  });
}
