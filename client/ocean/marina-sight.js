import { inPolygon, sampleTerrain } from '../engine/collision.js';

const CELL = 32;
const STRIDE = 2 ** 22;
const EDGE = 1e-8;

function clipAxis(start, step, min, max, interval) {
  if (!step) return start >= min && start <= max;
  const a = (min - start) / step, b = (max - start) / step;
  interval[0] = Math.max(interval[0], Math.min(a, b));
  interval[1] = Math.min(interval[1], Math.max(a, b));
  return interval[0] <= interval[1];
}

function crossesRing(ring, x, y, dx, dy, lo, hi) {
  for (let j = ring.length - 2, i = 0; i < ring.length; j = i, i += 2) {
    const ax = ring[j] - x, ay = ring[j + 1] - y, bx = ring[i] - ring[j], by = ring[i + 1] - ring[j + 1];
    const det = dx * by - dy * bx;
    if (Math.abs(det) <= EDGE) continue;
    const t = (ax * by - ay * bx) / det;
    if (t < lo || t > hi) continue;
    const u = (ax * dy - ay * dx) / det;
    if (u >= -EDGE && u <= 1 + EDGE) return true;
  }
  return false;
}

export function createMarinaSight(atlas, THREE, world) {
  const zones = new Map(), tiles = new Map();
  const raycaster = THREE?.Raycaster && new THREE.Raycaster();
  const rayOrigin = raycaster && new THREE.Vector3(), rayDirection = raycaster && new THREE.Vector3();
  const hits = [], interval = new Float64Array(2);
  let serial = 0;

  function remove(key) {
    const tile = tiles.get(key);
    if (!tile) return false;
    tiles.delete(key);
    const { grid, members } = tile;
    if (tile.hasTerrain) grid.terrainCount--;
    for (const [index, bucket, record] of members) {
      if (index === null) {
        grid.wide.splice(grid.wide.indexOf(record), 1);
        continue;
      }
      bucket.splice(bucket.indexOf(record), 1);
      if (!bucket.length) grid.cells.delete(index);
    }
    if (!grid.cells.size && !grid.wide.length) zones.delete(tile.zone);
    return true;
  }

  function add(key, payload, group) {
    const { level, zone, originX, originY, size, terrain, colliders } = payload;
    if (level !== 0 || !group) return false;
    const grid = zones.get(zone) ?? { cells: new Map(), wide: [], terrainCount: 0 };
    const members = [];
    const hasTerrain = Boolean(terrain?.n >= 2 && terrain.heights?.length === terrain.n * terrain.n);
    const addToCell = (index, record) => {
      let bucket = grid.cells.get(index);
      if (!bucket) grid.cells.set(index, bucket = []);
      bucket.push(record);
      members.push([index, bucket, record]);
    };
    const addEntry = record => {
      const x0 = Math.floor(record.minE / CELL), x1 = Math.floor(record.maxE / CELL);
      const z0 = Math.floor(record.minS / CELL), z1 = Math.floor(record.maxS / CELL);
      if ((x1 - x0 + 1) * (z1 - z0 + 1) > 128) {
        grid.wide.push(record);
        members.push([null, grid.wide, record]);
        return;
      }
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
        addToCell(x + z * STRIDE, record);
      }
    };
    if (hasTerrain) {
      const { n, heights } = terrain, scale = (n - 1) / size, baseS = -originY - size;
      const last = Math.ceil(size / CELL);
      for (let z = 0; z < last; z++) for (let x = 0; x < last; x++) {
        const x0 = x * CELL, x1 = Math.min(size, x0 + CELL);
        const y0 = size - Math.min(size, (z + 1) * CELL), y1 = size - z * CELL;
        let top = -Infinity;
        const firstX = Math.floor(x0 * scale), endX = Math.ceil(x1 * scale);
        const firstY = Math.floor(y0 * scale), endY = Math.ceil(y1 * scale);
        for (let j = firstY; j <= endY; j++) for (let i = firstX; i <= endX; i++) {
          top = Math.max(top, heights[j * n + i]);
        }
        addToCell(Math.floor((originX + x0) / CELL) + Math.floor((baseS + z * CELL) / CELL) * STRIDE,
          { terrain, size, originX, originY, minH: -Infinity, maxH: top - 0.05,
          minE: originX + x0, maxE: originX + x1 - EDGE,
          minS: baseS + z * CELL, maxS: baseS + Math.min(size, (z + 1) * CELL) - EDGE });
      }
      grid.terrainCount++;
    }
    for (const body of colliders ?? []) {
      const { bounds, baseZ, topZ } = body;
      if (!bounds || !Number.isFinite(baseZ + topZ + bounds.minX + bounds.maxX + bounds.minY + bounds.maxY) ||
          topZ <= baseZ) continue;
      addEntry({ body, originX, originY, minH: baseZ, maxH: topZ,
        minE: originX + bounds.minX, maxE: originX + bounds.maxX,
        minS: -originY - bounds.maxY, maxS: -originY - bounds.minY });
    }
    if (raycaster && THREE.Box3) {
      const box = new THREE.Box3();
      group.updateWorldMatrix?.(true, true);
      const shiftE = originX - group.position.x, shiftS = -originY - group.position.z;
      group.traverse(object => {
        if (!object.isMesh) return;
        const key = object.userData.meshKey ?? '';
        const terrainFallback = !hasTerrain && !world?.sampleGround &&
          (key === 'gnd.terrain' || key === 'fallback.terrain');
        const buildingFallback = !colliders?.length && (key === 'fallback.buildings' || key.startsWith('bld.'));
        if (!(terrainFallback || buildingFallback || key === 'landmark' ||
            key === 'gnd.platform' || key.startsWith('heritage.wall'))) return;
        if (object.isInstancedMesh) {
          if (!object.boundingBox) object.computeBoundingBox();
          box.copy(object.boundingBox);
        } else {
          if (!object.geometry.boundingBox) object.geometry.computeBoundingBox();
          box.copy(object.geometry.boundingBox);
        }
        box.applyMatrix4(object.matrixWorld);
        if (box.isEmpty() || !Number.isFinite(box.min.x + box.min.y + box.min.z + box.max.x + box.max.y + box.max.z)) return;
        addEntry({ object, minH: box.min.y, maxH: box.max.y,
          minE: box.min.x + shiftE, maxE: box.max.x + shiftE,
          minS: box.min.z + shiftS, maxS: box.max.z + shiftS });
      });
    }
    if (!members.length && !hasTerrain) return false;
    zones.set(zone, grid);
    tiles.set(key, { zone, grid, members, hasTerrain });
    return true;
  }

  function clear(zone, e, h, s, endE, endH, endS, originE, originN, layers) {
    const grid = zones.get(zone);
    const dx = endE - e, dy = endH - h, dz = endS - s;
    const samples = Math.ceil(Math.hypot(dx, dz) / 2);
    if (!grid?.terrainCount && world?.sampleGround) {
      for (let i = 1; i < samples; i++) {
        const t = i / samples, east = e + dx * t, south = s + dz * t;
        const ground = world.sampleGround(east, -south);
        if (ground !== null && ground > h + dy * t + 0.05 && !atlas.sample(east, -south, false).wet) return false;
      }
    }
    if (!grid) return true;
    const length = Math.hypot(dx, dy, dz), near = 0.1 / length, far = 1 - 0.08 / length;
    if (near >= far) return true;
    const stamp = ++serial;
    let rayReady = false;
    let x = Math.floor((e + near * dx) / CELL), z = Math.floor((s + near * dz) / CELL);
    const stepX = Math.sign(dx), stepZ = Math.sign(dz);
    const periodX = CELL / Math.abs(dx), periodZ = CELL / Math.abs(dz);
    let nextX = stepX ? ((x + (stepX > 0 ? 1 : 0)) * CELL - e) / dx : Infinity;
    let nextZ = stepZ ? ((z + (stepZ > 0 ? 1 : 0)) * CELL - s) / dz : Infinity;
    let bucket = grid.wide;
    while (true) {
      for (const record of bucket ?? []) {
        if (record.stamp === stamp) continue;
        record.stamp = stamp;
        interval[0] = near; interval[1] = far;
        if (!clipAxis(h, dy, record.minH, record.maxH, interval) ||
            !clipAxis(e, dx, record.minE, record.maxE, interval) ||
            !clipAxis(s, dz, record.minS, record.maxS, interval)) continue;
        const [lo, hi] = interval;
        if (record.terrain) {
          const { terrain, size, originX, originY } = record;
          const first = Math.max(1, Math.ceil(lo * samples)), last = Math.min(samples - 1, Math.floor(hi * samples));
          for (let i = first; i <= last; i++) {
            const t = i / samples, east = e + dx * t, south = s + dz * t;
            if (sampleTerrain(terrain, size, east - originX, -south - originY) > h + dy * t + 0.05 &&
                !atlas.sample(east, -south, false).wet) return false;
          }
        } else if (record.body) {
          const { ring, holes } = record.body, localX = e - record.originX, localY = -s - record.originY;
          if (inPolygon(ring, holes, localX + dx * lo, localY - dz * lo) ||
              crossesRing(ring, localX, localY, dx, -dz, lo, hi)) return false;
          for (const hole of holes) {
            if (crossesRing(hole, localX, localY, dx, -dz, lo, hi)) return false;
          }
        } else {
          const { object } = record;
          if (!object.visible || !object.material?.visible || object.material.transparent) continue;
          if (!rayReady) {
            raycaster.set(rayOrigin.set(e - originE, h, s + originN),
              rayDirection.set(dx / length, dy / length, dz / length));
            raycaster.near = 0.1; raycaster.far = length - 0.08;
            raycaster.layers.mask = layers;
            rayReady = true;
          }
          hits.length = 0;
          raycaster.intersectObject(object, false, hits);
          if (hits.length) return false;
        }
      }
      if (bucket === grid.wide) {
        bucket = grid.cells.get(x + z * STRIDE);
        continue;
      }
      if (Math.min(nextX, nextZ) >= far) break;
      if (nextX < nextZ) { x += stepX; nextX += periodX; }
      else { z += stepZ; nextZ += periodZ; }
      bucket = grid.cells.get(x + z * STRIDE);
    }
    return true;
  }

  return { add, remove, clear, reset() { tiles.clear(); zones.clear(); } };
}
