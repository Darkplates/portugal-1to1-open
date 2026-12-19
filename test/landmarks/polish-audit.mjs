import { LANDMARKS } from '../../client/landmarks/registry.js';
import { createLandmark, disposeLandmark } from '../../client/landmarks/models.js';
import { modelFootprint } from '../../client/landmarks/audit/geometry.mjs';
import { adapter, meshStats, partsFor } from './elevations.mjs';

// Manual baseline inventory. O = openings, R = shaped roof,
// M = mouldings, T = towers. Infrastructure is scored on the same scale.
const inventory = new Map(Object.entries({
  ORMT: ['torre-de-belem', 'mosteiro-dos-jeronimos', 'se-de-lisboa', 'torre-dos-clerigos',
    'se-do-porto', 'palacio-da-pena', 'convento-de-cristo-charola', 'convento-de-cristo',
    'mosteiro-da-batalha', 'torre-da-universidade-de-coimbra', 'basilica-do-bom-jesus',
    'basilica-de-fatima', 'farol-do-cabo-de-sao-vicente'],
  OM: ['padrao-dos-descobrimentos', 'arco-da-rua-augusta', 'bom-jesus-do-monte'],
  T: ['ponte-25-de-abril', 'ponte-vasco-da-gama', 'castelo-de-guimaraes'],
  M: ['cristo-rei', 'monumento-a-luis-de-camoes', 'templo-romano-de-evora'],
  ORT: ['elevador-de-santa-justa', 'torre-vasco-da-gama'],
  O: ['aqueduto-das-aguas-livres', 'ponte-dom-luis-i', 'ponte-da-arrabida'],
  OR: ['casa-da-musica'],
  OMT: ['castelo-dos-mouros'],
}).flatMap(([features, ids]) => ids.map(id => [id, features])));

export function measure(root) {
  const parts = partsFor(root, false);
  // Give the survey rasteriser full triangle lists even for test primitives
  // whose index buffer only supplies a count.
  const positions = parts.flatMap(p => p.triangles.flat());
  const geometry = new adapter.BufferGeometry();
  geometry.setAttribute('position', new adapter.Float32BufferAttribute(positions.flat(), 3));
  const { box, minH, maxH, overlap } = modelFootprint(new adapter.Mesh(geometry, {}));
  const { minX: a, maxX: b, minY: c, maxY: d } = box;
  const area = overlap([[[a,c],[b,c],[b,d],[a,d]]], minH, maxH).plan;
  const generic = parts.filter(p => p.instance !== undefined && p.points.length === 8).length / parts.length;
  const materials = new Set(parts.map(p => p.material)).size;
  return { ...meshStats(root), area, materials, generic, bounds: [a,b,c,d,minH,maxH] };
}

if (import.meta.main) {
  const rows = LANDMARKS.map(({id}) => {
    const root = createLandmark(id, { THREE: adapter });
    const { triangles, area, materials, generic, bounds } = measure(root);
    disposeLandmark(root);
    const density = triangles / area;
    const features = inventory.get(id);
    if (!features || !(area > 0)) throw new Error('Missing audit control: ' + id);
    const score = 10 * Math.log2(1 + density) + 4 * materials + 5 * features.length + 10 * (1 - generic);
    return { id, score: +score.toFixed(2), triangles, area, materials, features,
      boxes: Math.round(generic * 100), bounds: bounds.map(n => +n.toFixed(2)).join('/') };
  });
  for (const row of rows.sort((a,b) => a.score - b.score)) console.log(Object.values(row).join(' '));
}
