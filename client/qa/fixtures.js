import { BF, MAT, ROAD, ROOF, SURF } from '../../shared/enums.js';
import { buildBuildings } from '../buildings/build.js';
import { makeDemoTile, rectangle } from '../decor/demo.js';
import { buildAreas, buildRoads, buildTerrain, buildWater } from '../ground/build.js';
import { makePreviewTile } from '../ground/preview-tile.js';
import { STRIDE, MODEL } from '../landscape/build.js';
import { fallbackBlocks, fallbackBuildings, fallbackRoads, fallbackTerrain, seaMesh } from '../workers/fallback.js';

export function fixtureMeshes(quality) {
  const ground = makePreviewTile();
  ground.roads.push({ id: 501, cls: ROAD.RESIDENTIAL, pts: new Float32Array([440, 220, 485, 220]),
    z: new Float32Array([12, 12]), width: 5, lanes: 1, surface: SURF.DIRT, flags: 0, layer: 0, name: '' });
  const { tile, x, y } = makeDemoTile('baixa');
  tile.buildings.push({ ...tile.buildings[0], id: 500, ring: rectangle(x + 24, y + 9, 15, 20),
    material: MAT.GLASS, flags: BF.HAS_SHOPS, roofShape: ROOF.FLAT, roofHeight: 0 });
  const opts = { level: 0, quality, detail: 2 };
  return [
    ...buildTerrain(ground, opts).meshes, ...buildRoads(ground, opts), ...buildAreas(ground, opts),
    ...buildWater(ground, opts), ...buildBuildings(tile, opts),
    ...buildBuildings(tile, { ...opts, detail: 0 }).filter(mesh => mesh.key.endsWith('.far')),
    seaMesh(0), fallbackTerrain(ground), fallbackRoads(ground), fallbackBuildings(tile),
    ...fallbackBlocks({ ...ground, blocks: [{ x: 104, y: 242, w: 10, d: 10, h: 12, style: 0 }] }),
  ].flat();
}

export function indexMeshFixtures(meshes) {
  const result = new Map();
  for (const mesh of meshes) {
    if (!mesh?.indices?.length) continue;
    const layout = Object.entries(mesh.attrs ?? {}).map(([key, attr]) =>
      `${key}:${attr.array.constructor.name}:${attr.itemSize}:${Boolean(attr.normalized)}`).sort().join('/');
    const signature = `${layout}/${Boolean(mesh.uvs)}/${Boolean(mesh.colors)}`;
    if (!result.has(mesh.key)) result.set(mesh.key, new Map());
    result.get(mesh.key).set(signature, mesh);
  }
  return result;
}

export function landscapeModelFixture(zone, originX, originY, h) {
  const groups = Object.values(MODEL).map((model, i) => {
    const values = new Float32Array(STRIDE);
    values.set([8 + i, h, -8, 0, 1, 1, 1, 0.6, 0.1, 0]);
    return { model, values };
  });
  return { zone, originX, originY, size: 512, groups, mask: new Uint8Array(0) };
}
