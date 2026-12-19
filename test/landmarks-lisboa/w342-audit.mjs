import { HEADLESS_THREE as THREE } from '../landmarks/headless-three.js';
import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/lisboa/index.js';

// Visual inventory keyed by the frozen registry order checked in index.js.
// Count distinct architectural features, not individual repeated instances.
const closed = new Set([22,23,24,25,60,62,63,71,73,78,80,92]);
const roof = new Set([0,1,2,4,5,6,7,8,9,10,11,12,13,14,16,17,18,19,20,21,26,29,30,31,32,33,34,35,36,37,38,39,40,42,43,44,45,46,47,48,49,50,51,52,54,55,57,59,61,62,64,65,66,67,71,74,75,76,77,79,81,82,85,86,87,89,90,91,93,94,95,97,98,99,101,103,105,106,108,109,111,112,114,116,117,118,119,120,121]);
const plain = new Set([15,17,18,19,20,26,30,31,53,56,57,58,60,68,72,73,76,83,92,95,100,110,115]);
const towers = new Set([0,1,2,4,16,21,29,32,33,34,37,38,39,40,41,42,43,44,45,48,50,60,61,74,75,76,77,80,82,89,90,93,99,108,116,118,119]);

export function measure(root) {
  let triangles = 0, boxes = 0, draws = 0;
  const materials = new Set();
  root.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry;
    const n = (g.index?.count ?? g.attributes.position.array.length / 3) / 3 * (o.isInstancedMesh ? o.count : 1);
    triangles += n;
    if (g instanceof THREE.BoxGeometry) boxes += n;
    materials.add(o.material);
    draws++;
  });
  return { triangles, draws, materials: materials.size, boxShare: boxes / triangles };
}

if (import.meta.main) {
  const rows = LANDMARKS.map(({ id, footprint }, i) => {
    const root = createLandmark(id, { THREE });
    const m = measure(root.levels?.[0].object ?? root);
    const density = m.triangles / (footprint.width * footprint.depth);
    const features = [+!closed.has(i), +roof.has(i), +!plain.has(i), +towers.has(i)];
    const score = 10 * Math.log10(1 + 10 * density) + m.materials +
      features.reduce((a,b) => a+b) - 2 * m.boxShare;
    disposeLandmark(root);
    return { id, score: +score.toFixed(2), density: +density.toFixed(3),
      ...m, boxShare: +m.boxShare.toFixed(2), features: features.join('') };
  });
  console.table(rows.sort((a,b) => a.score - b.score));
}
