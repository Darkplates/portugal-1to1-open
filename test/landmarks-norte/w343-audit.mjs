import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/norte/index.js';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { adapter as THREE, partsFor } from '../landmarks/elevations.mjs';

// Reconstruct indexed headless primitives for the shared plan rasterizer.
export function audit(record, quality = 'high', tier) {
  const root = createLandmark(record.id, { THREE, settings: { quality } }, tier);
  const model = root.levels?.[0]?.object ?? root;
  const parts = partsFor(model);
  const materials = new Set(), shapes = new Set();
  let triangles = 0, draws = 0, openings = 0, trim = 0, towers = 0, roof = 0;
  model.traverseVisible(mesh => {
    if (!mesh.isMesh) return;
    draws++;
    const geo = mesh.geometry;
    triangles += (mesh.count ?? 1) * (geo.index?.count ?? geo.attributes.position.count) / 3;
    materials.add(mesh.material.name);
    if (geo.elevationTriangles) {
      geo.setAttribute('position', new THREE.Float32BufferAttribute(geo.elevationTriangles.flat(2), 3));
      geo.index = null;
    }
  });
  const plan = modelFootprint(model);
  const {minX:a,minY:b,maxX:c,maxY:d} = plan.box;
  const area = plan.overlap([[[a,b],[c,b],[c,d],[a,d]]], -Infinity, Infinity).plan;
  for (const {points, material, triangles: faces} of parts) {
    const [x,y,z] = [0,1,2].map(i => {
      let lo = Infinity, hi = -Infinity;
      for (const p of points) { lo = Math.min(lo,p[i]); hi = Math.max(hi,p[i]); }
      return hi-lo;
    });
    const w = Math.max(x,z);
    shapes.add([material,...[x,y,z].map(v=>Math.round(v*10))].join('/'));
    if (/dark|glass|iron/i.test(material) && y>.55 && w>.35 && w<10) openings++;
    if (y<.65 && w>1 && w>4*y) trim++;
    if (y>record.heightM*.32 && y>w*1.25 && w>1.3) towers++;
    // A pitched upper surface needs both vertical relief and horizontal area.
    if (faces?.some(([p,q,r]) =>
      Math.min(p[1],q[1],r[1]) > plan.maxH-record.heightM*.35 &&
      Math.max(Math.abs(p[1]-q[1]),Math.abs(p[1]-r[1])) > .15 &&
      Math.abs((q[0]-p[0])*(r[2]-p[2])-(q[2]-p[2])*(r[0]-p[0])) > .3)) roof++;
  }
  const unique = shapes.size / parts.length;
  const density = triangles / Math.max(1, area);
  const score = 10*Math.log2(1+density) + 2*materials.size + 5*unique +
    2*[openings,trim,towers,roof].filter(Boolean).length;
  disposeLandmark(root);
  return {id:record.id, score:+score.toFixed(2), area:Math.round(area), triangles, draws,
    mats:materials.size, openings, trim, towers, roof, repeat:Math.round(100*(1-unique)), density:+density.toFixed(3)};
}
if (import.meta.main) {
  const rows = LANDMARKS.map(r=>audit(r)).sort((a,b)=>a.score-b.score);
  console.log(Object.keys(rows[0]).join(' '));
  for (const row of rows) console.log(Object.values(row).join(' '));
}
