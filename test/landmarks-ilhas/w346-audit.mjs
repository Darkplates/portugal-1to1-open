import { LANDMARKS, createLandmark, disposeLandmark } from '../../client/landmarks/ilhas/index.js';
import { layouts as early } from '../../client/landmarks/ilhas/survey-layouts.js';
import { layouts as fourth } from '../../client/landmarks/ilhas/wave4-layouts.js';
import { layouts as seven } from '../../client/landmarks/ilhas/wave7-survey.js';
import { layouts as eight } from '../../client/landmarks/ilhas/wave8-survey.js';
import { THREE } from './three-fixture.mjs';

// Manual architectural coding, in order: openings, roof, mouldings, tower,
// then the fraction of these four aspects supplied by a repeated design.
const codes = {
  'funchal-hall':'11104', 'praia-hall':'11113', 'sao-francisco':'11114',
  capitaes:'11104', colombo:'11004', shelter:'11004',
  'fort-bras':'10001', 'fort-tiago':'11011', 'palace-lourenco':'11111',
  'fortaleza-do-pico':'00010', 'quinta-vigia':'11003', 'palacio-de-santana':'11103',
  'reids-palace':'11103', 'forte-de-santa-cruz-horta':'11012',
  'convento-da-esperanca':'11112', theatre:'11103', 'town-hall':'11111',
  'graca-market':'11002', whalers:'11002', peter:'11002', 'monte-ruin':'10002',
  cr7:'10102', market:'11100', 'city-gates':'10100', aquarium:'11001',
  cave:'11001', sardinha:'11001', imperio:'11104', 'rock-chapel':'11000',
  'chapel-paz':'11101', 'sao-nicolau':'11113', 'fort-santa-maria':'10001',
};
const civic = Object.keys(codes).slice(0,6);
function codeFor(key, id, upgraded) {
  if (upgraded && civic.includes(key)) return '111' + codes[key][3] + '1';
  if (upgraded && id === 'fortaleza-do-pico') return '10110';
  if (codes[key]) return codes[key];
  if (/farol/.test(id)) return '11012';
  if (/igreja|matriz|misericordia|^se-|vila-baleira/.test(id)) return '1111' + (fourth[id] ? 3 : 1);
  if (/capela|monte-palace|gorreana|pacos-|forte-/.test(id)) return '11100';
  return '----' + (['turbines','falls','corvo-mills','portela-mills','faja'].includes(key) ? 3 : 0);
}
function area(part) {
  return Math.abs(part.rings.reduce((sum, ring) => sum + ring.reduce((s,[x,z],i) => {
    const [u,v] = ring[(i+1)%ring.length];
    return s + (x*v-z*u)/2;
  },0),0));
}
const rows = LANDMARKS.map(entry => {
  const { id } = entry;
  const root = createLandmark(id,{ THREE, settings:{quality:'high'} });
  let triangles = 0;
  const materials = new Set();
  (root.isLOD ? root.children[0] : root).traverse(m => {
    if (!m.isMesh) return;
    materials.add(m.material);
    triangles += (m.isInstancedMesh ? m.count : 1)*(m.geometry.index?.count ?? m.geometry.attributes.position.count)/3;
  });
  const layout = fourth[id] ?? early[id] ?? seven[id] ?? eight[id];
  const part = layout?.parts?.main ?? layout?.parts?.[0];
  const key = eight[id] || seven[id] ? id : layout?.model ?? id;
  const surveyed = part?.rings && area(part);
  const sqm = surveyed || entry.widthM*entry.depthM || Math.PI*entry.radius**2;
  const density = triangles/sqm;
  const code = codeFor(key,id,root.isLOD), building = !code.startsWith('-');
  const features = building ? [...code.slice(0,4)].map(Number).reduce((a,b)=>a+b) : 0;
  const score = 30*Math.min(1,Math.log2(1+density)/3) + 5*Math.min(4,materials.size)
    + 7.5*features + 5*(4-Number(code[4]));
  disposeLandmark(root);
  return {id,group:building?'architecture':'site',triangles,materials:materials.size,
    areaSource:surveyed?'primary ring':entry.widthM*entry.depthM?'survey box':'radius',
    sqm:+sqm.toFixed(2),density:+density.toFixed(4),code,score:+score.toFixed(2)};
});
rows.sort((a,b)=>a.group.localeCompare(b.group)||a.score-b.score);
console.log(Object.keys(rows[0]).join(','));
for (const row of rows) console.log(Object.values(row).join(','));

