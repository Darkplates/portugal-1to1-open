import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { encodePng } from '../../tools/qa/png.mjs';
import { makeView, program } from './w354-r11-client.mjs';

const width = 960, height = 540;
const film = height / (2 * Math.tan(67 * Math.PI / 360));
const near = 0.10;
const apron = style => style >= 37 && style <= 39;
const folder = new URL('./urban-open-proof/r3/', import.meta.url);
const cameras = [49, 48].flatMap(round =>
  JSON.parse(readFileSync(new URL(`../../tools/qa/cameras/buildings-sample-r${round}.json`, import.meta.url)))
    .filter(camera => /^(setubal-bela-vista-estate-(street|150m)|tavira-candido-dos-reis-street)$/.test(camera.name)));

// Pixel projection from the camera convention and actual adapter world origin.
function projectTriangle(triangle) {
  const polygon = [];
  for (let i = 0, j = 2; i < 3; j = i++) {
    const a = triangle[j], b = triangle[i];
    if ((a[2] >= near) !== (b[2] >= near)) {
      const t = (near - a[2]) / (b[2] - a[2]);
      polygon.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, near]);
    }
    if (b[2] >= near) polygon.push(b);
  }
  return polygon.map(([x, y, d]) => [width / 2 + film * x / d, height / 2 - film * y / d, 1 / d]);
}

const orient = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
function draw(a, b, c, color, id, depth, pixels, coverage) {
  const area = orient(a, b, c[0], c[1]);
  // Front faces are clockwise after the screen Y inversion.
  if (area >= -1e-8) return;
  const west = Math.max(0, Math.ceil(Math.min(a[0], b[0], c[0]) - 0.5));
  const east = Math.min(width - 1, Math.floor(Math.max(a[0], b[0], c[0]) - 0.5));
  const north = Math.max(0, Math.ceil(Math.min(a[1], b[1], c[1]) - 0.5));
  const south = Math.min(height - 1, Math.floor(Math.max(a[1], b[1], c[1]) - 0.5));
  for (let y = north; y <= south; y++) for (let x = west; x <= east; x++) {
    const u = orient(b, c, x + 0.5, y + 0.5) / area;
    const v = orient(c, a, x + 0.5, y + 0.5) / area;
    const w = 1 - u - v;
    if (u < 0 || v < 0 || w < 0) continue;
    const p = y * width + x, z = u * a[2] + v * b[2] + w * c[2];
    if (z <= depth[p]) continue;
    depth[p] = z;
    pixels.set(color, p * 4);
    coverage[p] = id;
  }
}

function tint(key, style, normals, corner, colors) {
  const concrete = style === 39 ? [140, 123, 101] : style === 38 ? [202, 189, 164] : [228, 213, 184];
  const terrain = [128, 120, 74];
  const building = colors ? [...colors.subarray(corner, corner + 3)] : [211, 199, 186];
  const stone = (key === 'gnd.calcada' || key === 'gnd.sett' || key === 'gnd.kerb') ? [180, 164, 143] : [92, 87, 80];
  const color = apron(style) && key === 'gnd.kerb' ? concrete : key === 'gnd.terrain' ? terrain :
    key.includes('water') || key.includes('sea') ? [90, 150, 177] :
    key.startsWith('bld.') ? building : stone;
  const step = normals instanceof Int8Array ? 127 : 1;
  const light = normals ? 0.84 + 0.16 * normals[corner + 1] / step : 1;
  return [...color.map(value => Math.round(value * light)), 255];
}

function render(meshes, camera, before) {
  const depth = new Float32Array(width * height), coverage = new Uint8Array(width * height);
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) pixels.set([154, 193, 214, 255], i);
  const sy = Math.sin(camera.yaw), cy = Math.cos(camera.yaw);
  const sp = Math.sin(camera.pitch), cp = Math.cos(camera.pitch);
  let candidates = 0;
  for (const { mesh, offset } of meshes) {
    const key = mesh.userData.meshKey, attributes = mesh.geometry.attributes;
    if (mesh.material?.transparent && mesh.material.opacity < 0.99) continue;
    const positions = attributes.position.array, indices = mesh.geometry.index.array;
    const style = key === 'gnd.kerb' && attributes.aGroundStyle?.array;
    const cameraVertices = [];
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i] + offset.x, y = positions[i + 1] - camera.h, z = positions[i + 2] + offset.z;
      const straight = -x * sy - z * cy;
      cameraVertices.push([x * cy - z * sy, y * cp - straight * sp, straight * cp + y * sp]);
    }
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const tag = style?.[a] || 0;
      if (before && apron(tag)) continue;
      const triangle = [cameraVertices[a], cameraVertices[b], cameraVertices[c]];
      if (triangle.every(point => point[2] < near)) continue;
      if (apron(tag)) candidates++;
      const projected = projectTriangle(triangle);
      if (projected.length < 3) continue;
      const color = tint(key, tag, attributes.normal?.array, a * 3, attributes.color?.array);
      for (let j = 2; j < projected.length; j++)
        draw(projected[0], projected[j - 1], projected[j], color, tag, depth, pixels, coverage);
    }
  }
  let slab = 0, worn = 0, face = 0;
  for (const style of coverage) {
    if (style === 37) slab++;
    else if (style === 38) worn++;
    else if (style === 39) face++;
  }
  return { pixels, slab, face, worn, candidates };
}

mkdirSync(folder, { recursive: true });
const view = await makeView({ includeDefaultVisibility: true });
for (const camera of cameras) {
  const meshes = await view(camera);
  if (!meshes.some(({ mesh }) => mesh.userData.meshKey.startsWith('bld.')))
    throw new Error(`Missing building occlusion for ${camera.name}`);
  const kerb = meshes.find(({ mesh }) => mesh.userData.meshKey === 'gnd.kerb' &&
    mesh.geometry.attributes.aGroundStyle?.array.some(apron));
  if (!kerb || !program(kerb.mesh.material).fragmentShader.includes('s==37.0'))
    throw new Error(`Missing live apron material for ${camera.name}`);
  const before = render(meshes, camera, true), after = render(meshes, camera, false);
  if (after.slab + after.worn === 0 || after.face === 0)
    throw new Error(`Apron or riser is occluded for ${camera.name}`);
  for (const [file, frame] of [['without-apron', before], ['apron', after]])
    writeFileSync(new URL(`${camera.name}-${file}.png`, folder), encodePng({ width, height, rgba: frame.pixels }));
  console.log(`${camera.name}: ${after.slab} slab, ${after.worn} worn, ${after.face} riser pixels`);
}
