function layout(mesh) {
  const attributes = Object.entries(mesh.attrs ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([mesh.key, Boolean(mesh.seaSurface),
    ...['positions', 'normals', 'uvs', 'colors'].map(name => mesh[name]?.constructor.name),
    ...attributes.map(([name, { array, itemSize, normalized }]) => [name, array.constructor.name, itemSize, Boolean(normalized)])]);
}

function concatenate(items, arrayOf) {
  const arrays = items.map(arrayOf);
  const joined = new arrays[0].constructor(arrays.reduce((sum, array) => sum + array.length, 0));
  let offset = 0;
  for (const array of arrays) {
    joined.set(array, offset);
    offset += array.length;
  }
  return joined;
}

export function mergeTileMeshes(meshes) {
  const groups = new Map();
  for (const mesh of meshes) {
    if (!mesh.indices.length) continue;
    const key = layout(mesh);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(mesh);
  }
  return Array.from(groups.values(), group => {
    const first = group[0];
    if (group.length === 1) return first;
    const combined = { ...first };
    for (const name of ['positions', 'normals', 'uvs', 'colors']) {
      if (first[name]) combined[name] = concatenate(group, mesh => mesh[name]);
    }
    if (first.attrs) {
      combined.attrs = Object.fromEntries(Object.entries(first.attrs).map(([name, attribute]) => [
        name, { ...attribute, array: concatenate(group, mesh => mesh.attrs[name].array) },
      ]));
    }
    const IndexArray = combined.positions.length / 3 <= 65_536 && group.every(mesh => mesh.indices instanceof Uint16Array)
      ? Uint16Array : Uint32Array;
    combined.indices = new IndexArray(group.reduce((sum, mesh) => sum + mesh.indices.length, 0));
    let vertex = 0, index = 0;
    for (const mesh of group) {
      for (const value of mesh.indices) combined.indices[index++] = vertex + value;
      vertex += mesh.positions.length / 3;
    }
    return combined;
  });
}

export function instanceBatchKey({ model, matrices, colors }) {
  return JSON.stringify([model, colors?.length === matrices.length / 16 * 3]);
}

export function mergeTileInstances(batches) {
  const groups = new Map();
  for (const batch of batches) {
    if (!batch.matrices.length || batch.matrices.length % 16) continue;
    const colored = batch.colors?.length === batch.matrices.length / 16 * 3;
    const key = instanceBatchKey(batch);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push({ ...batch, colors: colored ? batch.colors : undefined });
  }
  return Array.from(groups.values(), group => {
    const first = group[0];
    if (group.length === 1) return first;
    return { ...first, matrices: concatenate(group, batch => batch.matrices),
      colors: first.colors && concatenate(group, batch => batch.colors) };
  });
}
