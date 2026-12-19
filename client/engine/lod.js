import { TILE_SIZE } from '../../shared/enums.js';

export const LOD_DISTANCE = Object.freeze([1_200, 5_000, 20_000, 80_000]);
export const QUALITY_LOD_DISTANCE = Object.freeze({
  low: Object.freeze([165, 1_300, 8_500, 50_000]),
  medium: Object.freeze([340, 2_400, 12_000, 65_000]),
  high: Object.freeze([560, 3_600, 15_000, 80_000]),
  ultra: LOD_DISTANCE,
});
export const tileKey = (zone, level, x, y) => `${zone}/${level}/${x}/${y}`;

function distanceToTile(e, n, level, x, y) {
  const size = TILE_SIZE[level];
  return Math.hypot(
    Math.max(x * size - e, 0, e - (x + 1) * size),
    Math.max(y * size - n, 0, n - (y + 1) * size),
  );
}

function selectNode(zone, level, x, y, e, n, distances) {
  const distance = distanceToTile(e, n, level, x, y);
  const node = { zone, level, x, y, key: tileKey(zone, level, x, y), distance, children: [] };
  // The format uses four subdivisions along each axis. A split always covers
  // the entire parent, including siblings outside the next detail radius.
  if (level && distance <= distances[level - 1]) {
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        node.children.push(selectNode(zone, level - 1, x * 4 + dx, y * 4 + dy, e, n, distances));
      }
    }
  }
  return node;
}

export function selectTiles(zone, e, n, quality = 'ultra') {
  if (!Number.isFinite(e) || !Number.isFinite(n)) return [];
  const level = TILE_SIZE.length - 1;
  const size = TILE_SIZE[level];
  const distances = QUALITY_LOD_DISTANCE[quality] ?? LOD_DISTANCE;
  const radius = distances[level];
  const roots = [];
  for (let y = Math.floor((n - radius) / size); y <= Math.floor((n + radius) / size); y++) {
    for (let x = Math.floor((e - radius) / size); x <= Math.floor((e + radius) / size); x++) {
      if (distanceToTile(e, n, level, x, y) <= radius) {
        roots.push(selectNode(zone, level, x, y, e, n, distances));
      }
    }
  }
  return roots;
}

export function spawnTiles(zone, e, n) {
  const parentX = Math.floor(e / TILE_SIZE[1]), parentY = Math.floor(n / TILE_SIZE[1]);
  return selectNode(zone, 1, parentX, parentY, e, n, LOD_DISTANCE).children;
}

export function spawnRefinement(roots) {
  const nearby = tileLeaves(roots).filter(node => node.level === 0)
    .sort((a, b) => a.distance - b.distance).slice(0, 9);
  const families = new Set(nearby.map(({ zone, x, y }) => tileKey(zone, 1, Math.floor(x / 4), Math.floor(y / 4))));
  const scaffold = new Set(families);
  const bases = new Map(), parents = new Map();
  function collect(node) {
    if (families.has(node.key)) {
      parents.set(node.key, node);
      for (const child of node.children) bases.set(child.key, child);
      return true;
    }
    if (node.level < 2) return false;
    // Visit every branch: the two nearest families can straddle a coarse edge.
    let needed = false;
    for (const child of node.children) if (collect(child)) needed = true;
    if (needed) {
      scaffold.add(node.key);
      for (const child of node.children) scaffold.add(child.key);
    }
    return needed;
  }
  for (const node of roots) collect(node);
  return { nearby, parents, scaffold, bases };
}

export function tileLeaves(nodes) {
  const leaves = [];
  function collect(branch) {
    for (const node of branch) {
      if (node.children.length) collect(node.children);
      else leaves.push(node);
    }
  }
  collect(nodes);
  return leaves;
}

// Keep previously rendered descendants as a fallback on coarsening. A
// terminally missing cell can leave a gap in an otherwise visible branch.
export function visibleBranches(visible) {
  const branches = new Map();
  for (const tile of visible.values()) {
    let { level, x, y } = tile;
    while (level < TILE_SIZE.length - 1) {
      level++;
      x = Math.floor(x / 4);
      y = Math.floor(y / 4);
      const key = tileKey(tile.zone, level, x, y);
      if (!branches.has(key)) branches.set(key, []);
      branches.get(key).push(tile);
    }
  }
  return branches;
}

export function planTiles(roots, hasTile, previous = new Map(), missing = new Set()) {
  const visible = new Map();
  const requests = new Map();
  const protectedKeys = new Set();
  const oldBranches = visibleBranches(previous);
  const ready = node => hasTile(node.key);
  const covered = node => ready(node) || oldBranches.has(node.key) || missing.has(node.key);

  function show(node) {
    if (node.children.length && node.children.every(covered)) {
      for (const child of node.children) show(child);
      return;
    }

    if (ready(node)) {
      visible.set(node.key, node);
    } else {
      const old = oldBranches.get(node.key);
      if (old) for (const tile of old) visible.set(tile.key, tile);
      if (!missing.has(node.key)) requests.set(node.key, { ...node, essential: true });
    }

    // Children of a node that wants to split are required for refinement, not prefetch:
    // marking them non-essential lets a full cache defer them forever and pins the coarse
    // parent on screen. The parent leaves the protected set once all 16 are shown.
    for (const child of node.children) {
      if (ready(child)) protectedKeys.add(child.key);
      else if (!covered(child)) requests.set(child.key, { ...child, essential: true });
    }
  }

  for (const root of roots) {
    if (covered(root)) show(root);
    else requests.set(root.key, { ...root, essential: true });
  }
  for (const key of visible.keys()) protectedKeys.add(key);
  return { visible, requests, protectedKeys };
}
