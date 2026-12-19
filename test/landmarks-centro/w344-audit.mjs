import { LANDMARKS, createLandmark, disposeLandmark, getLandmarkParts } from '../../client/landmarks/centro/index.js';
import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { readFileSync } from 'node:fs';

// Gross surveyed part area, net of holes. Linear and point-only sites use
// their survey envelope. Overlapping components are counted separately.
function area(part) {
  const rings = part.rings ?? part.points;
  if (!Array.isArray(rings?.[0]?.[0])) return 0;
  return rings.reduce((sum, ring, i) => sum + (i ? -1 : 1) * Math.abs(ring.reduce((a, [x,z], j) => {
    const [u,v] = ring[(j+1) % ring.length];
    return a + x*v - z*u;
  }, 0)) / 2, 0);
}

export function audit(record, features) {
  const root = createLandmark(record.id, { THREE });
  let triangles = 0, boxes = 0;
  const materials = new Set();
  root.traverse(m => {
    if (!m.isMesh) return;
    const n = (m.geometry.index?.count ?? m.geometry.attributes.position.count)/3 * (m.count ?? 1);
    triangles += n;
    if (m.isInstancedMesh && m.geometry.attributes.position.count === 8) boxes += n;
    materials.add(m.material);
  });
  disposeLandmark(root);
  const parts = getLandmarkParts(record.id).filter(p => p.role !== 'reference');
  const plan = parts.reduce((s,p) => s + Math.max(0, area(p)), 0);
  const envelope = record.widthM * record.depthM;
  const size = plan || (envelope > 0 ? envelope : Math.PI * record.radius ** 2);
  const density = triangles / size, generic = boxes / triangles;
  const score = 4*Math.log2(triangles/100) + 3*Math.log2(1+density) +
    materials.size + features.replaceAll('-', '').length - 4*generic;
  return { id: record.id, triangles, area: +size.toFixed(2), density: +density.toFixed(3),
    materials: materials.size, features, boxShare: +generic.toFixed(3), score: +score.toFixed(2) };
}

if (import.meta.main) {
  const baseline = JSON.parse(readFileSync(new URL('w344-baseline.json', import.meta.url)));
  const flags = new Map(baseline.map(r => [r.id, r.features]));
  const rows = LANDMARKS.map(r => audit(r, flags.get(r.id)));
  console.table(rows.sort((a,b) => a.score-b.score));
}
