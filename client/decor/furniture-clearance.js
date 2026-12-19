// Base radii from the Props tree and lamp templates. Wall lamps have no post.
const RADII = new Map(Object.entries({
  broadleaf: .285, conifer: .24, 'stone-pine': .411, 'maritime-pine': .36, eucalyptus: .388,
  'cork-oak': .592, 'holm-oak': .468, olive: .476, palm: .41, plane: .525,
  jacaranda: .354, orange: .194, 'orange-laden': .194, lemon: .194, fig: .263, cypress: .20,
  chestnut: .536, oak: .582, poplar: .331, laurel: .285,
  'lamp-ornate': .24, 'lamp-modern': .115,
}));
const CLEARANCE = .6;
const CELL = 4;
const cell = (zone, x, y) => `${zone}/${x}/${y}`;

export function furnitureFootprint(model, matrices, i) {
  const scale = matrices[i + 5], x = matrices[i + 12], y = -matrices[i + 14];
  if (model === 'kiosk') return { x, y, yaw: 0, halfWidth: 0, halfDepth: 0, radius: 1.43 * scale };
  const yaw = Math.atan2(-matrices[i + 2], matrices[i]);
  // The bench back lies further behind its centre than the front edge.
  return { x: x + Math.sin(yaw) * .03 * scale, y: y - Math.cos(yaw) * .03 * scale,
    yaw, halfWidth: .905 * scale, halfDepth: .28 * scale, radius: 0 };
}

export function furnitureObstacles(batches = []) {
  const obstacles = [];
  for (const { model, matrices } of batches) {
    const radius = RADII.get(model);
    if (!radius) continue;
    for (let i = 0; i < matrices.length; i += 16) {
      const scale = Math.max(Math.hypot(matrices[i], matrices[i + 2]), Math.hypot(matrices[i + 8], matrices[i + 10]));
      obstacles.push({ x: matrices[i + 12], y: -matrices[i + 14], radius: radius * scale });
    }
  }
  return obstacles;
}

export function furnitureGap({ x, y, yaw, halfWidth, halfDepth, radius = 0 }, obstacle) {
  const dx = obstacle.x - x, dy = obstacle.y - y, c = Math.cos(yaw), s = Math.sin(yaw);
  return Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - halfWidth),
    Math.max(0, Math.abs(dx * s - dy * c) - halfDepth)) - obstacle.radius - radius;
}

export function createFurnitureClearance() {
  const records = new Map(), tiles = new Map(), grid = new Map(), sources = new WeakMap();
  function clear(zone, x, y, yaw, halfWidth, halfDepth, radius = 0) {
    const footprint = { x, y, yaw, halfWidth, halfDepth, radius };
    const reach = Math.hypot(halfWidth, halfDepth) + radius + CLEARANCE + 1;
    for (let j = Math.floor((y - reach) / CELL); j <= Math.floor((y + reach) / CELL); j++) {
      for (let i = Math.floor((x - reach) / CELL); i <= Math.floor((x + reach) / CELL); i++) {
        const bucket = grid.get(cell(zone, i, j));
        if (bucket) for (const obstacle of bucket) {
          if (furnitureGap(footprint, obstacle) < CLEARANCE) return false;
        }
      }
    }
    return true;
  }
  function update(mesh, model, record) {
    let source = sources.get(mesh);
    const matrices = source?.matrices ?? mesh.instanceMatrix.array;
    const keep = [];
    for (let i = 0; i < matrices.length; i += 16) {
      const { x, y, yaw, halfWidth, halfDepth, radius } = furnitureFootprint(model, matrices, i);
      if (clear(record.zone, record.originX + x, record.originY + y, yaw, halfWidth, halfDepth, radius)) keep.push(i / 16);
    }
    if (!source && keep.length * 16 === matrices.length) return;
    if (!source) {
      source = { matrices, colors: mesh.instanceColor?.array };
      sources.set(mesh, source);
      // The engine's attributes initially alias worker payload arrays.
      mesh.instanceMatrix.array = matrices.slice();
      if (source.colors) mesh.instanceColor.array = source.colors.slice();
    }
    write(mesh, source, keep);
  }
  function write(mesh, { matrices, colors }, keep) {
    const source = sources.get(mesh);
    if (source.keep?.length === keep.length && keep.every((index, i) => index === source.keep[i])) return;
    source.keep = keep;
    for (const [at, i] of keep.entries()) {
      mesh.instanceMatrix.array.set(matrices.subarray(i * 16, (i + 1) * 16), at * 16);
      if (colors) mesh.instanceColor.array.set(colors.subarray(i * 3, (i + 1) * 3), at * 3);
    }
    mesh.count = keep.length;
    mesh.instanceMatrix.needsUpdate = true;
    if (colors) mesh.instanceColor.needsUpdate = true;
  }
  function refresh(record) {
    const { zone, x, y } = record;
    for (let j = y - 1; j <= y + 1; j++) for (let i = x - 1; i <= x + 1; i++) {
      const tile = tiles.get(cell(zone, i, j));
      if (tile) for (const [mesh, model] of tile.furniture) update(mesh, model, tile);
    }
  }
  function remove(key) {
    const record = records.get(key);
    if (!record) return;
    records.delete(key);
    tiles.delete(cell(record.zone, record.x, record.y));
    for (const obstacle of record.obstacles) {
      const bucket = grid.get(obstacle.key);
      bucket.delete(obstacle);
      if (!bucket.size) grid.delete(obstacle.key);
    }
    for (const [mesh] of record.furniture) {
      const source = sources.get(mesh);
      if (source) write(mesh, source, Array.from({ length: source.matrices.length / 16 }, (_, i) => i));
    }
    refresh(record);
  }
  function add(key, group, payload) {
    remove(key);
    const { level, zone, x, y, originX, originY } = payload;
    if (level !== 0 || !Number.isFinite(originX + originY)) return;
    const furniture = [];
    for (const mesh of group.children) {
      if (!mesh.instanceMatrix) continue;
      const model = mesh.userData?.meshKey;
      if (model === 'prop.bench' || model === 'prop.kiosk') furniture.push([mesh, model.slice(5)]);
    }
    const obstacles = furnitureObstacles(payload.instances);
    if (!obstacles.length && !furniture.length) return;
    for (const obstacle of obstacles) {
      obstacle.x += originX;
      obstacle.y += originY;
      obstacle.key = cell(zone, Math.floor(obstacle.x / CELL), Math.floor(obstacle.y / CELL));
      if (!grid.has(obstacle.key)) grid.set(obstacle.key, new Set());
      grid.get(obstacle.key).add(obstacle);
    }
    const record = { zone, x, y, originX, originY, furniture, obstacles };
    records.set(key, record);
    tiles.set(cell(zone, x, y), record);
    refresh(record);
  }
  return { add, remove, clear };
}
