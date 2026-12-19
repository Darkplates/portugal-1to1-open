// Three uses object type, attribute layout and material together for its
// program key. Copy one primitive with the original attribute storage.
function sampleAttribute(T, attribute, vertices) {
  const { itemSize, normalized } = attribute;
  const { array, stride, offset } = attribute.isInterleavedBufferAttribute
    ? { ...attribute.data, offset: attribute.offset }
    : { array: attribute.array, stride: itemSize, offset: 0 };
  const instanced = attribute.isInstancedBufferAttribute || attribute.data?.isInstancedInterleavedBuffer;
  const indices = instanced ? [0] : vertices;
  const copy = new array.constructor(indices.length * itemSize);
  indices.forEach((index, i) => {
    const start = index * stride + offset;
    copy.set(array.subarray(start, start + itemSize), i * itemSize);
  });
  const Sample = instanced ? T.InstancedBufferAttribute : T.BufferAttribute;
  const result = new Sample(copy, itemSize, normalized);
  result.gpuType = attribute.gpuType ?? T.FloatType;
  return result;
}

export function tinyProbe(T, source, material, start = 0) {
  if (source.isSprite) return new T.Sprite(material);
  const input = source.geometry;
  const position = input?.getAttribute('position');
  if (!position?.count) return null;
  const count = source.isPoints ? 1 : source.isLine ? 2 : 3;
  const length = input.index?.count ?? position.count;
  const first = start + count <= length ? start : 0;
  const vertices = Array.from({ length: Math.min(count, length) }, (_, i) =>
    input.index ? input.index.getX(first + i) : first + i);
  const geometry = input.isInstancedBufferGeometry ? new T.InstancedBufferGeometry() : new T.BufferGeometry();
  for (const [name, attribute] of Object.entries(input.attributes)) {
    geometry.setAttribute(name, sampleAttribute(T, attribute, vertices));
  }
  for (const [name, attributes] of Object.entries(input.morphAttributes)) {
    geometry.morphAttributes[name] = attributes.map(attribute => sampleAttribute(T, attribute, vertices));
  }
  geometry.morphTargetsRelative = input.morphTargetsRelative;
  if (geometry.isInstancedBufferGeometry) geometry.instanceCount = 1;
  let probe;
  if (source.isInstancedMesh) {
    probe = new T.InstancedMesh(geometry, material, 1);
    probe.setMatrixAt(0, new T.Matrix4());
    if (source.instanceColor) probe.instanceColor = sampleAttribute(T, source.instanceColor, vertices);
  } else if (source.isSkinnedMesh) {
    probe = new T.SkinnedMesh(geometry, material);
    probe.bind(source.skeleton, source.bindMatrix);
    probe.bindMode = source.bindMode;
  } else if (source.isPoints) probe = new T.Points(geometry, material);
  else if (source.isLine) probe = new T.LineSegments(geometry, material);
  else probe = new T.Mesh(geometry, material);
  probe.castShadow = source.castShadow;
  probe.receiveShadow = source.receiveShadow;
  probe.customDepthMaterial = source.customDepthMaterial;
  probe.customDistanceMaterial = source.customDistanceMaterial;
  probe.frustumCulled = false;
  return probe;
}

export function disposeProbe(probe) {
  probe.removeFromParent();
  if (!probe.isSprite) probe.geometry.dispose();
  if (probe.isInstancedMesh) probe.dispose();
}

export function enumerateObjects(root, prefix = '', aliases = new Map()) {
  const candidates = [];
  root.traverse(object => {
    const list = Array.isArray(object.material) ? object.material : [object.material];
    list.forEach((material, index) => {
      if (!material?.isMaterial) return;
      const name = object.userData.meshKey || object.name || material.name || material.type;
      const group = Array.isArray(object.material) && object.geometry.groups.find(value => value.materialIndex === index);
      candidates.push({ object, material, name: prefix + (aliases.get(material) ?? name), start: group?.start ?? 0 });
    });
  });
  return candidates;
}

export function trackRegistry(registry) {
  const materialKeys = new Set(), modelKeys = new Set();
  const { register, registerModel } = registry;
  registry.register = (key, material) => {
    const release = register(key, material);
    materialKeys.add(key);
    return release;
  };
  registry.registerModel = (key, model) => {
    const release = registerModel(key, model);
    modelKeys.add(key);
    return release;
  };
  return {
    materials: () => new Map([...materialKeys].map(key => [key, registry.get(key)]).filter(([, value]) => value)),
    models: () => new Map([...modelKeys].map(key => [key, registry.getModel(key)]).filter(([, value]) => value)),
  };
}
