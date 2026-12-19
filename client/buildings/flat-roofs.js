import { ARCH, ROOF, STYLE, ZONE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';
import { containsPoint, signedArea } from './polygon.js';
import { residentRoofEligible } from './resident-roofs.js';

// Keep separate from weathered clay (256..33023), fibre cement (33600)
// and the oriented utility and special-use roof finishes (34000+).
export const FLAT_DECK_FIRST = 33100;
export const FLAT_MINERAL_FIRST = FLAT_DECK_FIRST + 256;
export const FLAT_DECK_END = FLAT_MINERAL_FIRST + 8;

export function flatRoofDetail(building, geometry, zone, quality) {
  if ((quality !== 'high' && quality !== 'ultra') || geometry.roofShape !== ROOF.FLAT ||
      geometry.pitch || !residentRoofEligible(building,geometry)) return;
  const { finish, ring, top, ground } = geometry;
  const estate = geometry.estateRoof !== undefined;
  const sunny = zone !== undefined && zone !== ZONE.MAINLAND ||
    finish.style === STYLE.ALGARVE || finish.style === STYLE.ALENTEJO_WHITE || finish.style === STYLE.EVORA_HISTORIC;
  const apartment = estate || finish.arch === ARCH.MODERN_APARTMENT ||
    finish.arch === ARCH.ART_DECO_APARTMENT || building.tags?.building === 'apartments';
  const area = geometry.area || signedArea(ring);
  if (area < (sunny ? 22 : 52) || top - ground < 2.4 || !apartment && !sunny) return;
  const seed = hash32(building.id ?? finish.rawSeed,0x6465636b);
  const ultra = quality === 'ultra';
  const age = seed >>> 4 & 7;
  if (!apartment)
    return { code:FLAT_MINERAL_FIRST+age, apartment, estate, sunny, area, seed, gravel:false, ultra };
  let span = 0, heading = 0;
  for (let i=0;i<ring.length;i++) {
    const [x,y] = ring[i], [u,v] = ring[(i+1)%ring.length];
    const length = (u-x)**2 + (v-y)**2;
    if (length <= span) continue;
    span = length;
    heading = Math.round(Math.atan2(v-y,u-x)*16/Math.PI) & 15;
  }
  const gravel = !sunny && (seed & 3) === 0;
  const code = FLAT_DECK_FIRST + heading + (gravel ? 16 : 0) + (age << 5);
  return { code, apartment, estate, sunny, area, seed, gravel, ultra };
}

// A continuous folded cap follows the existing mitred corner at each end.
// The lip sits on both faces rather than tracing disconnected edge boxes.
// Apartment decks also get a pale screed border just inside the parapet.
export function roofCoping(mesh, outer, inner, roof, finish, face, deck = roof, edge = false) {
  const lip = (a,b) => [a[0]*1.19-b[0]*.19,a[1]*1.19-b[1]*.19,roof+.092];
  const cap = finish.estate ? 0xe7e1d3 : finish.sunny ? 0xfaf6ec : 0xc3c1b6;
  const edgeColor = finish.estate ? 0x77766f : finish.sunny ? 0xdcd3c0 : 0x89857b;
  for (let i=0;i<outer.length;i++) {
    const j=(i+1)%outer.length;
    const a=lip(outer[i],inner[i]), b=lip(outer[j],inner[j]);
    const c=lip(inner[j],outer[j]), d=lip(inner[i],outer[i]);
    face(mesh,[a,b,c,d],cap);
    face(mesh,[[...outer[i],roof],[...outer[j],roof],b,a],edgeColor);
    face(mesh,[c,[...inner[j],roof],[...inner[i],roof],d],edgeColor);
  }
  if (!edge || !finish.apartment || !(deck < roof)) return;
  const band = inner.map((q,i)=>{
    const dx=q[0]-outer[i][0], dy=q[1]-outer[i][1];
    const length = Math.hypot(dx,dy) || 1;
    return [q[0]+dx/length*.62, q[1]+dy/length*.62];
  });
  if (!band.every(([x,y]) => containsPoint(inner,x,y))) return;
  const colour = finish.estate ? 0xc6c1b0 : finish.sunny ? 0xece4d1 : 0xbab6a8;
  const up = signedArea(inner) >= 0;
  for (let i=0;i<inner.length;i++) {
    const j=(i+1)%inner.length;
    const quad = [[...inner[i],deck+.012],[...inner[j],deck+.012],
      [...band[j],deck+.012],[...band[i],deck+.012]];
    face(mesh, up ? quad : quad.slice().reverse(), colour);
  }
}

export const flatDeckVertexGLSL = `
  if (aRoofFinish >= ${FLAT_MINERAL_FIRST}.0 && aRoofFinish < ${FLAT_DECK_END}.0) {
    vBldRoofPatina = vec4(transformed.xz,aRoofFinish-${FLAT_MINERAL_FIRST}.0,2.0);
  } else if (aRoofFinish >= ${FLAT_DECK_FIRST}.0 && aRoofFinish < ${FLAT_MINERAL_FIRST}.0) {
    float index = aRoofFinish - ${FLAT_DECK_FIRST}.0;
    float angle = mod(index,16.0)*0.19634954;
    vec2 axis = vec2(cos(angle),sin(angle));
    vec2 p = transformed.xz*vec2(1.0,-1.0);
    vBldRoofPatina = vec4(dot(p,axis),dot(p,vec2(-axis.y,axis.x)),floor(index/32.0),mod(floor(index/16.0),2.0));
  }
`;

export const flatDeckGLSL = `
vec3 bldFlatDeck(vec3 base) {
  vec4 deck = vBldRoofPatina;
  vec2 p = deck.xy + deck.z*vec2(.45,1.63);
  vec2 px = fwidth(p);
  float aa = max(px.x,px.y);
  if (aa > 1.65) return base;
  float detail = 1.0-smoothstep(.62,1.65,aa);
  vec2 repair = texture(uBldRoofPatina,p*vec2(.13,.21)).rg;
  // Lime-washed açoteias are near-white with a faint warm cast, not grey slabs.
  if (deck.w > 1.5) {
    vec3 lime = mix(vec3(.945,.925,.855),vec3(.995,.98,.935),repair.y);
    lime *= .985 + .025*repair.x;
    return mix(base,lime,.84);
  }
  // Each block keeps its own slight tint.
  base = mix(base,vec3(.67,.675,.65),.34);
  base *= 1.0 + (deck.z-3.5)*.006;
  if (deck.w > .5) {
    float grain = (repair.x-repair.y)*.28 + .20*texture(uBldRoofPatina,p*2.7).r;
    return base*(1.0+detail*(grain-.12));
  }
  float lap = bldPeriodicLine(p.y/1.14,.030,px.y/1.14);
  float roll = fract(floor(p.y/1.14)*.61803)-.5;
  float sheet = bldPeriodicLine(p.x/6.6+roll,.007,px.x/6.6);
  float stagger = bldPeriodicLine(p.x/6.6+roll,.020,px.x/6.6);
  // Water pools in dark patches and runs towards the low seams.
  float pool = texture(uBldRoofPatina,p*vec2(.055,.075)+vec2(.23,.71)).r;
  float stain = smoothstep(.58,.86,pool);
  return base*(1.0 + detail*(.16*repair.y - .20*repair.x - .40*max(lap,.36*stagger)
    - .16*sheet - .18*stain));
}
`;
