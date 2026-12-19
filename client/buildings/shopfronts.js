import { PT } from '../../shared/enums.js';
import { containsPoint } from './polygon.js';

// Letter masks share the facade batch. Three 15-bit words fit the existing
// appearance attribute exactly, including the accent rows.
export const RELIEF_FASCIA = 49150;
const letters = {
  A:[14,17,17,31,17,17,17], B:[30,17,17,30,17,17,30], C:[15,16,16,16,16,16,15],
  D:[30,17,17,17,17,17,30], E:[31,16,16,30,16,16,31], F:[31,16,16,30,16,16,16],
  G:[15,16,16,19,17,17,15], H:[17,17,17,31,17,17,17], I:[14,4,4,4,4,4,14],
  J:[7,2,2,2,2,18,12], K:[17,18,20,24,20,18,17], L:[16,16,16,16,16,16,31],
  M:[17,27,21,21,17,17,17], N:[17,25,21,19,17,17,17], O:[14,17,17,17,17,17,14],
  P:[30,17,17,30,16,16,16], Q:[14,17,17,17,21,18,13], R:[30,17,17,30,20,18,17],
  S:[15,16,16,14,1,1,30], T:[31,4,4,4,4,4,4], U:[17,17,17,17,17,17,14],
  V:[17,17,17,17,17,10,4], W:[17,17,17,21,21,27,17], X:[17,17,10,4,10,17,17],
  Y:[17,17,10,4,4,4,4], Z:[31,1,2,4,8,16,31],
  0:[14,17,19,21,25,17,14], 1:[4,12,4,4,4,4,14], 2:[14,17,1,2,4,8,31],
  3:[30,1,1,14,1,1,30], 4:[2,6,10,18,31,2,2], 5:[31,16,16,30,1,1,30],
  6:[14,16,16,30,17,17,14], 7:[31,1,2,4,8,8,8], 8:[14,17,17,14,17,17,14],
  9:[14,17,17,15,1,1,14], '-':[0,0,0,14,0,0,0], '.':[0,0,0,0,0,4,4],
  "'":[4,4,8,0,0,0,0], '&':[12,18,20,8,21,18,13], ' ':[0,0,0,0,0,0,0],
};
const accents = { '\u0300':[8,4], '\u0301':[2,4], '\u0302':[4,10],
  '\u0303':[13,22], '\u0308':[10,0], '\u0327':[4,8] };
const closed = new Set(['no','vacant','closed','disused','abandoned']);

export function shopFascia(point) {
  const { tags, name } = point ?? {};
  if (point?.kind !== PT.POI_SHOP || typeof name !== 'string' || closed.has(tags?.shop) ||
      tags?.brand || tags?.['brand:wikidata']) return;
  const title = name.trim().normalize('NFC');
  if (!title || title.length > 26) return;
  const glyphs = [];
  for (const character of title) {
    const components = [...character.toUpperCase().normalize('NFD')];
    const [base, mark] = components;
    if (components.length > 2 || !Object.hasOwn(letters,base) || mark && !Object.hasOwn(accents,mark)) return;
    const rows = mark === '\u0327' ? [...letters[base],...accents[mark]] :
      [...(accents[mark] ?? [0,0]),...letters[base]];
    glyphs.push([0,3,6].map(i => rows[i]*1024+rows[i+1]*32+rows[i+2]));
  }
  return { title, glyphs };
}

export const SHOP_DISPLAY_SHIFT = 11;
export const SHOP_DISPLAY_MASK = (1 << SHOP_DISPLAY_SHIFT)-1;

export function shopDisplay(point) {
  const {kind,attr,tags}=point ?? {};
  if (![PT.POI_SHOP,PT.POI_FOOD,PT.PHARMACY].includes(kind) || closed.has(tags?.shop)) return 0;
  if (['clothes','fashion','boutique','shoes'].includes(tags?.shop)) return 1;
  if (['bakery','pastry','confectionery'].includes(tags?.shop)) return 2;
  if (tags?.shop==='pharmacy' || tags?.amenity==='pharmacy' || kind===PT.PHARMACY) return 4;
  if (tags?.shop==='cafe' || ['cafe','restaurant'].includes(tags?.amenity)) return 3;
  // Baked PTT1 subtypes use the commerce point registry.
  if (attr===1) return 2;
  if (attr===3) return 4;
  if ([2,6,7].includes(attr) || kind===PT.POI_FOOD) return 3;
  return 0;
}

export function shopFrontPoints(points = []) {
  const nearby = points.filter(p => Number.isFinite(p.x) && Number.isFinite(p.y) &&
    (p.kind === PT.POI_SHOP || p.kind === PT.POI_FOOD || p.kind === PT.PHARMACY || p.kind === PT.ATM || p.kind === PT.KIOSK))
    .sort((a,b) => a.x-b.x || a.id-b.id);
  return (wall, opening, ring) => {
    const { a, b, nx, nz, length } = wall;
    const ux = (b[0]-a[0])/length, uy = (b[1]-a[1])/length;
    const centre = (opening.x0+opening.x1)/2;
    const x = a[0]+ux*centre, y = a[1]+uy*centre;
    let first=0, end=nearby.length;
    while (first<end) {
      const mid=(first+end)>>>1;
      if (nearby[mid].x<x-18) first=mid+1;
      else end=mid;
    }
    let point, score=.91, display=0, displayScore=3.0, commerce=false;
    for (let i=first; i<nearby.length && nearby[i].x<=x+18; i++) {
      const p=nearby[i], dx=p.x-x, dy=p.y-y;
      const distance2=dx*dx+dy*dy;
      if (distance2>324) continue;
      if (distance2<=100) commerce=true;
      const side=dx*nx-dy*nz, along=dx*ux+dy*uy;
      // Only a shop point just inside its own bay may name the fascia.
      // Across-road names and names from adjoining shopfronts are excluded.
      const rank=Math.abs(along)+.12*Math.abs(side);
      if (side<=.08 && rank<displayScore &&
          (ring ? containsPoint(ring,p.x,p.y) : side>=-5.0 && Math.abs(along)<1.1)) {
        const type=shopDisplay(p);
        if (type) { display=type; displayScore=rank; }
      }
      if (distance2>100 || side>.08 || side<-5.0 || Math.abs(along)>.55 || rank>=score ||
          p.kind!==PT.POI_SHOP || ring && !containsPoint(ring,p.x,p.y)) continue;
      point=p;
      score=rank;
    }
    return { point, commerce, display };
  };
}
