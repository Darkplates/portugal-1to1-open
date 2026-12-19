import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { THREE } from './three-fixture.mjs';

// Second detail pass (Ember round 5): the eight lowest-density buildings
// in the current w346-audit ranking (near-tier triangles per footprint
// m²), excluding radius-proxy imperios, monuments under 10 m², bridges,
// rail/road structures, natural sites and every model changed in Ember
// rounds 1-2. The three frontage models whose counts are locked exactly
// by the w346-r24 budgets (hotel-monte-palace-sete-cidades,
// forte-de-sao-bras, mercado-da-graca) are left untouched, because those
// fixtures may not be edited; the next lowest-density buildings with
// Round 25 budget headroom take their places.
export const IDS = [
  'museu-cr7',
  'palacio-da-fonte-bela',
  'museu-da-baleia',
  'teatro-micaelense',
  'reids-palace',
  'palacio-de-santana',
  'teatro-baltazar-dias',
  'quinta-vigia',
];
export const PRESETS = ['low', 'medium', 'high', 'ultra'];
export const TIERED = new Set(IDS);

export function measureBounds(id, quality, tier) {
  const built = createLandmark(id, { THREE, settings: { quality } }, tier);
  try {
    let triangles = 0, draws = 0;
    const slots = new Set();
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    const visit = (object, stack) => {
      object.updateMatrix?.();
      const m = object.matrix?.elements;
      const next = m ? [m, ...stack] : stack;
      if (object.isMesh) {
        const { geometry, material } = object;
        if (material.visible !== false) {
          const count = geometry.index?.count ?? geometry.attributes.position.count;
          triangles += count / 3 * (object.isInstancedMesh ? object.count : 1);
          draws += Array.isArray(material) ? geometry.groups.length : 1;
          slots.add(String(material.name).split('.').at(-1));
          const pos = geometry.attributes.position;
          const instances = object.isInstancedMesh ? object.count : 1;
          for (let inst = 0; inst < instances; inst++) {
            const mats = object.isInstancedMesh
              ? [object.instanceMatrix.array.subarray(inst * 16, inst * 16 + 16), ...next] : next;
            for (let i = 0; i < pos.array.length; i += 3) {
              let [x, y, z] = [pos.array[i], pos.array[i + 1], pos.array[i + 2]];
              for (const mm of mats) [x, y, z] = [
                mm[0] * x + mm[4] * y + mm[8] * z + mm[12],
                mm[1] * x + mm[5] * y + mm[9] * z + mm[13],
                mm[2] * x + mm[6] * y + mm[10] * z + mm[14]];
              min[0] = Math.min(min[0], x); max[0] = Math.max(max[0], x);
              min[1] = Math.min(min[1], y); max[1] = Math.max(max[1], y);
              min[2] = Math.min(min[2], z); max[2] = Math.max(max[2], z);
            }
          }
        } else return;
      }
      for (const child of object.children) visit(child, next);
    };
    visit(built, []);
    return { triangles, draws, materials: [...slots].sort(), min, max,
      peak: max[1], heightM: LANDMARKS.find(e => e.id === id).heightM };
  } finally { disposeLandmark(built); }
}

export function collect(ids = IDS) {
  const out = {};
  for (const id of ids) {
    out[id] = {};
    for (const quality of PRESETS) {
      out[id][quality] = TIERED.has(id) ? [0, 1, 2].map(t => measureBounds(id, quality, t)) : [measureBounds(id, quality)];
    }
  }
  return out;
}

if (import.meta.main) {
  const result = collect();
  const { writeFileSync } = await import('node:fs');
  writeFileSync(new URL('./ember-r5-baseline.json', import.meta.url), JSON.stringify(result, null, 1) + '\n');
  for (const [id, q] of Object.entries(result))
    for (const [preset, levels] of Object.entries(q))
      console.log(id, preset, levels.map(l => `${l.triangles}/${l.draws}`).join(' '),
        'peak', levels[0].peak.toFixed(2), 'xz', levels[0].min[0].toFixed(1), levels[0].max[0].toFixed(1),
        levels[0].min[2].toFixed(1), levels[0].max[2].toFixed(1), levels[0].materials.join(','));
}
