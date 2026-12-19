import { buildAreas, buildRoads, buildWater } from '../../client/ground/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { distanceToTileBounds, propDetail, showStaticProp, staticPropKind } from '../../client/engine/prop-lod.js';
import { TREE_MODELS } from '../../client/props/catalog.js';
import { buildProps } from '../../client/props/build.js';
import { createPropModels } from '../../client/props/models.js';
import { auditThree } from '../../client/render/program-audit.mjs';
import { GREENERY_MESHES, greeneryMesh } from '../../client/landscape/greenery-mesh.js';

class Attribute {
  constructor(array, itemSize) {
    this.array = array;
    this.itemSize = itemSize;
    this.count = array.length / itemSize;
  }
}
class Geometry {
  attributes = {};
  setAttribute(name, attribute) { this.attributes[name] = attribute; }
  setIndex(array) { this.index = new Attribute(array, 1); }
  computeBoundingBox() {}
  computeBoundingSphere() {}
  dispose() {}
}
const THREE = { ...auditThree, BufferGeometry: Geometry, Float32BufferAttribute: Attribute };
const catalogue = new Map();
const treeModels = new Set([...Object.values(TREE_MODELS), 'celtis', 'linden']);
const identity = Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
export const meshesFor = quality => GREENERY_MESHES.map((_, index) => greeneryMesh(index, quality));

function meshesForProps(quality) {
  if (!catalogue.has(quality)) catalogue.set(quality, createPropModels({ THREE, settings: { quality } }));
  return catalogue.get(quality);
}

function colour(key) {
  if (key === 'gnd.sand') return [.687, .503, .246];
  if (key.includes('water')) return [.087, .18, .24];
  if (key.includes('asphalt')) return [.098, .10, .11];
  if (key.includes('dirt')) return [.36, .255, .155];
  if (key.includes('roof.tile')) return [.48, .142, .058];
  if (key.includes('roof')) return [.26, .23, .205];
  if (key.includes('facade')) return [.78, .715, .61];
  return [.36, .34, .31];
}

function vertices({ positions, normals, indices, colors, key = '' }) {
  const count = indices ? indices.length : positions.length / 3;
  const values = new Float32Array(count * 10);
  const base = colour(key), bytes = colors?.BYTES_PER_ELEMENT === 1;
  for (let i = 0; i < count; i++) {
    const j = (indices ? indices[i] : i) * 3;
    for (let k = 0; k < 3; k++) {
      values[i * 10 + k] = positions[j + k];
      values[i * 10 + 3 + k] = normals?.[j + k] ?? Number(k === 1);
      values[i * 10 + 6 + k] = (colors?.[j + k] ?? base[k]) / (bytes ? 255 : 1);
    }
  }
  return values;
}

const packed = new WeakMap();
function propMesh(geometry) {
  if (!packed.has(geometry)) {
    const { position, normal, color } = geometry.attributes;
    const mesh = vertices({ positions: position.array, normals: normal.array,
      indices: geometry.index?.array, colors: color?.array });
    let radius = 0;
    for (let i = 0; i < position.array.length; i += 3)
      radius = Math.max(radius, Math.hypot(position.array[i], position.array[i + 1], position.array[i + 2]));
    packed.set(geometry, { mesh, radius });
  }
  return packed.get(geometry);
}

export function streetScene({ tiles, e, n, h, yaw, pitch, name }, quality, filterProps, controlProps) {
  const fov = Math.tan(67 * Math.PI / 360), horizontal = fov * 16 / 9;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const width = Math.hypot(1, horizontal), height = Math.hypot(1, fov);
  function outside(x, y, z, radius) {
    const back = x * sy + z * cy, depth = y * sp - back * cp;
    return Math.abs(x * cy - z * sy) > horizontal * depth + radius * width ||
      Math.abs(y * cp + back * sp) > fov * depth + radius * height;
  }
  function place(transform, i, x, y, z, dest) {
    dest.push(...transform.subarray(i, i + 12), x, y, z, 1, 120, 0, .58, 0, 0, 0, 0, 0, 0);
  }
  const [before, after] = [meshesForProps(controlProps ? quality : 'medium'), meshesForProps(quality)];
  const staticBatches = [], oldProps = [], newProps = [], missing = new Set();
  const counts = [new Map(), new Map()];
  for (const tile of tiles) {
    const dx = tile.originX - e, dz = n - tile.originY, distance = distanceToTileBounds(e, n, tile);
    if (distance > 600) continue;
    for (const build of [buildAreas, buildRoads, buildWater, buildBuildings]) {
      for (const data of build(tile, { quality, detail: 1 })) {
        const instances = [];
        place(identity, 0, dx, -h, dz, instances);
        staticBatches.push({ mesh: vertices(data), instances });
      }
    }
    const filter = filterProps(tile), options = { quality, detail: 1 };
    if (controlProps) {
      packProps(controlProps(tile, options).instances, oldProps, 0);
      packProps(buildProps(tile, options).instances, newProps, 1);
    } else {
      packProps(buildProps(tile, options).instances, null, 0);
    }

    function packProps(batches, dest, arm) {
      for (const { model, matrices, colors } of batches) {
        const base = before[model], upgraded = after[model];
        if (!base || !upgraded) { missing.add(model); continue; }
        const hasFar = before[model + '@far']?.material === base.material;
        if (hasFar && !showStaticProp(quality, staticPropKind(model, Boolean(colors)), distance)) continue;
        const lod = hasFar && propDetail(quality, distance).far ? model + '@far' : model;
        const a = propMesh(before[lod].geometry), b = propMesh(after[lod].geometry);
        const visible = filter && treeModels.has(model) ? filter(matrices) : matrices;
        const instances = [];
        for (let i = 0; i < visible.length; i += 16) {
          const x = visible[i + 12] + dx, y = visible[i + 13] - h, z = visible[i + 14] + dz;
          const scale = Math.hypot(...visible.subarray(i, i + 12));
          if (!outside(x, y, z, scale * Math.max(a.radius, b.radius))) place(visible, i, x, y, z, instances);
        }
        if (!instances.length) continue;
        if (dest) {
          dest.push({ ...(arm ? b : a), instances });
          counts[arm].set(model, (counts[arm].get(model) ?? 0) + instances.length / 25);
        } else {
          oldProps.push({ ...a, instances });
          newProps.push({ ...b, instances });
        }
      }
    }
  }
  console.log(name, 'static scene', staticBatches.length, 'terrain/building batches,', newProps.length,
    'visible props batches, omitted models', [...missing]);
  return [[...staticBatches, ...oldProps], [...staticBatches, ...newProps], counts.map(count => Object.fromEntries(count))];
}
