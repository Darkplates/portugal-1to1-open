// Static scene layers use real tile meshes, transforms and a shared depth
// buffer. The native harness shades these with a small linear palette.
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildAreas, buildRoads, buildWater } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { buildProps } from '../../client/props/build.js';
import { Mesh } from '../../client/props/mesh.js';
import { TREES, MONTADO_TREES } from '../../client/props/trees.js';
import { MONTADO_MODELS } from '../../client/props/montado.js';
import { FURNITURE } from '../../client/props/furniture.js';
import { HERITAGE_MODELS } from '../../client/props/heritage-models.js';
import { HORTA_MODELS, hortaMesh } from '../../client/props/hortas.js';
import { encodePng } from '../../tools/qa/png.mjs';

import { registerIslandFieldModels } from '../../client/props/field-models.js';
import { CAR_MODELS } from '../../client/props/catalog.js';
import { createVehicleGeometry } from '../../client/props/vehicle-geometry.js';
const models = { ...TREES, ...FURNITURE, ...HERITAGE_MODELS };
const THREE = {
  MeshStandardMaterial: class {},
  Float32BufferAttribute: class { constructor(array) { this.array = array; } },
  BufferGeometry: class {
    attributes = {};
    setAttribute(name, attribute) { this.attributes[name] = attribute; }
    computeBoundingSphere() {}
    computeBoundingBox() {}
  }
};
registerIslandFieldModels(THREE, {}, (id, build) => { models[id] = build; });
for (const id of CAR_MODELS) models[id] = mesh => {
  const { position, normal, color } = createVehicleGeometry(THREE, id, 2).attributes;
  mesh.positions = position.array;
  mesh.normals = normal.array;
  mesh.colors = color.array;
};
MONTADO_MODELS.forEach((id, i) => { models[id] = MONTADO_TREES[i]; });
for (const [region, pair] of Object.entries(HORTA_MODELS)) pair.forEach((id, i) => {
  models[id] = (mesh, far) => hortaMesh(mesh, far, region, !!i);
});

function colour(key) {
  // Linear approximation of the mapped beach (#d8bc88) in ground/styles.js.
  if (key === 'gnd.sand') return [0.687, 0.503, 0.246];
  if (key.includes('water')) return [0.087, 0.18, 0.24];
  if (key.includes('asphalt')) return [0.098, 0.10, 0.11];
  if (key.includes('dirt')) return [0.36, 0.255, 0.155];
  if (key.includes('roof.tile')) return [0.48, 0.142, 0.058];
  if (key.includes('roof')) return [0.26, 0.23, 0.205];
  if (key.includes('facade')) return [0.78, 0.715, 0.61];
  if (/grass|park|garden/.test(key)) return [0.14, 0.23, 0.065];
  return [0.36, 0.34, 0.31];
}

function vertices({ positions, normals, indices, colors, key }) {
  const count = indices ? indices.length : positions.length / 3;
  const result = new Float32Array(count * 10);
  const base = colour(key ?? '');
  for (let i = 0; i < count; i++) {
    const j = (indices ? indices[i] : i) * 3;
    for (let k = 0; k < 3; k++) {
      result[i*10+k] = positions[j+k];
      result[i*10+3+k] = normals?.[j+k] ?? Number(k === 1);
      result[i*10+6+k] = colors?.[j+k] ?? base[k];
    }
  }
  return result;
}

const identity = Float32Array.of(1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1);
// Match the native 67-degree frustum. Test a conservative sphere for
// each static prop, including its non-uniform scale and grade. Never
// change either Landscape submission or the set of terrain tiles.
export function staticScene({ tiles, e, n, h, name, yaw, pitch, nearTreesDistance = 0 }, cull = false, propFilter, treesOnly = false) {
  const ty = Math.tan(67 * Math.PI / 360), tx = ty * 16 / 9;
  const cx = Math.cos(yaw), sx = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const ax = Math.hypot(1, tx), ay = Math.hypot(1, ty);
  function outside(x, y, z, radius) {
    const back = x * sx + z * cx;
    const depth = y * sp - back * cp;
    return Math.abs(x * cx - z * sx) > tx * depth + radius * ax ||
      Math.abs(y * cp + back * sp) > ty * depth + radius * ay;
  }
  const batches = [], props = new Map(), missing = new Set();
  for (const tile of tiles) {
    const dx = tile.originX - e, dz = n - tile.originY;
    if (Math.hypot(dx+256, dz-256) > Math.max(1024, h*2)) continue;
    function append(batch, matrices) {
      for (let i = 0; i < matrices.length; i += 16) {
        const x = matrices[i+12] + dx, z = matrices[i+14] + dz;
        if (matrices !== identity && x*x + z*z > 550**2) continue;
        if (cull && matrices !== identity) {
          let scale2 = 0;
          for (let k = i; k < i + 12; k++) scale2 += matrices[k] ** 2;
          if (outside(x, matrices[i+13]-h, z, Math.sqrt(scale2) * batch.radius)) continue;
        }
        batch.instances.push(...matrices.subarray(i,i+12), x, matrices[i+13]-h, z, 1,
          120,0,0.58,0, 0,0,0,0, 0);
      }
    }
    if (treesOnly && !propFilter) continue;
    if (!treesOnly) for (const build of [buildAreas, buildRoads, buildWater, buildBuildings]) {
      for (const data of build(tile, { quality: 'high' })) {
        const batch = { mesh: vertices(data), instances: [] };
        append(batch, identity);
        batches.push(batch);
      }
    }
    const filter = propFilter?.(tile);
    function propBatch(model, near = false) {
      const key = near ? model + ':near' : model;
      if (!props.has(key)) {
        const mesh = new Mesh();
        if (models[model]) models[model](mesh, !near);
        else { missing.add(model); return null; }
        // The field mesh is white until the client shader tints it.
        if (model === 'island-field-strip') {
          for (let i = 0; i < mesh.colors.length; i++) mesh.colors[i] *= [0.094, 0.115, 0.082][i % 3];
        }
        let radius = 0;
        for (let j = 0; j < mesh.positions.length; j += 3)
          radius = Math.max(radius, Math.hypot(mesh.positions[j], mesh.positions[j+1], mesh.positions[j+2]));
        props.set(key, { mesh: vertices(mesh), radius, instances: [] });
      }
      return props.get(key);
    }
    for (const { model, matrices } of buildProps(tile).instances) {
      const tree = Object.values(TREE_MODELS).includes(model);
      if (treesOnly && !tree) continue;
      const visible = filter && tree ? filter(matrices) : matrices;
      const far = propBatch(model);
      if (!far) continue;
      if (!tree || nearTreesDistance <= 0) {
        append(far, visible);
        continue;
      }
      for (let i = 0; i < visible.length; i += 16) {
        const x = visible[i + 12] + dx, z = visible[i + 14] + dz;
        const batch = x * x + z * z <= nearTreesDistance ** 2 ? propBatch(model, true) : far;
        if (batch) append(batch, visible.subarray(i, i + 16));
      }
    }
  }
  const all = [...batches, ...props.values()].filter(b => b.instances.length && b.mesh.length);
  console.log(name, 'static batches', all.length, 'unmodelled', [...missing]);
  return all;
}

export function saveFrame(name, frame, folder) {
  const width = 1280, height = 720, rgba = Buffer.alloc(width*height*4, 255);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const start = ((height-1-y)*width+x)*16;
    for (let c = 0; c < 3; c++) rgba[(y*width+x)*4+c] =
      Math.max(0, Math.min(255, Math.round(frame.readFloatLE(start+4*c)*255)));
  }
  mkdirSync('test/landscape/' + folder, { recursive: true });
  writeFileSync('test/landscape/' + folder + '/' + name + '.png', encodePng({ width, height, rgba }));
}
