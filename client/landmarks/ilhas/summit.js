import { hash32, mulberry32 } from '../../../shared/hash.js';
import { createFurnasSteam } from './furnas-steam.js';
import { summitLift } from './summit-terrain.js';

const ROCKS = [12, 21, 33, 45];
const TAU = Math.PI * 2;

function previewSampler({ patch }, { peakM, groundM }) {
  const { n, step, half, heights } = patch;
  return (x, z) => {
    const u = (x + half) / step, v = (z + half) / step;
    const i = Math.min(n - 2, Math.floor(u)), j = Math.min(n - 2, Math.floor(v));
    const s = u - i, t = v - j, k = j * n + i;
    const corners = heights.slice(k, k + 2).concat(heights.slice(k + n, k + n + 2));
    const known = corners.filter(h => h !== null);
    if (!known.length) return undefined;
    const fallback = known.reduce((sum, h) => sum + h, 0) / known.length;
    const [a, b, c, d] = corners.map(h => h ?? fallback);
    const dem = (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
    const crest = Math.max(0, 1 - Math.hypot(x, z) / 46) ** 2 * (peakM - groundM);
    return Math.min(peakM, groundM + dem + crest);
  };
}

function previewTerrain(g, { half, step }, height, detail) {
  const spacing = detail > 1 ? step / 2 : step;
  const span = 2 * half / spacing + 1;
  const positions = [], faces = [];
  for (let j = 0; j < span; j++) for (let i = 0; i < span; i++) {
    const x = i * spacing - half, z = j * spacing - half;
    positions.push(x, Math.hypot(x, z) <= half ? height(x, z) : NaN, z);
  }
  function face(a, b, c) {
    if ([a, b, c].every(i => Number.isFinite(positions[3 * i + 1]))) faces.push(a, b, c);
  }
  for (let j = 0; j < span - 1; j++) for (let i = 0; i < span - 1; i++) {
    const a = j * span + i, b = a + 1, c = a + span, d = c + 1;
    face(a, c, b);
    face(b, c, d);
  }
  const { THREE } = g;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions.map(v => Number.isFinite(v) ? v : 0), 3));
  geometry.setIndex(new THREE.Uint32BufferAttribute(faces, 1));
  geometry.computeVertexNormals();
  g.mesh('volcanicRock', geometry).userData.terrainSurface = true;
}

function rockGeometry(THREE) {
  const bottom = [[-.59, -.53], [.27, -.64], [.63, -.14], [.41, .56], [-.34, .60], [-.65, .19]];
  const top = [[-.41, .44, -.29], [.25, .79, -.38], [.48, .30, -.04],
    [.10, .51, .45], [-.25, .88, .37], [-.47, .24, .12]];
  const positions = [];
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    const [x, z] = bottom[i], [u, v] = bottom[j];
    const a = [x, -0.23, z], b = [u, -0.23, v];
    positions.push(...a, ...top[i], ...b, ...b, ...top[i], ...top[j]);
    positions.push(...top[i], -0.08, 1, -0.05, ...top[j]);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.name = 'Piquinho clinker';
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function buildSummit(g, layout, entry, detail, ctx) {
  const streamed = Number.isFinite(ctx.groundZ);
  const datum = streamed ? ctx.groundZ : entry.groundM;
  const preview = previewSampler(layout, entry);
  const surface = (x, z, h) => h + summitLift(x, z, h, entry.peakM) - datum;
  const near = (x, z) => surface(x, z, streamed ? datum : preview(x, z));
  if (!streamed) previewTerrain(g, layout.patch, near, detail);

  const random = mulberry32(hash32(entry.sourceRefs[0][1]));
  const rocks = [];
  g.primitives.set('summit-rock', rockGeometry(g.THREE));
  for (let i = 0; i < ROCKS[detail]; i++) {
    const angle = TAU * (i * 0.618034 + random() * 0.11);
    const radius = 2.4 + 39 * (i / (ROCKS[detail] - 1)) ** 1.65;
    const x = -6 + 0.67 * radius * Math.cos(angle), z = -11 + radius * Math.sin(angle);
    // Keep the rock field inside the owner L0 so its seat is available even
    // while the adjacent tile and the eastern flank are still streaming.
    const width = 0.35 + 1.8 * random() ** 2;
    const rise = width * (0.50 + random() * 0.80);
    const depth = width * (0.63 + random() * 0.58);
    const heightAt = h => Math.max(0.06, Math.min(rise, (entry.peakM + 0.55 - datum - h) / 0.88));
    const initial = near(x, z), height = heightAt(initial);
    g.instance('volcanicRock', 'summit-rock', [x, initial - 0.12 * height, z], [width, height, depth], angle);
    rocks.push({ x, z, heightAt });
  }

  const marker = layout.parts[1];
  const y = near(marker.x, marker.z);
  g.box('volcanicRock', marker.x, y - 0.13, marker.z, 0.95, 0.22, 0.95);
  g.cylinder('white', marker.x, y + 0.09, marker.z, 0.22, 0.88, 12, 0.71);
  const vents = [[6, -12, 1.6, .28, .22], [15, -16, 2.1, .32, .67]]
    .map(([x, z, height, radius, phase]) => ({ x, z, height, radius, phase, y: near(x, z) + 0.05 }));
  const steam = createFurnasSteam(ctx, vents, true);
  steam.name = 'Piquinho fumarole traces';
  g.group.add(steam);

  g.group.userData.seatSummit = sample => {
    const place = (x, z) => sample(x, z) - datum;
    const markerHeight = place(marker.x, marker.z);
    for (const mesh of g.group.children) {
      if (!mesh.isInstancedMesh) continue;
      const { instanceMatrix: matrix } = mesh;
      if (mesh.geometry.name === 'Piquinho clinker') {
        rocks.forEach(({ x, z, heightAt }, i) => {
          const h = place(x, z), rise = heightAt(h);
          matrix.array[16 * i + 5] = rise;
          matrix.array[16 * i + 13] = h - 0.12 * rise;
        });
      } else {
        matrix.array[13] = markerHeight + (mesh.material.name.endsWith('.white') ? 0.53 : -0.02);
      }
      matrix.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
    }
    steam.userData.seatVents(vents.map(({ x, z }) => place(x, z) - near(x, z)));
  };
}
