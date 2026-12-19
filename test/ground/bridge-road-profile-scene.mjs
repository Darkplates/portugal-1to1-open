// Static bridge witnesses on the same baked tiles and camera poses in both passes.
// Run "node test/ground/bridge-road-profile-scene.mjs before" followed by "after".
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { project, tileOf } from '../../shared/geo.js';
import { BRIDGE_PLACEMENTS, bridgeForLandmark } from '../../client/landmarks/bridge-decks.js';
import { createBridgeNight } from '../../client/landmarks/bridge-night.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { validateCameras } from '../../tools/qa/cameras.mjs';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';

const [phase, selected] = process.argv.slice(2);
assert.ok(phase === 'before' || phase === 'after', 'Choose before or after');
let baselineImports = 0;
if (phase === 'before') {
  registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context);
      // The old road/deck paths still handle unprofiled lines verbatim.
      if (new URL(result.url).pathname.endsWith('/client/ground/bridge-roads.js')) {
        baselineImports++;
        return { url: 'data:text/javascript,export const profiledBridgeRoad = () => undefined;', shortCircuit: true };
      }
      return result;
    },
  });
}
const { makeCoastalReader, renderCoastalView } = await import('./coastal-visibility.mjs');
const { adapter, partsFor } = await import('../landmarks/elevations.mjs');
const { bridgeCoordinates, roadWitnesses } = await import('../landmarks/traffic-evidence.mjs');
if (phase === 'before') assert.ok(baselineImports >= 3, 'Worker and road graph use the legacy branch');
for (const [id, native, legacyMax] of [['ponte-25-de-abril', 82, 75], ['ponte-vasco-da-gama', 50, 20]]) {
  const witnesses = roadWitnesses(id, 0, 100);
  assert.ok(witnesses.length > 1 && witnesses.every(({ h }) => phase === 'before' ? h < legacyMax : Math.abs(h - native) < 0.02),
    id + ' lane heights for ' + phase);
}
const THREE = {
  ...adapter,
  InstancedBufferGeometry: adapter.BufferGeometry,
  InstancedBufferAttribute: adapter.Float32BufferAttribute,
  ShaderMaterial: class { constructor(options) { Object.assign(this, options); } dispose() {} },
};
const witnessBox = [0,2,1,1,2,3,4,5,6,5,7,6,0,1,4,1,5,4,2,6,3,3,6,7,0,4,2,2,4,6,1,3,5,3,7,5];

function sceneAt(pose, id) {
  const [e, n] = project(0, pose.lon, pose.lat);
  const [lat, lon, angle] = BRIDGE_PLACEMENTS[id];
  const [x, y] = project(0, lon, lat);
  const scene = new THREE.Group(), camera = new THREE.Object3D();
  camera.position.y = pose.h;
  const ctx = { THREE, scene, camera, world: { zone: 0 }, origin: { e, n },
    uniforms: { uNight: { value: 0 } }, settings: { quality: 'high' } };
  const service = createBridgeNight(ctx);
  const root = createLandmark(id, { ...ctx, groundZ: 0, landmarkDistance: Math.hypot(x - e, y - n, pose.h) });
  root.rotation.y = -angle * Math.PI / 180;
  root.position.set(x - e, 0, n - y);
  scene.add(root);
  service.add('0/0/' + tileOf(0, x, y).join('/'), { children: scene.children });
  service.update();
  scene.updateMatrixWorld(true);

  const groups = new Map(), witnesses = [];
  scene.traverseVisible(mesh => {
    if (!mesh.isMesh || mesh.geometry.attributes.aLightCentre) return;
    for (const part of partsFor(mesh, false)) {
      if (!part.triangles?.length) continue;
      const tint = mesh.instanceColor?.array.subarray(part.instance * 3, part.instance * 3 + 3);
      const colour = tint ? part.color.map((v, k) => Math.round(v * tint[k] ** (1 / 2.2))) : part.color;
      const key = colour.join('/');
      if (!groups.has(key)) groups.set(key, { colour, positions: [] });
      const { positions } = groups.get(key);
      for (const triangle of part.triangles) for (const point of triangle) positions.push(...point);
    }
  });
  service.dispose();
  disposeLandmark(root);
  const [station] = bridgeCoordinates(id).local(...project(0, pose.target.lon, pose.target.lat));
  for (const at of roadWitnesses(id, station, 185)) {
    const bus = at.kind === 'bus';
    const [length, width, height, proofColour] = bus ? [10.5, 2.35, 2.85, [242,188,89]] : [4.4, 1.88, 1.49, [64,184,213]];
    const points = [];
    // The W341 fixture samples the real Life lane. Current scheduled rail
    // actors are omitted because their contact correction belongs to Life.
    for (const high of [0, height]) for (const ahead of [-length / 2, length / 2]) for (const side of [-width / 2, width / 2]) {
      points.push(at.e - e + at.de * ahead + at.dn * side, at.h + high,
        n - at.n - at.dn * ahead + at.de * side);
    }
    witnesses.push({ key: 'bld.witness', proofColour, positions: Float32Array.from(points), indices: witnessBox });
  }
  const meshes = [...groups.values()].map(({ colour, positions }) => ({
    key: 'bld.bridge', proofColour: colour, positions: Float32Array.from(positions),
  }));
  assert.ok(meshes.length > 0, id + ' native model geometry');
  return { payload: { originX: e, originY: n, size: 512, plugins: {} }, meshes: [...meshes, ...witnesses] };
}

const cameras = validateCameras(JSON.parse(readFileSync('tools/qa/cameras/polish-w354-r15.json')), { complete: true });
const out = 'test/ground/r15/';
mkdirSync(out, { recursive: true });
const ids = ['ponte-25-de-abril', 'ponte-vasco-da-gama', 'ponte-da-arrabida', 'ponte-dom-luis-i'];
let previousId, read;
for (const pose of cameras) {
  if (selected && !pose.name.includes(selected)) continue;
  const id = ids.find(key => pose.name.startsWith(key + '-'));
  if (id !== previousId) read = makeCoastalReader();
  previousId = id;
  const overlay = sceneAt(pose, id), attribute = bridgeForLandmark(id).attribute;
  const frame = await renderCoastalView(pose, read, {
    overlays: [overlay], hideMesh: mesh => Boolean(mesh.attrs?.[attribute]),
  });
  const { width, height, rgba } = frame;
  const filename = out + pose.name;
  if (phase === 'before') {
    writeFileSync(filename + '-before.png', encodePng(frame));
    continue;
  }
  const before = decodePng(readFileSync(filename + '-before.png'));
  const paired = new Uint8Array(width * 2 * height * 4);
  let changed = 0;
  for (let y = 0; y < height; y++) {
    const start = y * width * 4, end = start + width * 4;
    paired.set(before.rgba.subarray(start, end), 2 * start);
    paired.set(rgba.subarray(start, end), 2 * start + width * 4);
    for (let i = start; i < end; i += 4) {
      if (Math.abs(rgba[i] - before.rgba[i]) > 8 || Math.abs(rgba[i + 1] - before.rgba[i + 1]) > 8 ||
        Math.abs(rgba[i + 2] - before.rgba[i + 2]) > 8) changed++;
    }
  }
  writeFileSync(filename + '.png', encodePng({ width: width * 2, height, rgba: paired }));
  unlinkSync(filename + '-before.png');
  console.log(pose.name + ' ' + changed + ' / ' + (width * height) + ' (' + (100 * changed / (width * height)).toFixed(2) + '%)');
}
