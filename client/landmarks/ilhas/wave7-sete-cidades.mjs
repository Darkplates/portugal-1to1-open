import { tileOf } from '../../../shared/geo.js';
import { buildWater } from '../../ground/water.js';
import { resolveParts, tileReader } from '../sul/wave7-survey.mjs';

const zone = 4;
const seed = [37.857, -25.789];
const parts = { blue: 'a-15927834', green: 'a-15927833' };
const readTile = tileReader();

for (const [name, feature] of await resolveParts({ zone, seed, parts })) {
  const points = feature.rings.flat();
  const east = points.map(point => point[0]), north = points.map(point => point[1]);
  const [west, south] = tileOf(0, Math.min(...east), Math.min(...north));
  const [right, top] = tileOf(0, Math.max(...east), Math.max(...north));
  const rows = [];
  let triangles = 0;
  const meshOutliers = [];
  for (let x = west; x <= right; x++) {
    for (let y = south; y <= top; y++) {
      const tile = readTile(zone, x, y);
      for (const area of tile?.areas ?? []) {
        if (area.id !== feature.id) continue;
        const key = `${zone}/0/${x}/${y}`;
        rows.push({ tile: key, z: area.z });
        const meshes = buildWater({ ...tile, areas: [area], landcover: undefined, roads: [] });
        if (!meshes.length) meshOutliers.push({ tile: key, message: 'No surface geometry' });
        for (const { indices, positions } of meshes) {
          triangles += indices.length / 3;
          for (let i = 1; i < positions.length; i += 3) {
            if (Math.abs(positions[i] - area.z) <= 0.00005) continue;
            meshOutliers.push({ tile: key, z: positions[i] });
            break;
          }
        }
      }
    }
  }
  if (!rows.length) throw new Error(`No v4 water fragments for ${name} (OSM ${feature.id})`);
  const elevations = rows.map(row => row.z);
  const outliers = rows.filter(row => Math.abs(row.z - 259.5) > 0.02);
  console.log(JSON.stringify({ name, id: feature.id, fragments: rows.length, min: Math.min(...elevations),
    max: Math.max(...elevations), triangles, outliers, meshOutliers,
    tiles: [...new Set(rows.map(row => row.tile))] }, null, 2));
  if (outliers.length || meshOutliers.length) process.exitCode = 1;
}
