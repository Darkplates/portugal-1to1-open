const BIN = 8;
const TILE = 512;
const EPSILON = 1e-6;
const SURFACES = new Set([
  'gnd.asphalt', 'gnd.sett', 'gnd.calcada', 'gnd.dirt', 'gnd.rail', 'gnd.kerb', 'gnd.grass', 'gnd.sand',
  'fallback.roads',
]);
const binKey = (x, z) => `${Math.floor(x / BIN)}/${Math.floor(z / BIN)}`;

// Project upward-facing triangles into a small uniform grid for downward rays.
// The original worker buffers are shared with the engine geometry.
export function indexWalkSurfaces(meshes) {
  const bins = new Map();
  for (const mesh of meshes ?? []) {
    if (!SURFACES.has(mesh.key) || !mesh.indices || !mesh.positions) continue;
    const { indices, positions: p } = mesh;
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
      const ax = p[a], az = p[a + 2];
      const bx = p[b] - ax, bz = p[b + 2] - az;
      const cx = p[c] - ax, cz = p[c + 2] - az;
      const ny = bz * cx - bx * cz;
      if (!(ny > EPSILON)) continue;
      const by = p[b + 1] - p[a + 1], cy = p[c + 1] - p[a + 1];
      const nx = by * cz - bz * cy, nz = bx * cy - by * cx;
      const length = Math.hypot(nx, ny, nz);
      if (!(ny / length >= 0.39)) continue;
      const triangle = { ax, az, ay: p[a + 1], bx, bz, by, cx, cz, cy,
        inv: 1 / ny, nx: nx / length, ny: ny / length, nz: nz / length };
      const x0 = Math.floor((ax + Math.min(0, bx, cx) - EPSILON) / BIN);
      const x1 = Math.floor((ax + Math.max(0, bx, cx) + EPSILON) / BIN);
      const z0 = Math.floor((az + Math.min(0, bz, cz) - EPSILON) / BIN);
      const z1 = Math.floor((az + Math.max(0, bz, cz) + EPSILON) / BIN);
      for (let x = x0; x <= x1; x++) {
        for (let z = z0; z <= z1; z++) {
          const key = `${x}/${z}`;
          if (!bins.has(key)) bins.set(key, []);
          bins.get(key).push(triangle);
        }
      }
    }
  }
  return bins;
}

export function raycastDown(index, x, z, top, bottom) {
  if (![x, z, top, bottom].every(Number.isFinite) || bottom > top) return null;
  const candidates = index.get(binKey(x, z));
  if (!candidates) return null;
  let best = null, height = bottom;
  for (const tri of candidates) {
    const dx = x - tri.ax, dz = z - tri.az;
    const u = (dz * tri.cx - dx * tri.cz) * tri.inv;
    const v = (dx * tri.bz - dz * tri.bx) * tri.inv;
    if (u < -EPSILON || v < -EPSILON || u + v > 1 + EPSILON) continue;
    const y = tri.ay + u * tri.by + v * tri.cy;
    if (y < height || y > top) continue;
    height = y;
    best = { y, nx: tri.nx, ny: tri.ny, nz: tri.nz };
  }
  return best;
}

function terrainAt(world, e, n) {
  if (typeof world?.ground === 'function') {
    const ground = world.ground(e, n);
    return ground && !ground.water ? ground.h : null;
  }
  return world?.sampleGround?.(e, n) ?? null;
}

export function createGroundProbe(ctx) {
  const tiles = new Map();
  return {
    add(key, payload) {
      if (payload?.level === 0 && !payload.sea) tiles.set(key, { payload, index: null });
    },
    remove(key) { tiles.delete(key); },
    clear() { tiles.clear(); },
    sample(x, z, feet) {
      if (![x, z, feet].every(Number.isFinite)) return null;
      const [e, n] = ctx.origin.absolute(x, feet, z);
      const zone = ctx.player.zone;
      const top = feet + 0.48, bottom = feet - 0.58;
      const h = terrainAt(ctx.world, e, n);
      let best = null;
      if (Number.isFinite(h) && h >= bottom && h <= top) {
        const d = 0.15;
        const nx = ((terrainAt(ctx.world, e - d, n) ?? h) - (terrainAt(ctx.world, e + d, n) ?? h)) / (2 * d);
        const nz = ((terrainAt(ctx.world, e, n + d) ?? h) - (terrainAt(ctx.world, e, n - d) ?? h)) / (2 * d);
        const length = Math.hypot(nx, 1, nz);
        best = { y: h, nx: nx / length, ny: 1 / length, nz: nz / length };
      }
      // Include ribbons crossing tile borders, without indexing terrain or distant tiles.
      for (let tx = Math.floor((e - 2) / TILE); tx <= Math.floor((e + 2) / TILE); tx++) {
        for (let ty = Math.floor((n - 2) / TILE); ty <= Math.floor((n + 2) / TILE); ty++) {
          const tile = tiles.get(`${zone}/0/${tx}/${ty}`);
          if (!tile) continue;
          tile.index ??= indexWalkSurfaces(tile.payload.meshes);
          const { originX = tx * TILE, originY = ty * TILE } = tile.payload;
          const hit = raycastDown(tile.index, e - originX, originY - n, top, best?.y ?? bottom);
          if (hit) best = hit;
        }
      }
      return best;
    },
  };
}
